/**
 * 3D 视口画布（S07 独占）
 *
 * - `preserveDrawingBuffer: true`：导出截图 / 逐帧抓取的刚需
 * - `shadows="percentage"`（three 0.187 已移除 PCFSoftShadowMap）、`dpr` 按画质分级（draft=1 / hd=[1,1.5] / ultra=[1,2]）
 * - 色调映射 `ACESFilmicToneMapping`，`toneMappingExposure` 绑定 `store.post.exposure`，
 *   `outputColorSpace = SRGBColorSpace`（EffectComposer 挂载期间由 PostFX 链尾的
 *   ACES `ToneMapping` 效果接管色调映射，仍读取同一个 `gl.toneMappingExposure`）
 * - 挂载时注入 `registerCanvasGetter` 与渲染上下文
 * - 内置动画驱动器：播放时推进 `playhead`（按 `loop` 循环）并把 `evaluateAt` 姿态广播到各 Rig；
 *   暂停时若 `playhead` 被拖动（时间轴 scrub），同样实时求值预览该帧
 * - `onPointerMissed` 取消选中（过滤拖拽位移与右键，避免旋转视角时误取消）
 */

import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { Canvas, useFrame, useStore, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { computeExportSize, MAX_EXPORT_EDGE } from '@/export/sizing';
import { DEFAULT_CAMERA, useSceneStore, type SceneStoreState } from '@/store/sceneStore';
import {
  ModelErrorBoundary,
  ensureModelErrorExportGuard,
  getModelErrorSummary,
  hasModelErrorBlockingExport,
  isModelErrorExportBlockActive,
  retryAllModelErrors,
  subscribeModelErrors,
} from '@/three/ModelErrorBoundary';
import type { QualityPresetId } from '@/types/scene';
import {
  applyPoseToAll,
  clearFrameOverride,
  clearStageContextLostFlag,
  evaluatePoseSafely,
  getPoseOverride,
  getServerStageContextLostFlag,
  getServerStageRestoreEpoch,
  getStageContextLostFlag,
  getStageRestoreEpoch,
  isStageContextLost,
  markStageContextLost,
  markStageContextRestored,
  registerCanvasGetter,
  registerInvalidate,
  registerRenderContext,
  requestStageRedraw,
  requestStageRenderNow,
  subscribeStageContext,
} from './canvasBridge';
import { CameraRig, focalLengthToFov } from './CameraRig';
import { PostFX } from './PostFX';
import { SceneObjects } from './SceneObjects';
import { StageRig } from './StageRig';

/** 判定「点击」而非「拖拽」的位移阈值（CSS px） */
const CLICK_DRAG_TOLERANCE = 5;

function dprForQuality(quality: QualityPresetId): number | [number, number] {
  if (quality === 'draft') return 1;
  if (quality === 'hd') return [1, 1.5];
  return [1, 2];
}

/** 同步渲染器色彩 / 曝光设置，并维护桥接层的渲染上下文 */
function RendererSync() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const exposure = useSceneStore((s) => s.post.exposure);

  useLayoutEffect(() => {
    gl.outputColorSpace = THREE.SRGBColorSpace;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
  }, [gl]);

  useLayoutEffect(() => {
    gl.toneMappingExposure = Number.isFinite(exposure) ? exposure : 1;
  }, [gl, exposure]);

  useEffect(() => {
    const unregisterCanvas = registerCanvasGetter(() => (isModelErrorExportBlockActive() ? null : gl.domElement));
    const unregisterCtx = registerRenderContext({ gl, scene, camera });
    const unregisterInvalidate = registerInvalidate(invalidate);
    return () => {
      unregisterInvalidate();
      unregisterCtx();
      unregisterCanvas();
    };
  }, [gl, scene, camera, invalidate]);

  return null;
}

/**
 * 视口重绘同步器：
 * - 订阅场景对象（含 modelId 切换、参数/贴图/变换）、文字、舞台、环境、背景、后期、相机与画幅变化，
 *   主动调用 R3F `invalidate`：即使 frameloop 处于 demand 或刚经历异常补帧，切样机后必重绘；
 * - 视口尺寸变化（含从 0×0 恢复到正常尺寸）立即补帧；
 * - 若 frameloop 意外落入 `'never'`（R3F 的 invalidate 在 never 模式下会直接返回），自动拉回 `'always'`。
 */
