/**
 * 场景对象渲染（第 4 席 · 构图与选中提示）
 *
 * - 遍历 `store.objects`（跳过 `!visible`），经 `getModel` / `resolveParams` 渲染各席位模型
 * - 每个对象拆成独立 `<SceneObjectItem>`（以 `${id}:${modelId}` 为 key），
 *   保证 `def.slots` 在组件生命周期内恒定，从而安全地逐槽位调用 `useSlotTexture`
 * - transform 全部命令式写入（度→弧度），不挂 JSX props，避免 React 重渲染覆盖动画姿态；
 *   播放 / 导出时由姿态总线的 `objectTransforms` 覆盖
 * - 选中态：点击选中（stopPropagation）。去掉原先大号酸柠色发光呼吸圆环（易抢视觉、近景成大弧线、干扰取景判断），
 *   改为克制的细线地面四角括线（随背景明度自适应：深底低透骨白、浅底柔和暖灰，无发光、无呼吸缩放），
 *   位于独立层 STAGE_LAYER_CUE（不进接触阴影与地面反射）、禁用射线拾取，导出时一律隐藏。
 */

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useCursor } from '@react-three/drei';
import * as THREE from 'three';
import type { EvaluatedPose } from '@/anim';
import { defaultPlacement, useSceneStore } from '@/store/sceneStore';
import { ModelErrorBoundary } from '@/three/ModelErrorBoundary';
import { getModel, resolveParams } from '@/three/registry';
import { useSlotTexture } from '@/three/media';
import type {
  BackdropState,
  EnvironmentState,
  FloorMode,
  MediaAsset,
  MediaPlacement,
  ModelDefinition,
  ResolvedSlot,
  SceneObject,
  Transform,
} from '@/types/scene';
import {
  evaluatePoseSafely,
  getPoseOverride,
  registerPoseApplier,
  requestStageRedraw,
} from './canvasBridge';
import { HDRI_CYC } from './hdriPresets';
import { STAGE_LAYER_CUE } from './StageRig';

/** 选中角标配色：深底用骨白低透明、浅底用柔和深暖灰，避免深底刺眼白线与浅底抢戏 */
const SELECTION_CUE_DARK_BG_COLOR = '#e8e1d3';
const SELECTION_CUE_LIGHT_BG_COLOR = '#6f685e';

/** 线性亮度转 sRGB 感知明度（0..1），与 THREE.Color 内部线性分量口径一致 */
function perceptualLightness(hex: string): number {
  try {
    const c = new THREE.Color(hex);
    const linear = THREE.MathUtils.clamp(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, 0, 1);
    return linear <= 0.0031308
      ? 12.92 * linear
      : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055;
  } catch {
    return 0.5;
  }
}

/** 估算角标所在地面附近可见背景的明度（环境作背景 / 背景球 / 透明底 / 实体地台） */
function estimateGroundBackgroundLightness(
  backdrop: BackdropState,
  environment: EnvironmentState,
  floorMode: FloorMode,
  floorColor: string,
): number {
  let base = 0.4;
  if (backdrop.mode === 'transparent') {
    base = 0.05;
  } else if (environment.showAsBackground) {
    const cyc = HDRI_CYC[environment.preset] ?? HDRI_CYC['studio-soft'];
    base =
      perceptualLightness(cyc.horizon) * 0.55 +
      perceptualLightness(cyc.nadir) * 0.45 +
      Math.min(0.2, Math.max(0, cyc.glowStrength ?? 0) * 0.14);
  } else if (backdrop.mode === 'gradient' && backdrop.gradientStops.length > 0) {
    const sum = backdrop.gradientStops.reduce(
      (acc, stop) => acc + perceptualLightness(stop.color),
      0,
    );
    base = sum / backdrop.gradientStops.length;
  } else if (backdrop.mode === 'color') {
    base = perceptualLightness(backdrop.color);
  }

  // 陶土圆台 / 镜面地面会铺在角标正下方，按其占比混入地面色明度
  const floorWeight =
    floorMode === 'clay' ? 0.6 : floorMode === 'reflective' && backdrop.mode !== 'transparent' ? 0.4 : 0;
  if (floorWeight > 0) {
    base = base * (1 - floorWeight) + perceptualLightness(floorColor) * floorWeight;
  }
  return THREE.MathUtils.clamp(base, 0, 1);
}

