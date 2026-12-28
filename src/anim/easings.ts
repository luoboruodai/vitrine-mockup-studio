/**
 * 缓动函数库（11 种）与曲线预览采样
 *
 * 契约保证：
 * - 任意 EasingId 对应函数在 `t <= 0` 精确返回 `0`，在 `t >= 1` 精确返回 `1`；
 * - `NaN` 输入安全返回 `0`，全程不产生 `NaN`；
 * - 开区间 (0, 1) 内连续（backOut / overshoot / anticipate 允许有意过冲或蓄力负值）。
 */

import type { EasingId } from '@/types/scene';

/** 迷你曲线预览采样点：`[x, y]`，x ∈ [0, 1] */
export type CurveSample = [number, number];

/** 每条曲线的采样点数（首尾均包含，即 x=0 与 x=1） */
export const EASING_CURVE_SAMPLE_COUNT = 24;

export type EasingFn = (t: number) => number;

/**
 * 端点守卫：统一处理 t<=0、t>=1 与 NaN，让具体曲线只关心 (0, 1) 内的形状。
 */
function defineEasing(fn: EasingFn): EasingFn {
  return (t: number): number => {
    if (!(t > 0)) return 0; // 同时拦截 t <= 0 与 NaN
    if (t >= 1) return 1;
    const v = fn(t);
    return Number.isFinite(v) ? v : t;
  };
}

const BACK_OUT_C1 = 1.70158;
const BACK_OUT_C3 = BACK_OUT_C1 + 1;

const OVERSHOOT_C1 = 2.8; // ≈ 22.5% 过冲，明显强于 backOut 的 10%
const OVERSHOOT_C3 = OVERSHOOT_C1 + 1;

const ANTICIPATE_C1 = 2.0; // ≈ -13.2% 蓄力回拉
const ANTICIPATE_C3 = ANTICIPATE_C1 + 1;

const BOUNCE_N1 = 7.5625;
const BOUNCE_D1 = 2.75;

/** 全部 11 种缓动函数 */
export const EASINGS: Record<EasingId, EasingFn> = {
  /** 线性：匀速直推 */
  linear: defineEasing((t) => t),

  /** 标准缓入缓出（三次对称 S 曲线） */
  easeInOut: defineEasing((t) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  ),

  /** 缓出（三次）：起步快、收尾稳 */
  easeOut: defineEasing((t) => {
    const u = 1 - t;
    return 1 - u * u * u;
  }),

  /** 缓入（三次）：起步轻、逐渐加速 */
  easeIn: defineEasing((t) => t * t * t),

  /** 指数急停：UI 高级感首选，瞬间起步后极长收尾 */
  expoOut: defineEasing((t) => 1 - Math.pow(2, -10 * t)),

  /** 指数对称：两端极缓、中段利落 */
  expoInOut: defineEasing((t) =>
    t < 0.5
      ? Math.pow(2, 20 * t - 10) / 2
      : (2 - Math.pow(2, -20 * t + 10)) / 2,
  ),

  /** 回弹过冲：约 10% 轻微越过终点后回落 */
  backOut: defineEasing((t) => {
    const u = t - 1;
    return 1 + BACK_OUT_C3 * u * u * u + BACK_OUT_C1 * u * u;
  }),

  /** 预备蓄力后冲出：先反向回拉约 13%，再加速冲到位 */
  anticipate: defineEasing((t) => ANTICIPATE_C3 * t * t * t - ANTICIPATE_C1 * t * t),

  /** 明显过冲回落：约 22% 大幅度越过终点再收回 */
  overshoot: defineEasing((t) => {
    const u = t - 1;
    return 1 + OVERSHOOT_C3 * u * u * u + OVERSHOOT_C1 * u * u;
  }),

  /** Q 弹多次衰减：落地后三次递减回弹（Penner easeOutBounce） */
  bouncy: defineEasing((t) => {
    if (t < 1 / BOUNCE_D1) return BOUNCE_N1 * t * t;
    if (t < 2 / BOUNCE_D1) {
      const u = t - 1.5 / BOUNCE_D1;
      return BOUNCE_N1 * u * u + 0.75;
    }
    if (t < 2.5 / BOUNCE_D1) {
      const u = t - 2.25 / BOUNCE_D1;
      return BOUNCE_N1 * u * u + 0.9375;
    }
    const u = t - 2.625 / BOUNCE_D1;
    return BOUNCE_N1 * u * u + 0.984375;
  }),

  /** 平滑阶梯：Hermite smoothstep，两端一阶导为 0，比 easeInOut 更柔和 */
  smoothStep: defineEasing((t) => t * t * (3 - 2 * t)),
};