function ViewportRedrawSync() {
  const invalidate = useThree((s) => s.invalidate);
  const sizeWidth = useThree((s) => s.size.width);
  const sizeHeight = useThree((s) => s.size.height);
  const frameloop = useThree((s) => s.frameloop);
  const setFrameloop = useThree((s) => s.setFrameloop);

  useEffect(() => {
    if (frameloop === 'never') setFrameloop('always');
  }, [frameloop, setFrameloop]);

  useEffect(() => {
    return useSceneStore.subscribe((state, prev) => {
      if (
        state.objects !== prev.objects ||
        state.textLayers !== prev.textLayers ||
        state.stage !== prev.stage ||
        state.environment !== prev.environment ||
        state.backdrop !== prev.backdrop ||
        state.post !== prev.post ||
        state.camera !== prev.camera ||
        state.aspect !== prev.aspect ||
        state.quality !== prev.quality ||
        state.exporting !== prev.exporting ||
        state.playhead !== prev.playhead
      ) {
        invalidate(2);
      }
    });
  }, [invalidate]);

  useEffect(() => {
    invalidate(3);
  }, [sizeWidth, sizeHeight, invalidate]);

  return null;
}

/** 时间轴播放与 scrub 驱动器（以 priority 0 运行，先于 EffectComposer 的渲染帧） */
function AnimationDriver() {
  const lastAppliedPlayheadRef = useRef<number | null>(null);
  const lastPausedSlicesRef = useRef<{
    timeline: SceneStoreState['timeline'];
    objects: SceneStoreState['objects'];
    textLayers: SceneStoreState['textLayers'];
  } | null>(null);
  const wasExportingRef = useRef(false);

  // 同步释放残留 poseOverride：导出结束、开始播放、或非导出态拖动时间轴时立即回到实时 playhead 姿态，
  // 不等下一帧 useFrame，避免视口短暂或持续停在旧导出帧（也覆盖未经过 setExporting 的 renderFrameAt 调用）。
  useEffect(() => {
    // 硬重建期间若导出已先一步中止（错过 exporting true→false 订阅），挂载时立即清掉残留覆盖姿态
    try {
      if (!useSceneStore.getState().exporting && getPoseOverride()) {
        clearFrameOverride();
      }
    } catch (error) {
      console.error('[SceneCanvas] 挂载时清理残留覆盖姿态异常：', error);
    }
    return useSceneStore.subscribe((state, prev) => {
      try {
        if (!getPoseOverride()) return;
        const exportEnded = prev.exporting && !state.exporting;
        const playbackStarted = !state.exporting && !prev.timeline.playing && state.timeline.playing;
        const scrubbedOutsideExport = !state.exporting && state.playhead !== prev.playhead;
        if (exportEnded || playbackStarted || scrubbedOutsideExport) {
          clearFrameOverride();
        }
      } catch (error) {
        console.error('[SceneCanvas] 释放导出/步进覆盖姿态异常：', error);
      }
    });
  }, []);

  useFrame((_, rawDelta) => {
    if (isStageContextLost()) return;
    try {
      const st = useSceneStore.getState();
      const safePlayhead = Number.isFinite(st.playhead) ? st.playhead : 0;
      const playingNow = st.timeline.playing && !st.exporting;

      // 导出刚结束（S10 只负责 setExporting(false)），自动释放逐帧覆盖，避免视口停在最后一帧
      const justFinishedExport = wasExportingRef.current && !st.exporting;
      wasExportingRef.current = st.exporting;
      if (justFinishedExport && getPoseOverride()) {
        clearFrameOverride();
        lastAppliedPlayheadRef.current = safePlayhead;
      }

      // 逐帧导出 / 步进模式：保持覆盖姿态，不推进播放头；非导出态用户点击播放则立即交还控制权
      const override = getPoseOverride();
      const pausedSlices = {
        timeline: st.timeline,
        objects: st.objects,
        textLayers: st.textLayers,
      };
      if (override && !playingNow) {
        applyPoseToAll(override.pose, override.time);
        lastAppliedPlayheadRef.current = safePlayhead;
        lastPausedSlicesRef.current = pausedSlices;
        return;
      }
      if (override && playingNow) {
        clearFrameOverride();
      }

      if (playingNow) {
        const duration =
          Number.isFinite(st.timeline.duration) && st.timeline.duration > 0
            ? Math.max(st.timeline.duration, 0.001)
            : 3;
        const delta = Number.isFinite(rawDelta) ? Math.min(Math.max(rawDelta, 0), 0.1) : 0;
        let next = safePlayhead + delta;
        if (next >= duration) {
          if (st.timeline.loop) {
            next = next % duration;
          } else {
            next = duration;
            st.setPlaying(false);
          }
        }
        st.setPlayhead(next);
        const pose = evaluatePoseSafely(useSceneStore.getState(), next);
        applyPoseToAll(pose, next);
        lastAppliedPlayheadRef.current = next;
        lastPausedSlicesRef.current = pausedSlices;
        return;
      }

      // 暂停状态：playhead 被拖动、首次挂载、或时间轴/对象/文字变更（切换场景、改轨道、换模型）时实时重估姿态
      const prev = lastAppliedPlayheadRef.current;
      const slices = lastPausedSlicesRef.current;
      const slicesChanged =
        !slices ||
        slices.timeline !== st.timeline ||
        slices.objects !== st.objects ||
        slices.textLayers !== st.textLayers;
      if (prev === null || slicesChanged || Math.abs(safePlayhead - prev) > 1e-6) {
        const pose = evaluatePoseSafely(st, safePlayhead);
        applyPoseToAll(pose, safePlayhead);
      }
      lastAppliedPlayheadRef.current = safePlayhead;
      lastPausedSlicesRef.current = pausedSlices;
    } catch (error) {
      // 关键：绝不让异常逃逸到 R3F loop（否则会中断后续 priority=1 的 EffectComposer 渲染导致画面定格），
      // 同时推进已应用游标，避免同一异常状态每帧无限重试。
      const cur = useSceneStore.getState();
      lastAppliedPlayheadRef.current = Number.isFinite(cur.playhead) ? cur.playhead : 0;
      lastPausedSlicesRef.current = {
        timeline: cur.timeline,
        objects: cur.objects,
        textLayers: cur.textLayers,
      };
      console.error('[SceneCanvas] AnimationDriver 帧驱动异常（已隔离并继续渲染）：', error);
    }
  });

  return null;
}

