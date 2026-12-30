/**
 * S11 `ui-panels` — 对象检查器「变换」区：位置/旋转/缩放 XYZ + 重置姿态 + 聚焦到对象
 */

import type React from 'react';
import * as THREE from 'three';
import { Crosshair, RotateCcw } from 'lucide-react';
import type { SceneObject, Vec3 } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { getModel } from '@/three/registry';
import { getActiveCanvas, getRenderContext } from '@/three/stage/canvasBridge';
import { frameForModel } from '@/three/stage/framing';
import { parseAspectRatio } from '@/export/sizing';
import { Button, NumberField, Section } from '@/ui/kit';

const AXES = ['X', 'Y', 'Z'] as const;

function findObjectBox(objectId: string): THREE.Box3 | null {
  try {
    const ctx = getRenderContext();
    const root = ctx?.scene.getObjectByName(`object:${objectId}`);
    if (!root) return null;
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) return null;
    const c = box.getCenter(new THREE.Vector3());
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.z)) return null;
    return box;
  } catch {
    return null;
  }
}

/** 对象视觉中心（世界坐标）：优先实时包围盒中心；未挂载时按模型参考高度与 Y 缩放估算半高 */
export function getObjectVisualCenter(object: SceneObject): Vec3 {
  const box = findObjectBox(object.id);
  if (box) {
    const c = box.getCenter(new THREE.Vector3());
    return [Number(c.x.toFixed(2)), Number(c.y.toFixed(2)), Number(c.z.toFixed(2))];
  }
  const def = getModel(object.modelId);
  const [px, py, pz] = object.transform.position;
  const scaleY = Math.max(object.transform.scale[1], 0.05);
  // 模型几何以底部为原点（y=0 向上生长），半高按推荐取景距离约 0.18 倍估算
  const halfHeight = Math.min(200, Math.max(2, (def?.focusDistance ?? 60) * 0.18)) * scaleY;
  return [px, py + Number(halfHeight.toFixed(2)), pz];
}

/** 主动聚焦用画幅宽高比（w/h）：指定画幅按导出比例，自适应取当前画布宽高比 */
export function getFramingAspect(): number {
  const canvas = getActiveCanvas();
  const w = canvas?.clientWidth || canvas?.width || 16;
  const h = canvas?.clientHeight || canvas?.height || 9;
  return parseAspectRatio(useSceneStore.getState().aspect, w, h);
}

/** 把 frameForModel 结果写入相机，并保持手动光圈/景深开关等未涉及参数不变 */
export function applyFramedCamera(object: SceneObject, autoRotateOff = false): void {
  const st = useSceneStore.getState();
  const camera = st.camera;
  const framed = frameForModel(object, camera, getFramingAspect());
  const dist = Math.hypot(
    framed.position[0] - framed.target[0],
    framed.position[1] - framed.target[1],
    framed.position[2] - framed.target[2],
  );
  const focusDistance =
    Number.isFinite(framed.focusDistance) && framed.focusDistance > 0
      ? framed.focusDistance
      : Number((Number.isFinite(dist) && dist > 0 ? dist : camera.focusDistance).toFixed(2));
  st.patchCamera({
    position: [...framed.position] as Vec3,
    target: [...framed.target] as Vec3,
    focalLength: framed.focalLength,
    focusDistance,
    ...(autoRotateOff ? { autoRotateSpeed: 0 } : {}),
  });
}

function Vec3Row({
  label,
  value,
  step,
  min,
  unit,
  disabled,
  onChange,
}: {
  label: string;
  value: Vec3;
  step: number;
  min?: number;
  unit?: string;
  disabled?: boolean;
  onChange: (next: Vec3) => void;
}): React.JSX.Element {
  const groupLabel = unit ? `${label}（${unit}）` : label;
  return (
    <div role="group" aria-label={groupLabel} style={{ marginBottom: 8 }}>
      <span
        className="af-label"
        style={{ display: 'block', marginBottom: 4, fontSize: 'var(--af-text-xs)' }}
      >
        {groupLabel}
      </span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 4 }}>
        {AXES.map((axis, i) => (
          <NumberField
            key={axis}
            compact
            label={axis}
            value={Number(value[i].toFixed(3))}
            step={step}
            min={min}
            disabled={disabled}
            onChange={(v) => {
              if (!Number.isFinite(v)) return;
              const next: Vec3 = [...value] as Vec3;
              next[i] = min !== undefined ? Math.max(min, v) : v;
              onChange(next);
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function TransformSection({ object }: { object: SceneObject }): React.JSX.Element {
  const updateObjectTransform = useSceneStore((s) => s.updateObjectTransform);
  const toast = useSceneStore((s) => s.toast);

  const def = getModel(object.modelId);
  const disabled = object.locked;

  const handleReset = () => {
    const base = def?.defaultTransform ?? {
      position: [0, 10, 0] as Vec3,
      rotation: [0, 0, 0] as Vec3,
      scale: [1, 1, 1] as Vec3,
    };
    updateObjectTransform(object.id, structuredClone(base));
    toast(`已重置「${object.name}」姿态`);
  };

  return (
    <Section title="变换" defaultOpen>
      {disabled && (
        <div style={{ fontSize: 'var(--af-text-xs)', color: 'var(--af-warm)' }}>
          已锁定，解锁后可改数值
        </div>
      )}
      <div>
        <Vec3Row
          label="位置"
          unit="cm"
          step={0.5}
          disabled={disabled}
          value={object.transform.position}
          onChange={(position) => updateObjectTransform(object.id, { position })}
        />
        <Vec3Row
          label="旋转"
          unit="°"
          step={1}
          disabled={disabled}
          value={object.transform.rotation}
          onChange={(rotation) => updateObjectTransform(object.id, { rotation })}
        />
        <Vec3Row
          label="缩放"
          step={0.05}
          min={0.05}
          disabled={disabled}
          value={object.transform.scale}
          onChange={(scale) => updateObjectTransform(object.id, { scale })}
        />
      </div>
      <div className="af-btn-group-row">
        <Button size="sm" variant="ghost" onClick={() => applyFramedCamera(object, true)}>
          <Crosshair size={12} />
          <span>聚焦对象</span>
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled} onClick={handleReset}>
          <RotateCcw size={12} />
          <span>重置姿态</span>
        </Button>
      </div>
    </Section>
  );
}
