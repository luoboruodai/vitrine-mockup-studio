import type { AspectPresetId } from '@/types/scene';

/** 导出长边上限（像素）。超过 4096 会触发大量硬编/软编回退与显存峰值。 */
export const MAX_EXPORT_EDGE = 4096;
/** 导出最短边下限（像素）。 */
export const MIN_EXPORT_EDGE = 2;

/** 内置画幅预设的宽高比（w / h） */
export const ASPECT_RATIOS: Record<Exclude<AspectPresetId, 'auto'>, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:5': 4 / 5,
  '3:4': 3 / 4,
  '21:9': 21 / 9,
  '4:3': 4 / 3,
};

const clamp = (v: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, v));

/** 向下取最近的偶数，并夹在 [MIN_EXPORT_EDGE, MAX_EXPORT_EDGE] 内 */
export function toEven(value: number): number {
  if (!Number.isFinite(value)) return MIN_EXPORT_EDGE;
  const even = Math.round(value / 2) * 2;
  const clamped = clamp(even, MIN_EXPORT_EDGE, MAX_EXPORT_EDGE);
  // MAX_EXPORT_EDGE 本身是偶数，MIN_EXPORT_EDGE 也是偶数，这里再兜底一次
  return clamped % 2 === 0 ? clamped : clamped - 1;
}

/**
 * 解析画幅字符串为宽高比（w / h）。
 * - `'auto'` 使用视口宽高比
 * - 预设 `'16:9' | '9:16' | '1:1' | '4:5' | '3:4' | '21:9' | '4:3'`
 * - 兼容任意 `'W:H'` 写法（如 `'3:2'`）
 */
export function parseAspectRatio(aspect: string, viewportW: number, viewportH: number): number {
  if (aspect === 'auto' || !aspect) {
    if (viewportW > 0 && viewportH > 0) return viewportW / viewportH;
    return 16 / 9;
  }
  if (aspect in ASPECT_RATIOS) {
    return ASPECT_RATIOS[aspect as Exclude<AspectPresetId, 'auto'>];
  }
  const match = /^\s*(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)\s*$/.exec(aspect);
  if (match) {
    const w = Number(match[1]);
    const h = Number(match[2]);
    if (w > 0 && h > 0) return w / h;
  }
  return 16 / 9;
}

/**
 * 计算导出像素尺寸。
 *
 * - 长边 = `longEdge`（夹在 [2, 4096]）
 * - 短边按画幅比例推算
 * - 宽高**强制为偶数**（H.264 / VP9 等 4:2:0 编码器要求偶数宽高），且不超过 4096
 */
export function computeExportSize(
  longEdge: number,
  aspect: string,
  viewportW: number,
  viewportH: number,
): { width: number; height: number } {
  const safeLongEdge = clamp(
    Number.isFinite(longEdge) ? longEdge : 1920,
    MIN_EXPORT_EDGE,
    MAX_EXPORT_EDGE,
  );
  const ratio = parseAspectRatio(aspect, viewportW, viewportH);

  let rawW: number;
  let rawH: number;
  if (ratio >= 1) {
    rawW = safeLongEdge;
    rawH = safeLongEdge / ratio;
  } else {
    rawH = safeLongEdge;
    rawW = safeLongEdge * ratio;
  }

  const width = toEven(rawW);
  const height = toEven(rawH);
  return { width, height };
}