function resolvePreviewDpr(quality: QualityPresetId): number {
  const dpr = dprForQuality(quality);
  if (typeof dpr === 'number') return dpr;
  // 与 R3F calculateDpr 口径一致，避免恢复预览后与 <Canvas dpr> 相互纠正
  const target = typeof window !== 'undefined' ? (window.devicePixelRatio ?? 2) : 1;
  return Math.min(Math.max(dpr[0], target), dpr[1]);
}

/**
 * 导出分辨率与预览 DPR 同步器：
 * - 预览可能缩放在双栏中间，drawing buffer 小于导出目标 longEdge 时会被 drawImage 放大发虚。
 * - 导出期间（store.exporting 为 true）同步把 DPR 调到「真实导出目标 longEdge（上限 4096、且不超过硬件上限）/ 画布 CSS 长边」，
 *   setDpr 触发 R3F store 订阅同步执行 gl.setPixelRatio + gl.setSize，不等待额外 rAF，也不改变画布 CSS 布局比例。
 * - setExporting(false)（各导出 finally）同步恢复当前画质档预览 DPR；若导出中改画质/改容器尺寸或 <Canvas dpr> 重置，也会立即纠正回导出 DPR。
 */
function ExportDprSync() {
  const r3fStore = useStore();

  useLayoutEffect(() => {
    let applying = false;
    let maxEdgeCache: number | null = null;

    const syncDpr = (): void => {
      if (applying) return;
      applying = true;
      try {
        const r3f = r3fStore.getState();
        // 尺寸为 0 / 极小（容器折叠、侧栏动画过渡）或上下文丢失时不动 DPR：
        // 否则会把 gl.setSize(0, 0) 写进渲染器，或按 1px 兜底算出数千倍 DPR 撑爆显存
        if (r3f.size.width < 2 || r3f.size.height < 2) return;
        try {
          if (r3f.gl.getContext().isContextLost()) return;
        } catch {
          return;
        }
        const app = useSceneStore.getState();
        let desired = resolvePreviewDpr(app.quality);

        if (app.exporting) {
          const cssW = r3f.size.width > 0 ? r3f.size.width : 1;
          const cssH = r3f.size.height > 0 ? r3f.size.height : 1;
          const target = computeExportSize(app.exportSettings.longEdge, app.aspect, cssW, cssH);
          const targetLongPx = Math.max(target.width, target.height);
          if (maxEdgeCache === null) {
            const context = r3f.gl.getContext();
            const maxRenderbuffer =
              Number(context.getParameter(context.MAX_RENDERBUFFER_SIZE)) || MAX_EXPORT_EDGE;
            maxEdgeCache = Math.max(
              2,
              Math.min(
                MAX_EXPORT_EDGE,
                r3f.gl.capabilities.maxTextureSize || MAX_EXPORT_EDGE,
                maxRenderbuffer,
              ),
            );
          }
          const maxEdge = maxEdgeCache;
          const rawDpr = Math.min(
            targetLongPx / Math.max(cssW, cssH),
            maxEdge / cssW,
            maxEdge / cssH,
          );
          if (Number.isFinite(rawDpr) && rawDpr > 0) desired = rawDpr;
        }

        if (Number.isFinite(desired) && Math.abs(r3f.viewport.dpr - desired) > 1e-4) {
          r3f.setDpr(desired);
        }
      } finally {
        applying = false;
      }
    };

    const unsubScene = useSceneStore.subscribe((state, prev) => {
      if (
        state.exporting !== prev.exporting ||
        state.quality !== prev.quality ||
        state.aspect !== prev.aspect ||
        state.exportSettings.longEdge !== prev.exportSettings.longEdge
      ) {
        syncDpr();
      }
    });
    const unsubR3f = r3fStore.subscribe((state, prev) => {
      if (state.size !== prev.size || state.viewport.dpr !== prev.viewport.dpr) syncDpr();
    });
    syncDpr();

    return () => {
      unsubScene();
      unsubR3f();
    };
  }, [r3fStore]);

  return null;
}