function computeSelectionCueAppearance(
  backdrop: BackdropState,
  environment: EnvironmentState,
  floorMode: FloorMode,
  floorColor: string,
): { color: string; opacity: number } {
  const lightness = estimateGroundBackgroundLightness(
    backdrop,
    environment,
    floorMode,
    floorColor,
  );
  // 0.32 以下视为深底（1），0.62 以上视为浅底（0），中间平滑过渡不跳变
  const raw = THREE.MathUtils.clamp((0.62 - lightness) / 0.3, 0, 1);
  const darkMix = raw * raw * (3 - 2 * raw);
  const hex = new THREE.Color(SELECTION_CUE_LIGHT_BG_COLOR)
    .lerp(new THREE.Color(SELECTION_CUE_DARK_BG_COLOR), darkMix)
    .getHexString();
  return {
    color: `#${hex}`,
    opacity: THREE.MathUtils.lerp(0.33, 0.28, darkMix),
  };
}

/** 面向用户的样机名：自定义重命名时附带对象名便于区分多个同样机实例 */
function modelDisplayLabel(object: Pick<SceneObject, 'name'>, def: ModelDefinition): string {
  return object.name && object.name !== def.nameZh
    ? `${def.nameZh}（${object.name}）`
    : def.nameZh;
}

/** 稳定字符串复位令牌：仅样机 / 参数 / 贴图摆放真实变化时改变，触发错误边界自动重试 */
function modelResetKey(object: SceneObject): string {
  try {
    return `${object.modelId}|${JSON.stringify(object.params)}|${JSON.stringify(object.media)}`;
  } catch {
    return `${object.modelId}`;
  }
}

const MIN_SAFE_SCALE = 1e-4;

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function safeScale(value: unknown, fallback: number): number {
  const v = finiteOr(value, finiteOr(fallback, 1));
  if (Math.abs(v) >= MIN_SAFE_SCALE) return v;
  return v < 0 ? -MIN_SAFE_SCALE : MIN_SAFE_SCALE;
}

/**
 * 命令式写入 transform（度→弧度）。
 * 非有限分量（NaN / Infinity）逐分量回退到 `fallback`（通常为 store transform），
 * 零/近零缩放钳制到 1e-4：避免 NaN 矩阵传染场景图、包围盒与接触阴影离屏渲染，或不可逆矩阵导致绘制异常。
 */
function applyTransform(
  group: THREE.Group,
  t: Transform | undefined,
  fallback?: Transform,
): void {
  try {
    group.position.set(
      finiteOr(t?.position?.[0], finiteOr(fallback?.position?.[0], 0)),
      finiteOr(t?.position?.[1], finiteOr(fallback?.position?.[1], 0)),
      finiteOr(t?.position?.[2], finiteOr(fallback?.position?.[2], 0)),
    );
    group.rotation.set(
      THREE.MathUtils.degToRad(finiteOr(t?.rotation?.[0], finiteOr(fallback?.rotation?.[0], 0))),
      THREE.MathUtils.degToRad(finiteOr(t?.rotation?.[1], finiteOr(fallback?.rotation?.[1], 0))),
      THREE.MathUtils.degToRad(finiteOr(t?.rotation?.[2], finiteOr(fallback?.rotation?.[2], 0))),
    );
    group.scale.set(
      safeScale(t?.scale?.[0], finiteOr(fallback?.scale?.[0], 1)),
      safeScale(t?.scale?.[1], finiteOr(fallback?.scale?.[1], 1)),
      safeScale(t?.scale?.[2], finiteOr(fallback?.scale?.[2], 1)),
    );
  } catch (error) {
    console.error('[SceneObjects] 写入对象 transform 异常（已跳过本次写入）：', error);
  }
}

interface SelectionCueProps {
  targetRef: React.RefObject<THREE.Group | null>;
  halfX: number;
  halfZ: number;
  floorY: number;
}

