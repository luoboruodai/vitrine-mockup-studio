/**
 * S11 `ui-panels` — 对象检查器「变换」区：位置/旋转/缩放 XYZ + 重置姿态 + 聚焦到对象
 */

import type React from 'react';
import * as THREE from 'three';
import { Crosshair, RotateCcw } from 'lucide-react';
import type { SceneObject, Vec3 } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { getModel } from '@/three/registry';
import { getRenderContext } from '@/three/stage/canvasBridge';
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
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
      <span className="af-label" style={{ fontSize: 'var(--af-text-xs)' }}>
        {label}
      </span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {AXES.map((axis, i) => (
          <NumberField
            key={axis}
            label={axis}
            value={Number(value[i].toFixed(3))}
            step={step}
            min={min}
            unit={unit}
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
  const patchCamera = useSceneStore((s) => s.patchCamera);
  const camera = useSceneStore((s) => s.camera);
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

  const handleFocus = () => {
    // 对准对象视觉中心（世界包围盒中心），而不是地面原点 position.y
    const target = getObjectVisualCenter(object);
    const scale = object.transform.scale;
    const scaleFactor = Math.max(scale[0], scale[1], scale[2], 0.05);
    const dist = Math.min(390, Math.max(16, (def?.focusDistance ?? 60) * scaleFactor));
    const dx = camera.position[0] - camera.target[0];
    const dy = camera.position[1] - camera.target[1];
    const dz = camera.position[2] - camera.target[2];
    const len = Math.hypot(dx, dy, dz);
    // 保留当前观察方向，只平移取景中心并调整距离
    const nx = len > 1e-3 ? dx / len : 0;
    const ny = len > 1e-3 ? dy / len : 0.24;
    const nz = len > 1e-3 ? dz / len : 1;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    patchCamera({
      target,
      position: [
        Number((target[0] + (nx / nLen) * dist).toFixed(2)),
        Number((target[1] + (ny / nLen) * dist).toFixed(2)),
        Number((target[2] + (nz / nLen) * dist).toFixed(2)),
      ],
      focusDistance: Number(dist.toFixed(2)),
    });
  };

  return (
    <Section title="变换" defaultOpen>
      {disabled && (
        <div style={{ fontSize: 'var(--af-text-xs)', color: 'var(--af-warm)' }}>
          对象已锁定，解锁后才能修改变换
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
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <Button size="sm" variant="ghost" onClick={handleFocus}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Crosshair size={13} />
            聚焦到对象
          </span>
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled} onClick={handleReset}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <RotateCcw size={13} />
            重置姿态
          </span>
        </Button>
      </div>
    </Section>
  );
}
