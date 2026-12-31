/**
 * 画布桥接层（S07 独占）
 *
 * 为导出管线（S10）与动画系统（S09）提供不经过 React 渲染树的直达通道：
 * - 取当前活跃 `<canvas>`（截图 / 录屏 / 逐帧编码）
 * - 姿态总线（Pose Bus）：`useFrame` 中把 `evaluateAt` 的结果同步分发给相机、对象与环境，
 *   全程直接写 Three.js 对象，避免 60fps 触发 React 重渲染
 * - `renderFrameAt(time)`：导出时暂停播放、精确套用某时刻姿态、强制渲染并等待两帧提交（seek / 渲染异常外抛中止导出）
 */

import * as THREE from 'three';
import type { EffectComposer as EffectComposerImpl } from 'postprocessing';
import { evaluateAt, type EvaluatedPose } from '@/anim';
import { useSceneStore, type SceneStoreState } from '@/store/sceneStore';
import type { CameraState, Transform, Vec3 } from '@/types/scene';
import { seekVideosForExport } from '@/three/media/textureCache';

export type CanvasGetter = () => HTMLCanvasElement | null;

export interface StageRenderContext {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
}

/** 姿态应用器：由各 Rig 注册，收到姿态后立刻同步到 Three.js 对象 */
export type PoseApplier = (pose: EvaluatedPose, time: number) => void;

let canvasGetter: CanvasGetter | null = null;
let renderContext: StageRenderContext | null = null;
let activeComposer: EffectComposerImpl | null = null;
let r3fInvalidate: ((frames?: number) => void) | null = null;
let poseOverride: { time: number; pose: EvaluatedPose } | null = null;
let latestPose: { time: number; pose: EvaluatedPose } | null = null;

const poseAppliers = new Set<PoseApplier>();

const ERROR_LOG_INTERVAL_MS = 1000;
let lastPoseErrorLogAt = 0;
let lastRenderErrorLogAt = 0;

// ── WebGL 上下文状态总线（供 SceneCanvas / HdriEnvironment / 导出管线同步感知） ──
let stageContextLostFlag = false;
let stageRestoreEpoch = 0;
const stageContextListeners = new Set<() => void>();

/** 导出抓帧遇到上下文丢失时等待自动恢复的最长时长（超时中止抓帧而不是导出黑图，也不永久挂起） */
const CONTEXT_RESTORE_EXPORT_TIMEOUT_MS = 8000;

function notifyStageContextListeners(): void {
  for (const listener of Array.from(stageContextListeners)) {
    try {
      listener();
    } catch {
      // 单个订阅者异常不影响其余订阅者
    }
  }
}

/** `useSyncExternalStore` 快照：上下文丢失标志（仅由 mark/clear 更新，引用稳定不抖动） */
export function getStageContextLostFlag(): boolean {
  return stageContextLostFlag;
}

export function getServerStageContextLostFlag(): boolean {
  return false;
}

/** `useSyncExternalStore` 快照：上下文恢复代数（每次恢复 +1，驱动依赖 GPU 资源的组件重建） */
export function getStageRestoreEpoch(): number {
  return stageRestoreEpoch;
}

export function getServerStageRestoreEpoch(): number {
  return 0;
}

export function subscribeStageContext(listener: () => void): () => void {
  stageContextListeners.add(listener);
  return () => {
    stageContextListeners.delete(listener);
  };
}

/** 实时判断上下文是否处于丢失状态（同时参考事件标志与 WebGLRenderingContext.isContextLost） */
export function isStageContextLost(gl?: THREE.WebGLRenderer): boolean {
  if (stageContextLostFlag) return true;
  try {
    const renderer = gl ?? renderContext?.gl;
    if (!renderer) return false;
    const ctx = renderer.getContext();
    return Boolean(ctx && ctx.isContextLost());
  } catch {
    return stageContextLostFlag;
  }
}

export function markStageContextLost(): void {
  if (stageContextLostFlag) return;
  stageContextLostFlag = true;
  notifyStageContextListeners();
}

