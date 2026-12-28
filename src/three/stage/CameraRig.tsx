/**
 * 相机控制（S07 独占）
 *
 * - 全画幅焦距 → 垂直 FOV：fov = 2 * atan(12 / focalLength) * 180 / PI
 *   当视口宽高比窄于 16:9 时按长边适配（锁定水平视场角反推垂直 FOV），避免竖屏左右裁切
 * - 双向同步：
 *   - 用户拖拽结束（onEnd）把 position / target（开启景深时含 focusDistance）写回 store.patchCamera
 *   - store 外部变化（切换机位预设等）以阻尼平滑过渡到新值
 *   - 播放 / 逐帧导出时由姿态总线直接驱动，瞬时到位、无平滑延迟
 * - autoRotateSpeed（度/秒）按 delta 时间推进，帧率无关
 */

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useSceneStore } from '@/store/sceneStore';
import type { Vec3 } from '@/types/scene';
import { getPoseOverride, registerPoseApplier } from './canvasBridge';
import { STAGE_LAYER_BACKDROP, STAGE_LAYER_UI } from './StageRig';

/** 竖屏长边适配的参考宽高比 */
const REFERENCE_ASPECT = 16 / 9;
/** 平滑同步收敛阈值（cm） */
const SYNC_EPSILON = 0.02;
/** 拖拽写回阈值（cm） */
const WRITE_EPSILON = 0.01;

/**
 * 焦距（mm，全画幅 24mm 高）→ 垂直视场角（度）。
 * 视口窄于 16:9 时锁定长边（水平）视场角，防止竖屏把主体裁出画外。
 */
export function focalLengthToFov(focalLength: number, aspect: number): number {
  const f = Math.max(1, Number.isFinite(focalLength) ? focalLength : 50);
  const baseVerticalFov = 2 * Math.atan(12 / f) * (180 / Math.PI);
  if (!Number.isFinite(aspect) || aspect <= 0 || aspect >= REFERENCE_ASPECT) {
    return baseVerticalFov;
  }
  const halfV = THREE.MathUtils.degToRad(baseVerticalFov) / 2;
  const halfH = Math.atan(Math.tan(halfV) * REFERENCE_ASPECT);
  const adapted = 2 * Math.atan(Math.tan(halfH) / aspect) * (180 / Math.PI);
  return Math.min(adapted, 120);
}

function vec3Equal(a: Vec3, b: Vec3): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function vec3Close(a: THREE.Vector3, b: THREE.Vector3, eps: number): boolean {
  return a.distanceToSquared(b) <= eps * eps;
}

