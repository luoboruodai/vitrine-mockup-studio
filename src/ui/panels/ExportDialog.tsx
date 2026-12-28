/**
 * S11 `ui-panels` — 导出弹窗：图片/视频、格式可用性、分辨率、帧率、质量、透明、社媒批量、进度与取消
 */

import { useMemo, useRef, useState } from 'react';
import type React from 'react';
import { Download, Images, LoaderCircle, TriangleExclamationPoint } from 'lucide-react';
import type { AspectPresetId, VideoFormat } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import {
  SOCIAL_SIZE_PRESETS,
  computeExportSize,
  downloadResult,
  exportSocialSizes,
  exportStill,
  exportVideo,
  getSupportedVideoFormats,
} from '@/export';
import { Button, Modal, Segmented, Slider, TextField, Toggle } from '@/ui/kit';
import { ExportFormatFields } from './export/ExportFormatFields';

const KIND_OPTIONS = [
  { value: 'image' as const, label: '静态图片' },
  { value: 'video' as const, label: '动画视频' },
];

function fallbackSize(longEdge: number, aspect: AspectPresetId): { width: number; height: number } {
  let ratio = window.innerWidth / Math.max(1, window.innerHeight);
  if (aspect !== 'auto') {
    const [w, h] = aspect.split(':').map(Number);
    if (w > 0 && h > 0) ratio = w / h;
  }
  return ratio >= 1
    ? { width: longEdge, height: Math.round(longEdge / ratio) }
    : { width: Math.round(longEdge * ratio), height: longEdge };
}

function isAbort(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && (err.name === 'AbortError' || /abort|取消/i.test(err.message)))
  );
}

