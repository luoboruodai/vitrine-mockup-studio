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
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { evaluateAt } from '@/anim';
import { DEFAULT_CAMERA, useSceneStore } from '@/store/sceneStore';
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
  const wasExportingRef = useRef(false);

  useFrame((_, rawDelta) => {
    const st = useSceneStore.getState();

    // 导出刚结束（S10 只负责 setExporting(false)），自动释放逐帧覆盖，避免视口停在最后一帧
    const justFinishedExport = wasExportingRef.current && !st.exporting;
    wasExportingRef.current = st.exporting;
    if (justFinishedExport && getPoseOverride()) {
      clearFrameOverride();
    }

    // 逐帧导出 / 步进模式：保持覆盖姿态，不推进播放头；用户点击播放则立即交还控制权
    const override = getPoseOverride();
    if (override && !st.timeline.playing) {
      applyPoseToAll(override.pose, override.time);
      return;
    }
    if (override && st.timeline.playing) {
      clearFrameOverride();
    }

    if (st.timeline.playing) {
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
      return;
    }

    // 暂停状态：若用户拖动了 playhead，实时预览该时刻姿态
    const prev = lastAppliedPlayheadRef.current;
    if (prev !== null && Math.abs(st.playhead - prev) > 1e-6) {
      const pose = evaluateAt(st, st.playhead);
      applyPoseToAll(pose, st.playhead);
    }
    lastAppliedPlayheadRef.current = st.playhead;
  });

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
      <AnimationDriver />
      <StageRig />
      <CameraRig />
      <SceneObjects />
      <PostFX />
    </Canvas>
  );
}
