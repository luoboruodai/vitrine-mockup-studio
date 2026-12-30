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

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useStore, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { evaluateAt } from '@/anim';
import { computeExportSize, MAX_EXPORT_EDGE } from '@/export/sizing';
import { DEFAULT_CAMERA, useSceneStore, type SceneStoreState } from '@/store/sceneStore';
import type { QualityPresetId } from '@/types/scene';
import {
  applyPoseToAll,
  clearFrameOverride,
  getPoseOverride,
  registerCanvasGetter,
  registerRenderContext,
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
  const exposure = useSceneStore((s) => s.post.exposure);

  useLayoutEffect(() => {
    gl.outputColorSpace = THREE.SRGBColorSpace;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
  }, [gl]);

  useLayoutEffect(() => {
    gl.toneMappingExposure = Number.isFinite(exposure) ? exposure : 1;
  }, [gl, exposure]);

  useEffect(() => {
    registerCanvasGetter(() => gl.domElement);
    const unregisterCtx = registerRenderContext({ gl, scene, camera });
    return () => {
      unregisterCtx();
      registerCanvasGetter(() => null);
    };
  }, [gl, scene, camera]);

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
    return useSceneStore.subscribe((state, prev) => {
      if (!getPoseOverride()) return;
      const exportEnded = prev.exporting && !state.exporting;
      const playbackStarted = !state.exporting && !prev.timeline.playing && state.timeline.playing;
      const scrubbedOutsideExport = !state.exporting && state.playhead !== prev.playhead;
      if (exportEnded || playbackStarted || scrubbedOutsideExport) {
        clearFrameOverride();
      }
    });
  }, []);

  useFrame((_, rawDelta) => {
    const st = useSceneStore.getState();
    const playingNow = st.timeline.playing && !st.exporting;

    // 导出刚结束（S10 只负责 setExporting(false)），自动释放逐帧覆盖，避免视口停在最后一帧
    const justFinishedExport = wasExportingRef.current && !st.exporting;
    wasExportingRef.current = st.exporting;
    if (justFinishedExport && getPoseOverride()) {
      clearFrameOverride();
      lastAppliedPlayheadRef.current = st.playhead;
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
      lastAppliedPlayheadRef.current = st.playhead;
      lastPausedSlicesRef.current = pausedSlices;
      return;
    }
    if (override && playingNow) {
      clearFrameOverride();
    }

    if (playingNow) {
      const duration = Math.max(st.timeline.duration, 0.001);
      const delta = Math.min(rawDelta, 0.1);
      let next = st.playhead + delta;
      if (next >= duration) {
        if (st.timeline.loop) {
          next = next % duration;
        } else {
          next = duration;
          st.setPlaying(false);
        }
      }
      st.setPlayhead(next);
      const pose = evaluateAt(useSceneStore.getState(), next);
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
    if (prev === null || slicesChanged || Math.abs(st.playhead - prev) > 1e-6) {
      const pose = evaluateAt(st, st.playhead);
      applyPoseToAll(pose, st.playhead);
    }
    lastAppliedPlayheadRef.current = st.playhead;
    lastPausedSlicesRef.current = pausedSlices;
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

export function SceneCanvas() {
  const quality = useSceneStore((s) => s.quality);
  const selectObject = useSceneStore((s) => s.selectObject);
  const dpr = useMemo(() => dprForQuality(quality), [quality]);

  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const detachPointerDownRef = useRef<(() => void) | null>(null);

  const handleCreated = useCallback((state: { gl: THREE.WebGLRenderer }) => {
    const { gl } = state;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = useSceneStore.getState().post.exposure;
    gl.outputColorSpace = THREE.SRGBColorSpace;
    registerCanvasGetter(() => gl.domElement);

    // 记录 pointerdown 坐标，用于区分「点击空白处」与「拖拽旋转视角」
    const el = gl.domElement;
    const onDown = (e: PointerEvent) => {
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    };
    el.addEventListener('pointerdown', onDown);
    detachPointerDownRef.current?.();
    detachPointerDownRef.current = () => el.removeEventListener('pointerdown', onDown);
  }, []);

  useEffect(() => () => detachPointerDownRef.current?.(), []);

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
    <Canvas
      gl={{
        antialias: true,
        preserveDrawingBuffer: true,
        alpha: true,
        powerPreference: 'high-performance',
      }}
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
      <RendererSync />
      <ExportDprSync />
      <AnimationDriver />
      <StageRig />
      <CameraRig />
      <SceneObjects />
      <PostFX />
    </Canvas>
  );
}
