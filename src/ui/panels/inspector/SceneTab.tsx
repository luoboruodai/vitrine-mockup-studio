/**
 * S11 `ui-panels` — 右侧检查器「场景」页：环境光照 / 背景 / 机位与焦段 / 舞台地面 / 景深 / 后期
 */

import type React from 'react';
import { Check, Crosshair, RotateCcw } from 'lucide-react';
import type { FloorMode, HdriPresetId, MockupCategory, Vec3 } from '@/types/scene';
import { DEFAULT_CAMERA, useSceneStore } from '@/store/sceneStore';
import { getModel } from '@/three/registry';
import { ColorField, IconButton, Section, Segmented, Slider, Toggle } from '@/ui/kit';
import { COLOR_PRESETS, FOCAL_STOPS } from '../constants';
import { useHdriPresets } from '../hooks';
import { SceneBackdropSection } from './SceneBackdropSection';
import { ScenePostSection } from './ScenePostSection';
import { applyFramedCamera, getObjectVisualCenter } from './TransformSection';

const FLOOR_OPTIONS: { value: FloorMode; label: string }[] = [
  { value: 'none', label: '无' },
  { value: 'shadow', label: '阴影' },
  { value: 'reflective', label: '镜面' },
  { value: 'clay', label: '陶土' },
];

/** 环境预设纯 CSS 光影缩略图映射（panels.css 中按 hdriPresets 主光方向/色温/明暗比绘制） */
export const HDRI_THUMB_CLASS: Record<HdriPresetId, string> = {
  'studio-soft': 'af-env-thumb--studio-soft',
  'studio-dark': 'af-env-thumb--studio-dark',
  'gallery-daylight': 'af-env-thumb--gallery-daylight',
  'golden-hour': 'af-env-thumb--golden-hour',
  'neon-night': 'af-env-thumb--neon-night',
  'concrete-loft': 'af-env-thumb--concrete-loft',
  'clay-white': 'af-env-thumb--clay-white',
  'sunset-dune': 'af-env-thumb--sunset-dune',
};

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