const FRAME_ERROR_LOG_INTERVAL_MS = 2000;
let lastFrameCallbackErrorLogAt = 0;

/**
 * 帧循环守护：
 * R3F 的 loop() 对 useFrame 回调与 gl.render 没有 try/catch —— 任一订阅者抛错都会让 loop 在半途退出
 * （running 卡 true、useFrameInProgress 卡 true、internal.frames 不再递减、离屏 renderTarget / overrideMaterial /
 * 物体 visible 残留在脏状态），最终表现为「左右栏已切平板、画布仍停旧手机、所有调节失灵」或整片黑。
 * 在其余组件注册 useFrame 之前包装 internal.subscribe，逐回调隔离异常、复位渲染状态，并在 priority>0
 * （PostFX EffectComposer 等接管渲染的通道）失败当帧回退直渲，保证主循环永不卡死、画面绝不因单点异常黑屏。
 */
function FrameLoopGuard() {
  const r3fStore = useStore();

  useLayoutEffect(() => {
    const internal = r3fStore.getState().internal;
    const originalSubscribe = internal.subscribe;

    const guardedSubscribe: typeof internal.subscribe = (ref, priority, store) => {
      const originalRef = ref as { current?: unknown };
      const safeRef = {
        current: (...args: unknown[]) => {
          const fn = originalRef.current;
          if (typeof fn !== 'function') return undefined;
          try {
            return (fn as (...a: unknown[]) => unknown)(...args);
          } catch (error) {
            if (!isStageContextLost()) {
              const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
              if (now - lastFrameCallbackErrorLogAt >= FRAME_ERROR_LOG_INTERVAL_MS) {
                lastFrameCallbackErrorLogAt = now;
                console.error('[SceneCanvas] useFrame 回调异常（已隔离并恢复渲染状态，主循环继续运行）：', error);
              }
              try {
                const st = (
                  store as {
                    getState: () => { gl?: THREE.WebGLRenderer; scene?: THREE.Scene; camera?: THREE.Camera };
                  }
                ).getState();
                const stGl = st?.gl;
                const stScene = st?.scene;
                if (stGl) {
                  stGl.setRenderTarget(null);
                  if (stScene && stScene.overrideMaterial) stScene.overrideMaterial = null;
                  if (priority > 0 && stScene && st?.camera) {
                    stGl.render(stScene, st.camera);
                  }
                }
              } catch {
                // 回退直渲异常也只隔离，保证 R3F loop 其余订阅者与收尾逻辑照常执行
              }
              try {
                r3fStore.getState().invalidate(2);
              } catch {
                // ignore
              }
            }
            return undefined;
          }
        },
      };
      return originalSubscribe(safeRef as unknown as typeof ref, priority, store);
    };

    internal.subscribe = guardedSubscribe;
    return () => {
      if (internal.subscribe === guardedSubscribe) {
        internal.subscribe = originalSubscribe;
      }
    };
  }, [r3fStore]);

  return null;
}