/** 上下文恢复：复位渲染尺寸缓存并递增恢复代数，通知各组件重烘焙 PMREM / 重建离屏链 */
export function markStageContextRestored(): void {
  stageContextLostFlag = false;
  stageRestoreEpoch += 1;
  composerSyncedWidth = -1;
  composerSyncedHeight = -1;
  lastRenderErrorLogAt = 0;
  notifyStageContextListeners();
  requestStageRedraw(10);
}

/** 组件卸载或硬重建前清理标志（不递增恢复代数，避免刚挂载的新画布触发多余重烘焙） */
export function clearStageContextLostFlag(): void {
  if (!stageContextLostFlag) return;
  stageContextLostFlag = false;
  notifyStageContextListeners();
}

async function waitForStageContextRestore(timeoutMs: number): Promise<boolean> {
  if (!isStageContextLost()) return true;
  const startedAt = Date.now();
  return new Promise<boolean>((resolve) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
      if (poll !== null) clearInterval(poll);
      resolve(ok);
    };
    const check = () => {
      if (!isStageContextLost()) finish(true);
      else if (Date.now() - startedAt >= timeoutMs) finish(false);
    };
    const unsubscribe = subscribeStageContext(check);
    poll = setInterval(check, 120);
    timer = setTimeout(() => finish(!isStageContextLost()), timeoutMs);
    check();
  });
}

function logThrottled(kind: 'pose' | 'render', message: string, error: unknown): void {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (kind === 'pose') {
    if (now - lastPoseErrorLogAt < ERROR_LOG_INTERVAL_MS) return;
    lastPoseErrorLogAt = now;
  } else {
    if (now - lastRenderErrorLogAt < ERROR_LOG_INTERVAL_MS) return;
    lastRenderErrorLogAt = now;
  }
  console.error(message, error);
}

/** 注册 R3F 的 `invalidate`（由 SceneCanvas 内组件挂载时注入），返回反注册函数 */
export function registerInvalidate(fn: ((frames?: number) => void) | null): () => void {
  r3fInvalidate = fn;
  return () => {
    if (r3fInvalidate === fn) r3fInvalidate = null;
  };
}

/**
 * 主动请求画布重绘（兼容 `frameloop="demand"`、循环停止或刚捕获异常后的补帧）。
 * 任何情况下都不向外抛错。
 */
export function requestStageRedraw(frames = 2): void {
  const fn = r3fInvalidate;
  if (!fn) return;
  try {
    const safeFrames = Number.isFinite(frames)
      ? Math.max(1, Math.min(60, Math.floor(frames)))
      : 1;
    fn(safeFrames);
  } catch (error) {
    console.error('[canvasBridge] invalidate 调用异常：', error);
  }
}

/**
 * 供导出管线取画布（SceneCanvas 挂载时注入）。
 * 返回带身份校验的反注册函数：旧 <Canvas> 异步卸载清理晚于新画布注册执行时，不会把新 getter 覆盖成 null。
 */
export function registerCanvasGetter(fn: () => HTMLCanvasElement | null): () => void {
  canvasGetter = fn;
  return () => {
    if (canvasGetter === fn) canvasGetter = null;
  };
}

export function getActiveCanvas(): HTMLCanvasElement | null {
  try {
    return canvasGetter ? canvasGetter() : null;
  } catch {
    return null;
  }
}

/** 内部：SceneCanvas 注入当前 gl / scene / camera，返回反注册函数 */
export function registerRenderContext(ctx: StageRenderContext | null): () => void {
  renderContext = ctx;
  return () => {
    if (renderContext === ctx) renderContext = null;
  };
}

/** 读取当前舞台渲染上下文（未挂载时返回 null），供诊断与自动化体检使用 */
export function getRenderContext(): StageRenderContext | null {
  return renderContext;
}

/** 内部：PostFX 注入 EffectComposer，使逐帧导出与实时预览走同一条后期链 */
export function registerComposer(composer: EffectComposerImpl | null): () => void {
  activeComposer = composer;
  composerSyncedWidth = -1;
  composerSyncedHeight = -1;
  return () => {
    if (activeComposer === composer) activeComposer = null;
  };
}

/** 内部：Rig 注册姿态应用器，返回反注册函数 */
export function registerPoseApplier(applier: PoseApplier): () => void {
  poseAppliers.add(applier);
  return () => {
    poseAppliers.delete(applier);
  };
}

