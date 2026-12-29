/**
 * S11 `ui-panels` — 导出弹窗：图片/视频、格式可用性、分辨率、帧率、质量、透明、社媒批量、复制剪贴板、进度与取消
 */

import { useMemo, useRef, useState } from 'react';
import type React from 'react';
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Images,
  LoaderCircle,
  TriangleExclamationPoint,
} from 'lucide-react';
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

type BusyAction = 'single' | 'social' | 'copy' | null;

interface ResultInfo {
  text: string;
  revealPath: string | null;
  tone: 'success' | 'info';
}

function fallbackSize(
  longEdge: number,
  aspect: AspectPresetId,
): { width: number; height: number } {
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

class ClipboardWriteError extends Error {
  constructor() {
    super('clipboard-write-failed');
    this.name = 'ClipboardWriteError';
  }
}

function shortReason(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '未知错误');
  return raw.length > 120 ? `${raw.slice(0, 120)}…` : raw;
}

/** 把人话建议放在前面，原始异常截断放后面，不裸抛堆栈 */
function friendlyExportError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (/H\.264|h264|WebCodecs|VideoEncoder|编码配置/i.test(raw)) {
    return '当前环境不支持所选视频编码，请改用 WebM 或降低分辨率后重试';
  }
  if (/素材|贴图|解码|纹理/.test(raw)) {
    return `${raw}（工程与素材库未受影响，可等待素材加载完成后重试）`;
  }
  if (/画布尚未就绪/.test(raw)) {
    return '3D 画布尚未就绪，请稍候再试';
  }
  return `导出失败：${shortReason(err)}`;
}

type RevealCapableBridge = NonNullable<Window['vitrine']> & {
  reveal?: (filePath: string) => Promise<void> | void;
};

function getRevealBridge(): RevealCapableBridge | null {
  if (typeof window === 'undefined' || !window.vitrine) return null;
  const b = window.vitrine as RevealCapableBridge;
  if (typeof b.revealInFolder === 'function' || typeof b.reveal === 'function') return b;
  return null;
}

