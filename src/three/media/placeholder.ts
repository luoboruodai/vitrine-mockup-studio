/**
 * S08 media-mapping · 「Vitrine · 范样橱窗」默认占位贴图
 *
 * 视觉基调（对齐 CONTRACTS §0 / §4 设计 Token）：
 * - 骨白底（#f2efe9），不发贼光、与陶土/纸张材质自然融合；
 * - 细 1px 双层网格（次网格 + 每 4 格主网格）+ 内缩细框 + 四角裁切标记，独立杂志打样感；
 * - 居中等宽字体标签（自动缩字号防止溢出）+ 酸柠（#d8ff4a）小方块点睛；
 * - 底部等宽小字标注比例与品牌。
 *
 * 返回的纹理按 (label, aspect) 缓存共享，调用方**请勿**直接 dispose；
 * 如需释放全部占位贴图请调用 disposePlaceholderCache()。
 */

import * as THREE from 'three';

const PLACEHOLDER_LONG_EDGE = 1024;

const COLOR_BONE = '#f2efe9';
const COLOR_INK = '#141418';
const COLOR_DIM = '#66635d';
const COLOR_ACCENT = '#d8ff4a';
const COLOR_ACCENT_INK = '#111208';
const COLOR_GRID_MINOR = 'rgba(20, 20, 24, 0.06)';
const COLOR_GRID_MAJOR = 'rgba(20, 20, 24, 0.13)';
const COLOR_FRAME = 'rgba(20, 20, 24, 0.2)';
const COLOR_CROP_MARK = 'rgba(20, 20, 24, 0.34)';

const MONO_FONT_STACK =
  '"JetBrains Mono", "SF Mono", ui-monospace, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

const placeholderCache = new Map<string, THREE.Texture>();

function sanitizeAspect(aspect: number): number {
  return Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
}

function configureTexture<T extends THREE.Texture>(tex: T, name: string): T {
  tex.name = name;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  // 显式保持完整帧单位 UV 变换：居中采样 [0,1]×[0,1]，在槽位上不偏移、不裁切
  tex.center.set(0.5, 0.5);
  tex.rotation = 0;
  tex.repeat.set(1, 1);
  tex.offset.set(0, 0);
  tex.matrixAutoUpdate = true;
  tex.updateMatrix();
  tex.needsUpdate = true;
  return tex;
}

/** 无 DOM 环境（如 Node 单测）回退为 1×1 骨白 DataTexture，保证不抛错 */
function createHeadlessFallback(name: string): THREE.Texture {
  const data = new Uint8Array([0xf2, 0xef, 0xe9, 0xff]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  return configureTexture(tex, name);
}

/** 手绘字距的居中文本（不依赖兼容性不一的 ctx.letterSpacing） */
function drawTrackedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  trackingPx: number,
): void {
  const chars = Array.from(text);
  if (chars.length === 0) return;
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((sum, w) => sum + w, 0) + trackingPx * Math.max(0, chars.length - 1);

  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  let x = cx - totalWidth / 2;
  for (let i = 0; i < chars.length; i += 1) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + trackingPx;
  }
  ctx.textAlign = prevAlign;
}

function measureTrackedWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  trackingPx: number,
): number {
  const chars = Array.from(text);
  if (chars.length === 0) return 0;
  let total = trackingPx * (chars.length - 1);
  for (const ch of chars) total += ctx.measureText(ch).width;
  return total;
}

function formatAspectLabel(aspect: number): string {
  // 约分常见比例，无法约分时保留两位小数
  const known: [number, string][] = [
    [16 / 9, '16:9'],
    [9 / 16, '9:16'],
    [4 / 3, '4:3'],
    [3 / 4, '3:4'],
    [3 / 2, '3:2'],
    [2 / 3, '2:3'],
    [4 / 5, '4:5'],
    [5 / 4, '5:4'],
    [21 / 9, '21:9'],
    [1, '1:1'],
  ];
  for (const [value, text] of known) {
    if (Math.abs(aspect - value) < 0.01) return text;
  }
  return `${aspect.toFixed(2)}:1`;
}