function isFiniteVec3(v: unknown): v is Vec3 {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Number.isFinite(v[2])
  );
}

function cloneFiniteVec3(v: Vec3): Vec3 {
  return [v[0], v[1], v[2]];
}

function isUsableScale(v: Vec3): boolean {
  return Math.abs(v[0]) >= 1e-4 && Math.abs(v[1]) >= 1e-4 && Math.abs(v[2]) >= 1e-4;
}

/**
 * 清洗姿态补丁：剔除 NaN / Infinity / 零缩放 / 残缺 Vec3。
 * 被剔除的可选字段保持 `undefined`，由各 Rig 的 `?? base` 分支回退到 store 当前值；
 * 相机基础位姿始终填入有限值（优先补丁值，其次 store 值，最后安全默认），防止相机矩阵被 NaN 污染。
 */
function sanitizePose(raw: EvaluatedPose | null | undefined): EvaluatedPose {
  const src = raw && typeof raw === 'object' ? raw : { camera: {}, objectTransforms: {}, textPatches: {} };
  const rawCamera = (src.camera && typeof src.camera === 'object' ? src.camera : {}) as Partial<CameraState>;
  const baseCamera = useSceneStore.getState().camera;

  const camera: Partial<CameraState> = {
    position: isFiniteVec3(rawCamera.position)
      ? cloneFiniteVec3(rawCamera.position)
      : isFiniteVec3(baseCamera?.position)
        ? cloneFiniteVec3(baseCamera.position)
        : [0, 18, 62],
    target: isFiniteVec3(rawCamera.target)
      ? cloneFiniteVec3(rawCamera.target)
      : isFiniteVec3(baseCamera?.target)
        ? cloneFiniteVec3(baseCamera.target)
        : [0, 12, 0],
    focalLength:
      typeof rawCamera.focalLength === 'number' &&
      Number.isFinite(rawCamera.focalLength) &&
      rawCamera.focalLength > 0
        ? rawCamera.focalLength
        : typeof baseCamera?.focalLength === 'number' &&
            Number.isFinite(baseCamera.focalLength) &&
            baseCamera.focalLength > 0
          ? baseCamera.focalLength
          : 50,
  };

  const objectTransforms: Record<string, Transform> = {};
  const rawTransforms = src.objectTransforms;
  if (rawTransforms && typeof rawTransforms === 'object') {
    for (const id of Object.keys(rawTransforms)) {
      const t = rawTransforms[id];
      if (!t) continue;
      if (isFiniteVec3(t.position) && isFiniteVec3(t.rotation) && isFiniteVec3(t.scale) && isUsableScale(t.scale)) {
        objectTransforms[id] = {
          position: cloneFiniteVec3(t.position),
          rotation: cloneFiniteVec3(t.rotation),
          scale: cloneFiniteVec3(t.scale),
        };
      }
    }
  }

  const pose: EvaluatedPose = {
    camera,
    objectTransforms,
    textPatches:
      src.textPatches && typeof src.textPatches === 'object' ? src.textPatches : {},
  };
  if (typeof src.envRotation === 'number' && Number.isFinite(src.envRotation)) {
    pose.envRotation = src.envRotation;
  }
  if (typeof src.backdropOpacity === 'number' && Number.isFinite(src.backdropOpacity)) {
    pose.backdropOpacity = src.backdropOpacity;
  }
  return pose;
}

/** 安全求值：关键帧脏数据或采样异常时返回空补丁（相机/对象回退到 store 当前值），绝不向调用方抛错 */
export function evaluatePoseSafely(state: SceneStoreState, time: number): EvaluatedPose {
  const safeTime = Number.isFinite(time) ? time : 0;
  try {
    const pose = evaluateAt(state, safeTime);
    return pose && typeof pose === 'object'
      ? pose
      : { camera: {}, objectTransforms: {}, textPatches: {} };
  } catch (error) {
    logThrottled('pose', '[canvasBridge] evaluateAt 求值异常（已回退到 store 实时姿态）：', error);
    return { camera: {}, objectTransforms: {}, textPatches: {} };
  }
}