async function revealInFileManager(filePath: string): Promise<boolean> {
  const bridge = getRevealBridge();
  if (!bridge) return false;
  try {
    if (typeof bridge.revealInFolder === 'function') {
      await bridge.revealInFolder(filePath);
      return true;
    }
    if (typeof bridge.reveal === 'function') {
      await bridge.reveal(filePath);
      return true;
    }
  } catch (err) {
    console.warn('[ExportDialog] 打开所在文件夹失败', err);
  }
  return false;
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
  const busyRef = useRef(false);
  const busyActionRef = useRef<BusyAction>(null);
  const retryRef = useRef<(() => void) | null>(null);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [batchLabel, setBatchLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultInfo, setResultInfo] = useState<ResultInfo | null>(null);
  const [socialIds, setSocialIds] = useState<string[]>(() =>
    SOCIAL_SIZE_PRESETS.map((p) => p.id),
  );

  const isBusy = busyAction !== null || exporting;
  const canReveal = Boolean(getRevealBridge());
  const revealLabel =
    window.vitrine && window.vitrine.platform !== 'darwin' ? '打开所在文件夹' : '在 Finder 中显示';

  const canUseClipboardWrite =
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    typeof ClipboardItem !== 'undefined';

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
    if (fmt === 'mp4') return '当前环境缺少 H.264 / WebCodecs 编码能力，请改用 WebM 或 GIF';
    if (fmt === 'webm') return '当前浏览器不支持 WebM (VP8/VP9) 录制，请改用 MP4 或 GIF';
    return 'GIF 编码模块不可用，请改用 MP4 或 WebM';
  };

  const transparentNote = ((): string | null => {
    if (!settings.transparent) return null;
    if (settings.kind === 'image' && settings.imageFormat === 'jpeg') {
      return 'JPEG 不支持透明通道，将按当前背景色合成；需要透明请改用 PNG 或 WebP';
    }
    if (settings.kind === 'video') {
      if (settings.videoFormat !== 'webm') return '仅 WebM 支持透明背景视频，MP4 / GIF 会忽略此设置';
      if (!support.transparentWebm) return '当前环境不支持透明 WebM 编码，导出结果可能带背景';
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

  const selectedSocialPresets = useMemo(
    () => SOCIAL_SIZE_PRESETS.filter((p) => socialIds.includes(p.id)),
    [socialIds],
  );

  const beginBusy = (action: Exclude<BusyAction, null>): boolean => {
    if (busyRef.current) return false;
    busyRef.current = true;
    busyActionRef.current = action;
    setBusyAction(action);
    return true;
  };

  const endBusy = (): void => {
    busyRef.current = false;
    busyActionRef.current = null;
    abortRef.current = null;
    setBusyAction(null);
    setBatchLabel(null);
    setExporting(false, 0);
  };

  // 导出中允许关闭弹窗视图，任务在后台继续并在完成时发 toast
  const close = (): void => {
    const backgroundTask =
      busyActionRef.current === 'single' || busyActionRef.current === 'social';
    setUI({ exportDialogOpen: false });
    if (backgroundTask) toast('导出继续在后台运行，完成后会通知你');
  };

  const cancel = (): void => {
    abortRef.current?.abort();
  };

  const handleReveal = async (filePath: string): Promise<void> => {
    const ok = await revealInFileManager(filePath);
    if (!ok) toast(`无法打开所在文件夹：${filePath}`, 'error');
  };

  const runSingle = async (): Promise<void> => {
    const cfg = useSceneStore.getState().exportSettings;
    if (cfg.kind === 'video' && videoReason(cfg.videoFormat)) {
      toast(videoReason(cfg.videoFormat) ?? '所选格式不可用', 'error');
      return;
    }
    if (!beginBusy('single')) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setErrorMsg(null);
    setResultInfo(null);
    setBatchLabel(null);
    setExporting(true, 0);

    try {
      const res =
        cfg.kind === 'image'
          ? await exportStill(cfg)
          : await exportVideo(cfg, (p) => setExporting(true, p), controller.signal);

      if (controller.signal.aborted) {
        toast('已取消导出');
        setResultInfo({ text: '已取消导出，未写入文件', revealPath: null, tone: 'info' });
        return;
      }

      // 落盘阶段继续保持 busy（exportVideo 内部可能已复位 store.exporting）
      setExporting(true, 1);
      setBatchLabel('保存文件');
      const savedPath = await downloadResult(res);
      const isDesktop = Boolean(window.vitrine?.isElectron);

      if (!savedPath && isDesktop) {
        toast('已取消保存文件');
        setResultInfo({ text: `已取消保存 ${res.fileName}`, revealPath: null, tone: 'info' });
        return;
      }

      const secs = (res.durationMs / 1000).toFixed(1);
      toast(
        savedPath
          ? `已保存 ${res.fileName}（${res.width}×${res.height}，用时 ${secs}s）`
          : `已触发下载 ${res.fileName}`,
        'success',
      );
      setResultInfo({
        text: savedPath
          ? `已保存 ${res.fileName}（${res.width}×${res.height}）`
          : `已生成下载 ${res.fileName}（${res.width}×${res.height}）`,
        revealPath: savedPath,
        tone: 'success',
      });
    } catch (err) {
      if (isAbort(err) || controller.signal.aborted) {
        toast('已取消导出');
        setResultInfo({ text: '已取消导出', revealPath: null, tone: 'info' });
      } else {
        const msg = friendlyExportError(err);
        setErrorMsg(msg);
        retryRef.current = () => void runSingle();
        toast(msg, 'error');
      }
    } finally {
      endBusy();
    }
  };

  const runSocialPack = async (onlyIds?: readonly string[]): Promise<void> => {
    const idFilter = onlyIds ?? socialIds;
    const presets = SOCIAL_SIZE_PRESETS.filter((p) => idFilter.includes(p.id));
    if (presets.length === 0) {
      toast('请先勾选至少 1 个社媒画幅');
      return;
    }
    if (!beginBusy('social')) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setErrorMsg(null);
    setResultInfo(null);
    setBatchLabel(presets[0].name);
    setExporting(true, 0);
    const isDesktop = Boolean(window.vitrine?.isElectron);

    try {
      const outcomes = await exportSocialSizes(
        { ...useSceneStore.getState().exportSettings, kind: 'image' },
        {
          presets,
          signal: controller.signal,
          onProgress: (p, name) => {
            if (name) setBatchLabel(name);
            setExporting(true, p);
          },
        },
      );

      // exportBatch 的 finally 会把 store.exporting 置回 false，保存阶段继续保持 busy 冻结参数
      setExporting(true, 1);

      const failed = outcomes.filter((o) => !o.ok);
      const renderOk = outcomes.filter((o) => o.ok && o.result);
      let savedCount = 0;
      let browserCount = 0;
      const savedPaths: string[] = [];
      const missingNames: string[] = [];

      for (let i = 0; i < renderOk.length; i++) {
        if (controller.signal.aborted) break;
        const item = renderOk[i];
        if (!item.result) continue;
        setBatchLabel(`保存 ${item.name}（${i + 1}/${renderOk.length}）`);
        const savedPath = await downloadResult(item.result);
        if (savedPath) {
          savedCount += 1;
          savedPaths.push(savedPath);
          continue;
        }
        if (isDesktop) {
          // Electron 下 downloadResult 返回 null 表示用户在保存框点取消：停止后续连弹，如实计入未保存
          missingNames.push(...renderOk.slice(i).map((o) => o.name));
          break;
        }
        // 纯浏览器环境 downloadResult 触发 <a download> 后返回 null，属于已发起下载
        browserCount += 1;
      }

      const total = presets.length;
      const confirmed = savedCount + browserCount;
      const unsavedRenderOk = Math.max(0, renderOk.length - confirmed);
      const missingPresetIds = Array.from(
        new Set(
          presets
            .filter((p) => failed.some((f) => f.name === p.name) || missingNames.includes(p.name))
            .map((p) => p.id),
        ),
      );

      const revealPath = savedPaths[0] ?? null;

      if (confirmed === total && failed.length === 0) {
        toast(`已保存全部 ${confirmed} 张社媒尺寸`, 'success');
        setResultInfo({
          text: `已保存 ${confirmed}/${total} 张社媒尺寸`,
          revealPath,
          tone: 'success',
        });
      } else if (confirmed > 0) {
        const parts = [`已保存 ${confirmed}/${total} 张`];
        if (unsavedRenderOk > 0) parts.push(`${unsavedRenderOk} 张取消或未保存`);
        if (failed.length > 0) parts.push(`${failed.length} 张导出失败`);
        const summary = parts.join('，');
        if (failed.length > 0) {
          const firstErr = shortReason(failed[0].error ?? '未知错误');
          setErrorMsg(`${failed[0].name} 导出失败：${firstErr}（${summary}）`);
        } else {
          setResultInfo({ text: summary, revealPath, tone: 'info' });
        }
        retryRef.current = () =>
          void runSocialPack(missingPresetIds.length > 0 ? missingPresetIds : undefined);
        toast(summary, failed.length > 0 ? 'error' : 'info');
      } else if (failed.length === 0) {
        // 全部取消保存：绝不再报成功
        toast('已取消保存，未写入任何文件');
        setResultInfo({ text: `未保存文件（0/${total} 张已保存）`, revealPath: null, tone: 'info' });
      } else {
        const msg = `${failed[0].name} 导出失败：${shortReason(failed[0].error ?? '未知错误')}`;
        setErrorMsg(msg);
        retryRef.current = () =>
          void runSocialPack(missingPresetIds.length > 0 ? missingPresetIds : undefined);
        toast(`社媒尺寸未保存成功（0/${total}）`, 'error');
      }
    } catch (err) {
      if (isAbort(err) || controller.signal.aborted) {
        toast('已取消批量导出');
        setResultInfo({ text: '已取消批量导出', revealPath: null, tone: 'info' });
      } else {
        const msg = friendlyExportError(err);
        setErrorMsg(msg);
        retryRef.current = () => void runSocialPack(presets.map((p) => p.id));
        toast(msg, 'error');
      }
    } finally {
      endBusy();
    }
  };

  const runCopyToClipboard = async (): Promise<void> => {
    if (!canUseClipboardWrite) {
      toast('当前环境不支持写入剪贴板，请改用导出保存', 'error');
      return;
    }
    if (!beginBusy('copy')) return;

    setErrorMsg(null);
    setResultInfo(null);

    try {
      // 同步点击手势内把 Promise<Blob> 交给 ClipboardItem（兼容 Safari / Chromium 用户手势限制），统一 PNG 保留透明
      const pngBlobPromise = exportStill({
        ...useSceneStore.getState().exportSettings,
        kind: 'image',
        imageFormat: 'png',
      }).then((r) => r.blob);

      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlobPromise })]);
      } catch {
        // 部分运行时只接受已 resolve 的 Blob，降级重试一次（若渲染本身失败则在此抛出原始异常）
        const blob = await pngBlobPromise;
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        } catch {
          throw new ClipboardWriteError();
        }
      }

      toast('已复制到剪贴板，可直接 ⌘V 粘贴', 'success');
      setResultInfo({
        text: '已复制 PNG 到剪贴板（按当前透明与文字设置合成）',
        revealPath: null,
        tone: 'success',
      });
    } catch (err) {
      console.warn('[ExportDialog] 复制到剪贴板失败', err);
      const msg =
        err instanceof ClipboardWriteError
          ? '写入剪贴板被系统拒绝（权限或用户手势限制），请改用「开始导出」保存文件'
          : `无法生成剪贴板图片：${friendlyExportError(err)}`;
      setErrorMsg(msg);
      retryRef.current = () => void runCopyToClipboard();
      toast(msg, 'error');
    } finally {
      endBusy();
    }
  };

  const toggleSocialPreset = (id: string): void => {
    if (isBusy) return;
    setSocialIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  const hasAnimation = timeline.tracks.length > 0 || Boolean(timeline.simple.endCamera);
  const primaryLabel = '开始导出';

  // 交给 R3 Modal 的固定 footer 插槽（在 .af-modal__body 滚动区之外），预留状态行高度且按钮不随 busy 互换
  const footerNode = (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 'var(--af-space-2)' }}>
      <div
        style={{
          minHeight: 28,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--af-space-2)',
          fontSize: 'var(--af-text-xs)',
          lineHeight: 1.45,
        }}
      >
        {errorMsg ? (
          <>
            <span role="alert" style={{ flex: 1, minWidth: 0, color: 'var(--af-danger)' }}>
              {errorMsg}
            </span>
            <span style={{ flexShrink: 0, minWidth: 88, display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                size="sm"
                variant="ghost"
                disabled={isBusy || !retryRef.current}
                onClick={() => retryRef.current?.()}
              >
                重试
              </Button>
            </span>
          </>
        ) : resultInfo ? (
          <>
            <span
              title={resultInfo.revealPath ?? undefined}
              style={{
                flex: 1,
                minWidth: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                color: resultInfo.tone === 'success' ? 'var(--af-text)' : 'var(--af-text-dim)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {resultInfo.tone === 'success' && <Check size={13} color="var(--af-accent)" />}
              {resultInfo.text}
            </span>
            <span style={{ flexShrink: 0, minWidth: 88, display: 'flex', justifyContent: 'flex-end' }}>
              {resultInfo.revealPath && canReveal && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleReveal(resultInfo.revealPath as string)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <FolderOpen size={12} />
                    {revealLabel}
                  </span>
                </Button>
              )}
            </span>
          </>
        ) : settings.kind === 'image' && selectedSocialPresets.length === 0 ? (
          <span style={{ color: 'var(--af-warm)' }}>勾选至少 1 个社媒画幅后可批量导出</span>
        ) : (
          <span />
        )}
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--af-space-2)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--af-space-2)' }}>
          <Button
            variant="primary"
            size="md"
            disabled={isBusy || currentFormatBlocked}
            onClick={() => void runSingle()}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
              <span style={{ width: 14, height: 14, display: 'inline-flex' }}>
                {busyAction === 'single' ? (
                  <LoaderCircle size={14} className="af-spin" />
                ) : (
                  <Download size={14} />
                )}
              </span>
              {primaryLabel}
            </span>
          </Button>

          {settings.kind === 'image' && (
            <>
              <Button
                variant="ghost"
                size="md"
                disabled={isBusy || !canUseClipboardWrite}
                onClick={() => void runCopyToClipboard()}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ width: 14, height: 14, display: 'inline-flex' }}>
                    {busyAction === 'copy' ? (
                      <LoaderCircle size={14} className="af-spin" />
                    ) : (
                      <Copy size={14} />
                    )}
                  </span>
                  复制到剪贴板
                </span>
              </Button>
              <Button
                variant="ghost"
                size="md"
                disabled={isBusy || selectedSocialPresets.length === 0}
                onClick={() => void runSocialPack()}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ width: 14, height: 14, display: 'inline-flex' }}>
                    {busyAction === 'social' ? (
                      <LoaderCircle size={14} className="af-spin" />
                    ) : (
                      <Images size={14} />
                    )}
                  </span>
                  社媒尺寸
                </span>
              </Button>
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--af-space-2)', flexShrink: 0 }}>
          {isBusy && busyAction !== 'copy' && (
            <>
              <Button variant="ghost" size="md" onClick={close}>
                后台运行
              </Button>
              <Button variant="danger" size="md" onClick={cancel}>
                取消导出
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <Modal open={open} title="导出作品" onClose={close} width={600} footer={footerNode}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--af-space-3)' }}>
        <Segmented
          value={settings.kind}
          options={KIND_OPTIONS}
          disabled={isBusy}
          onChange={(kind) => patchExport({ kind })}
        />

        {settings.kind === 'video' && !hasAnimation && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--af-space-2)',
              fontSize: 'var(--af-text-xs)',
              color: 'var(--af-warm)',
              padding: 'var(--af-space-1) var(--af-space-2)',
              borderRadius: 'var(--af-radius-sm)',
              background: 'var(--af-surface-2)',
            }}
          >
            <TriangleExclamationPoint size={13} />
            尚未设置起始/结束姿态或关键帧轨道，导出的视频将是静止画面
          </div>
        )}

        <ExportFormatFields exporting={isBusy} size={size} videoReason={videoReason} />

        <Slider
          label="画质"
          value={settings.quality}
          min={0.3}
          max={1}
          step={0.01}
          disabled={isBusy || (settings.kind === 'image' && settings.imageFormat === 'png')}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(quality) => patchExport({ quality })}
        />

        <Toggle
          label="透明背景"
          checked={settings.transparent}
          disabled={isBusy}
          onChange={(transparent) => patchExport({ transparent })}
        />
        {transparentNote && (
          <div
            style={{
              fontSize: 'var(--af-text-xs)',
              color: 'var(--af-warm)',
              marginTop: 'calc(var(--af-space-2) * -1)',
              lineHeight: 1.45,
            }}
          >
            {transparentNote}
          </div>
        )}

        <TextField
          label="文件名"
          value={settings.fileName}
          placeholder="vitrine-mockup"
          disabled={isBusy}
          onChange={(fileName) => patchExport({ fileName })}
        />

        {settings.kind === 'image' && (
          <div
            style={{
              borderTop: '1px solid var(--af-line)',
              paddingTop: 'var(--af-space-3)',
            }}
          >
            <div
              className="af-row"
              style={{ marginBottom: 'var(--af-space-1)' }}
            >
              <span className="af-label">社媒画幅（按需勾选）</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--af-space-1)' }}>
                <span
                  className="af-label"
                  style={{ marginRight: 'var(--af-space-1)', fontVariantNumeric: 'tabular-nums' }}
                >
                  已选 {selectedSocialPresets.length}/{SOCIAL_SIZE_PRESETS.length}
                </span>
                <button
                  type="button"
                  className="af-link-btn"
                  disabled={isBusy || selectedSocialPresets.length === SOCIAL_SIZE_PRESETS.length}
                  style={{ color: 'var(--af-accent)' }}
                  onClick={() => setSocialIds(SOCIAL_SIZE_PRESETS.map((p) => p.id))}
                >
                  全选
                </button>
                <button
                  type="button"
                  className="af-link-btn"
                  disabled={isBusy || selectedSocialPresets.length === 0}
                  style={{ color: 'var(--af-text-dim)' }}
                  onClick={() => setSocialIds([])}
                >
                  清空
                </button>
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--af-space-1)' }}>
              {SOCIAL_SIZE_PRESETS.map((p) => {
                const checked = socialIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    data-disabled={isBusy ? 'true' : 'false'}
                    className="af-social-row"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isBusy}
                      onChange={() => toggleSocialPreset(p.id)}
                      style={{
                        width: 14,
                        height: 14,
                        margin: 0,
                        accentColor: 'var(--af-accent)',
                        flexShrink: 0,
                        cursor: 'inherit',
                      }}
                    />
                    <span
                      style={{
                        width: 72,
                        flexShrink: 0,
                        fontSize: 'var(--af-text-sm)',
                        color: 'var(--af-text)',
                      }}
                    >
                      {p.name}
                    </span>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: 'var(--af-text-xs)',
                        color: 'var(--af-text-dim)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {p.platforms}
                    </span>
                    <span
                      className="af-mono"
                      style={{
                        fontSize: 'var(--af-text-2xs)',
                        color: 'var(--af-text-dim)',
                        flexShrink: 0,
                      }}
                    >
                      {p.aspect}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {isBusy && (
          <div>
            <div className="af-row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <span className="af-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <LoaderCircle size={12} className="af-spin" />
                {batchLabel
                  ? `正在处理 ${batchLabel}`
                  : busyAction === 'copy'
                    ? '正在渲染 PNG 并写入剪贴板'
                    : '正在渲染导出'}
              </span>
              <span
                className="af-value"
                style={{ fontFamily: 'var(--af-font-mono)', fontSize: 'var(--af-text-xs)' }}
              >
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
                  transition: 'width 120ms linear',
                }}
              />
            </div>
          </div>
        )}

      </div>
    </Modal>
  );
}
