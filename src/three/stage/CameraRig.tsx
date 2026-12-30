/**
 * 相机控制（第 4 席 · 构图）
 *
 * - 全画幅焦距 → 垂直 FOV：与 framing.ts 共用唯一真值 focalLengthToFovDegrees，
 *   保证 preview / export / frameForModel 三者视场完全一致：
 *   默认 fov = 2 * atan(12 / focalLength)；aspect < 16:9 时锁定 16:9 水平视场反推垂直 FOV（上限 120°）
 * - 双向同步与控制权边界（避免 scene 控件写回 / 轨道拖拽 / 播放 / 手动调机位互相抢控制权）：
 *   - 只有用户在 OrbitControls 上真实拖拽（含松手后惯性滑行收敛）才把 position/target 写回 store.patchCamera，
 *     写回前同步本地 lastStoreRef，绝不把自己写回的值误判为外部指令触发回弹。
 *   - 外部改变 position/target（切换机位、聚焦、载入工程、撤销重做）时才启动平滑过渡；
 *     用户一旦按下鼠标（onStart）立即取消过渡交还手势；仅改焦距（scene 焦距滑杆）时停止位移过渡、只变焦距。
 *   - 播放 / 逐帧导出由姿态总线直接驱动（camera.lookAt 瞬时到位，不经过 OrbitControls.update 的阻尼与距离夹取），
 *     期间禁用 OrbitControls 输入并清空平滑目标，绝不抢姿态总线；不在此 Rig 内自动写回任何自动构图。
 *   - OrbitControls 距离限制放宽到 3–1600cm，与 CameraRig 计算的 4–1500cm 安全取景距离匹配，
 *     不会把小物件特写拉回 15cm 或把大型广告牌截到 600cm。
 */

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useSceneStore } from '@/store/sceneStore';
import type { Vec3 } from '@/types/scene';
import { getPoseOverride, registerPoseApplier } from './canvasBridge';
import { focalLengthToFovDegrees, FRAMING_LIMITS } from './framing';
import { STAGE_LAYER_BACKDROP, STAGE_LAYER_CUE, STAGE_LAYER_UI } from './StageRig';

/** 平滑同步收敛阈值（cm） */
const SYNC_EPSILON = 0.02;
/** 拖拽写回阈值（cm） */
const WRITE_EPSILON = 0.01;
/** 松手后惯性滑行的最大写回跟随窗口（ms），超时后再做一次终值校准 */
const SETTLE_WINDOW_MS = 900;

/**
 * 焦距（mm，全画幅 24mm 高）→ 垂直视场角（度）。
 * 与 framing.ts 的 halfTangentsForFocal 同一实现，预览与导出构图严格一致。
 */
