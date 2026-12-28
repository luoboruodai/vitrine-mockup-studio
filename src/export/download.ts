import type { SaveFileOptions } from '@/types/scene';
import type { ExportResult } from './frame';

/** 分块大小：避免 `String.fromCharCode(...bytes)` 在大文件上爆调用栈 */
const BASE64_CHUNK_SIZE = 0x8000;

/** 默认导出文件名前缀（Vitrine 品牌） */
const DEFAULT_EXPORT_PREFIX = 'vitrine-mockup';
/** 旧版默认导出前缀（场景默认值或旧工程仍可能传入） */
const LEGACY_EXPORT_PREFIX = 'artfan-mockup';

/** 默认导出文件名前缀品牌化：把旧 `artfan-mockup` 前缀替换为 `vitrine-mockup`，保留自定义名称与扩展名 */
function brandExportFileName(fileName: string, mime: string): string {
  const raw = (fileName ?? '').trim();
  if (!raw) {
    const mimeExt = mime.split('/')[1]?.toLowerCase() || 'png';
    const ext = mimeExt === 'jpeg' ? 'jpg' : mimeExt;
    return `${DEFAULT_EXPORT_PREFIX}.${ext}`;
  }
  const legacyPrefixRe = new RegExp(`^${LEGACY_EXPORT_PREFIX}(?=$|[.-])`, 'i');
  return legacyPrefixRe.test(raw) ? raw.replace(legacyPrefixRe, DEFAULT_EXPORT_PREFIX) : raw;
}

/** 把 ArrayBuffer 分块转成 base64 字符串 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    const chunk = bytes.subarray(i, i + BASE64_CHUNK_SIZE);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/** 根据文件名与 MIME 生成 Electron 保存对话框的扩展名过滤器 */
function buildFilters(fileName: string, mime: string): SaveFileOptions['filters'] {
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase();
  const labelMap: Record<string, string> = {
    png: 'PNG 图片',
    jpg: 'JPEG 图片',
    jpeg: 'JPEG 图片',
    webp: 'WebP 图片',
    mp4: 'MP4 视频',
    webm: 'WebM 视频',
    gif: 'GIF 动图',
    json: 'JSON 文件',
  };
  const filters: { name: string; extensions: string[] }[] = [];
  if (ext) {
    filters.push({ name: labelMap[ext] ?? `${ext.toUpperCase()} 文件`, extensions: [ext] });
  } else if (mime.startsWith('image/')) {
    filters.push({ name: '图片文件', extensions: [mime.slice(6)] });
  } else if (mime.startsWith('video/')) {
    filters.push({ name: '视频文件', extensions: [mime.slice(6)] });
  }
  filters.push({ name: '所有文件', extensions: ['*'] });
  return filters;
}

/**
 * 保存导出结果（默认文件名前缀使用 Vitrine 品牌 `vitrine-mockup`）。
 * - Electron 环境：通过 `window.vitrine.saveFile` 弹系统保存框并落盘，返回保存路径（取消则返回 `null`）
 * - 浏览器降级：触发 `<a download>` 下载，返回 `null`
 */
export async function downloadResult(res: ExportResult): Promise<string | null> {
  const bridge = typeof window !== 'undefined' ? window.vitrine : undefined;
  const fileName = brandExportFileName(res.fileName, res.mime);

  if (bridge?.isElectron && typeof bridge.saveFile === 'function') {
    const buffer = await res.blob.arrayBuffer();
    const result = await bridge.saveFile({
      defaultPath: fileName,
      filters: buildFilters(fileName, res.mime),
      dataBase64: arrayBufferToBase64(buffer),
    });
    if (!result || result.canceled || !result.filePath) return null;
    return result.filePath;
  }

  const url = URL.createObjectURL(res.blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    // 延迟释放，避免浏览器尚未读完 Blob 就被 revoke
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return null;
}