/** 细线四角括线：仅画四个 L 角标，不连成环、无填充光晕、无呼吸动画 */
function SelectionCue({ targetRef, halfX, halfZ, floorY }: SelectionCueProps) {
  const groupRef = useRef<THREE.Group>(null);
  const backdrop = useSceneStore((s) => s.backdrop);
  const environment = useSceneStore((s) => s.environment);
  const floorMode = useSceneStore((s) => s.stage.floor);
  const floorColor = useSceneStore((s) => s.stage.floorColor);
  const cueAppearance = useMemo(
    () => computeSelectionCueAppearance(backdrop, environment, floorMode, floorColor),
    [backdrop, environment, floorMode, floorColor],
  );

  useFrame(() => {
    try {
      const g = groupRef.current;
      const target = targetRef.current;
      if (!g || !target) return;
      if (!Number.isFinite(target.position.x) || !Number.isFinite(target.position.z)) return;
      const baseFloor = Number.isFinite(floorY) ? floorY : 0;
      const baseTargetY = Number.isFinite(target.position.y) ? target.position.y : baseFloor;
      const y = Math.max(baseFloor, baseTargetY) + 0.08;
      g.position.set(target.position.x, y, target.position.z);
    } catch {
      // 选中提示线异常不影响模型与主渲染
    }
  });

  const positions = useMemo(() => {
    const safeHalfX = Number.isFinite(halfX) && halfX > 0 ? halfX : 8;
    const safeHalfZ = Number.isFinite(halfZ) && halfZ > 0 ? halfZ : 8;
    const hx = Math.max(1.5, safeHalfX);
    const hz = Math.max(1.5, safeHalfZ);
    const arm = THREE.MathUtils.clamp(Math.min(hx, hz) * 0.3, 1.0, 12);
    const pts: number[] = [];
    const corners: ReadonlyArray<readonly [number, number]> = [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ];
    for (const [cx, cz] of corners) {
      const sx = cx < 0 ? 1 : -1;
      const sz = cz < 0 ? 1 : -1;
      // 每角两段短线（沿 X 与沿 Z）
      pts.push(cx, 0, cz, cx + sx * arm, 0, cz);
      pts.push(cx, 0, cz, cx, 0, cz + sz * arm);
    }
    return new Float32Array(pts);
  }, [halfX, halfZ]);

  // 固定同一个 BufferAttribute 原地更新，避免切换样机时 args 变化触发 R3F 重建/分离/释放 position 属性
  const positionAttribute = useMemo(
    () => new THREE.BufferAttribute(new Float32Array(positions), 3),
    // 仅在挂载时创建一次，后续由 layoutEffect 原地写入
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useLayoutEffect(() => {
    try {
      positionAttribute.array.set(positions);
      positionAttribute.needsUpdate = true;
      groupRef.current?.traverse((o) => o.layers.set(STAGE_LAYER_CUE));
    } catch (error) {
      console.error('[SceneObjects] SelectionCue 属性更新异常：', error);
    }
  }, [positionAttribute, positions]);

  return (
    <group ref={groupRef} renderOrder={10}>
      <lineSegments raycast={() => null} frustumCulled={false}>
        <bufferGeometry>
          <primitive object={positionAttribute} attach="attributes-position" />
        </bufferGeometry>
        <lineBasicMaterial
          color={cueAppearance.color}
          transparent
          opacity={cueAppearance.opacity}
          depthWrite={false}
          toneMapped={false}
        />
      </lineSegments>
    </group>
  );
}

interface SceneObjectItemProps {
  object: SceneObject;
  def: ModelDefinition;
  assetMap: Map<string, MediaAsset>;
  selected: boolean;
  playing: boolean;
  exporting: boolean;
}

function SceneObjectItem({ object, def, assetMap, selected, playing, exporting }: SceneObjectItemProps) {
  const selectObject = useSceneStore((s) => s.selectObject);
  const floorY = useSceneStore((s) => s.stage.floorY);

  const groupRef = useRef<THREE.Group>(null);
  const transformRef = useRef<Transform>(object.transform);
  transformRef.current = object.transform;

  const [hovered, setHovered] = useState(false);
  useCursor(hovered && !exporting);

  const params = useMemo(
    () => resolveParams(def, object.params ?? {}),
    [def, object.params],
  );

  // 未绑定媒体的槽位使用稳定的默认 placement 引用，避免 useSlotTexture 依赖每帧变化
  const fallbackPlacements = useMemo(() => {
    const map: Record<string, MediaPlacement> = {};
    for (const spec of def.slots) map[spec.id] = defaultPlacement();
    return map;
  }, [def]);

  // def.slots 在同一 modelId 下恒定，且组件以 `${id}:${modelId}` 为 key，Hook 调用顺序稳定
  const slots: Record<string, ResolvedSlot> = {};
  for (const spec of def.slots) {
    const placement = object.media?.[spec.id] ?? fallbackPlacements[spec.id];
    const asset = placement.assetId ? assetMap.get(placement.assetId) ?? null : null;
    const slotAspect =
      Number.isFinite(spec.aspect) && spec.aspect > 0 ? spec.aspect : 1;
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const texture = useSlotTexture(asset, placement, slotAspect);
    slots[spec.id] = { spec, placement, asset, texture };
  }

  // 基础 transform 变化时命令式写入
  useLayoutEffect(() => {
    const g = groupRef.current;
    if (!g) return;
    applyTransform(g, object.transform);
    requestStageRedraw(2);
  }, [object.transform]);

  // 播放 / 导出姿态覆盖：使用 layoutEffect 确保在绘制前完成注册并立即对齐当前有效姿态
  useLayoutEffect(() => {
    const applyPose = (pose: EvaluatedPose) => {
      const g = groupRef.current;
      if (!g) return;
      const animated = pose?.objectTransforms?.[object.id];
      applyTransform(g, animated, transformRef.current);
    };
    const unregister = registerPoseApplier((pose) => {
      applyPose(pose);
    });

    // 挂载 / 换型当帧立即套用当前覆盖姿态或 playhead 姿态，不等待下一次 useFrame
    try {
      const st = useSceneStore.getState();
      const override = getPoseOverride();
      const pose = override ? override.pose : evaluatePoseSafely(st, st.playhead);
      applyPose(pose);
    } catch (error) {
      console.error(`[SceneObjects] 初始姿态同步失败 (${object.id})：`, error);
    }

    return unregister;
  }, [object.id]);

  // 依据对象真实占地 XZ 半宽半深放置细线角标（紧贴主体外沿，不再用可放大到 75cm 的大圆环）
  const [cueFootprint, setCueFootprint] = useState<[number, number]>([8, 8]);
  useLayoutEffect(() => {
    if (!selected || exporting) return;
    try {
      const g = groupRef.current;
      if (!g) return;
      g.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(g);
      if (box.isEmpty()) return;
      const size = box.getSize(new THREE.Vector3());
      if (!Number.isFinite(size.x) || !Number.isFinite(size.z) || size.x <= 0 || size.z <= 0) return;
      setCueFootprint([
        THREE.MathUtils.clamp(size.x * 0.5 + 1.0, 2.2, 160),
        THREE.MathUtils.clamp(size.z * 0.5 + 1.0, 2.2, 160),
      ]);
    } catch (error) {
      console.error(`[SceneObjects] 选中角标包围盒计算异常 (${object.id})：`, error);
    }
  }, [def, params, object.transform, selected, exporting, object.id]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (exporting) return;
    e.stopPropagation();
    try {
      selectObject(object.id);
    } catch (error) {
      console.error(`[SceneObjects] 选中对象异常 (${object.id})：`, error);
    }
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(true);
  };

  const handlePointerOut = () => {
    setHovered(false);
  };

  const Component = def.Component;

  return (
    <>
      <group
        ref={groupRef}
        name={`object:${object.id}`}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        <ModelErrorBoundary
          modelId={def.id}
          label={modelDisplayLabel(object, def)}
          errorKey={`${object.id}:model`}
          resetKey={modelResetKey(object)}
        >
          <Component
            object={object}
            params={params}
            slots={slots}
            playing={playing || exporting}
          />
        </ModelErrorBoundary>
      </group>
      {selected && !exporting && (
        <SelectionCue
          targetRef={groupRef}
          halfX={cueFootprint[0]}
          halfZ={cueFootprint[1]}
          floorY={floorY}
        />
      )}
    </>
  );
}

export function SceneObjects() {
  const objects = useSceneStore((s) => s.objects);
  const assets = useSceneStore((s) => s.assets);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const playing = useSceneStore((s) => s.timeline.playing);
  const exporting = useSceneStore((s) => s.exporting);

  const assetMap = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    for (const a of assets) map.set(a.id, a);
    return map;
  }, [assets]);

  return (
    <group name="scene-objects">
      {objects.map((obj) => {
        if (!obj.visible) return null;
        const def = getModel(obj.modelId);
        if (!def) return null;
        return (
          <ModelErrorBoundary
            key={`${obj.id}:${obj.modelId}`}
            modelId={obj.modelId}
            label={modelDisplayLabel(obj, def)}
            errorKey={`${obj.id}:shell`}
            resetKey={modelResetKey(obj)}
          >
            <SceneObjectItem
              object={obj}
              def={def}
              assetMap={assetMap}
              selected={selectedObjectId === obj.id}
              playing={playing}
              exporting={exporting}
            />
          </ModelErrorBoundary>
        );
      })}
    </group>
  );
}
