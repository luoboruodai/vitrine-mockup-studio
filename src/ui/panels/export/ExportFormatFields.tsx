/**
 * S11 `ui-panels` — 导出弹窗的格式 / 分辨率 / 帧率选择区
 */

import type React from 'react';
import { Ban } from 'lucide-react';
import type { ImageFormat, VideoFormat } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { Segmented } from '@/ui/kit';
import { EXPORT_FPS, EXPORT_LONG_EDGES } from '../constants';

const IMAGE_FORMATS: { value: ImageFormat; label: string }[] = [
  { value: 'png', label: 'PNG' },
  { value: 'jpeg', label: 'JPEG' },
  { value: 'webp', label: 'WebP' },
];

export const VIDEO_FORMATS: { value: VideoFormat; label: string }[] = [
  { value: 'mp4', label: 'MP4' },
  { value: 'webm', label: 'WebM' },
  { value: 'gif', label: 'GIF' },
];

export interface ExportSize {
  width: number;
  height: number;
}

export function ExportFormatFields({
  exporting,
  size,
  videoReason,
}: {
  exporting: boolean;
  size: ExportSize;
  videoReason: (fmt: VideoFormat) => string | null;
}): React.JSX.Element {
  const settings = useSceneStore((s) => s.exportSettings);
  const patchExport = useSceneStore((s) => s.patchExport);

  return (
    <>
      {settings.kind === 'image' ? (
        <div>
          <div className="af-label" style={{ marginBottom: 5 }}>图片格式</div>
          <Segmented
            size="sm"
            value={settings.imageFormat}
            options={IMAGE_FORMATS}
            onChange={(imageFormat) => patchExport({ imageFormat })}
          />
        </div>
      ) : (
        <div>
          <div className="af-label" style={{ marginBottom: 5 }}>视频格式</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {VIDEO_FORMATS.map((f) => {
              const reason = videoReason(f.value);
              const active = settings.videoFormat === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  disabled={Boolean(reason) || exporting}
                  title={reason ?? `导出为 ${f.label}`}
                  className={active ? 'af-pill af-pill--active' : 'af-pill'}
                  onClick={() => patchExport({ videoFormat: f.value })}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    opacity: reason ? 0.42 : 1,
                    cursor: reason ? 'not-allowed' : 'pointer',
                  }}
                >
                  {reason && <Ban size={11} />}
                  {f.label}
                </button>
              );
            })}
          </div>
          {VIDEO_FORMATS.some((f) => videoReason(f.value)) && (
            <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
              {VIDEO_FORMATS.map((f) => {
                const reason = videoReason(f.value);
                if (!reason) return null;
                return (
                  <div key={f.value} style={{ fontSize: 10.5, color: 'var(--af-text-mute)' }}>
                    <span style={{ color: 'var(--af-warm)' }}>{f.label}</span>：{reason}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 分辨率 */}
      <div>
        <div className="af-row" style={{ justifyContent: 'space-between', marginBottom: 5 }}>
          <span className="af-label">分辨率（长边）</span>
          <span
            className="af-value"
            style={{ fontFamily: 'var(--af-font-mono)', fontSize: 11.5, color: 'var(--af-accent)' }}
          >
            {size.width} × {size.height} px
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {EXPORT_LONG_EDGES.map((edge) => (
            <button
              key={edge}
              type="button"
              disabled={exporting}
              className={settings.longEdge === edge ? 'af-pill af-pill--active' : 'af-pill'}
              onClick={() => patchExport({ longEdge: edge })}
              style={{ fontFamily: 'var(--af-font-mono)', fontSize: 11 }}
            >
              {edge === 2160 ? '2K · 2160' : edge === 3840 ? '4K · 3840' : String(edge)}
            </button>
          ))}
        </div>
      </div>

      {/* 帧率（视频） */}
      {settings.kind === 'video' && (
        <div>
          <div className="af-label" style={{ marginBottom: 5 }}>帧率</div>
          <div style={{ display: 'flex', gap: 6 }}>
            {EXPORT_FPS.map((fps) => (
              <button
                key={fps}
                type="button"
                disabled={exporting}
                className={settings.fps === fps ? 'af-pill af-pill--active' : 'af-pill'}
                onClick={() => patchExport({ fps })}
                style={{ fontFamily: 'var(--af-font-mono)', fontSize: 11 }}
              >
                {fps} fps
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