const FOCAL_HINTS: Record<number, string> = {
  24: '广角视野',
  35: '叙事视角',
  50: '标准透视',
  85: '柔和特写',
  135: '长焦压缩',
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
  const backdropMode = useSceneStore((s) => s.backdrop.mode);
  const stage = useSceneStore((s) => s.stage);
  const camera = useSceneStore((s) => s.camera);
  const objects = useSceneStore((s) => s.objects);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const patchEnvironment = useSceneStore((s) => s.patchEnvironment);
  const patchBackdrop = useSceneStore((s) => s.patchBackdrop);
  const patchStage = useSceneStore((s) => s.patchStage);
  const patchCamera = useSceneStore((s) => s.patchCamera);

  const hdriList = useHdriPresets();

  const selectedObject = objects.find((o) => o.id === selectedObjectId) ?? null;
  const focusTarget = selectedObject && selectedObject.visible ? selectedObject : null;
  const selectedDef = selectedObject ? getModel(selectedObject.modelId) : undefined;
  const recommendedFocal = selectedDef ? CATEGORY_FOCAL[selectedDef.category] ?? 50 : 50;

  const focalMm = Math.round(camera.focalLength);

  const dirX = camera.position[0] - camera.target[0];
  const dirY = camera.position[1] - camera.target[1];
  const dirZ = camera.position[2] - camera.target[2];
  const dirLen = Math.hypot(dirX, dirY, dirZ);
  const curDir: Vec3 =
    dirLen > 1e-3 ? [dirX / dirLen, dirY / dirLen, dirZ / dirLen] : [0, 0, 1];

  const applyViewPreset = (preset: ViewPreset) => {
    // 有选中可见对象时视角围绕该对象；未选中时保持当前手动 target，不跳回默认原点或其它对象
    const target: Vec3 = focusTarget
      ? getObjectVisualCenter(focusTarget)
      : ([...camera.target] as Vec3);
    // 快捷视角保持当前手动观察距离（对齐 OrbitControls 15–600cm），不改焦距与自动旋转
    const fallbackDist = clamp(
      focusTarget ? getModel(focusTarget.modelId)?.focusDistance ?? 62 : 62,
      15,
      600,
    );
    const dist = clamp(Number.isFinite(dirLen) && dirLen > 1 ? dirLen : fallbackDist, 15, 600);
    const position: Vec3 = [
      Number((target[0] + preset.dir[0] * dist).toFixed(2)),
      Number((target[1] + preset.dir[1] * dist).toFixed(2)),
      Number((target[2] + preset.dir[2] * dist).toFixed(2)),
    ];
    patchCamera({
      position,
      target,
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

  const handleToggleEnvBackground = (showAsBackground: boolean) => {
    // StageRig 在 backdrop.mode === 'transparent' 时强制不走环境背景，先切回纯色确保开关真实生效
    if (showAsBackground && backdropMode === 'transparent') {
      patchBackdrop({ mode: 'color' });
    }
    patchEnvironment({ showAsBackground });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {/* 环境光照 */}
      <Section title="环境光照" defaultOpen>
        <div className="af-grid-2" style={{ gap: 4 }}>
          {hdriList.map((h) => {
            const active = env.preset === h.id;
            return (
              <button
                key={h.id}
                type="button"
                className={active ? 'af-card af-env-card af-card--selected' : 'af-card af-env-card'}
                aria-pressed={active}
                title={h.nameZh}
                onClick={() => patchEnvironment({ preset: h.id })}
              >
                <span
                  className={`af-env-thumb ${HDRI_THUMB_CLASS[h.id] ?? ''}`}
                  data-hdri-thumb={h.id}
                  aria-hidden="true"
                >
                  {active && (
                    <span className="af-env-thumb__check">
                      <Check size={9} strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span className="af-env-card__label">{h.nameZh}</span>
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
          label="环境作背景"
          checked={env.showAsBackground}
          onChange={handleToggleEnvBackground}
        />
        <div title={!env.showAsBackground ? '开启「环境作背景」后可调' : undefined}>
          <Slider
            label="环境模糊"
            value={env.backgroundBlur}
            min={0}
            max={1}
            step={0.01}
            editScale={100}
            disabled={!env.showAsBackground}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(backgroundBlur) => patchEnvironment({ backgroundBlur })}
          />
        </div>
      </Section>

      {/* 背景：环境作背景开启时禁用交互并视觉弱化，关闭后恢复 */}
      <div
        className={env.showAsBackground ? 'af-backdrop-group af-backdrop-group--disabled' : 'af-backdrop-group'}
        data-disabled={env.showAsBackground ? 'true' : 'false'}
        aria-disabled={env.showAsBackground || undefined}
        title={env.showAsBackground ? '已开启「环境作背景」，关闭后可编辑背景' : undefined}
      >
        <div className="af-backdrop-group__controls" inert={env.showAsBackground}>
          <SceneBackdropSection />
        </div>
        {env.showAsBackground && (
          <div className="af-backdrop-group__note">已由环境接管</div>
        )}
      </div>

      {/* 机位与焦段：快捷视角保持距离与手动选择，主动聚焦走 frameForModel */}
      <Section title="机位与焦段" defaultOpen>
        <div className="af-row" style={{ justifyContent: 'space-between' }}>
          <span className="af-label">快捷视角</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <IconButton
              title={
                focusTarget
                  ? '聚焦选中样机（按当前画幅构图）'
                  : '聚焦选中样机（先选中一个可见样机）'
              }
              disabled={!focusTarget}
              onClick={() => {
                if (focusTarget) applyFramedCamera(focusTarget, true);
              }}
            >
              <Crosshair size={13} />
            </IconButton>
            <button
              type="button"
              className="af-btn af-btn--ghost af-btn--sm"
              onClick={handleResetCamera}
              title="恢复默认机位、目标点与 50mm 焦距"
              style={{ padding: '0 8px' }}
            >
              <RotateCcw size={11} />
              <span>默认机位</span>
            </button>
          </div>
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
                title={`${preset.label}视角（保持当前观察距离）`}
                onClick={() => applyViewPreset(preset)}
                style={{
                  height: 28,
                  padding: '0 2px',
                  fontSize: 'var(--af-text-xs)',
                  whiteSpace: 'nowrap',
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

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
                title={`${mm}mm · ${FOCAL_HINTS[mm] ?? '焦段'}`}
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
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="af-btn af-btn--ghost af-btn--sm"
            onClick={() => patchCamera({ focalLength: recommendedFocal })}
            title={
              selectedDef
                ? '设为当前选中样机推荐焦距（不改变机位角度与距离）'
                : '设为默认 50mm 焦距（不改变机位角度与距离）'
            }
          >
            推荐 {recommendedFocal}mm
          </button>
        </div>
      </Section>

      {/* 舞台地面 */}
      <Section title="舞台地面" defaultOpen={false}>
        <Segmented
          size="sm"
          value={stage.floor}
          options={FLOOR_OPTIONS}
          ariaLabel="舞台地面"
          onChange={(floor) => patchStage({ floor })}
        />
        {stage.floor !== 'none' && (
          <>
            <Slider
              label="地面高度"
              value={stage.floorY}
              min={-60}
              max={60}
              step={0.5}
              unit="cm"
              onChange={(floorY) => patchStage({ floorY })}
            />
            <Slider
              label="阴影浓度"
              value={stage.shadowOpacity}
              min={0}
              max={1}
              step={0.01}
              editScale={100}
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
            {stage.floor === 'reflective' && (
              <>
                <Slider
                  label="反射强度"
                  value={stage.reflectionStrength}
                  min={0}
                  max={1}
                  step={0.01}
                  editScale={100}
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
          </>
        )}
      </Section>

      {/* 景深与自动旋转 */}
      <Section title="景深与自动旋转" defaultOpen={false}>
        <Toggle
          label="景深虚化"
          checked={camera.dofEnabled}
          onChange={(dofEnabled) => patchCamera({ dofEnabled })}
        />
        <div
          title={!camera.dofEnabled ? '开启「景深虚化」后可调' : undefined}
          style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
        >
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
        </div>
        <Slider
          label="自动旋转"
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
