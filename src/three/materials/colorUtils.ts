/**
 * Vitrine · 范样橱窗 色卡与调色工具（纯 TS，无 DOM / Three 依赖，供 3D 材质与 UI 色板共用）
 */

export interface PaletteSwatch {
  name: string;
  hex: string;
}

/** Vitrine · 范样橱窗 命名色常量（与全局设计 Token 呼应） */
export const VITRINE_COLORS = {
  /** 骨白：画廊墙面与主文字基调 */
  boneWhite: '#f2efe9',
  /** 陶土米：暖调陶土与沙丘展台 */
  clayBeige: '#e8dcc8',
  /** 鼠尾草绿：低饱和植物灰绿 */
  sageGreen: '#9aab94',
  /** 酸柠：唯一荧光强调色 */
  acidLime: '#d8ff4a',
  /** 钴蓝：独立杂志与海报高饱和蓝 */
  cobaltBlue: '#2447b8',
  /** 砖红：赤陶与印刷专色红 */
  brickRed: '#b8503c',
  /** 墨黑：非纯黑的深夜暖墨 */
  inkBlack: '#16161a',
  /** 暖灰：混凝土与次级文字灰 */
  warmGray: '#9b978f',
} as const;

/** Vitrine · 范样橱窗 标准色卡（供 UI ColorField / 材质面板直接复用） */
export const VITRINE_PALETTE: PaletteSwatch[] = [
  { name: '骨白', hex: VITRINE_COLORS.boneWhite },
  { name: '陶土米', hex: VITRINE_COLORS.clayBeige },
  { name: '鼠尾草绿', hex: VITRINE_COLORS.sageGreen },
  { name: '酸柠', hex: VITRINE_COLORS.acidLime },
  { name: '钴蓝', hex: VITRINE_COLORS.cobaltBlue },
  { name: '砖红', hex: VITRINE_COLORS.brickRed },
  { name: '墨黑', hex: VITRINE_COLORS.inkBlack },
  { name: '暖灰', hex: VITRINE_COLORS.warmGray },
];

/** 仅含 hex 的快捷数组（可直接传给 ColorField 的 presets） */
export const VITRINE_PALETTE_HEX: string[] = VITRINE_PALETTE.map((s) => s.hex);

type RgbTuple = [number, number, number];

const SHORT_HEX_RE = /^#([0-9a-fA-F]{3})$/;
const FULL_HEX_RE = /^#([0-9a-fA-F]{6})$/;

/** 规范化 #rgb / #rrggbb；非法输入回退到 fallback */
export function normalizeHex(input: string, fallback = '#ffffff'): string {
  const trimmed = input.trim();
  const short = SHORT_HEX_RE.exec(trimmed);
  const shortBody = short?.[1];
  if (shortBody) {
    const r = shortBody.charAt(0);
    const g = shortBody.charAt(1);
    const b = shortBody.charAt(2);
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  const fullBody = FULL_HEX_RE.exec(trimmed)?.[1];
  if (fullBody) {
    return `#${fullBody.toLowerCase()}`;
  }
  return fallback;
}

function parseHexRgb(hex: string): RgbTuple {
  const normalized = normalizeHex(hex);
  const n = Number.parseInt(normalized.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function channelToHex(v: number): string {
  const clamped = Math.max(0, Math.min(255, Math.round(v)));
  return clamped.toString(16).padStart(2, '0');
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${channelToHex(r)}${channelToHex(g)}${channelToHex(b)}`;
}

/** 在 sRGB 空间按 t ∈ [0, 1] 混合两个十六进制颜色 */
export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parseHexRgb(a);
  const [r2, g2, b2] = parseHexRgb(b);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

/**
 * 调整亮度（delta > 0 向白靠拢，delta < 0 向黑靠拢，范围 -1..1）。
 * 用于从基色自动推导 sheenColor / attenuationColor 等协调色。
 */
export function shiftLightness(hex: string, delta: number): string {
  const k = Math.max(-1, Math.min(1, delta));
  return k >= 0 ? mixHex(hex, '#ffffff', k) : mixHex(hex, '#000000', -k);
}
