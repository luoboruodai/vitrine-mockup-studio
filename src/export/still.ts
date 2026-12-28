import type { ExportSettings, ImageFormat } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { getActiveCanvas, renderFrameAt } from '@/three/stage';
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
    const sourceCanvas = getActiveCanvas();
    if (!sourceCanvas) {
      throw new Error('画布尚未就绪，请等待 3D 场景加载完成后再导出');
    }

    const format: ImageFormat = settings.imageFormat ?? 'png';
    const mime = IMAGE_MIME[format];
    const viewport = getViewportSize(sourceCanvas);
    const { width, height } = computeExportSize(
      settings.longEdge,
      store.aspect,
      viewport.width,
      viewport.height,
    );

    // 精确重绘当前播放头，避免 WebGL preserveDrawingBuffer=false 时抓到空白帧。
    // renderFrameAt 返回后必须立刻读画布，不能再等一个 rAF（合成器可能已经清空 drawing buffer）。
    if (sourceCanvas.width === 0 || sourceCanvas.height === 0) {
      await nextAnimationFrame();
    }
    await renderFrameAt(store.playhead);

    const { canvas, ctx } = createCompositeCanvas(width, height);
    const keepAlpha = Boolean(settings.transparent) && formatSupportsAlpha(format);

    ctx.clearRect(0, 0, width, height);
    if (!keepAlpha) {
      ctx.fillStyle = store.backdrop.color || '#101014';
      ctx.fillRect(0, 0, width, height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, width, height);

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