/** 软恢复尝试间隔与硬重建兜底等待时长（ms） */
const CONTEXT_SOFT_RESTORE_DELAYS_MS = [2500, 5500] as const;
const CONTEXT_HARD_RESET_DELAY_MS = 9500;

/**
 * WebGL 上下文丢失/恢复桥（挂载在 <Canvas> 内，保持原 <canvas> 与 WebGLRenderer 实例，不随上下文恢复重挂画布）：
 * - webglcontextlost：preventDefault 允许浏览器恢复；置全局丢失标志并显示克制提示；定时尝试 WEBGL_lose_context.restoreContext；
 * - webglcontextrestored：Three 自身 initGLContext 已先于本监听器执行；补齐清屏/阴影参数、递增 restoreEpoch 触发
 *   Environment / PMREM / PostFX 重建重烘焙、连续补帧，并调用 retryAllModelErrors 让恢复期的降级边界真实重试后解锁导出；
 * - 若超时仍无法恢复（驱动/GPU 进程级丢失不再派发 restore），回调 onHardReset 走限频重建 <Canvas>，绝不永久黑屏或卡死。
 */
function StageContextBridge({ onHardReset }: { onHardReset: () => void }) {
  const gl = useThree((s) => s.gl);
  const onHardResetRef = useRef(onHardReset);
  onHardResetRef.current = onHardReset;

  useEffect(() => {
    const el = gl.domElement;
    let disposed = false;
    let timers: ReturnType<typeof setTimeout>[] = [];
    let rafs: number[] = [];

    const clearAllTimers = () => {
      for (const t of timers) clearTimeout(t);
      timers = [];
      if (typeof cancelAnimationFrame === 'function') {
        for (const r of rafs) cancelAnimationFrame(r);
      }
      rafs = [];
    };

    const trySoftRestore = () => {
      if (disposed) return;
      try {
        const context = gl.getContext();
        if (!context || !context.isContextLost()) return;
        const ext = context.getExtension('WEBGL_lose_context');
        ext?.restoreContext();
      } catch {
        // 部分浏览器只允许恢复模拟丢失：忽略异常，由超时硬重建兜底
      }
    };

    const onLost = (event: Event) => {
      event.preventDefault();
      if (disposed) return;
      clearAllTimers();
      markStageContextLost();

      for (const delay of CONTEXT_SOFT_RESTORE_DELAYS_MS) {
        timers.push(setTimeout(trySoftRestore, delay));
      }
      timers.push(
        setTimeout(() => {
          if (disposed) return;
          try {
            if (gl.getContext().isContextLost() || isStageContextLost(gl)) {
              onHardResetRef.current();
            }
          } catch {
            onHardResetRef.current();
          }
        }, CONTEXT_HARD_RESET_DELAY_MS),
      );
    };

    const scheduleRedrawBurst = () => {
      requestStageRedraw(12);
      let step = 0;
      const tick = () => {
        if (disposed || isStageContextLost(gl)) return;
        try {
          gl.shadowMap.needsUpdate = true;
          requestStageRenderNow();
        } catch {
          // renderCurrentContext 内部已隔离渲染异常
        }
        requestStageRedraw(8);
        step += 1;
        if (step < 4 && typeof requestAnimationFrame === 'function') {
          rafs.push(requestAnimationFrame(tick));
        }
      };
      if (typeof requestAnimationFrame === 'function') {
        rafs.push(requestAnimationFrame(tick));
      } else {
        tick();
      }
    };

    const onRestored = () => {
      if (disposed) return;
      clearAllTimers();
      try {
        gl.outputColorSpace = THREE.SRGBColorSpace;
        gl.setClearColor(0x000000, 0);
        gl.setClearAlpha(0);
        gl.shadowMap.autoUpdate = true;
        gl.shadowMap.needsUpdate = true;
      } catch {
        // ignore
      }
      markStageContextRestored();
      scheduleRedrawBurst();
      timers.push(
        setTimeout(() => {
          if (disposed || isStageContextLost(gl)) return;
          try {
            retryAllModelErrors();
          } catch (err) {
            console.error('[SceneCanvas] 上下文恢复后重试错误边界异常：', err);
          }
        }, 60),
      );
    };

    el.addEventListener('webglcontextlost', onLost, false);
    el.addEventListener('webglcontextrestored', onRestored, false);

    try {
      if (gl.getContext().isContextLost()) onLost(new Event('webglcontextlost'));
    } catch {
      // ignore
    }

    return () => {
      disposed = true;
      clearAllTimers();
      el.removeEventListener('webglcontextlost', onLost, false);
      el.removeEventListener('webglcontextrestored', onRestored, false);
      clearStageContextLostFlag();
    };
  }, [gl]);

  return null;
}

