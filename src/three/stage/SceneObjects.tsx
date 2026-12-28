/**
 * 场景对象渲染（S07 独占）
 *
 * - 遍历 `store.objects`（跳过 `!visible`），经 `getModel` / `resolveParams` 渲染各席位模型
 * - 每个对象拆成独立 `<SceneObjectItem>`（以 `${id}:${modelId}` 为 key），
 *   保证 `def.slots` 在组件生命周期内恒定，从而安全地逐槽位调用 `useSlotTexture`
 * - transform 全部命令式写入（度→弧度），不挂 JSX props，避免 React 重渲染覆盖动画姿态；
 *   播放 / 导出时由姿态总线的 `objectTransforms` 覆盖
 * - 选中态：点击选中（stopPropagation），脚下渲染一圈极细的酸柠色 `#d8ff4a` 地面指示环
 *   （呼吸微动画，位于 layer 1，不进入接触阴影与地面反射，导出时隐藏）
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
import { STAGE_LAYER_UI } from './StageRig';

const SELECTION_COLOR = '#d8ff4a';

function applyTransform(group: THREE.Group, t: Transform): void {
  group.position.set(t.position[0], t.position[1], t.position[2]);
  group.rotation.set(
    THREE.MathUtils.degToRad(t.rotation[0]),
    THREE.MathUtils.degToRad(t.rotation[1]),
    THREE.MathUtils.degToRad(t.rotation[2]),
  );
  group.scale.set(t.scale[0], t.scale[1], t.scale[2]);
}

interface SelectionRingProps {
  targetRef: React.RefObject<THREE.Group | null>;
  radius: number;
  floorY: number;
}

/** 极细酸柠色地面指示环 + 柔和外晕，跟随对象 XZ 位移并做呼吸微动画 */
function SelectionRing({ targetRef, radius, floorY }: SelectionRingProps) {
  const groupRef = useRef<THREE.Group>(null);
  const coreMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);

  useLayoutEffect(() => {
    groupRef.current?.traverse((o) => o.layers.set(STAGE_LAYER_UI));
  }, []);

  useFrame(({ clock }) => {
    const ring = groupRef.current;
    const target = targetRef.current;
    if (!ring || !target) return;

    ring.position.set(target.position.x, floorY + 0.06, target.position.z);

    const wave = Math.sin(clock.elapsedTime * 2.8);
    ring.scale.setScalar(1 + 0.018 * wave);
    if (coreMatRef.current) coreMatRef.current.opacity = 0.66 + 0.26 * wave;
    if (haloMatRef.current) haloMatRef.current.opacity = 0.16 + 0.08 * wave;
  });

  const inner = Math.max(radius, 2.5);
  const thickness = THREE.MathUtils.clamp(inner * 0.022, 0.18, 0.42);

  return (
    <group ref={groupRef} rotation={[-Math.PI / 2, 0, 0]} renderOrder={10}>
      <mesh raycast={() => null}>
        <ringGeometry args={[inner, inner + thickness, 96]} />
        <meshBasicMaterial
          ref={coreMatRef}
          color={SELECTION_COLOR}
          transparent
          opacity={0.8}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
      <mesh raycast={() => null}>
        <ringGeometry args={[inner + thickness, inner + thickness * 4.2, 96]} />
        <meshBasicMaterial
          ref={haloMatRef}
          color={SELECTION_COLOR}
          transparent
          opacity={0.18}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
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

  // 依据对象包围盒估算脚下指示环半径（模型或参数变化后重算）
  const [ringRadius, setRingRadius] = useState(12);
  useLayoutEffect(() => {
    const g = groupRef.current;
    if (!g) return;
    g.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(g);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const footprint = Math.max(size.x, size.z) * 0.5;
    if (!Number.isFinite(footprint) || footprint <= 0) return;
    setRingRadius(THREE.MathUtils.clamp(footprint * 1.22, 3.5, 75));
  }, [def, params, object.transform.scale]);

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
        <SelectionRing targetRef={groupRef} radius={ringRadius} floorY={floorY} />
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
