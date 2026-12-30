/**
 * 场景对象渲染（第 4 席 · 构图与选中提示）
 *
 * - 遍历 `store.objects`（跳过 `!visible`），经 `getModel` / `resolveParams` 渲染各席位模型
 * - 每个对象拆成独立 `<SceneObjectItem>`（以 `${id}:${modelId}` 为 key），
 *   保证 `def.slots` 在组件生命周期内恒定，从而安全地逐槽位调用 `useSlotTexture`
 * - transform 全部命令式写入（度→弧度），不挂 JSX props，避免 React 重渲染覆盖动画姿态；
 *   播放 / 导出时由姿态总线的 `objectTransforms` 覆盖
 * - 选中态：点击选中（stopPropagation）。去掉原先大号酸柠色发光呼吸圆环（易抢视觉、近景成大弧线、干扰取景判断），
 *   改为克制的 1px 细线地面四角括线（柔和中性灰，无发光、无呼吸缩放、紧贴真实占地外沿），
 *   位于 layer 1（不进接触阴影与地面反射）、禁用射线拾取，导出时一律隐藏（绝不进入导出画面）。
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useCursor } from '@react-three/drei';
import * as THREE from 'three';
import { defaultPlacement, useSceneStore } from '@/store/sceneStore';
import { getModel, resolveParams } from '@/three/registry';
import { useSlotTexture } from '@/three/media';
import type {
  MediaAsset,
  MediaPlacement,
  ModelDefinition,
  ResolvedSlot,
  SceneObject,
  Transform,
} from '@/types/scene';
import { registerPoseApplier } from './canvasBridge';
import { STAGE_LAYER_CUE } from './StageRig';

/** 克制的选中提示色：低饱和暖灰，在深浅棚拍背景下都不过曝、不抢主体 */
const SELECTION_CUE_COLOR = '#9a958c';

function applyTransform(group: THREE.Group, t: Transform): void {
  group.position.set(t.position[0], t.position[1], t.position[2]);
  group.rotation.set(
    THREE.MathUtils.degToRad(t.rotation[0]),
    THREE.MathUtils.degToRad(t.rotation[1]),
    THREE.MathUtils.degToRad(t.rotation[2]),
  );
  group.scale.set(t.scale[0], t.scale[1], t.scale[2]);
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

  useLayoutEffect(() => {
    groupRef.current?.traverse((o) => o.layers.set(STAGE_LAYER_CUE));
  }, []);

  useFrame(() => {
    const g = groupRef.current;
    const target = targetRef.current;
    if (!g || !target) return;
    const y = Math.max(floorY, target.position.y) + 0.08;
    g.position.set(target.position.x, y, target.position.z);
  });

  const positions = useMemo(() => {
    const hx = Math.max(1.5, halfX);
    const hz = Math.max(1.5, halfZ);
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

  return (
    <group ref={groupRef} renderOrder={10}>
      <lineSegments raycast={() => null}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial
          color={SELECTION_CUE_COLOR}
          transparent
          opacity={0.85}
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

  const params = useMemo(() => resolveParams(def, object.params), [def, object.params]);

  // 未绑定媒体的槽位使用稳定的默认 placement 引用，避免 useSlotTexture 依赖每帧变化
  const fallbackPlacements = useMemo(() => {
    const map: Record<string, MediaPlacement> = {};
    for (const spec of def.slots) map[spec.id] = defaultPlacement();
    return map;
  }, [def]);

  // def.slots 在同一 modelId 下恒定，且组件以 `${id}:${modelId}` 为 key，Hook 调用顺序稳定
  const slots: Record<string, ResolvedSlot> = {};
  for (const spec of def.slots) {
    const placement = object.media[spec.id] ?? fallbackPlacements[spec.id];
    const asset = placement.assetId ? assetMap.get(placement.assetId) ?? null : null;
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const texture = useSlotTexture(asset, placement, spec.aspect);
    slots[spec.id] = { spec, placement, asset, texture };
  }

  // 基础 transform 变化时命令式写入
  useLayoutEffect(() => {
    const g = groupRef.current;
    if (!g) return;
    applyTransform(g, object.transform);
  }, [object.transform]);

  // 播放 / 导出姿态覆盖
  useEffect(() => {
    return registerPoseApplier((pose) => {
      const g = groupRef.current;
      if (!g) return;
      const animated = pose.objectTransforms[object.id];
      applyTransform(g, animated ?? transformRef.current);
    });
  }, [object.id]);

  // 依据对象真实占地 XZ 半宽半深放置细线角标（紧贴主体外沿，不再用可放大到 75cm 的大圆环）
  const [cueFootprint, setCueFootprint] = useState<[number, number]>([8, 8]);
  useLayoutEffect(() => {
    if (!selected || exporting) return;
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
  }, [def, params, object.transform, selected, exporting]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (exporting) return;
    e.stopPropagation();
    selectObject(object.id);
  };

  const Component = def.Component;

  return (
    <>
      <group
        ref={groupRef}
        name={`object:${object.id}`}
        onClick={handleClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <Component object={object} params={params} slots={slots} playing={playing || exporting} />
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
          <SceneObjectItem
            key={`${obj.id}:${obj.modelId}`}
            object={obj}
            def={def}
            assetMap={assetMap}
            selected={selectedObjectId === obj.id}
            playing={playing}
            exporting={exporting}
          />
        );
      })}
    </group>
  );
}
