/**
 * S11 `ui-panels` — 面板共享常量与文案（简体中文）
 * 只依赖主控类型契约 `@/types/scene`，不引入兄弟席位实现。
 */

import type {
  AspectPresetId,
  EasingId,
  HdriPresetId,
  MockupCategory,
  QualityPresetId,
  TextLayer,
} from '@/types/scene';
import { CATEGORY_LABELS } from '@/three/registry';

export interface Option<T extends string = string> {
  value: T;
  label: string;
}

/** 顶部画幅切换：8 项全量，中文 + 比例 */
export const ASPECT_OPTIONS: Option<AspectPresetId>[] = [
  { value: 'auto', label: '画幅 · 自适应' },
  { value: '16:9', label: '横屏 · 16:9' },
  { value: '9:16', label: '竖屏 · 9:16' },
  { value: '1:1', label: '方形 · 1:1' },
  { value: '4:5', label: '社媒 · 4:5' },
  { value: '3:4', label: '小红书 · 3:4' },
  { value: '21:9', label: '宽银幕 · 21:9' },
  { value: '4:3', label: '经典 · 4:3' },
];

export const QUALITY_OPTIONS: Option<QualityPresetId>[] = [
  { value: 'draft', label: '流畅' },
  { value: 'hd', label: '高清' },
  { value: 'ultra', label: '超清' },
];

export const QUALITY_LABELS: Record<QualityPresetId, string> = {
  draft: '流畅',
  hd: '高清',
  ultra: '超清',
};

export const CATEGORY_OPTIONS: Option<string>[] = [
  { value: 'all', label: '全部' },
  ...(Object.keys(CATEGORY_LABELS) as MockupCategory[]).map((c) => ({
    value: c,
    label: CATEGORY_LABELS[c],
  })),
];

/** 文字排版字体（值写入 TextLayer.fontFamily） */
export const FONT_OPTIONS: Option[] = [
  { value: 'Space Grotesk', label: 'Space Grotesk · 几何无衬线' },
  { value: 'Playfair Display', label: 'Playfair Display · 杂志衬线' },
  { value: 'Bebas Neue', label: 'Bebas Neue · 窄体标题' },
  { value: 'Inter', label: 'Inter · 中性正文' },
  { value: 'Roboto Mono', label: 'Roboto Mono · 等宽规格' },
  { value: 'Noto Sans SC', label: '思源黑体 · 中文' },
];

/** 将 fontFamily 映射为带回退的 CSS 字体栈 */
export const FONT_STACKS: Record<string, string> = {
  'Space Grotesk': '"Space Grotesk", "Inter", system-ui, sans-serif',
  'Playfair Display': '"Playfair Display", "Songti SC", Georgia, serif',
  'Bebas Neue': '"Bebas Neue", Impact, "Arial Narrow", sans-serif',
  Inter: '"Inter", system-ui, -apple-system, sans-serif',
  'Roboto Mono': '"Roboto Mono", "SFMono-Regular", Menlo, monospace',
  'Noto Sans SC': '"Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
};

export function fontStackOf(family: string): string {
  return FONT_STACKS[family] ?? `"${family}", var(--af-font-sans, system-ui, sans-serif)`;
}

export const FONT_WEIGHT_OPTIONS: Option[] = [
  { value: '300', label: '300 · 细体' },
  { value: '400', label: '400 · 常规' },
  { value: '500', label: '500 · 中等' },
  { value: '600', label: '600 · 半粗' },
  { value: '700', label: '700 · 粗体' },
  { value: '800', label: '800 · 特粗' },
  { value: '900', label: '900 · 黑体' },
];

export interface TextStyleTemplate {
  id: string;
  label: string;
  blurb: string;
  layer: Partial<TextLayer>;
}