/**
 * 把一帧姿态广播给所有已注册的 Rig。
 * 先清洗非法数值（NaN / 零缩放），再逐个隔离执行姿态应用器：
 * 任一 Rig 的回调抛错只跳过该 Rig，绝不中断其余 Rig、也不逃逸到 `useFrame` 冻死渲染循环。
 */
export function applyPoseToAll(pose: EvaluatedPose, time: number): void {
  const safeTime = Number.isFinite(time) ? time : 0;
  let safePose: EvaluatedPose;
  try {
    safePose = sanitizePose(pose);
  } catch (error) {
    logThrottled('pose', '[canvasBridge] 姿态清洗异常（使用空补丁继续渲染）：', error);
    safePose = { camera: {}, objectTransforms: {}, textPatches: {} };
  }
  latestPose = { time: safeTime, pose: safePose };
  for (const apply of Array.from(poseAppliers)) {
    try {
      apply(safePose, safeTime);
    } catch (error) {
      logThrottled('pose', '[canvasBridge] 姿态应用器异常（已隔离该回调）：', error);
    }
  }
}

/** 最近一次评估出的姿态（供 S11 文字图层等外部消费者读取 textPatches，避免重复求值） */
export function getLatestPose(): { time: number; pose: EvaluatedPose } | null {
  return latestPose;
}

/** 当前是否处于逐帧覆盖模式（导出 / 步进） */
export function getPoseOverride(): { time: number; pose: EvaluatedPose } | null {
  return poseOverride;
}

export function setPoseOverride(time: number, pose: EvaluatedPose): void {
  poseOverride = { time, pose };
}

/**
 * 清除逐帧覆盖并回到 store 实时状态。
 * 导出管线在批量抓取结束后应调用一次，否则画面会停在最后一帧。
 */
export function clearFrameOverride(): void {
  poseOverride = null;
  const state = useSceneStore.getState();
  const time = Number.isFinite(state.playhead) ? state.playhead : 0;
  const pose = evaluatePoseSafely(state, time);
  applyPoseToAll(pose, time);
  requestStageRedraw(2);
}

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });
}

const composerSizeScratch = new THREE.Vector2();
const drawingBufferSizeScratch = new THREE.Vector2();
let composerSyncedWidth = -1;
let composerSyncedHeight = -1;

function toReadableError(error: unknown, fallbackMessage: string): Error {
  if (error instanceof Error) return error;
  return new Error(`${fallbackMessage}：${String(error)}`, { cause: error });
}

/** 立即安全渲染当前舞台一帧（上下文恢复后主动补帧用；异常不外抛） */
export function requestStageRenderNow(): void {
  renderCurrentContext(false);
}

/**
 * 渲染当前舞台一帧。
 * 预览 / 补帧默认隔离异常（恢复 renderTarget 并限流记日志）；导出逐帧传 `propagateErrors = true`，
 * 在恢复 renderTarget 后仍向外抛出可读异常，避免把旧帧 / 黑帧当成成功帧交给导出编码器。
 */
