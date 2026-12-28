/**
 * S11 `ui-panels` — 场景检查器「背景」区：颜色 / 渐变 / 图片 / 透明 + 渐变色标编辑
 */

import type React from 'react';
import { Plus, Trash, Upload } from 'lucide-react';
import type { BackdropMode, GradientType } from '@/types/scene';
import { uid, useSceneStore } from '@/store/sceneStore';
import { ColorField, IconButton, Section, Segmented, Slider } from '@/ui/kit';
import { COLOR_PRESETS } from '../constants';
import { pickAndIngestMedia } from '../hooks';

const MODE_OPTIONS: { value: BackdropMode; label: string }[] = [
  { value: 'color', label: '纯色' },
  { value: 'gradient', label: '渐变' },
  { value: 'image', label: '图片' },
  { value: 'transparent', label: '透明' },
];

const GRADIENT_TYPE_OPTIONS: { value: GradientType; label: string }[] = [
  { value: 'linear', label: '线性' },
  { value: 'radial', label: '径向' },
];

const CHECKER_BG =
  'repeating-conic-gradient(var(--af-surface-2) 0% 25%, var(--af-bg) 0% 50%) 50% / 12px 12px';

export function SceneBackdropSection(): React.JSX.Element {
  const backdrop = useSceneStore((s) => s.backdrop);
  const assets = useSceneStore((s) => s.assets);
  const patchBackdrop = useSceneStore((s) => s.patchBackdrop);
  const addAssets = useSceneStore((s) => s.addAssets);
  const toast = useSceneStore((s) => s.toast);

  const imageAssets = assets.filter((a) => a.kind === 'image');

  const previewCss = (): string => {
    if (backdrop.mode === 'color') return backdrop.color;
    if (backdrop.mode === 'transparent') return CHECKER_BG;
    if (backdrop.mode === 'image') {
      const img = imageAssets.find((a) => a.id === backdrop.imageAssetId);
      return img ? `center / cover no-repeat url("${img.url}")` : 'var(--af-surface-2)';
    }
    const stops = [...backdrop.gradientStops]
      .sort((a, b) => a.position - b.position)
      .map((s) => `${s.color} ${Math.round(s.position * 100)}%`)
      .join(', ');
    return backdrop.gradientType === 'radial'
      ? `radial-gradient(circle, ${stops})`
      : `linear-gradient(${backdrop.gradientAngle}deg, ${stops})`;
  };

  const addStop = () => {
    if (backdrop.gradientStops.length >= 6) {
      toast('最多支持 6 个渐变色标', 'error');
      return;
    }
    const sorted = [...backdrop.gradientStops].sort((a, b) => a.position - b.position);
    const last = sorted[sorted.length - 1];
    const prev = sorted[sorted.length - 2];
    const position = last ? (prev ? (last.position + prev.position) / 2 : last.position / 2) : 0.5;
    patchBackdrop({
      gradientStops: [
        ...backdrop.gradientStops,
        { id: uid('gs'), color: last?.color ?? '#d8ff4a', position: Number(position.toFixed(2)) },
      ],
    });
  };

  const handleImportBg = async () => {
    try {
      const imported = await pickAndIngestMedia();
      const img = imported.find((a) => a.kind === 'image');
      if (imported.length > 0) addAssets(imported);
      if (img) {
        patchBackdrop({ mode: 'image', imageAssetId: img.id });
        toast(`已设为背景图：${img.name}`, 'success');
      } else if (imported.length > 0) {
        toast('背景仅支持图片文件', 'error');
      }
    } catch (err) {
      toast(`导入失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  return (
    <Section title="背景" defaultOpen>
      {/* 实时预览条 */}
      <div
        style={{
          height: 38,
          borderRadius: 'var(--af-radius)',
          border: '1px solid var(--af-line)',
          background: previewCss(),
          marginBottom: 8,
          opacity: backdrop.opacity,
          filter: backdrop.blur > 0 ? `blur(${Math.min(backdrop.blur, 4)}px)` : undefined,
        }}
      />

      <Segmented
        size="sm"
        value={backdrop.mode}
        options={MODE_OPTIONS}
        onChange={(mode) => patchBackdrop({ mode })}
      />

      <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {backdrop.mode === 'color' && (
          <ColorField
            label="背景颜色"
            value={backdrop.color}
            presets={COLOR_PRESETS}
            onChange={(color) => patchBackdrop({ color })}
          />
        )}

        {backdrop.mode === 'gradient' && (
          <>
            <Segmented
              size="sm"
              value={backdrop.gradientType}
              options={GRADIENT_TYPE_OPTIONS}
              onChange={(gradientType) => patchBackdrop({ gradientType })}
            />
            <Slider
              label="渐变角度"
              value={backdrop.gradientAngle}
              min={0}
              max={360}
              step={1}
              unit="°"
              disabled={backdrop.gradientType === 'radial'}
              onChange={(gradientAngle) => patchBackdrop({ gradientAngle })}
            />
            <div className="af-row" style={{ justifyContent: 'space-between', marginTop: 2 }}>
              <span className="af-label">色标 ({backdrop.gradientStops.length})</span>
              <IconButton title="添加色标" onClick={addStop}>
                <Plus size={13} />
              </IconButton>
            </div>
            {backdrop.gradientStops.map((stop) => (
              <div
                key={stop.id}
                style={{
                  padding: 6,
                  borderRadius: 'var(--af-radius)',
                  border: '1px solid var(--af-line)',
                  background: 'var(--af-surface-2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <ColorField
                      label={`位置 ${Math.round(stop.position * 100)}%`}
                      value={stop.color}
                      presets={COLOR_PRESETS}
                      onChange={(color) =>
                        patchBackdrop({
                          gradientStops: backdrop.gradientStops.map((s) =>
                            s.id === stop.id ? { ...s, color } : s,
                          ),
                        })
                      }
                    />
                  </div>
                  <IconButton
                    title="删除色标"
                    onClick={() => {
                      if (backdrop.gradientStops.length <= 2) {
                        toast('渐变至少保留 2 个色标', 'error');
                        return;
                      }
                      patchBackdrop({
                        gradientStops: backdrop.gradientStops.filter((s) => s.id !== stop.id),
                      });
                    }}
                  >
                    <Trash size={12} />
                  </IconButton>
                </div>
                <Slider
                  label="色标位置"
                  value={stop.position}
                  min={0}
                  max={1}
                  step={0.01}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(position) =>
                    patchBackdrop({
                      gradientStops: backdrop.gradientStops.map((s) =>
                        s.id === stop.id ? { ...s, position } : s,
                      ),
                    })
                  }
                />
              </div>
            ))}
          </>
        )}

        {backdrop.mode === 'image' && (
          <>
            {imageAssets.length === 0 ? (
              <div className="af-empty" style={{ padding: '10px 6px' }}>
                素材库里还没有图片
              </div>
            ) : (
              <div className="af-grid-3" style={{ gap: 4 }}>
                {imageAssets.map((a) => (
                  <div
                    key={a.id}
                    className={a.id === backdrop.imageAssetId ? 'af-card af-card--selected' : 'af-card'}
                    title={a.name}
                    onClick={() => patchBackdrop({ imageAssetId: a.id })}
                    style={{ cursor: 'pointer', padding: 2, height: 44, overflow: 'hidden' }}
                  >
                    <img
                      src={a.url}
                      alt={a.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 4 }}
                    />
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              className="af-pill"
              onClick={handleImportBg}
              style={{ alignSelf: 'flex-start', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Upload size={12} />
              导入背景图
            </button>
          </>
        )}

        {backdrop.mode === 'transparent' && (
          <div style={{ fontSize: 11, color: 'var(--af-text-dim)', lineHeight: 1.5 }}>
            画布将以棋盘格显示透明区域。导出时选择 PNG / WebP 图片或透明 WebM 视频即可保留透明通道。
          </div>
        )}

        {backdrop.mode !== 'transparent' && (
          <>
            <Slider
              label="背景模糊"
              value={backdrop.blur}
              min={0}
              max={40}
              step={0.5}
              unit="px"
              onChange={(blur) => patchBackdrop({ blur })}
            />
            <Slider
              label="背景不透明度"
              value={backdrop.opacity}
              min={0}
              max={1}
              step={0.01}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(opacity) => patchBackdrop({ opacity })}
            />
          </>
        )}
      </div>
    </Section>
  );
}
