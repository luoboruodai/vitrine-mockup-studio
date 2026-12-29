/**
 * S11 `ui-panels` — 导出弹窗的格式 / 分辨率 / 帧率选择区
 * 图片格式、视频格式、长边分辨率、帧率统一用 Segmented（2–5 个短选项一眼可见，选中不跳动）。
 */

import type React from 'react';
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

const LABEL_STYLE: React.CSSProperties = {
  marginBottom: 'var(--af-space-1)',
};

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

  const supportedVideoFormats = VIDEO_FORMATS.filter((f) => !videoReason(f.value));
  const unsupportedVideoFormats = VIDEO_FORMATS.filter((f) => videoReason(f.value));
  const currentVideoBlocked = videoReason(settings.videoFormat);

  return (
    <>
      {settings.kind === 'image' ? (
        <div>
          <div className="af-label" style={LABEL_STYLE}>图片格式</div>
          <Segmented
            size="sm"
            disabled={exporting}
            value={settings.imageFormat}
            options={IMAGE_FORMATS}
            onChange={(imageFormat) => patchExport({ imageFormat })}
          />
        </div>
      ) : (
        <div>
          <div className="af-label" style={LABEL_STYLE}>视频格式</div>
          {supportedVideoFormats.length > 0 && (
            <Segmented
              size="sm"
              disabled={exporting}
              value={settings.videoFormat}
              options={supportedVideoFormats.map((f) => ({ value: f.value, label: f.label }))}
              onChange={(v) => patchExport({ videoFormat: v })}
            />
          )}
          {unsupportedVideoFormats.length > 0 && (
            <div
              style={{
                marginTop: 'var(--af-space-1)',
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--af-space-1)',
              }}
            >
              {currentVideoBlocked && (
                <div style={{ fontSize: 'var(--af-text-xs)', color: 'var(--af-warm)' }}>
                  当前选中的 {settings.videoFormat.toUpperCase()} 不可用，请切换上方格式
                </div>
              )}
              {unsupportedVideoFormats.map((f) => (
                <div
                  key={f.value}
                  style={{ fontSize: 'var(--af-text-xs)', color: 'var(--af-text-dim)', lineHeight: 1.45 }}
                >
                  <span style={{ color: 'var(--af-warm)' }}>{f.label}</span>：{videoReason(f.value)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div>
        <div
          className="af-row"
          style={{ justifyContent: 'space-between', marginBottom: 'var(--af-space-1)' }}
        >
          <span className="af-label">分辨率（长边 px）</span>
          <span
            className="af-value"
            style={{
              fontSize: 'var(--af-text-xs)',
              color: 'var(--af-accent)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {size.width} × {size.height}
          </span>
        </div>
        <Segmented
          size="sm"
          disabled={exporting}
          value={String(settings.longEdge)}
          options={EXPORT_LONG_EDGES.map((edge) => ({ value: String(edge), label: String(edge) }))}
          onChange={(v) => {
            const edge = Number(v);
            if (Number.isFinite(edge)) patchExport({ longEdge: edge });
          }}
        />
      </div>

      {settings.kind === 'video' && (
        <div>
          <div className="af-label" style={LABEL_STYLE}>帧率</div>
          <Segmented
            size="sm"
            disabled={exporting}
            value={String(settings.fps)}
            options={EXPORT_FPS.map((fps) => ({ value: String(fps), label: `${fps} fps` }))}
            onChange={(v) => {
              const fps = Number(v);
              if (Number.isFinite(fps)) patchExport({ fps });
            }}
          />
        </div>
      )}
    </>
  );
}