/** 展示顺序（UI 下拉框按此排列，常用款靠前） */
export const EASING_IDS: readonly EasingId[] = [
  'expoOut',
  'expoInOut',
  'easeInOut',
  'easeOut',
  'easeIn',
  'smoothStep',
  'linear',
  'backOut',
  'overshoot',
  'anticipate',
  'bouncy',
];

/** 纯中文名 */
export const EASING_NAMES_ZH: Record<EasingId, string> = {
  linear: '线性',
  easeInOut: '标准缓入缓出',
  easeOut: '缓出',
  easeIn: '缓入',
  expoOut: '指数急停',
  expoInOut: '指数对称',
  backOut: '回弹过冲',
  anticipate: '预备蓄力后冲出',
  overshoot: '明显过冲回落',
  bouncy: 'Q 弹多次衰减',
  smoothStep: '平滑阶梯',
};

/** 纯英文副标 */
export const EASING_NAMES_EN: Record<EasingId, string> = {
  linear: 'Linear',
  easeInOut: 'Ease In Out',
  easeOut: 'Ease Out',
  easeIn: 'Ease In',
  expoOut: 'Expo Out',
  expoInOut: 'Expo In Out',
  backOut: 'Back Out',
  anticipate: 'Anticipate',
  overshoot: 'Overshoot',
  bouncy: 'Bouncy',
  smoothStep: 'Smooth Step',
};

/**
 * 契约 §3.4 要求的标签表：中文名 + 英文副标。
 * 若 UI 需要中英文分行排版，可改用 `EASING_NAMES_ZH` / `EASING_NAMES_EN` 或 `EASING_META`。
 */
export const EASING_LABELS: Record<EasingId, string> = {
  linear: `${EASING_NAMES_ZH.linear} · ${EASING_NAMES_EN.linear}`,
  easeInOut: `${EASING_NAMES_ZH.easeInOut} · ${EASING_NAMES_EN.easeInOut}`,
  easeOut: `${EASING_NAMES_ZH.easeOut} · ${EASING_NAMES_EN.easeOut}`,
  easeIn: `${EASING_NAMES_ZH.easeIn} · ${EASING_NAMES_EN.easeIn}`,
  expoOut: `${EASING_NAMES_ZH.expoOut} · ${EASING_NAMES_EN.expoOut}`,
  expoInOut: `${EASING_NAMES_ZH.expoInOut} · ${EASING_NAMES_EN.expoInOut}`,
  backOut: `${EASING_NAMES_ZH.backOut} · ${EASING_NAMES_EN.backOut}`,
  anticipate: `${EASING_NAMES_ZH.anticipate} · ${EASING_NAMES_EN.anticipate}`,
  overshoot: `${EASING_NAMES_ZH.overshoot} · ${EASING_NAMES_EN.overshoot}`,
  bouncy: `${EASING_NAMES_ZH.bouncy} · ${EASING_NAMES_EN.bouncy}`,
  smoothStep: `${EASING_NAMES_ZH.smoothStep} · ${EASING_NAMES_EN.smoothStep}`,
};

export interface EasingMeta {
  id: EasingId;
  zh: string;
  en: string;
  label: string;
  /** 一句话气质描述，供 UI 悬浮提示 */
  blurb: string;
}

