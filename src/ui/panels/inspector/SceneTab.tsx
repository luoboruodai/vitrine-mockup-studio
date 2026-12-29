/**
 * S11 `ui-panels` — 右侧检查器「场景」页：环境光照 / 背景 / 机位与焦段 / 舞台地面 / 景深 / 后期
 */

import type React from 'react';
import { RotateCcw } from 'lucide-react';
import type { FloorMode, MockupCategory, Vec3 } from '@/types/scene';
import { DEFAULT_CAMERA, useSceneStore } from '@/store/sceneStore';
import { getModel } from '@/three/registry';
import { ColorField, Section, Segmented, Slider, Toggle } from '@/ui/kit';
import { COLOR_PRESETS, FOCAL_STOPS } from '../constants';
import { useHdriPresets } from '../hooks';
import { SceneBackdropSection } from './SceneBackdropSection';
import { ScenePostSection } from './ScenePostSection';
import { getObjectVisualCenter } from './TransformSection';

const FLOOR_OPTIONS: { value: FloorMode; label: string }[] = [
  { value: 'none', label: '无' },
  { value: 'shadow', label: '阴影' },
  { value: 'reflective', label: '镜面' },
  { value: 'clay', label: '陶土' },
];

interface ViewPreset {
  id: string;
  label: string;
  /** 从 target 指向相机的单位方向向量 */
  dir: Vec3;
}