function renderCurrentContext(propagateErrors = false): void {
  const ctx = renderContext;
  if (!ctx) return;

  if (isStageContextLost(ctx.gl)) return;

  try {
    const context = ctx.gl.getContext();
    if (context && context.isContextLost()) return;
  } catch {
    return;
  }

  try {
    // 尺寸为 0（容器折叠 / 侧栏动画 / 最小化）时绝不向 composer 传 0×0，也不渲染进 0 尺寸 FBO
    ctx.gl.getDrawingBufferSize(drawingBufferSizeScratch);
    if (drawingBufferSizeScratch.x < 1 || drawingBufferSizeScratch.y < 1) {
      const el = ctx.gl.domElement;
      const cssW = Math.floor(el?.clientWidth || 0);
      const cssH = Math.floor(el?.clientHeight || 0);
      if (cssW >= 1 && cssH >= 1) {
        ctx.gl.setSize(cssW, cssH, false);
        ctx.gl.getDrawingBufferSize(drawingBufferSizeScratch);
      }
      if (drawingBufferSizeScratch.x < 1 || drawingBufferSizeScratch.y < 1) return;
    }

    if (activeComposer) {
      // EffectComposer 的 RenderPass 内部即调用 gl.render(scene, camera)，
      // 直接走 composer 可避免把整场景重复渲染两遍，且保证导出画面含后期。
      // 仅在 drawingBuffer 像素尺寸变化时同步 composer 缓冲（postprocessing 内部按 drawingBufferSize 分配），
      // 既避免导出切换 DPR 后首帧用旧 buffer，也避免逐帧导出每帧反复执行全部 pass.setSize。
      if (
        drawingBufferSizeScratch.x !== composerSyncedWidth ||
        drawingBufferSizeScratch.y !== composerSyncedHeight
      ) {
        ctx.gl.getSize(composerSizeScratch);
        const w = Number.isFinite(composerSizeScratch.width)
          ? Math.max(1, composerSizeScratch.width)
          : 1;
        const h = Number.isFinite(composerSizeScratch.height)
          ? Math.max(1, composerSizeScratch.height)
          : 1;
        activeComposer.setSize(w, h, false);
        composerSyncedWidth = drawingBufferSizeScratch.x;
        composerSyncedHeight = drawingBufferSizeScratch.y;
      }
      activeComposer.render(0);
    } else {
      ctx.gl.render(ctx.scene, ctx.camera);
    }
  } catch (error) {
    // 渲染抛错时把 renderTarget 恢复到屏幕，避免后续帧一直画进离屏 FBO 导致画布定格
    try {
      ctx.gl.setRenderTarget(null);
    } catch {
      // ignore
    }
    if (propagateErrors) {
      throw toReadableError(error, '导出逐帧渲染失败，已中止抓帧以避免输出旧帧或黑帧');
    }
    logThrottled('render', '[canvasBridge] 渲染帧异常（已恢复 renderTarget 并跳过本次绘制）：', error);
  }
}

/**
 * 导出时精确步进渲染一帧：
 * 1. 暂停播放，避免播放循环与导出抢时间轴
 * 2. 用 `evaluateAt(state, time)` 求姿态并同步到相机 / 对象 / 环境
 * 3. 强制渲染（有后期链时走 composer，否则 gl.render）
 * 4. 等待两帧 requestAnimationFrame，确保 GPU 提交完成后再抓像素
 *
 * 导出路径不做容错补帧：视频 seek 或渲染抛错会直接外抛给导出管线（由其既有 try/finally 与模型阻断检查收尾）。
 */
export async function renderFrameAt(time: number): Promise<void> {
  if (!renderContext) {
    throw new Error('渲染画布尚未就绪，无法执行逐帧渲染');
  }

  // 上下文丢失时先给自动恢复一个有限窗口：绝不把丢失上下文画出的空帧交给导出编码器，也绝不无限等待
  if (isStageContextLost()) {
    await waitForStageContextRestore(CONTEXT_RESTORE_EXPORT_TIMEOUT_MS);
    if (!renderContext) {
      throw new Error('图形上下文恢复期间画布已重建，请重试导出');
    }
    if (isStageContextLost()) {
      throw new Error('图形上下文丢失且尚未恢复，已中止本次抓帧以避免输出黑图，请稍后重试');
    }
  }

  const before = useSceneStore.getState();
  if (before.timeline.playing) before.setPlaying(false);

  // 先把视频贴图精确 seek 到本帧时刻并等解码完成；seek 失败必须中止导出，绝不按未定位画面渲染出重复帧
  try {
    await seekVideosForExport(time);
  } catch (error) {
    throw toReadableError(error, '视频贴图 seek 失败，已中止导出以避免产出重复帧');
  }

  const state = useSceneStore.getState();
  const pose = evaluatePoseSafely(state, time);
  const safeTime = Number.isFinite(time) ? time : 0;
  setPoseOverride(safeTime, pose);
  applyPoseToAll(pose, safeTime);
  requestStageRedraw(1);

  renderCurrentContext(true);
  await nextAnimationFrame();

  // 第一帧 rAF 期间 R3F 自身循环可能又跑了一次，重新套用姿态并再渲染一次，保证画面严格对应 time
  applyPoseToAll(pose, safeTime);
  renderCurrentContext(true);
  requestStageRedraw(1);
  await nextAnimationFrame();

  if (isStageContextLost()) {
    throw new Error('逐帧渲染期间图形上下文丢失，已中止抓帧以避免输出黑图，请稍后重试');
  }
}
