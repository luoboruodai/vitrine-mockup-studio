import type { AnyCanvas2DContext } from './textOverlay';

/** 导出结果（CONTRACTS §3.5） */
export interface ExportResult {
  blob: Blob;
  fileName: string;
  mime: string;
  width: number;
  height: number;
  durationMs: number;
}

export type CompositeCanvas = OffscreenCanvas | HTMLCanvasElement;

export interface CompositeTarget {
  canvas: CompositeCanvas;
  ctx: AnyCanvas2DContext;
}

/**
 * 创建离屏合成画布（优先 OffscreenCanvas，降级为隐藏 HTMLCanvasElement）。
 * `willReadFrequently` 用于 GIF / 透明 WebM 这类需要逐帧 `getImageData` 的路径。
 */
export function createCompositeCanvas(
  width: number,
  height: number,
  willReadFrequently = false,
): CompositeTarget {
  const opts: CanvasRenderingContext2DSettings = { willReadFrequently };
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', opts);
    if (!ctx) throw new Error('无法创建 2D 离屏画布上下文');
    return { canvas, ctx };
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', opts);
  if (!ctx) throw new Error('无法创建 2D 画布上下文');
  return { canvas, ctx };
}


/** 读取视口 CSS 尺寸（用于 'auto' 画幅与文字图层等比缩放） */
export function getViewportSize(sourceCanvas: HTMLCanvasElement | null): {
  width: number;
  height: number;
} {
  if (sourceCanvas) {
    const rect = sourceCanvas.getBoundingClientRect();
    const w = Math.round(rect.width) || sourceCanvas.clientWidth;
    const h = Math.round(rect.height) || sourceCanvas.clientHeight;
    if (w > 0 && h > 0) return { width: w, height: h };
    if (sourceCanvas.width > 0 && sourceCanvas.height > 0) {
      return { width: sourceCanvas.width, height: sourceCanvas.height };
    }
  }
  if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerHeight > 0) {
    return { width: window.innerWidth, height: window.innerHeight };
  }
  return { width: 1920, height: 1080 };
}

/** 等待下一帧重绘完成，确保 WebGL drawing buffer 有效 */
export function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });
}

/** 把 Uint8Array 拷贝进独立的 ArrayBuffer 再包成 Blob，规避 SharedArrayBuffer / 偏移量问题 */
export function bytesToBlob(bytes: Uint8Array, mime: string): Blob {
  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  copy.set(bytes);
  return new Blob([copy.buffer], { type: mime });
}

/** 清理文件名中的非法字符，并保证扩展名与格式一致（不重复追加） */
export function normalizeFileName(rawName: string, ext: string): string {
  const cleaned = (rawName || 'artfan-mockup')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .trim()
    .replace(/\.+$/, '');
  const base = cleaned || 'artfan-mockup';
  const suffix = `.${ext}`;
  if (base.toLowerCase().endsWith(suffix.toLowerCase())) return base;
  // 去掉已有的图片/视频扩展名再拼接目标扩展名
  const stripped = base.replace(/\.(png|jpe?g|webp|mp4|webm|gif)$/i, '');
  return `${stripped || 'artfan-mockup'}${suffix}`;
}

/** 构造取消异常（统一 AbortError 语义，UI 可据此静默处理） */
export function createAbortError(message = '导出已取消'): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException(message, 'AbortError');
  }
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createAbortError();
}
