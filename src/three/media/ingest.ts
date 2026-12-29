/**
 * S08 media-mapping · 素材导入与元数据探测
 *
 * - 支持浏览器 File（拖拽 / <input type="file">）与 dataURL 两种入口；
 * - 支持 Electron 环境下通过 window.vitrine.openMediaFiles() + readFileAsDataUrl() 导入本地文件；
 * - 图片读取真实宽高；长边超过 4096px 时自动用 OffscreenCanvas / Canvas 高质量降采样到 4096 以内
 *   再转为 dataURL，防止超出 GPU MAX_TEXTURE_SIZE 导致黑图或上下文丢失；
 * - 视频读取真实 videoWidth / videoHeight / duration，并等待首帧可解码；
 * - 所有临时 Image / video / objectURL 资源在结束时严格清理，无内存泄漏。
 */

import type { MediaAsset, MediaKind } from '@/types/scene';

/** GPU 纹理安全长边上限（px），超过则自动降采样 */
export const MAX_TEXTURE_EDGE = 4096;

/** 视频元数据探测超时（ms），防止损坏文件让 Promise 永久挂起 */
const VIDEO_PROBE_TIMEOUT_MS = 15_000;

/** 视频 loadedmetadata 后仍缺尺寸/时长时，继续等待 loadeddata / resize 的宽限时间（ms） */
const VIDEO_EXTRA_WAIT_MS = 3_000;

/** 降采样导出为有损格式时使用的质量 */
const DOWNSCALE_QUALITY = 0.92;

const IMAGE_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'svg', 'ico', 'tif', 'tiff',
]);

const VIDEO_EXTENSIONS = new Set([
  'mp4', 'webm', 'mov', 'm4v', 'ogv', 'ogg', 'mkv', 'avi',
]);

export interface IngestOptions {
  /** 已知文件字节数（例如 File.size 或 Electron 返回的 size） */
  sizeBytes?: number;
  /** 当 dataURL 未携带 MIME 时的类型提示 */
  mimeHint?: string;
}

function getExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx < 0 || idx === name.length - 1) return '';
  return name.slice(idx + 1).toLowerCase();
}

function parseDataUrlMime(dataUrl: string): string | null {
  const match = /^data:([^;,]+)[;,]/i.exec(dataUrl);
  return match ? match[1].toLowerCase() : null;
}

/** 根据 MIME 或文件扩展名判断媒体类型，无法识别时返回 null */
export function detectMediaKind(name: string, mime?: string | null): MediaKind | null {
  const m = (mime ?? '').toLowerCase().trim();
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('video/')) return 'video';
  const ext = getExtension(name);
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  return null;
}

/** 判断文件是否为受支持的图片或视频 */
export function isSupportedMediaFile(file: Pick<File, 'name' | 'type'>): boolean {
  return detectMediaKind(file.name, file.type) !== null;
}

function generateAssetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `asset_${crypto.randomUUID()}`;
  }
  return `asset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** 估算 dataURL 解码后的字节数 */
function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || commaIdx < 0) return dataUrl.length;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  if (/;base64$/i.test(header)) {
    const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((body.length * 3) / 4) - padding);
  }
  return body.length;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('读取文件失败：结果不是 dataURL'));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('读取文件失败'));
    };
    reader.onabort = () => {
      reject(new Error('读取文件已中断'));
    };
    reader.readAsDataURL(blob);
  });
}

function releaseImage(img: HTMLImageElement): void {
  img.onload = null;
  img.onerror = null;
  img.src = '';
}

/** 仅 http(s) 远程地址启用 CORS；file: / data: / blob: 不设 crossOrigin，避免打包版 file:// 加载失败或污染画布 */
function shouldUseAnonymousCors(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    if (shouldUseAnonymousCors(url)) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => {
      releaseImage(img);
      reject(new Error('无法解码图片文件'));
    };
    img.src = url;
  });
}

function pickDownscaleMime(mime: string | null, name: string): string {
  const ext = getExtension(name);
  if (mime === 'image/jpeg' || mime === 'image/jpg' || ext === 'jpg' || ext === 'jpeg') {
    return 'image/jpeg';
  }
  if (mime === 'image/webp' || ext === 'webp') {
    return 'image/webp';
  }
  // PNG / GIF / SVG / BMP / AVIF 等统一输出 PNG，无损且保留透明通道
  return 'image/png';
}

/**
 * 把图片降采样到 targetW × targetH 并导出为 dataURL。
 * 优先使用 OffscreenCanvas（不阻塞主线程布局），不可用时回退到隐藏 HTMLCanvasElement。
 */
async function downscaleImageToDataUrl(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  outputMime: string,
): Promise<string> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(targetW, targetH);
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('无法创建 OffscreenCanvas 2D 上下文');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const blob = await canvas.convertToBlob({ type: outputMime, quality: DOWNSCALE_QUALITY });
      return await readBlobAsDataUrl(blob);
    } finally {
      // 立即释放底层位图 backing store
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建 Canvas 2D 上下文');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL(outputMime, DOWNSCALE_QUALITY);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function ingestImage(
  name: string,
  dataUrl: string,
  mime: string | null,
  sizeBytes?: number,
): Promise<MediaAsset> {
  const img = await loadImageElement(dataUrl);
  try {
    const rawW = img.naturalWidth || img.width;
    const rawH = img.naturalHeight || img.height;
    if (rawW <= 0 || rawH <= 0) {
      throw new Error(`图片尺寸无效（${rawW}×${rawH}）：${name}`);
    }

    const longEdge = Math.max(rawW, rawH);
    if (longEdge <= MAX_TEXTURE_EDGE) {
      return {
        id: generateAssetId(),
        name,
        kind: 'image',
        url: dataUrl,
        width: rawW,
        height: rawH,
        sizeBytes: sizeBytes ?? estimateDataUrlBytes(dataUrl),
      };
    }

    // 长边超过 4096：等比缩放到 4096 以内，防止超出 GPU 纹理上限
    const scale = MAX_TEXTURE_EDGE / longEdge;
    const targetW = Math.max(1, Math.round(rawW * scale));
    const targetH = Math.max(1, Math.round(rawH * scale));
    const outputMime = pickDownscaleMime(mime, name);

    let downscaledUrl: string;
    try {
      downscaledUrl = await downscaleImageToDataUrl(img, targetW, targetH, outputMime);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new Error(`大图 ${rawW}×${rawH} 降采样失败（可能存在跨域限制）：${reason}`);
    }

    return {
      id: generateAssetId(),
      name,
      kind: 'image',
      url: downscaledUrl,
      width: targetW,
      height: targetH,
      sizeBytes: estimateDataUrlBytes(downscaledUrl),
    };
  } finally {
    releaseImage(img);
  }
}

interface VideoProbeResult {
  width: number;
  height: number;
  duration?: number;
}

function probeVideo(name: string, url: string): Promise<VideoProbeResult> {
  return new Promise<VideoProbeResult>((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    // 原先仅排除 file:// 会给 data:/blob: 设置 crossOrigin="anonymous"，打包版 file:// 页面下可能加载失败；
    // 统一仅对 http(s) 远程地址开启 CORS。
    if (shouldUseAnonymousCors(url)) {
      video.crossOrigin = 'anonymous';
    }
    video.style.display = 'none';

    let settled = false;
    let totalTimer: ReturnType<typeof setTimeout> | null = null;
    let extraTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = (): void => {
      // 先清定时器与事件监听，再清空 src 并 load()，防止清理触发的 emptied/error 二次进入回调
      if (totalTimer !== null) clearTimeout(totalTimer);
      if (extraTimer !== null) clearTimeout(extraTimer);
      totalTimer = null;
      extraTimer = null;
      video.removeEventListener('loadedmetadata', onMetadata);
      video.removeEventListener('loadeddata', onFrameReady);
      video.removeEventListener('canplay', onFrameReady);
      video.removeEventListener('resize', onFrameReady);
      video.removeEventListener('durationchange', onFrameReady);
      video.removeEventListener('error', onError);
      try {
        video.pause();
      } catch {
        // 忽略
      }
      video.removeAttribute('src');
      try {
        video.load();
      } catch {
        // 忽略
      }
    };

    const hasCompleteInfo = (): boolean =>
      video.videoWidth > 0 &&
      video.videoHeight > 0 &&
      Number.isFinite(video.duration) &&
      video.duration >= 0;

    const describeInfo = (): string =>
      `videoWidth=${video.videoWidth}, videoHeight=${video.videoHeight}, ` +
      `duration=${String(video.duration)}, readyState=${video.readyState}`;

    const succeed = (): void => {
      if (settled || !hasCompleteInfo()) return;
      settled = true;
      // 只返回探测到的真实宽高/时长，绝不伪造 1920×1080 掩盖元数据缺失
      const width = video.videoWidth;
      const height = video.videoHeight;
      const duration = video.duration;
      cleanup();
      resolve({ width, height, duration });
    };

    const fail = (message: string): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };

    function onFrameReady(): void {
      if (hasCompleteInfo()) succeed();
    }

    function onMetadata(): void {
      if (hasCompleteInfo()) {
        succeed();
        return;
      }
      // 部分容器在 loadedmetadata 时 videoWidth/duration 仍为 0/Infinity，给首帧解码/尺寸更新一段宽限；
      // 宽限到期仍缺真实尺寸或时长则明确报错，不能永久挂起或写入假尺寸。
      if (extraTimer !== null) clearTimeout(extraTimer);
      extraTimer = setTimeout(() => {
        if (hasCompleteInfo()) {
          succeed();
        } else {
          fail(`视频元数据不完整（${describeInfo()}）：${name}`);
        }
      }, VIDEO_EXTRA_WAIT_MS);
    }

    function onError(): void {
      const code = video.error?.code;
      fail(`无法解码视频文件：${name}${code ? `（MediaError code=${code}）` : ''}（${describeInfo()}）`);
    }

    totalTimer = setTimeout(() => {
      fail(`读取视频信息超时（${VIDEO_PROBE_TIMEOUT_MS / 1000}s 未获得完整宽高/时长，${describeInfo()}）：${name}`);
    }, VIDEO_PROBE_TIMEOUT_MS);

    video.addEventListener('loadedmetadata', onMetadata);
    video.addEventListener('loadeddata', onFrameReady);
    video.addEventListener('canplay', onFrameReady);
    video.addEventListener('resize', onFrameReady);
    video.addEventListener('durationchange', onFrameReady);
    video.addEventListener('error', onError);

    try {
      video.src = url;
      video.load();
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      fail(`视频元数据加载异常：${name}（${reason}）`);
    }
  });
}

async function ingestVideo(
  name: string,
  dataUrl: string,
  sizeBytes?: number,
): Promise<MediaAsset> {
  const info = await probeVideo(name, dataUrl);
  return {
    id: generateAssetId(),
    name,
    kind: 'video',
    url: dataUrl,
    width: info.width,
    height: info.height,
    duration: info.duration,
    sizeBytes: sizeBytes ?? estimateDataUrlBytes(dataUrl),
  };
}

/**
 * 把本地 File 读成 MediaAsset（含图片真实尺寸 / 视频尺寸与时长）。
 * 统一转为 dataURL 存储，保证工程文件保存后再次打开仍可还原素材。
 */
export async function ingestFile(file: File): Promise<MediaAsset> {
  const kind = detectMediaKind(file.name, file.type);
  if (!kind) {
    throw new Error(`不支持的文件格式：${file.name}（仅支持图片与视频）`);
  }
  const dataUrl = await readBlobAsDataUrl(file);
  return ingestDataUrl(file.name, dataUrl, {
    sizeBytes: file.size,
    mimeHint: file.type || undefined,
  });
}

/**
 * 把 dataURL 解析成 MediaAsset（含图片真实尺寸、超长边自动降采样、视频尺寸与时长）。
 */
export async function ingestDataUrl(
  name: string,
  dataUrl: string,
  options: IngestOptions = {},
): Promise<MediaAsset> {
  const mime = parseDataUrlMime(dataUrl) ?? options.mimeHint ?? null;
  const kind = detectMediaKind(name, mime);
  if (!kind) {
    throw new Error(`不支持的媒体格式：${name}（仅支持图片与视频）`);
  }
  if (kind === 'image') {
    return ingestImage(name, dataUrl, mime, options.sizeBytes);
  }
  return ingestVideo(name, dataUrl, options.sizeBytes);
}

/**
 * Electron 环境下弹出系统文件选择框导入本地图片/视频。
 * 非 Electron 环境、用户取消选择时返回空数组；单个文件失败不会中断其余文件导入。
 */
export async function ingestFromElectron(): Promise<MediaAsset[]> {
  const bridge = typeof window !== 'undefined' ? window.vitrine : undefined;
  if (!bridge?.isElectron) return [];

  const picked = await bridge.openMediaFiles();
  if (picked.canceled || !picked.files || picked.files.length === 0) return [];

  const assets: MediaAsset[] = [];
  // 逐个读取，避免同时把多份大文件转成 base64 造成内存尖峰
  for (const file of picked.files) {
    try {
      const dataUrl = await bridge.readFileAsDataUrl(file.path);
      const asset = await ingestDataUrl(file.name, dataUrl, { sizeBytes: file.size });
      assets.push(asset);
    } catch (err) {
      console.warn(`[media/ingest] 导入本地文件失败：${file.name}`, err);
    }
  }
  return assets;
}
