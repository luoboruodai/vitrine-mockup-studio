import type { TextLayer } from '@/types/scene';

export type AnyCanvas2DContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const CSS_GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
]);

const DEG2RAD = Math.PI / 180;

/** 给带空格的字体名加引号，避免 ctx.font 解析失败 */
function formatFontFamily(family: string): string {
  const trimmed = (family || '').trim();
  if (!trimmed) return 'sans-serif';
  if (CSS_GENERIC_FAMILIES.has(trimmed.toLowerCase())) return trimmed;
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((part) => formatFontFamily(part))
      .join(', ');
  }
  if (/^["'].*["']$/.test(trimmed)) return trimmed;
  return /\s/.test(trimmed) ? `"${trimmed}"` : trimmed;
}

/** 圆角矩形路径（手写实现，兼容无 ctx.roundRect 的环境） */
function roundRectPath(
  ctx: AnyCanvas2DContext,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * 设置字距（em → px）。Chromium 99+ 支持 Canvas 2D `letterSpacing`，
 * 不支持的环境静默跳过（不影响其余排版）。
 */
function setLetterSpacing(ctx: AnyCanvas2DContext, px: number): void {
  const target = ctx as unknown as { letterSpacing?: string };
  if (typeof target.letterSpacing === 'string' || 'letterSpacing' in target) {
    try {
      target.letterSpacing = `${px}px`;
    } catch {
      // 某些旧环境 letterSpacing 只读，忽略
    }
  }
}

/**
 * 把 2D 文字图层合成到导出画布上。
 *
 * 坐标与尺寸规则：
 * - `x` / `y` 为相对画布的归一化坐标（0..1），`y` 为文字块顶部，`x` 由 `align` 决定水平锚点
 * - 字号、字距、描边、底衬内边距按 `min(目标宽/视口宽, 目标高/视口高)` 等比缩放，
 *   这样同一套排版在 16:9 / 1:1 / 9:16 / 4:5 之间切换时不会溢出或比例失衡
 * - `patches` 用于视频逐帧导出时叠加 S09 `evaluateAt()` 算出的文字动画补丁
 */
export function drawTextLayers(
  ctx: AnyCanvas2DContext,
  layers: readonly TextLayer[],
  targetWidth: number,
  targetHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  patches?: Record<string, Partial<TextLayer>>,
): void {
  if (!layers.length) return;

  const vw = viewportWidth > 0 ? viewportWidth : targetWidth;
  const vh = viewportHeight > 0 ? viewportHeight : targetHeight;
  const scale = Math.max(0.05, Math.min(targetWidth / vw, targetHeight / vh));

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  for (const base of layers) {
    if (!base.visible) continue;
    const patch = patches?.[base.id];
    const layer: TextLayer = patch ? { ...base, ...patch } : base;
    if (!layer.visible) continue;

    const rawText = layer.uppercase ? layer.text.toUpperCase() : layer.text;
    if (!rawText) continue;
    const lines = rawText.split(/\r?\n/);

    const fontSize = Math.max(1, layer.fontSize * scale);
    const lineStep = fontSize * Math.max(0.2, layer.lineHeight);
    const letterSpacingPx = layer.letterSpacing * fontSize;
    const strokeWidth = Math.max(0, layer.strokeWidth * scale);
    const padding = Math.max(0, layer.backdropPadding * scale);
    const opacity = Math.min(1, Math.max(0, layer.opacity));
    if (opacity <= 0) continue;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.font = `${Math.round(layer.fontWeight)} ${fontSize}px ${formatFontFamily(layer.fontFamily)}`;
    ctx.textAlign = layer.align;
    ctx.textBaseline = 'top';
    setLetterSpacing(ctx, letterSpacingPx);

    let maxLineWidth = 0;
    for (const line of lines) {
      const w = ctx.measureText(line).width;
      if (w > maxLineWidth) maxLineWidth = w;
    }
    const blockHeight = (lines.length - 1) * lineStep + fontSize;

    ctx.translate(layer.x * targetWidth, layer.y * targetHeight);
    if (layer.rotation) {
      ctx.rotate(layer.rotation * DEG2RAD);
    }

    // 垂直锚点与 DOM 预览（TextOverlayLayer 的 translateY(-50%) + transformOrigin: center）保持一致：
    // 锚点位于文字块垂直中心，旋转同样绕中心进行，保证预览与导出逐像素对齐
    const blockTop = -blockHeight / 2;

    // 底衬（海报 / 杂志风色块）
    if (layer.backdropOpacity > 0 && maxLineWidth > 0) {
      let boxLeft = 0;
      if (layer.align === 'center') boxLeft = -maxLineWidth / 2;
      else if (layer.align === 'right') boxLeft = -maxLineWidth;

      ctx.save();
      ctx.globalAlpha = opacity * Math.min(1, Math.max(0, layer.backdropOpacity));
      ctx.fillStyle = layer.backdropColor;
      roundRectPath(
        ctx,
        boxLeft - padding,
        blockTop - padding,
        maxLineWidth + padding * 2,
        blockHeight + padding * 2,
        Math.min(padding * 0.6, fontSize * 0.25),
      );
      ctx.fill();
      ctx.restore();
    }

    // 描边先画、填充后画，避免描边吃字
    for (let i = 0; i < lines.length; i++) {
      const y = blockTop + i * lineStep;
      const line = lines[i];
      if (strokeWidth > 0) {
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = strokeWidth * 2;
        ctx.strokeStyle = layer.strokeColor;
        ctx.strokeText(line, 0, y);
      }
      ctx.fillStyle = layer.color;
      ctx.fillText(line, 0, y);
    }

    ctx.restore();
  }

  ctx.restore();
}