export function focalLengthToFov(focalLength: number, aspect: number): number {
  return focalLengthToFovDegrees(focalLength, aspect);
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
  const playing = useSceneStore((s) => s.timeline.playing);
  const patchCamera = useSceneStore((s) => s.patchCamera);

  const camera = useThree((s) => s.camera);

  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const interactingRef = useRef(false);
  const settleUntilRef = useRef(0);
  const lastStorePosRef = useRef<Vec3>([...cameraState.position] as Vec3);
  const lastStoreTargetRef = useRef<Vec3>([...cameraState.target] as Vec3);
  const lastStoreFocalRef = useRef<number>(cameraState.focalLength);
  const lastWrittenPosRef = useRef<THREE.Vector3>(new THREE.Vector3(...cameraState.position));
  const syncGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  const aspect = useThree((s) => s.size.width / Math.max(s.size.height, 1));
  const aspectRef = useRef(aspect);
  aspectRef.current = aspect;

  const rotOffsetRef = useRef(new THREE.Vector3());
  const yAxisRef = useRef(new THREE.Vector3(0, 1, 0));

  // 主相机额外渲染 UI 指示层与背景球层（接触阴影与地面反射相机只渲染 layer 0）
  useEffect(() => {
    camera.layers.enable(STAGE_LAYER_UI);
    camera.layers.enable(STAGE_LAYER_BACKDROP);
    camera.layers.enable(STAGE_LAYER_CUE);
  }, [camera]);

  // 焦距 / 视口变化 → 更新 FOV（播放/导出姿态总线也会按同一函数写入，互不冲突）
  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const nextFov = focalLengthToFov(cameraState.focalLength, aspect);
    if (Math.abs(camera.fov - nextFov) > 1e-4) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }, [camera, cameraState.focalLength, aspect]);

  // 首次挂载：把相机与 OrbitControls 目标一次性对齐到 store.camera（启动/旧项目原机位零跳变）
  useLayoutEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const st = useSceneStore.getState().camera;
    camera.position.set(st.position[0], st.position[1], st.position[2]);
    controls.target.set(st.target[0], st.target[1], st.target[2]);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    controls.update();
    lastStorePosRef.current = [...st.position] as Vec3;
    lastStoreTargetRef.current = [...st.target] as Vec3;
    lastStoreFocalRef.current = st.focalLength;
    lastWrittenPosRef.current.set(st.position[0], st.position[1], st.position[2]);
    // 仅在挂载时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // store 外部修改机位 → 启动平滑过渡（手动拖拽、播放、导出期间不抢）
  useEffect(() => {
    const posChanged = !vec3Equal(lastStorePosRef.current, cameraState.position);
    const targetChanged = !vec3Equal(lastStoreTargetRef.current, cameraState.target);
    const focalChanged = cameraState.focalLength !== lastStoreFocalRef.current;
    lastStorePosRef.current = cameraState.position;
    lastStoreTargetRef.current = cameraState.target;
    lastStoreFocalRef.current = cameraState.focalLength;

    if (!posChanged && !targetChanged) {
      // 用户在 scene 面板只调焦距/光圈等：停掉未完成的机位平移，只让焦距生效
      if (focalChanged) syncGoalRef.current = null;
      return;
    }
    if (interactingRef.current) return;
    const st = useSceneStore.getState();
    if (st.exporting || st.timeline.playing || getPoseOverride()) return;

    syncGoalRef.current = {
      pos: new THREE.Vector3(...cameraState.position),
      target: new THREE.Vector3(...cameraState.target),
    };
  }, [cameraState.position, cameraState.target, cameraState.focalLength]);

  // 播放 / 逐帧导出：姿态总线直接驱动相机；不调用 controls.update()，
  // 避免残余惯性 sphericalDelta 或 min/maxDistance 改写姿态位置，保证导出画面与求值姿态严格一致。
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
      }
      camera.lookAt(tgt[0], tgt[1], tgt[2]);
      camera.updateMatrixWorld();

      if (camera instanceof THREE.PerspectiveCamera) {
        const nextFov = focalLengthToFov(focal, aspectRef.current);
        if (Math.abs(camera.fov - nextFov) > 1e-4) {
          camera.fov = nextFov;
          camera.updateProjectionMatrix();
        }
      }
    });
  }, [camera]);

  /** 把当前实际相机写回 store（先更新本地基线防止误判为外部机位变化） */
  const commitManualCamera = () => {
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

    lastStorePosRef.current = pos;
    lastStoreTargetRef.current = tgt;
    lastWrittenPosRef.current.copy(camera.position);

    const patch: Partial<Parameters<typeof patchCamera>[0]> = { position: pos, target: tgt };
    if (st.camera.dofEnabled) {
      patch.focusDistance = Number(camera.position.distanceTo(controls.target).toFixed(2));
    }
    patchCamera(patch);
  };

  useFrame((_, rawDelta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const st = useSceneStore.getState();
    if (st.exporting || st.timeline.playing || getPoseOverride()) {
      syncGoalRef.current = null;
      settleUntilRef.current = 0;
      return;
    }

    const delta = Math.min(rawDelta, 0.1);

    // 1) 平滑过渡到 store 指定机位（可被用户 onStart 随时打断；本帧最后写入，覆盖优先级 -1 的轨道惯性）
    const goal = syncGoalRef.current;
    if (goal && !interactingRef.current) {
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
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
      return;
    }

    // 2) 自动环绕（度/秒，帧率无关）
    const speed = st.camera.autoRotateSpeed;
    if (speed !== 0 && !interactingRef.current) {
      const offset = rotOffsetRef.current.copy(camera.position).sub(controls.target);
      offset.applyAxisAngle(yAxisRef.current, THREE.MathUtils.degToRad(speed) * delta);
      camera.position.copy(controls.target).add(offset);
      camera.lookAt(controls.target);
    }

    // 3) 松手后 OrbitControls 阻尼滑行跟随写回：保证 store 最终保存的是用户看到的真实落点
    if (!interactingRef.current && settleUntilRef.current > 0) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const moved = !vec3Close(camera.position, lastWrittenPosRef.current, 0.03);
      if (now >= settleUntilRef.current) {
        if (moved) commitManualCamera();
        settleUntilRef.current = 0;
      } else if (moved) {
        commitManualCamera();
      }
    }
  });

  const handleStart = () => {
    interactingRef.current = true;
    settleUntilRef.current = 0;
    syncGoalRef.current = null;
  };

  const handleEnd = () => {
    interactingRef.current = false;
    commitManualCamera();
    settleUntilRef.current =
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) + SETTLE_WINDOW_MS;
  };

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!exporting && !playing}
      enableDamping
      dampingFactor={0.08}
      minDistance={FRAMING_LIMITS.orbitDistance[0]}
      maxDistance={FRAMING_LIMITS.orbitDistance[1]}
      enablePan
      onStart={handleStart}
      onEnd={handleEnd}
    />
  );
}