/** 结构化元数据（含中文名、英文副标与气质描述） */
export const EASING_META: Record<EasingId, EasingMeta> = {
  linear: { id: 'linear', zh: EASING_NAMES_ZH.linear, en: EASING_NAMES_EN.linear, label: EASING_LABELS.linear, blurb: '匀速直推，机械而克制' },
  easeInOut: { id: 'easeInOut', zh: EASING_NAMES_ZH.easeInOut, en: EASING_NAMES_EN.easeInOut, label: EASING_LABELS.easeInOut, blurb: '最通用的对称 S 曲线' },
  easeOut: { id: 'easeOut', zh: EASING_NAMES_ZH.easeOut, en: EASING_NAMES_EN.easeOut, label: EASING_LABELS.easeOut, blurb: '快起慢落，适合入场' },
  easeIn: { id: 'easeIn', zh: EASING_NAMES_ZH.easeIn, en: EASING_NAMES_EN.easeIn, label: EASING_LABELS.easeIn, blurb: '慢起加速，适合退场' },
  expoOut: { id: 'expoOut', zh: EASING_NAMES_ZH.expoOut, en: EASING_NAMES_EN.expoOut, label: EASING_LABELS.expoOut, blurb: 'UI 高级感首选，骤起长尾' },
  expoInOut: { id: 'expoInOut', zh: EASING_NAMES_ZH.expoInOut, en: EASING_NAMES_EN.expoInOut, label: EASING_LABELS.expoInOut, blurb: '两端极缓中段利落，运镜首选' },
  backOut: { id: 'backOut', zh: EASING_NAMES_ZH.backOut, en: EASING_NAMES_EN.backOut, label: EASING_LABELS.backOut, blurb: '约 10% 轻巧过冲后归位' },
  anticipate: { id: 'anticipate', zh: EASING_NAMES_ZH.anticipate, en: EASING_NAMES_EN.anticipate, label: EASING_LABELS.anticipate, blurb: '先反向蓄力再一口气冲出' },
  overshoot: { id: 'overshoot', zh: EASING_NAMES_ZH.overshoot, en: EASING_NAMES_EN.overshoot, label: EASING_LABELS.overshoot, blurb: '约 22% 大幅过冲，戏剧化亮相' },
  bouncy: { id: 'bouncy', zh: EASING_NAMES_ZH.bouncy, en: EASING_NAMES_EN.bouncy, label: EASING_LABELS.bouncy, blurb: '落地三次衰减回弹，Q 弹实体感' },
  smoothStep: { id: 'smoothStep', zh: EASING_NAMES_ZH.smoothStep, en: EASING_NAMES_EN.smoothStep, label: EASING_LABELS.smoothStep, blurb: '两端零速度的柔和阶梯过渡' },
};

function sampleCurve(id: EasingId, count: number): CurveSample[] {
  const fn = EASINGS[id];
  const out: CurveSample[] = new Array<CurveSample>(count);
  const last = count - 1;
  for (let i = 0; i < count; i++) {
    const x = i / last;
    out[i] = [x, fn(x)];
  }
  return out;
}

/**
 * 每条缓动曲线的 24 点等距采样 `[x, y][]`（x 从 0 到 1，含首尾），
 * 供 UI 直接映射到 SVG viewBox 绘制迷你曲线预览图。
 * 注意：y 可能越出 [0, 1]（过冲/蓄力/回弹），绘图时请预留上下边距。
 */
export const EASING_CURVE_SAMPLES: Record<EasingId, CurveSample[]> = {
  linear: sampleCurve('linear', EASING_CURVE_SAMPLE_COUNT),
  easeInOut: sampleCurve('easeInOut', EASING_CURVE_SAMPLE_COUNT),
  easeOut: sampleCurve('easeOut', EASING_CURVE_SAMPLE_COUNT),
  easeIn: sampleCurve('easeIn', EASING_CURVE_SAMPLE_COUNT),
  expoOut: sampleCurve('expoOut', EASING_CURVE_SAMPLE_COUNT),
  expoInOut: sampleCurve('expoInOut', EASING_CURVE_SAMPLE_COUNT),
  backOut: sampleCurve('backOut', EASING_CURVE_SAMPLE_COUNT),
  anticipate: sampleCurve('anticipate', EASING_CURVE_SAMPLE_COUNT),
  overshoot: sampleCurve('overshoot', EASING_CURVE_SAMPLE_COUNT),
  bouncy: sampleCurve('bouncy', EASING_CURVE_SAMPLE_COUNT),
  smoothStep: sampleCurve('smoothStep', EASING_CURVE_SAMPLE_COUNT),
};

/** 安全取缓动函数：未知 / 缺失 id（如手改工程文件）回退为 linear */
export function getEasing(id: EasingId | string | null | undefined): EasingFn {
  if (id && Object.prototype.hasOwnProperty.call(EASINGS, id)) {
    return EASINGS[id as EasingId];
  }
  return EASINGS.linear;
}

/** 判断字符串是否为合法 EasingId */
export function isEasingId(id: unknown): id is EasingId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(EASINGS, id);
}