function drawPlaceholderCanvas(label: string, aspect: number): HTMLCanvasElement {
  // 画布宽高比与槽位 aspect 一致，映射到 [0,1] UV 时 cover / contain 均居中完整显示、不裁切
  const width = aspect >= 1 ? PLACEHOLDER_LONG_EDGE : Math.max(64, Math.round(PLACEHOLDER_LONG_EDGE * aspect));
  const height = aspect >= 1 ? Math.max(64, Math.round(PLACEHOLDER_LONG_EDGE / aspect)) : PLACEHOLDER_LONG_EDGE;
  const shortEdge = Math.min(width, height);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // 1. 骨白底
  ctx.fillStyle = COLOR_BONE;
  ctx.fillRect(0, 0, width, height);

  // 2. 细线双层网格（0.5px 对齐保证 1px 线条锐利）
  const cell = Math.max(16, Math.round(shortEdge / 14));
  ctx.lineWidth = 1;
  for (let i = 0, x = 0; x <= width; i += 1, x = i * cell) {
    ctx.strokeStyle = i % 4 === 0 ? COLOR_GRID_MAJOR : COLOR_GRID_MINOR;
    ctx.beginPath();
    const px = Math.min(width - 0.5, x + 0.5);
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();
  }
  for (let i = 0, y = 0; y <= height; i += 1, y = i * cell) {
    ctx.strokeStyle = i % 4 === 0 ? COLOR_GRID_MAJOR : COLOR_GRID_MINOR;
    ctx.beginPath();
    const py = Math.min(height - 0.5, y + 0.5);
    ctx.moveTo(0, py);
    ctx.lineTo(width, py);
    ctx.stroke();
  }

  // 3. 内缩细框与四角裁切标记
  const inset = Math.max(8, Math.round(shortEdge * 0.045));
  ctx.strokeStyle = COLOR_FRAME;
  ctx.lineWidth = 1;
  ctx.strokeRect(inset + 0.5, inset + 0.5, width - inset * 2 - 1, height - inset * 2 - 1);

  const tick = Math.max(6, Math.round(shortEdge * 0.03));
  const tickOffset = Math.round(inset * 0.55);
  ctx.strokeStyle = COLOR_CROP_MARK;
  const corners: [number, number, number, number][] = [
    [tickOffset, tickOffset, 1, 1],
    [width - tickOffset, tickOffset, -1, 1],
    [tickOffset, height - tickOffset, 1, -1],
    [width - tickOffset, height - tickOffset, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + 0.5, cy + 0.5);
    ctx.lineTo(cx + dx * tick + 0.5, cy + 0.5);
    ctx.moveTo(cx + 0.5, cy + 0.5);
    ctx.lineTo(cx + 0.5, cy + dy * tick + 0.5);
    ctx.stroke();
  }

  // 4. 居中组合：酸柠小方块 + 等宽标签 + 比例副标
  const cx = width / 2;
  const cy = height / 2;

  const rawLabel = (label || '拖入图片或视频').trim();
  const maxTextWidth = (width - inset * 2) * 0.84;
  let fontSize = Math.max(12, Math.round(shortEdge * 0.078));
  let tracking = Math.max(1, Math.round(fontSize * 0.14));
  ctx.font = `600 ${fontSize}px ${MONO_FONT_STACK}`;
  while (fontSize > 10 && measureTrackedWidth(ctx, rawLabel, tracking) > maxTextWidth) {
    fontSize -= 1;
    tracking = Math.max(0.5, fontSize * 0.14);
    ctx.font = `600 ${fontSize}px ${MONO_FONT_STACK}`;
  }

  // 酸柠小方块（位于标签上方）
  const square = Math.max(8, Math.round(shortEdge * 0.042));
  const squareY = cy - fontSize * 0.9 - square * 1.8;
  ctx.fillStyle = COLOR_ACCENT;
  ctx.fillRect(Math.round(cx - square / 2), Math.round(squareY), square, square);
  ctx.strokeStyle = COLOR_ACCENT_INK;
  ctx.lineWidth = Math.max(1, Math.round(square * 0.08));
  ctx.strokeRect(
    Math.round(cx - square / 2) + 0.5,
    Math.round(squareY) + 0.5,
    square - 1,
    square - 1,
  );

  // 主标签
  ctx.fillStyle = COLOR_INK;
  ctx.textBaseline = 'middle';
  drawTrackedCenteredText(ctx, rawLabel, cx, cy, tracking);

  // 副标：比例 · VITRINE
  const subSize = Math.max(9, Math.round(fontSize * 0.42));
  const subTracking = Math.max(1, subSize * 0.22);
  ctx.font = `500 ${subSize}px ${MONO_FONT_STACK}`;
  ctx.fillStyle = COLOR_DIM;
  const subtitle = `${formatAspectLabel(aspect)} · VITRINE`;
  if (measureTrackedWidth(ctx, subtitle, subTracking) <= maxTextWidth) {
    drawTrackedCenteredText(ctx, subtitle, cx, cy + fontSize * 0.95 + subSize, subTracking);
  }

  return canvas;
}

/**
 * 生成（并缓存）一张默认占位贴图。
 *
 * @param label  居中显示的标签文字（如槽位名「屏幕」「海报正面」）
 * @param aspect 贴图区域宽高比 w/h（来自 MediaSlotSpec.aspect）
 */
export function createPlaceholderTexture(label: string, aspect: number): THREE.Texture {
  const safeAspect = sanitizeAspect(aspect);
  const safeLabel = label ?? '';
  const key = `${safeLabel}::${safeAspect.toFixed(4)}`;

  const cached = placeholderCache.get(key);
  if (cached) return cached;

  const name = `placeholder:${safeLabel || 'default'}`;
  const tex =
    typeof document === 'undefined'
      ? createHeadlessFallback(name)
      : configureTexture(new THREE.CanvasTexture(drawPlaceholderCanvas(safeLabel, safeAspect)), name);

  placeholderCache.set(key, tex);
  return tex;
}

/** 释放所有已缓存的占位贴图 */
export function disposePlaceholderCache(): void {
  for (const tex of placeholderCache.values()) {
    tex.dispose();
  }
  placeholderCache.clear();
}