/** 一键文字风格模板：杂志标题 / Y2K 贴纸 / 规格表 / 极简署名 */
export const TEXT_STYLE_TEMPLATES: TextStyleTemplate[] = [
  {
    id: 'magazine',
    label: '杂志标题',
    blurb: '衬线大字 · 独立刊物封面',
    layer: {
      name: '杂志标题',
      text: 'THE\nART ISSUE',
      fontFamily: 'Playfair Display',
      fontSize: 104,
      fontWeight: 700,
      letterSpacing: -0.015,
      lineHeight: 0.94,
      color: '#f2efe9',
      align: 'left',
      x: 0.07,
      y: 0.17,
      rotation: 0,
      opacity: 1,
      strokeWidth: 0,
      backdropOpacity: 0,
      uppercase: false,
    },
  },
  {
    id: 'y2k',
    label: 'Y2K 贴纸',
    blurb: '酸柠底衬 · 微倾斜',
    layer: {
      name: 'Y2K 贴纸',
      text: 'NEW DROP',
      fontFamily: 'Bebas Neue',
      fontSize: 72,
      fontWeight: 400,
      letterSpacing: 0.06,
      lineHeight: 1,
      color: '#111208',
      align: 'center',
      x: 0.74,
      y: 0.24,
      rotation: -6,
      opacity: 1,
      strokeColor: '#111208',
      strokeWidth: 0,
      backdropColor: '#d8ff4a',
      backdropOpacity: 1,
      backdropPadding: 16,
      uppercase: true,
    },
  },
  {
    id: 'spec',
    label: '规格表',
    blurb: '等宽小字 · 幽灵模特标注',
    layer: {
      name: '规格表',
      text: 'SPEC / 01\nFABRIC   100% COTTON\nPRINT    SILKSCREEN\nFIT      OVERSIZE',
      fontFamily: 'Roboto Mono',
      fontSize: 22,
      fontWeight: 400,
      letterSpacing: 0.06,
      lineHeight: 1.65,
      color: '#9b978f',
      align: 'left',
      x: 0.07,
      y: 0.78,
      rotation: 0,
      opacity: 1,
      strokeWidth: 0,
      backdropOpacity: 0,
      uppercase: true,
    },
  },
  {
    id: 'signature',
    label: '极简署名',
    blurb: '宽字距 · 底部署名',
    layer: {
      name: '极简署名',
      text: 'ART FAN STUDIO — 2025',
      fontFamily: 'Inter',
      fontSize: 18,
      fontWeight: 500,
      letterSpacing: 0.3,
      lineHeight: 1.2,
      color: '#f2efe9',
      align: 'center',
      x: 0.5,
      y: 0.93,
      rotation: 0,
      opacity: 0.85,
      strokeWidth: 0,
      backdropOpacity: 0,
      uppercase: true,
    },
  },
];

/** 环境预设色卡兜底（S07 的 HDRI_PRESETS 若缺少 swatch 字段时使用） */
export const HDRI_FALLBACK: Record<HdriPresetId, { nameZh: string; swatch: string }> = {
  'studio-soft': { nameZh: '柔光影棚', swatch: 'linear-gradient(135deg,#f2efe9 0%,#a8a49c 100%)' },
  'studio-dark': { nameZh: '暗调影棚', swatch: 'linear-gradient(135deg,#3a3a46 0%,#0c0c0e 100%)' },
  'gallery-daylight': { nameZh: '画廊日光', swatch: 'linear-gradient(135deg,#fffaf0 0%,#c3d0d6 100%)' },
  'golden-hour': { nameZh: '黄金时刻', swatch: 'linear-gradient(135deg,#ffd792 0%,#b85c2e 100%)' },
  'neon-night': { nameZh: '霓虹夜色', swatch: 'linear-gradient(135deg,#d8ff4a 0%,#5b34ff 52%,#0c0c0e 100%)' },
  'concrete-loft': { nameZh: '水泥 Loft', swatch: 'linear-gradient(135deg,#9b978f 0%,#2f2f36 100%)' },
  'clay-white': { nameZh: '白陶工作室', swatch: 'linear-gradient(135deg,#f7f2e8 0%,#d4c4ae 100%)' },
  'sunset-dune': { nameZh: '落日沙丘', swatch: 'linear-gradient(135deg,#f6b98a 0%,#7d3f35 100%)' },
};

export const HDRI_ORDER: HdriPresetId[] = [
  'studio-soft',
  'studio-dark',
  'gallery-daylight',
  'golden-hour',
  'neon-night',
  'concrete-loft',
  'clay-white',
  'sunset-dune',
];

/** 缓动中文名兜底（优先使用 S09 的 EASING_LABELS） */
export const EASING_FALLBACK_LABELS: Record<EasingId, string> = {
  linear: '线性',
  easeInOut: '缓入缓出',
  easeOut: '缓出',
  easeIn: '缓入',
  expoOut: '指数缓出',
  expoInOut: '指数缓入缓出',
  backOut: '回弹缓出',
  anticipate: '预备蓄力',
  overshoot: '过冲',
  bouncy: '弹跳',
  smoothStep: '平滑阶梯',
};

export const FOCAL_STOPS = [24, 35, 50, 85, 135] as const;

export const EXPORT_LONG_EDGES = [1080, 1440, 2160, 3840] as const;
export const EXPORT_FPS = [24, 30, 60] as const;

export const COLOR_PRESETS = [
  '#f2efe9',
  '#0c0c0e',
  '#d8ff4a',
  '#e8dcc8',
  '#ff6b5b',
  '#9b978f',
  '#3a3a46',
  '#5b34ff',
];

export const FIT_LABELS: Record<'cover' | 'contain' | 'stretch', string> = {
  cover: '填充',
  contain: '适应',
  stretch: '拉伸',
};
