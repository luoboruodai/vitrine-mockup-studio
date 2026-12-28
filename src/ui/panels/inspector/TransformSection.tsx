/**
 * S11 `ui-panels` — 对象检查器「变换」区：位置/旋转/缩放 XYZ + 重置姿态 + 聚焦到对象
 */

import type React from 'react';
import { Crosshair, RotateCcw } from 'lucide-react';
import type { SceneObject, Vec3 } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { getModel } from '@/three/registry';
import { Button, NumberField, Section } from '@/ui/kit';

const AXES = ['X', 'Y', 'Z'] as const;

function Vec3Row({
  label,
  value,
  step,
  min,
  unit,
  onChange,
}: {
  label: string;
  value: Vec3;
  step: number;
  min?: number;
  unit?: string;
  onChange: (next: Vec3) => void;
}): React.JSX.Element {
  return (
    <div style={{ marginBottom: 8 }}>
      <div className="af-label" style={{ marginBottom: 4 }}>
        {label}
      </div>
      <div className="af-grid-3">
        {AXES.map((axis, i) => (
          <NumberField
            key={axis}
            label={axis}
            value={Number(value[i].toFixed(3))}
            step={step}
            min={min}
            unit={unit}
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
    const dist = Math.max(12, def?.focusDistance ?? 60);
    const [tx, ty, tz] = object.transform.position;
    const dx = camera.position[0] - camera.target[0];
    const dy = camera.position[1] - camera.target[1];
    const dz = camera.position[2] - camera.target[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    // 略微抬高视角，避免完全平视导致构图呆板
    const nx = dx / len;
    const ny = Math.max(dy / len, 0.18);
    const nz = dz / len;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    patchCamera({
      target: [tx, ty, tz],
      position: [
        tx + (nx / nLen) * dist,
        ty + (ny / nLen) * dist,
        tz + (nz / nLen) * dist,
      ],
      focusDistance: dist,
    });
    toast(`已聚焦到「${object.name}」`, 'success');
  };

  return (
    <Section title="变换" defaultOpen>
      {disabled && (
        <div style={{ fontSize: 11, color: 'var(--af-warm)', marginBottom: 6 }}>
          对象已锁定，解锁后才能修改变换
        </div>
      )}
      <div style={{ opacity: disabled ? 0.45 : 1, pointerEvents: disabled ? 'none' : 'auto' }}>
        <Vec3Row
          label="位置"
          unit="cm"
          step={0.5}
          value={object.transform.position}
          onChange={(position) => updateObjectTransform(object.id, { position })}
        />
        <Vec3Row
          label="旋转"
          unit="°"
          step={1}
          value={object.transform.rotation}
          onChange={(rotation) => updateObjectTransform(object.id, { rotation })}
        />
        <Vec3Row
          label="缩放"
          step={0.05}
          min={0.05}
          value={object.transform.scale}
          onChange={(scale) => updateObjectTransform(object.id, { scale })}
        />
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
        <Button size="sm" variant="ghost" onClick={handleFocus}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Crosshair size={13} />
            聚焦到对象
          </span>
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled} onClick={handleReset}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <RotateCcw size={13} />
            重置姿态
          </span>
        </Button>
      </div>
    </Section>
  );
}