export function ExportDialog(): React.JSX.Element {
  const open = useSceneStore((s) => s.exportDialogOpen);
  const settings = useSceneStore((s) => s.exportSettings);
  const aspect = useSceneStore((s) => s.aspect);
  const timeline = useSceneStore((s) => s.timeline);
  const exporting = useSceneStore((s) => s.exporting);
  const progress = useSceneStore((s) => s.exportProgress);
  const setUI = useSceneStore((s) => s.setUI);
  const patchExport = useSceneStore((s) => s.patchExport);
  const setExporting = useSceneStore((s) => s.setExporting);
  const toast = useSceneStore((s) => s.toast);

  const abortRef = useRef<AbortController | null>(null);
  const [batchLabel, setBatchLabel] = useState<string | null>(null);

  const support = useMemo(() => {
    if (!open) return { mp4: true, webm: true, gif: true, transparentWebm: false };
    try {
      return getSupportedVideoFormats();
    } catch {
      return { mp4: false, webm: true, gif: true, transparentWebm: false };
    }
  }, [open]);

  const videoReason = (fmt: VideoFormat): string | null => {
    if (support[fmt]) return null;
    if (fmt === 'mp4') return '当前环境缺少 H.264 / WebCodecs 编码能力，请改用 WebM 或桌面客户端';
    if (fmt === 'webm') return '当前浏览器不支持 WebM (VP8/VP9) 视频录制';
    return 'GIF 编码模块不可用';
  };

  const transparentNote = ((): string | null => {
    if (!settings.transparent) return null;
    if (settings.kind === 'image' && settings.imageFormat === 'jpeg') {
      return 'JPEG 不支持透明通道，将自动以深色背景合成；建议改用 PNG 或 WebP';
    }
    if (settings.kind === 'video') {
      if (settings.videoFormat !== 'webm') return '仅 WebM 支持透明通道视频，MP4 / GIF 将忽略透明设置';
      if (!support.transparentWebm) return '当前环境不支持透明 WebM 编码，导出结果可能为不透明背景';
    }
    return null;
  })();

  const size = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1920;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 1080;
    try {
      return computeExportSize(settings.longEdge, aspect, vw, vh);
    } catch {
      return fallbackSize(settings.longEdge, aspect);
    }
  }, [settings.longEdge, aspect, open]);

  const currentFormatBlocked =
    settings.kind === 'video' && Boolean(videoReason(settings.videoFormat));

  const close = () => {
    if (exporting) return;
    setUI({ exportDialogOpen: false });
  };

  const cancel = () => abortRef.current?.abort();

  const runSingle = async () => {
    if (exporting) return;
    if (currentFormatBlocked) {
      toast(videoReason(settings.videoFormat) ?? '所选格式不可用', 'error');
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setExporting(true, 0);
    try {
      const res =
        settings.kind === 'image'
          ? await exportStill(settings)
          : await exportVideo(settings, (p) => setExporting(true, p), controller.signal);
      if (controller.signal.aborted) {
        toast('已取消导出');
        return;
      }
      setExporting(true, 1);
      const savedPath = await downloadResult(res);
      const secs = (res.durationMs / 1000).toFixed(1);
      toast(
        savedPath
          ? `已导出 ${res.fileName}（${res.width}×${res.height}，用时 ${secs}s）`
          : `已生成 ${res.fileName}`,
        'success',
      );
      setUI({ exportDialogOpen: false });
    } catch (err) {
      if (isAbort(err) || controller.signal.aborted) toast('已取消导出');
      else toast(`导出失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      abortRef.current = null;
      setExporting(false, 0);
    }
  };

  const runSocialPack = async () => {
    if (exporting) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBatchLabel(SOCIAL_SIZE_PRESETS[0]?.name ?? '');
    setExporting(true, 0);
    try {
      const outcomes = await exportSocialSizes(
        { ...settings, kind: 'image' },
        {
          signal: controller.signal,
          onProgress: (p, name) => {
            if (name) setBatchLabel(name);
            setExporting(true, p);
          },
        },
      );
      let okCount = 0;
      for (const o of outcomes) {
        if (!o.ok || !o.result) continue;
        await downloadResult(o.result);
        okCount += 1;
      }
      const failed = outcomes.filter((o) => !o.ok);
      if (failed.length === 0) toast(`社媒全套 ${okCount} 张已全部导出`, 'success');
      else toast(`已导出 ${okCount} 张，${failed.length} 张失败：${failed[0].error ?? '未知错误'}`, 'error');
    } catch (err) {
      if (isAbort(err) || controller.signal.aborted) toast('已取消批量导出');
      else toast(`批量导出失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      abortRef.current = null;
      setBatchLabel(null);
      setExporting(false, 0);
    }
  };

  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  const hasAnimation = timeline.tracks.length > 0 || Boolean(timeline.simple.endCamera);

  return (
    <Modal open={open} title="导出作品" onClose={close} width={540}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Segmented
          value={settings.kind}
          options={KIND_OPTIONS}
          onChange={(kind) => patchExport({ kind })}
        />

        {settings.kind === 'video' && !hasAnimation && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11.5,
              color: 'var(--af-warm)',
              padding: '6px 8px',
              borderRadius: 'var(--af-radius)',
              background: 'var(--af-surface-2)',
            }}
          >
            <TriangleExclamationPoint size={13} />
            尚未设置动画（起始/结束或关键帧轨道），导出的视频将是静止画面
          </div>
        )}

        <ExportFormatFields exporting={exporting} size={size} videoReason={videoReason} />

        <Slider
          label="画质"
          value={settings.quality}
          min={0.3}
          max={1}
          step={0.01}
          disabled={exporting || (settings.kind === 'image' && settings.imageFormat === 'png')}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(quality) => patchExport({ quality })}
        />

        <Toggle
          label="透明背景"
          checked={settings.transparent}
          onChange={(transparent) => patchExport({ transparent })}
        />
        {transparentNote && (
          <div style={{ fontSize: 11, color: 'var(--af-warm)', marginTop: -4 }}>{transparentNote}</div>
        )}

        <TextField
          label="文件名"
          value={settings.fileName}
          placeholder="vitrine-mockup"
          onChange={(fileName) => patchExport({ fileName })}
        />

        {exporting && (
          <div>
            <div className="af-row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <span className="af-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <LoaderCircle size={12} />
                {batchLabel ? `正在导出 ${batchLabel}…` : '正在渲染导出…'}
              </span>
              <span className="af-value" style={{ fontFamily: 'var(--af-font-mono)', fontSize: 11 }}>
                {pct}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{
                height: 6,
                borderRadius: 'var(--af-radius-pill)',
                background: 'var(--af-surface-2)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  background: 'var(--af-accent)',
                  transition: 'width 160ms var(--af-ease)',
                }}
              />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 2 }}>
          {exporting ? (
            <Button variant="danger" size="md" onClick={cancel}>
              取消导出
            </Button>
          ) : (
            <>
              <Button
                variant="primary"
                size="md"
                disabled={currentFormatBlocked}
                onClick={runSingle}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Download size={14} />
                  开始导出
                </span>
              </Button>
              <Button variant="ghost" size="md" onClick={runSocialPack}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Images size={14} />
                  社媒全套尺寸（{SOCIAL_SIZE_PRESETS.length} 张）
                </span>
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
