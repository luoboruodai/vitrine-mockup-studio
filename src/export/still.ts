import type { ExportSettings, ImageFormat, MediaAsset } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { getActiveCanvas, renderFrameAt } from '@/three/stage';
import { getModelErrorSummary, hasModelErrorBlockingExport } from '@/three/ModelErrorBoundary';
import {
  collectVisibleAssetIds,
  getMediaTextureSnapshot,
  waitForMediaSettled,
  type MediaLoadFailure,
} from '@/three/media';
import { computeExportSize } from './sizing';
import { drawTextLayers } from './textOverlay';
import {
  createCompositeCanvas,
  getViewportSize,
  nextAnimationFrame,
  normalizeFileName,
  type CompositeCanvas,
  type ExportResult,
} from './frame';

const IMAGE_MIME: Record<ImageFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const IMAGE_EXT: Record<ImageFormat, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
};

/** 该图片格式是否支持 alpha 通道 */
function formatSupportsAlpha(format: ImageFormat): boolean {
  return format === 'png' || format === 'webp';
}

/** 导出前等待素材进入终态的超时时间（毫秒），与媒体门禁契约对齐 */
const EXPORT_MEDIA_WAIT_TIMEOUT_MS = 8000;

const VIDEO_SOURCE_RE = /\.(mp4|mov|webm|m4v|ogv|avi|mkv|mpg|mpeg)(?:$|[?#])/i;

/** 当 S1 未提供可读原因时的中文兜底说明 */
function fallbackFailureReason(code: MediaLoadFailure['code']): string {
  switch (code) {
    case 'permission-denied':
      return '无法读取本地文件，可能被 macOS 隐私权限拦截';
    case 'not-found':
      return '文件不存在或已被移动';
    case 'decode-error':
      return '媒体解码失败，编码格式可能不受支持';
    case 'timeout':
      return `加载超时（${EXPORT_MEDIA_WAIT_TIMEOUT_MS / 1000} 秒内未就绪）`;
    default:
      return '未知加载错误';
  }
}

/** 判断失败素材是否为视频：优先查 store.assets 的 kind，缺失时按文件名 / URL 扩展名兜底 */
function isVideoFailure(failure: MediaLoadFailure, asset: MediaAsset | undefined): boolean {
  if (asset) return asset.kind === 'video';
  return VIDEO_SOURCE_RE.test(failure.name || '') || VIDEO_SOURCE_RE.test(failure.url || '');
}

/**
 * 导出抓帧前的素材门禁：
 * 等待被引用素材进入终态（ready / error），失败素材逐一弹 toast 指明具体素材与原因。
 * 任一视频素材失败或全部被引用素材失败时抛错中止导出（不产出空白成片）；
 * 仅部分图片失败时提示后继续导出。
 */
async function ensureExportMediaReady(): Promise<void> {
  const assetIds = collectVisibleAssetIds();
  if (assetIds.length === 0) return;

  const reported = await waitForMediaSettled(assetIds, EXPORT_MEDIA_WAIT_TIMEOUT_MS);
  const reportedById = new Map<string, MediaLoadFailure>();
  for (const item of reported ?? []) {
    if (!reportedById.has(item.assetId)) reportedById.set(item.assetId, item);
  }

  const assetById = new Map<string, MediaAsset>();
  for (const a of useSceneStore.getState().assets) assetById.set(a.id, a);

  // waitForMediaSettled 超时出口已会补记未就绪素材；这里再按快照复核一次作为兜底，
  // 确保任何仍未 ready 的素材都被按超时未就绪处理，不会抓出空白贴图。
  const failures: MediaLoadFailure[] = [];
  for (const id of assetIds) {
    const hit = reportedById.get(id);
    if (hit) {
      failures.push(hit);
      continue;
    }
    const snap = getMediaTextureSnapshot(id);
    if (snap.status === 'ready') continue;
    const asset = assetById.get(id);
    failures.push({
      assetId: id,
      name: asset?.name ?? id,
      url: asset?.url ?? '',
      code: snap.status === 'error' ? 'unknown' : 'timeout',
      message: fallbackFailureReason(snap.status === 'error' ? 'unknown' : 'timeout'),
    });
  }

  if (failures.length === 0) return;

  const failedIds = new Set<string>();
  const details: string[] = [];
  let hasVideoFailure = false;

  for (const failure of failures) {
    failedIds.add(failure.assetId);
    const asset = assetById.get(failure.assetId);
    const name = asset?.name || failure.name || failure.assetId;
    const reason = failure.message ? failure.message : fallbackFailureReason(failure.code);
    useSceneStore.getState().toast(`素材 ${name} 加载失败：${reason}`, 'error');

    if (isVideoFailure(failure, asset)) hasVideoFailure = true;
    details.push(`${name}：${reason}`);
  }

  const allFailed = assetIds.length > 0 && assetIds.every((id) => failedIds.has(id));
  if (hasVideoFailure || allFailed) {
    const summary = hasVideoFailure
      ? allFailed
        ? '全部被引用的素材均加载失败（含视频素材），已中止导出以避免产出空白成片'
        : '视频素材加载失败，已中止导出以避免产出空白成片'
      : '全部被引用的素材均加载失败，已中止导出以避免产出空白图片';
    throw new Error(`${summary}。失败明细：${details.join('；')}`);
  }
}

function canvasToBlob(
  canvas: CompositeCanvas,
  mime: string,
  quality?: number,
): Promise<Blob> {
  if ('convertToBlob' in canvas) {
    return canvas.convertToBlob(quality === undefined ? { type: mime } : { type: mime, quality });
  }
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('图片编码失败：浏览器未返回有效数据'));
      },
      mime,
      quality,
    );
  });
}