function normalizeVec(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

const VIEW_PRESETS: ViewPreset[] = [
  { id: 'front', label: '正面', dir: [0, 0, 1] },
  { id: 'three-quarter', label: '三分之四', dir: normalizeVec([0.51, 0.28, 0.815]) },
  { id: 'side', label: '侧面', dir: [1, 0, 0] },
  { id: 'top', label: '俯视', dir: normalizeVec([0, 1, 0.08]) },
];

const FOCAL_GUIDES: Record<number, { label: string; use: string }> = {
  24: { label: '24mm · 广角环境', use: '广角纳入环境：适合屏幕墙、户外广告牌与展台全景，近看边缘略有拉伸。' },
  35: { label: '35mm · 叙事视角', use: '交代场景结构：适合悬挂展架、海报、手提袋与橱窗组合陈列。' },
  50: { label: '50mm · 标准视角', use: '接近人眼透视：适合书籍、手机、杂志以完整轮廓为起点拍摄。' },
  85: { label: '85mm · 收紧特写', use: '收紧取景弱变形：适合金属罐、瓶身、护肤品与标签特写。' },
  135: { label: '135mm · 局部特写', use: '长焦局部刻画：压缩空间突出表盘、商标、装订或材质肌理。' },
};

/** 按样机类别推荐焦段（数码标准透视、海报环境感、包装标签特写） */
const CATEGORY_FOCAL: Record<MockupCategory, number> = {
  device: 50,
  print: 35,
  packaging: 85,
  apparel: 50,
  set: 35,
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function SceneTab(): React.JSX.Element {
  const env = useSceneStore((s) => s.environment);
  const stage = useSceneStore((s) => s.stage);
  const camera = useSceneStore((s) => s.camera);
  const objects = useSceneStore((s) => s.objects);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const patchEnvironment = useSceneStore((s) => s.patchEnvironment);
  const patchStage = useSceneStore((s) => s.patchStage);
  const patchCamera = useSceneStore((s) => s.patchCamera);

  const hdriList = useHdriPresets();

  const selectedObject = objects.find((o) => o.id === selectedObjectId) ?? null;
  const selectedDef = selectedObject ? getModel(selectedObject.modelId) : undefined;
  const recommendedFocal = selectedDef ? CATEGORY_FOCAL[selectedDef.category] ?? 50 : 50;

  const focalMm = Math.round(camera.focalLength);
  const exactFocalGuide = FOCAL_GUIDES[focalMm];
  const nearestStop = FOCAL_STOPS.reduce(
    (best, mm) => (Math.abs(mm - focalMm) < Math.abs(best - focalMm) ? mm : best),
    FOCAL_STOPS[0] as number,
  );
  const focalGuide = FOCAL_GUIDES[nearestStop];

  const dirX = camera.position[0] - camera.target[0];
  const dirY = camera.position[1] - camera.target[1];
  const dirZ = camera.position[2] - camera.target[2];
  const dirLen = Math.hypot(dirX, dirY, dirZ) || 1;
  const curDir: Vec3 = [dirX / dirLen, dirY / dirLen, dirZ / dirLen];

  const applyViewPreset = (preset: ViewPreset) => {
    const focusObject =
      (selectedObject && selectedObject.visible ? selectedObject : null) ??
      objects.find((o) => o.visible && getModel(o.modelId)) ??
      null;

    let target: Vec3 = [...DEFAULT_CAMERA.target] as Vec3;
    if (focusObject) {
      target = getObjectVisualCenter(focusObject);
    } else {
      target = [0, Math.max(6, target[1]), 0];
    }

    // 沿用当前观察距离（限制在 OrbitControls 允许的 15–400cm 内），保证只换角度不改构图比例
    const keepDist = clamp(dirLen, 16, 390);
    const dist = dirLen > 1 ? keepDist : clamp(focusObject ? getModel(focusObject.modelId)?.focusDistance ?? 62 : 62, 16, 390);
    const position: Vec3 = [
      Number((target[0] + preset.dir[0] * dist).toFixed(2)),
      Number((target[1] + preset.dir[1] * dist).toFixed(2)),
      Number((target[2] + preset.dir[2] * dist).toFixed(2)),
    ];
    patchCamera({
      position,
      target,
      autoRotateSpeed: 0,
      ...(camera.dofEnabled ? { focusDistance: Number(dist.toFixed(2)) } : {}),
    });
  };

  const handleResetCamera = () => {
    patchCamera({
      position: [...DEFAULT_CAMERA.position] as Vec3,
      target: [...DEFAULT_CAMERA.target] as Vec3,
      focalLength: DEFAULT_CAMERA.focalLength,
      autoRotateSpeed: 0,
      ...(camera.dofEnabled ? { focusDistance: DEFAULT_CAMERA.focusDistance } : {}),
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {/* 环境光照 */}
      <Section title="环境光照" defaultOpen>
        <div className="af-grid-2" style={{ gap: 8, marginBottom: 8 }}>
          {hdriList.map((h) => {
            const active = env.preset === h.id;
            return (
              <button
                key={h.id}
                type="button"
                className={active ? 'af-card af-card--selected' : 'af-card'}
                aria-pressed={active}
                onClick={() => patchEnvironment({ preset: h.id })}
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  padding: '4px 8px',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span
                  className="af-swatch"
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 'var(--af-radius-xs)',
                    background: h.swatch,
                    flexShrink: 0,
                    border: '1px solid var(--af-line-strong)',
                  }}
                />
                <span
                  style={{
                    fontSize: 'var(--af-text-xs)',
                    color: active ? 'var(--af-text)' : 'var(--af-text-dim)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {h.nameZh}
                </span>
              </button>
            );
          })}
        </div>

        <Slider
          label="环境强度"
          value={env.intensity}
          min={0}
          max={3}
          step={0.05}
          format={(v) => v.toFixed(2)}
          onChange={(intensity) => patchEnvironment({ intensity })}
        />
        <Slider
          label="环境旋转"
          value={env.rotation}
          min={0}
          max={360}
          step={1}
          unit="°"
          onChange={(rotation) => patchEnvironment({ rotation })}
        />
        <Toggle
          label="环境贴图显示为背景"
          checked={env.showAsBackground}
          onChange={(showAsBackground) => patchEnvironment({ showAsBackground })}
        />
        <Slider
          label="背景环境模糊"
          value={env.backgroundBlur}
          min={0}
          max={1}
          step={0.01}
          disabled={!env.showAsBackground}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(backgroundBlur) => patchEnvironment({ backgroundBlur })}
        />
      </Section>

      {/* 背景 */}
      <SceneBackdropSection />

      {/* 机位与焦段：静态快捷视角 + 场景化焦段指南 */}
      <Section title="机位与焦段" defaultOpen>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="af-row" style={{ justifyContent: 'space-between' }}>
            <span className="af-label">快捷视角</span>
            <button
              type="button"
              className="af-pill"
              onClick={handleResetCamera}
              title="恢复默认机位（位置、目标点与 50mm 焦距）"
              style={{
                height: 24,
                padding: '0 8px',
                fontSize: 'var(--af-text-2xs)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <RotateCcw size={11} />
              默认机位
            </button>
          </div>
          <div
            role="group"
            aria-label="快捷视角"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4 }}
          >
            {VIEW_PRESETS.map((preset) => {
              const dot =
                curDir[0] * preset.dir[0] + curDir[1] * preset.dir[1] + curDir[2] * preset.dir[2];
              const active = dot > 0.99;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={active ? 'af-pill af-pill--active' : 'af-pill'}
                  aria-pressed={active}
                  onClick={() => applyViewPreset(preset)}
                  style={{
                    height: 28,
                    padding: '0 4px',
                    fontSize: 'var(--af-text-xs)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Slider
            label="焦距"
            value={camera.focalLength}
            min={16}
            max={200}
            step={1}
            unit="mm"
            onChange={(focalLength) => patchCamera({ focalLength })}
          />
          <div
            role="group"
            aria-label="常用焦段"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 4 }}
          >
            {FOCAL_STOPS.map((mm) => {
              const active = focalMm === mm;
              return (
                <button
                  key={mm}
                  type="button"
                  className={active ? 'af-pill af-pill--active' : 'af-pill'}
                  aria-pressed={active}
                  aria-label={`焦距 ${mm}mm`}
                  onClick={() => patchCamera({ focalLength: mm })}
                  style={{
                    height: 26,
                    padding: '0 4px',
                    fontSize: 'var(--af-text-xs)',
                    fontFamily: 'var(--af-font-mono)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {mm}
                </button>
              );
            })}
          </div>

          {/* 固定两行高度，切换焦段时下方控件不跳动 */}
          <div
            style={{
              minHeight: 54,
              padding: '4px 0 0',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <div style={{ fontSize: 'var(--af-text-xs)', fontWeight: 500, color: 'var(--af-text)' }}>
              {exactFocalGuide ? exactFocalGuide.label : `${focalMm}mm · 参考 ${nearestStop}mm 档`}
            </div>
            <div style={{ fontSize: 'var(--af-text-xs)', color: 'var(--af-text-dim)', lineHeight: 1.5 }}>
              {focalGuide.use}
            </div>
          </div>

          <div className="af-row" style={{ justifyContent: 'space-between' }}>
            <span style={{ fontSize: 'var(--af-text-2xs)', color: 'var(--af-text-dim)' }}>
              {selectedDef ? `当前样机推荐 ${recommendedFocal}mm` : '未选中样机时默认 50mm'}
            </span>
            <button
              type="button"
              className="af-pill"
              onClick={() => patchCamera({ focalLength: recommendedFocal })}
              style={{ height: 24, padding: '0 8px', fontSize: 'var(--af-text-2xs)' }}
            >
              恢复推荐焦段
            </button>
          </div>
        </div>
      </Section>

      {/* 舞台地面 */}
      <Section title="舞台地面" defaultOpen={false}>
        <Segmented
          size="sm"
          value={stage.floor}
          options={FLOOR_OPTIONS}
          onChange={(floor) => patchStage({ floor })}
        />
        {stage.floor !== 'none' && (
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <Slider
              label="地面高度"
              value={stage.floorY}
              min={-60}
              max={60}
              step={0.5}
              unit="cm"
              onChange={(floorY) => patchStage({ floorY })}
            />
            {stage.floor === 'shadow' && (
              <>
                <Slider
                  label="阴影浓度"
                  value={stage.shadowOpacity}
                  min={0}
                  max={1}
                  step={0.01}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(shadowOpacity) => patchStage({ shadowOpacity })}
                />
                <Slider
                  label="阴影柔化"
                  value={stage.shadowBlur}
                  min={0.2}
                  max={8}
                  step={0.1}
                  onChange={(shadowBlur) => patchStage({ shadowBlur })}
                />
              </>
            )}
            {stage.floor === 'reflective' && (
              <>
                <Slider
                  label="反射强度"
                  value={stage.reflectionStrength}
                  min={0}
                  max={1}
                  step={0.01}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(reflectionStrength) => patchStage({ reflectionStrength })}
                />
                <Slider
                  label="反射粗糙度"
                  value={stage.reflectionRoughness}
                  min={0}
                  max={1}
                  step={0.01}
                  format={(v) => v.toFixed(2)}
                  onChange={(reflectionRoughness) => patchStage({ reflectionRoughness })}
                />
              </>
            )}
            {(stage.floor === 'reflective' || stage.floor === 'clay') && (
              <ColorField
                label="地面颜色"
                value={stage.floorColor}
                presets={COLOR_PRESETS}
                onChange={(floorColor) => patchStage({ floorColor })}
              />
            )}
          </div>
        )}
      </Section>

      {/* 景深与自动旋转 */}
      <Section title="景深与自动旋转" defaultOpen={false}>
        <Toggle
          label="景深虚化"
          checked={camera.dofEnabled}
          onChange={(dofEnabled) => patchCamera({ dofEnabled })}
        />
        <Slider
          label="对焦距离"
          value={camera.focusDistance}
          min={5}
          max={300}
          step={1}
          unit="cm"
          disabled={!camera.dofEnabled}
          onChange={(focusDistance) => patchCamera({ focusDistance })}
        />
        <Slider
          label="光圈"
          value={camera.aperture}
          min={1.2}
          max={16}
          step={0.1}
          disabled={!camera.dofEnabled}
          format={(v) => `f/${v.toFixed(1)}`}
          onChange={(aperture) => patchCamera({ aperture })}
        />
        <Slider
          label="散景倍率"
          value={camera.bokehScale}
          min={0}
          max={10}
          step={0.1}
          disabled={!camera.dofEnabled}
          format={(v) => v.toFixed(1)}
          onChange={(bokehScale) => patchCamera({ bokehScale })}
        />
        <Slider
          label="自动旋转速度"
          value={camera.autoRotateSpeed}
          min={0}
          max={60}
          step={1}
          unit="°/s"
          onChange={(autoRotateSpeed) => patchCamera({ autoRotateSpeed })}
        />
      </Section>

      {/* 后期 */}
      <ScenePostSection />
    </div>
  );
}
