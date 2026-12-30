/**
 * 画布桥接层（S07 独占）
 *
 * 为导出管线（S10）与动画系统（S09）提供不经过 React 渲染树的直达通道：
 * - 取当前活跃 `<canvas>`（截图 / 录屏 / 逐帧编码）
 * - 姿态总线（Pose Bus）：`useFrame` 中把 `evaluateAt` 的结果同步分发给相机、对象与环境，
 *   全程直接写 Three.js 对象，避免 60fps 触发 React 重渲染
 * - `renderFrameAt(time)`：导出时暂停播放、精确套用某时刻姿态、强制渲染并等待两帧提交
 */

import * as THREE from 'three';
import type { EffectComposer as EffectComposerImpl } from 'postprocessing';
import { evaluateAt, type EvaluatedPose } from '@/anim';
import { useSceneStore } from '@/store/sceneStore';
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
let poseOverride: { time: number; pose: EvaluatedPose } | null = null;
let latestPose: { time: number; pose: EvaluatedPose } | null = null;

const poseAppliers = new Set<PoseApplier>();

/** 供导出管线取画布（SceneCanvas 挂载时注入） */
export function registerCanvasGetter(fn: () => HTMLCanvasElement | null): void {
  canvasGetter = fn;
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

/** 把一帧姿态广播给所有已注册的 Rig */
export function applyPoseToAll(pose: EvaluatedPose, time: number): void {
  latestPose = { time, pose };
  for (const apply of poseAppliers) apply(pose, time);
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
  const pose = evaluateAt(state, state.playhead);
  applyPoseToAll(pose, state.playhead);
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

function renderCurrentContext(): void {
  const ctx = renderContext;
  if (!ctx) return;
  if (activeComposer) {
    // EffectComposer 的 RenderPass 内部即调用 gl.render(scene, camera)，
    // 直接走 composer 可避免把整场景重复渲染两遍，且保证导出画面含后期。
    // 仅在 drawingBuffer 像素尺寸变化时同步 composer 缓冲（postprocessing 内部按 drawingBufferSize 分配），
    // 既避免导出切换 DPR 后首帧用旧 buffer，也避免逐帧导出每帧反复执行全部 pass.setSize。
    ctx.gl.getDrawingBufferSize(drawingBufferSizeScratch);
    if (
      drawingBufferSizeScratch.x !== composerSyncedWidth ||
      drawingBufferSizeScratch.y !== composerSyncedHeight
    ) {
      ctx.gl.getSize(composerSizeScratch);
      activeComposer.setSize(composerSizeScratch.width, composerSizeScratch.height, false);
      composerSyncedWidth = drawingBufferSizeScratch.x;
      composerSyncedHeight = drawingBufferSizeScratch.y;
    }
    activeComposer.render(0);
  } else {
    ctx.gl.render(ctx.scene, ctx.camera);
  }
}

/**
 * 导出时精确步进渲染一帧：
 * 1. 暂停播放，避免播放循环与导出抢时间轴
 * 2. 用 `evaluateAt(state, time)` 求姿态并同步到相机 / 对象 / 环境
 * 3. 强制渲染（有后期链时走 composer，否则 gl.render）
 * 4. 等待两帧 requestAnimationFrame，确保 GPU 提交完成后再抓像素
 */
export async function renderFrameAt(time: number): Promise<void> {
  const ctx = renderContext;
  if (!ctx) {
    throw new Error('渲染画布尚未就绪，无法执行逐帧渲染');
  }

  const before = useSceneStore.getState();
  if (before.timeline.playing) before.setPlaying(false);

  // 先把视频贴图精确 seek 到本帧时刻并等解码完成，否则整段导出里视频会冻在起始帧
  await seekVideosForExport(time);

  const state = useSceneStore.getState();
  const pose = evaluateAt(state, time);
  setPoseOverride(time, pose);
  applyPoseToAll(pose, time);

  renderCurrentContext();
  await nextAnimationFrame();

  // 第一帧 rAF 期间 R3F 自身循环可能又跑了一次，重新套用姿态并再渲染一次，保证画面严格对应 time
  applyPoseToAll(pose, time);
  renderCurrentContext();
  await nextAnimationFrame();
}