/** 模型存在阻断导出的未恢复错误时立即抛可读错误（走 exportStill 既有 finally 复位 exporting 与姿态） */
function throwIfModelErrorBlocksExport(): void {
  if (!hasModelErrorBlockingExport()) return;
  throw new Error(
    `${getModelErrorSummary()}，已中止导出以避免产出缺件画面，请先重试恢复模型`,
  );
}

/**
 * 导出单帧静帧图（PNG / JPEG / WebP）。
 *
 * 流程：刷新当前播放头对应的 3D 帧 → 离屏重采样到目标偶数尺寸 →
 * 按需铺底色或保留 alpha → 2D 合成文字图层 → 编码为 Blob。
 */
export async function exportStill(settings: ExportSettings): Promise<ExportResult> {
  const startedAt = performance.now();
  const store = useSceneStore.getState();
  store.setExporting(true, 0);

  try {
    // 记录导出开始时的初始画布身份，抓帧后与当前活动画布比对
    const initialSourceCanvas = getActiveCanvas();
    if (!initialSourceCanvas) {
      throw new Error('画布尚未就绪，请等待 3D 场景加载完成后再导出');
    }

    // 抓帧前先等媒体贴图就绪；若视频素材或全部素材失败则在此中止，finally 会复位 exporting
    await ensureExportMediaReady();
    throwIfModelErrorBlocksExport();

    const format: ImageFormat = settings.imageFormat ?? 'png';
    const mime = IMAGE_MIME[format];
    const viewport = getViewportSize(initialSourceCanvas);
    const { width, height } = computeExportSize(
      settings.longEdge,
      store.aspect,
      viewport.width,
      viewport.height,
    );

    // 精确重绘当前播放头，避免 WebGL preserveDrawingBuffer=false 时抓到空白帧。
    // renderFrameAt 返回后必须立刻读画布，不能再等一个 rAF（合成器可能已经清空 drawing buffer）。
    if (initialSourceCanvas.width === 0 || initialSourceCanvas.height === 0) {
      await nextAnimationFrame();
    }
    await renderFrameAt(store.playhead);
    // 渲染后、离屏绘制前复查模型阻断状态：若渲染期间模型抛错降级，立即中止且不读缓存画布
    throwIfModelErrorBlocksExport();

    // 上下文丢失硬重建会替换活动 <canvas>；先查模型阻断（其守卫也会让 getter 返回 null），
    // 再核对当前活动画布身份，变化或为 null 都立即中止，绝不 drawImage 旧画布。
    const currentCanvas = getActiveCanvas();
    if (!currentCanvas || currentCanvas !== initialSourceCanvas) {
      throw new Error(
        '导出期间 3D 画布已重建或暂不可用（可能因图形上下文丢失），已中止导出以避免输出旧帧或黑帧，请稍后重试',
      );
    }

    const { canvas, ctx } = createCompositeCanvas(width, height);
    const keepAlpha = Boolean(settings.transparent) && formatSupportsAlpha(format);

    ctx.clearRect(0, 0, width, height);
    if (!keepAlpha) {
      ctx.fillStyle = store.backdrop.color || '#101014';
      ctx.fillRect(0, 0, width, height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(currentCanvas, 0, 0, width, height);

    // 文字图层是 DOM 覆盖层，不在 WebGL 画布内，必须在这里 2D 合成进成片
    drawTextLayers(
      ctx,
      store.textLayers,
      width,
      height,
      viewport.width,
      viewport.height,
    );

    const quality = format === 'png' ? undefined : Math.min(1, Math.max(0.05, settings.quality));
    const blob = await canvasToBlob(canvas, mime, quality);

    store.setExporting(true, 1);

    return {
      blob,
      fileName: normalizeFileName(settings.fileName, IMAGE_EXT[format]),
      mime,
      width,
      height,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } finally {
    useSceneStore.getState().setExporting(false);
  }
}