export function CameraRig() {
  const cameraState = useSceneStore((s) => s.camera);
  const exporting = useSceneStore((s) => s.exporting);
  const patchCamera = useSceneStore((s) => s.patchCamera);

  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const interactingRef = useRef(false);
  const lastStorePosRef = useRef<Vec3>(cameraState.position);
  const lastStoreTargetRef = useRef<Vec3>(cameraState.target);
  const syncGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  const aspect = size.width / Math.max(size.height, 1);
  const aspectRef = useRef(aspect);
  aspectRef.current = aspect;

  const rotOffsetRef = useRef(new THREE.Vector3());
  const yAxisRef = useRef(new THREE.Vector3(0, 1, 0));

  // 主相机额外渲染 UI 指示环层与背景球层（接触阴影与地面反射相机只渲染 layer 0）
  useEffect(() => {
    camera.layers.enable(STAGE_LAYER_UI);
    camera.layers.enable(STAGE_LAYER_BACKDROP);
  }, [camera]);

  // 焦距 / 视口变化 → 更新 FOV
  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const nextFov = focalLengthToFov(cameraState.focalLength, aspect);
    if (Math.abs(camera.fov - nextFov) > 1e-4) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }, [camera, cameraState.focalLength, aspect]);

  // 首次挂载：把 OrbitControls 目标对齐到 store.camera.target
  useLayoutEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const st = useSceneStore.getState().camera;
    camera.position.set(st.position[0], st.position[1], st.position[2]);
    controls.target.set(st.target[0], st.target[1], st.target[2]);
    controls.update();
    // 仅在挂载时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // store 外部修改机位 → 启动平滑过渡
  useEffect(() => {
    const posChanged = !vec3Equal(lastStorePosRef.current, cameraState.position);
    const targetChanged = !vec3Equal(lastStoreTargetRef.current, cameraState.target);
    lastStorePosRef.current = cameraState.position;
    lastStoreTargetRef.current = cameraState.target;
    if (!posChanged && !targetChanged) return;
    if (interactingRef.current) return;
    if (useSceneStore.getState().timeline.playing || getPoseOverride()) return;
    syncGoalRef.current = {
      pos: new THREE.Vector3(...cameraState.position),
      target: new THREE.Vector3(...cameraState.target),
    };
  }, [cameraState.position, cameraState.target]);

  // 播放 / 逐帧导出：姿态总线直接驱动相机；未动画字段回退到 store 实时值，
  // 保证导出结束（clearFrameOverride）后机位完整还原
  useEffect(() => {
    return registerPoseApplier((pose) => {
      const base = useSceneStore.getState().camera;
      const c = pose.camera;
      const pos = c.position ?? base.position;
      const tgt = c.target ?? base.target;
      const focal = c.focalLength ?? base.focalLength;

      const controls = controlsRef.current;
      syncGoalRef.current = null;

      camera.position.set(pos[0], pos[1], pos[2]);
      if (controls) {
        controls.target.set(tgt[0], tgt[1], tgt[2]);
      } else {
        camera.lookAt(tgt[0], tgt[1], tgt[2]);
      }
      if (camera instanceof THREE.PerspectiveCamera) {
        const nextFov = focalLengthToFov(focal, aspectRef.current);
        if (Math.abs(camera.fov - nextFov) > 1e-4) {
          camera.fov = nextFov;
          camera.updateProjectionMatrix();
        }
      }
      controls?.update();
    });
  }, [camera]);

  useFrame((_, rawDelta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const st = useSceneStore.getState();
    if (st.exporting || st.timeline.playing || getPoseOverride()) return;

    const delta = Math.min(rawDelta, 0.1);

    // 1) 平滑过渡到 store 指定机位
    const goal = syncGoalRef.current;
    if (goal) {
      const lambda = 9;
      camera.position.set(
        THREE.MathUtils.damp(camera.position.x, goal.pos.x, lambda, delta),
        THREE.MathUtils.damp(camera.position.y, goal.pos.y, lambda, delta),
        THREE.MathUtils.damp(camera.position.z, goal.pos.z, lambda, delta),
      );
      controls.target.set(
        THREE.MathUtils.damp(controls.target.x, goal.target.x, lambda, delta),
        THREE.MathUtils.damp(controls.target.y, goal.target.y, lambda, delta),
        THREE.MathUtils.damp(controls.target.z, goal.target.z, lambda, delta),
      );
      if (
        vec3Close(camera.position, goal.pos, SYNC_EPSILON) &&
        vec3Close(controls.target, goal.target, SYNC_EPSILON)
      ) {
        camera.position.copy(goal.pos);
        controls.target.copy(goal.target);
        syncGoalRef.current = null;
      }
      controls.update();
      return;
    }

    // 2) 自动环绕（度/秒，帧率无关）
    const speed = st.camera.autoRotateSpeed;
    if (speed !== 0 && !interactingRef.current) {
      const offset = rotOffsetRef.current.copy(camera.position).sub(controls.target);
      offset.applyAxisAngle(yAxisRef.current, THREE.MathUtils.degToRad(speed) * delta);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    }
  });

  const handleStart = () => {
    interactingRef.current = true;
    syncGoalRef.current = null;
  };

  const handleEnd = () => {
    interactingRef.current = false;
    const controls = controlsRef.current;
    if (!controls) return;
    const st = useSceneStore.getState();
    if (st.exporting || st.timeline.playing || getPoseOverride()) return;

    const pos: Vec3 = [camera.position.x, camera.position.y, camera.position.z];
    const tgt: Vec3 = [controls.target.x, controls.target.y, controls.target.z];
    const moved =
      !vec3Close(camera.position, new THREE.Vector3(...st.camera.position), WRITE_EPSILON) ||
      !vec3Close(controls.target, new THREE.Vector3(...st.camera.target), WRITE_EPSILON);
    if (!moved) return;

    // 先更新本地记录，避免接下来的 store 变更被误判为「外部切换机位」而触发回弹
    lastStorePosRef.current = pos;
    lastStoreTargetRef.current = tgt;

    if (st.camera.dofEnabled) {
      const focusDistance = Number(camera.position.distanceTo(controls.target).toFixed(2));
      patchCamera({ position: pos, target: tgt, focusDistance });
    } else {
      patchCamera({ position: pos, target: tgt });
    }
  };

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!exporting}
      enableDamping
      dampingFactor={0.08}
      minDistance={15}
      maxDistance={400}
      enablePan
      onStart={handleStart}
      onEnd={handleEnd}
    />
  );
}