/**
 * DOM 侧画布错误边界：App 根部没有 ErrorBoundary，R3F CanvasImpl 一旦把内部 ErrorBoundary 异常抛到 DOM 树
 * 会让整个 React root 卸载（整个软件界面消失变黑）。这里把它截获在视口容器内并自动限频重建 <Canvas>。
 */
class SceneCanvasErrorBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown): { error: Error | null } {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[SceneCanvas] 画布渲染树异常（已拦截在视口内，不影响侧栏与顶栏，稍后自动恢复）：', error, info?.componentStack ?? '');
    try {
      this.props.onError();
    } catch (err) {
      console.error('[SceneCanvas] 触发画布自动恢复异常：', err);
    }
  }

  render(): ReactNode {
    if (this.state.error !== null) return null;
    return this.props.children;
  }
}

export function SceneCanvas() {
  const quality = useSceneStore((s) => s.quality);
  const selectObject = useSceneStore((s) => s.selectObject);
  const dpr = useMemo(() => dprForQuality(quality), [quality]);
  const contextLost = useSyncExternalStore(
    subscribeStageContext,
    getStageContextLostFlag,
    getServerStageContextLostFlag,
  );
  const restoreEpoch = useSyncExternalStore(
    subscribeStageContext,
    getStageRestoreEpoch,
    getServerStageRestoreEpoch,
  );
  const [canvasNonce, setCanvasNonce] = useState(0);
  const [recoveryBlocked, setRecoveryBlocked] = useState(false);
  const remountTimesRef = useRef<number[]>([]);
  const autoRemountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const detachPointerDownRef = useRef<(() => void) | null>(null);

  // 限频硬重建（60s 内最多 2 次）：仅用于上下文超时不可恢复或画布树未捕获异常，
  // 绝不挂在 quality / preset / model 上，常规切换不重挂 <Canvas>，不会引发整屏黑闪。
  const doRemount = useCallback(() => {
    if (autoRemountTimerRef.current !== null) {
      clearTimeout(autoRemountTimerRef.current);
      autoRemountTimerRef.current = null;
    }
    // 硬重建会替换 <canvas>；先释放逐帧覆盖姿态，避免重建间隙或导出中止后新画布继续套用旧导出帧
    clearFrameOverride();
    clearStageContextLostFlag();
    setRecoveryBlocked(false);
    setCanvasNonce((n) => n + 1);
  }, []);

  const scheduleAutoRemount = useCallback(
    (delayMs: number) => {
      const now = Date.now();
      remountTimesRef.current = remountTimesRef.current.filter((t) => now - t < 60_000);
      if (remountTimesRef.current.length >= 2) {
        setRecoveryBlocked(true);
        return;
      }
      remountTimesRef.current.push(now);
      if (autoRemountTimerRef.current !== null) clearTimeout(autoRemountTimerRef.current);
      autoRemountTimerRef.current = setTimeout(() => {
        autoRemountTimerRef.current = null;
        doRemount();
      }, delayMs);
    },
    [doRemount],
  );

  const handleContextHardReset = useCallback(() => {
    scheduleAutoRemount(0);
  }, [scheduleAutoRemount]);

  const handleCanvasTreeError = useCallback(() => {
    scheduleAutoRemount(1200);
  }, [scheduleAutoRemount]);

  const handleManualRetry = useCallback(() => {
    remountTimesRef.current = [];
    doRemount();
    setTimeout(() => {
      retryAllModelErrors();
      requestStageRedraw(10);
    }, 100);
  }, [doRemount]);

  useEffect(
    () => () => {
      if (autoRemountTimerRef.current !== null) clearTimeout(autoRemountTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    ensureModelErrorExportGuard();
    const syncExportButton = (): void => {
      if (typeof document === 'undefined') return;
      const btn = document.querySelector<HTMLButtonElement>('.af-topbar-export');
      if (!btn) return;
      const blocked = hasModelErrorBlockingExport();
      if (btn.disabled !== blocked) btn.disabled = blocked;
      if (blocked) {
        const title = `导出已锁定：${getModelErrorSummary()}，请先重试`;
        if (btn.title !== title) btn.title = title;
        if (btn.getAttribute('aria-disabled') !== 'true') btn.setAttribute('aria-disabled', 'true');
      } else {
        const title = useSceneStore.getState().exporting ? '查看导出进度' : '导出作品';
        if (btn.title !== title) btn.title = title;
        if (btn.hasAttribute('aria-disabled')) btn.removeAttribute('aria-disabled');
      }
    };

    syncExportButton();
    const unsubErrors = subscribeModelErrors(syncExportButton);
    const unsubStore = useSceneStore.subscribe((state, prev) => {
      if (state.exporting !== prev.exporting) syncExportButton();
    });
    // 顶栏在 HUD 隐藏/恢复时可能重建按钮节点；仅监听 childList，避免属性写入自触发循环
    const observer =
      typeof MutationObserver !== 'undefined' ? new MutationObserver(syncExportButton) : null;
    if (observer && typeof document !== 'undefined' && document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }

    return () => {
      unsubErrors();
      unsubStore();
      observer?.disconnect();
    };
  }, []);

  const detachGetterRef = useRef<(() => void) | null>(null);
  const handleCreated = useCallback((state: { gl: THREE.WebGLRenderer }) => {
    const { gl } = state;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = useSceneStore.getState().post.exposure;
    gl.outputColorSpace = THREE.SRGBColorSpace;
    detachGetterRef.current?.();
    detachGetterRef.current = registerCanvasGetter(() =>
      isModelErrorExportBlockActive() ? null : gl.domElement,
    );

    // 记录 pointerdown 坐标，用于区分「点击空白处」与「拖拽旋转视角」
    const el = gl.domElement;
    const onDown = (e: PointerEvent) => {
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    };
    el.addEventListener('pointerdown', onDown);
    detachPointerDownRef.current?.();
    detachPointerDownRef.current = () => el.removeEventListener('pointerdown', onDown);
  }, []);

  useEffect(
    () => () => {
      detachPointerDownRef.current?.();
      detachGetterRef.current?.();
    },
    [],
  );

  const handlePointerMissed = useCallback(
    (event: MouseEvent) => {
      if (event.button !== 0) return;
      if (useSceneStore.getState().exporting) return;
      const down = pointerDownPosRef.current;
      if (down) {
        const dx = event.clientX - down.x;
        const dy = event.clientY - down.y;
        if (dx * dx + dy * dy > CLICK_DRAG_TOLERANCE * CLICK_DRAG_TOLERANCE) return;
      }
      selectObject(null);
    },
    [selectObject],
  );

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      <SceneCanvasErrorBoundary key={canvasNonce} onError={handleCanvasTreeError}>
        <Suspense fallback={null}>
          <Canvas
            key={canvasNonce}
            gl={{
              antialias: true,
              preserveDrawingBuffer: true,
              alpha: true,
              powerPreference: 'high-performance',
            }}
            frameloop="always"
            shadows="percentage"
            dpr={dpr}
            camera={{
              position: DEFAULT_CAMERA.position,
              fov: focalLengthToFov(DEFAULT_CAMERA.focalLength, 16 / 9),
              near: 0.5,
              far: 2000,
            }}
            onCreated={handleCreated}
            onPointerMissed={handlePointerMissed}
            style={{ width: '100%', height: '100%', display: 'block' }}
          >
            <FrameLoopGuard />
            <StageContextBridge onHardReset={handleContextHardReset} />
            <RendererSync />
            <ViewportRedrawSync />
            <ExportDprSync />
            <AnimationDriver />
            {/* 内层 Suspense 兜底虚拟空间/后期子树的 suspend，绝不冒泡到 R3F 外层 Block 让整张 <Canvas> 永久挂起 */}
            <Suspense fallback={null}>
              <ModelErrorBoundary
                modelId="stage-rig"
                label="舞台环境"
                kindLabel="渲染模块"
                resetKey={restoreEpoch}
              >
                <StageRig />
              </ModelErrorBoundary>
              <ModelErrorBoundary modelId="camera-rig" label="相机构图" kindLabel="渲染模块">
                <CameraRig />
              </ModelErrorBoundary>
              <SceneObjects />
              <ModelErrorBoundary
                modelId="stage-post-fx"
                label="后期特效"
                kindLabel="渲染模块"
                resetKey={quality}
              >
                <PostFX key={restoreEpoch} />
              </ModelErrorBoundary>
            </Suspense>
          </Canvas>
        </Suspense>
      </SceneCanvasErrorBoundary>

      {(contextLost || recoveryBlocked) && (
        <div
          className="af-stage-recovery"
          role="status"
          aria-live="polite"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 16,
            transform: 'translateX(-50%)',
            zIndex: 4,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 12px',
            borderRadius: 999,
            background: 'rgba(12, 12, 14, 0.78)',
            border: '1px solid rgba(242, 239, 233, 0.16)',
            color: '#f2efe9',
            fontSize: 12,
            lineHeight: '18px',
            whiteSpace: 'nowrap',
            userSelect: 'none',
            pointerEvents: 'none',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: recoveryBlocked ? '#f2efe9' : '#d8ff4a',
              opacity: recoveryBlocked ? 0.7 : 1,
            }}
          />
          {recoveryBlocked ? (
            <>
              <span>画面尚未恢复</span>
              <button
                type="button"
                onClick={handleManualRetry}
                style={{
                  pointerEvents: 'auto',
                  cursor: 'pointer',
                  background: 'transparent',
                  border: '1px solid rgba(216, 255, 76, 0.5)',
                  color: '#d8ff4a',
                  borderRadius: 999,
                  padding: '1px 8px',
                  fontSize: 11,
                  lineHeight: '16px',
                }}
              >
                重试
              </button>
            </>
          ) : (
            <span>图形负载波动，正在恢复画面…</span>
          )}
        </div>
      )}
    </div>
  );
}
