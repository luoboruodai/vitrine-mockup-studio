/**
 * S11 `ui-panels` — 右侧检查器「场景」页：环境光照 / 背景 / 舞台地面 / 相机 / 后期
 */

import type React from 'react';
import type { FloorMode } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { ColorField, Section, Segmented, Slider, Toggle } from '@/ui/kit';
import { COLOR_PRESETS, FOCAL_STOPS } from '../constants';
import { useHdriPresets } from '../hooks';
import { SceneBackdropSection } from './SceneBackdropSection';
import { ScenePostSection } from './ScenePostSection';

const FLOOR_OPTIONS: { value: FloorMode; label: string }[] = [
  { value: 'none', label: '无' },
  { value: 'shadow', label: '阴影' },
  { value: 'reflective', label: '镜面' },
  { value: 'clay', label: '陶土' },
];

export function SceneTab(): React.JSX.Element {
  const env = useSceneStore((s) => s.environment);
  const stage = useSceneStore((s) => s.stage);
  const camera = useSceneStore((s) => s.camera);
  const patchEnvironment = useSceneStore((s) => s.patchEnvironment);
  const patchStage = useSceneStore((s) => s.patchStage);
  const patchCamera = useSceneStore((s) => s.patchCamera);
  const toast = useSceneStore((s) => s.toast);

  const hdriList = useHdriPresets();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {/* 环境光照 */}
      <Section title="环境光照" defaultOpen>
        <div className="af-grid-2" style={{ gap: 6, marginBottom: 8 }}>
          {hdriList.map((h) => {
            const active = env.preset === h.id;
            return (
              <button
                key={h.id}
                type="button"
                className={active ? 'af-card af-card--selected' : 'af-card'}
                onClick={() => {
                  patchEnvironment({ preset: h.id });
                  toast(`环境已切换为「${h.nameZh}」`);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '5px 7px',
                  cursor: 'pointer',
                  textAlign: 'left',
                  border: active ? '1px solid var(--af-accent)' : undefined,
                }}
              >
                <span
                  className="af-swatch"
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 6,
                    background: h.swatch,
                    flexShrink: 0,
                    border: '1px solid var(--af-line-strong)',
                  }}
                />
                <span
                  style={{
                    fontSize: 11,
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

      {/* 舞台地面 */}
      <Section title="舞台地面" defaultOpen>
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

      {/* 相机 */}
      <Section title="相机镜头" defaultOpen>
        <Slider
          label="焦距"
          value={camera.focalLength}
          min={16}
          max={200}
          step={1}
          unit="mm"
          onChange={(focalLength) => patchCamera({ focalLength })}
        />
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', margin: '2px 0 8px' }}>
          {FOCAL_STOPS.map((mm) => (
            <button
              key={mm}
              type="button"
              className={
                Math.round(camera.focalLength) === mm ? 'af-pill af-pill--active' : 'af-pill'
              }
              onClick={() => patchCamera({ focalLength: mm })}
              style={{ fontSize: 11, padding: '2px 9px', fontFamily: 'var(--af-font-mono)' }}
            >
              {mm}
            </button>
          ))}
        </div>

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
