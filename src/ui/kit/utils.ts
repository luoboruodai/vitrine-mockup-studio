/**
 * kit 内部数值与交互工具
 */

import { useEffect, useRef, useState } from 'react';

export function clamp(v: number, min: number, max: number): number {
  if (Number.isNaN(v)) return min;
  return Math.min(max, Math.max(min, v));
}

/** 由 step 推导需要保留的小数位数（0.05 → 2，1 → 0） */
export function decimalsOf(step: number | undefined): number {
  if (step === undefined || !Number.isFinite(step) || step <= 0) return 0;
  const s = String(step);
  const exp = s.indexOf('e-');
  if (exp >= 0) return Number.parseInt(s.slice(exp + 2), 10) || 0;
  const dot = s.indexOf('.');
  return dot >= 0 ? s.length - dot - 1 : 0;
}

/** 吸附到 step 网格并消除浮点尾差；min/max 可为 ±Infinity */
export function snapToStep(v: number, min: number, max: number, step: number | undefined): number {
  const s = step !== undefined && step > 0 ? step : 0;
  let next = v;
  if (s > 0) {
    const anchor = Number.isFinite(min) ? min : 0;
    next = anchor + Math.round((v - anchor) / s) * s;
  }
  const digits = s > 0 ? Math.min(6, decimalsOf(s)) : 4;
  next = Number(next.toFixed(digits));
  return clamp(next, min, max);
}

/** 默认数值展示：按 step 精度裁剪，去掉多余尾零 */
export function formatNumeric(v: number, step: number | undefined): string {
  if (!Number.isFinite(v)) return '0';
  const digits = decimalsOf(step);
  if (digits === 0) return String(Math.round(v));
  return v.toFixed(digits);
}

/** 修饰键倍率：Shift ×10 粗调，Alt ×0.1 精调 */
export function stepMultiplier(e: { shiftKey: boolean; altKey: boolean }): number {
  if (e.shiftKey) return 10;
  if (e.altKey) return 0.1;
  return 1;
}

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** 过滤当前真正可见且未被 inert 冻结的可聚焦元素 */
export function visibleFocusable(root: HTMLElement, selector = FOCUSABLE_SELECTOR): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.getClientRects().length > 0 && !el.closest('[inert]'),
  );
}

/**
 * 延迟显示 + 最短驻留（kubai 017 §1b/§2）：
 * active 持续满 delayMs 才置 true，一旦置 true 至少保持 minMs，避免快速任务闪烁。
 */
export function useDelayedFlag(active: boolean, delayMs = 300, minMs = 500): boolean {
  const [visible, setVisible] = useState(false);
  const shownAtRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (active) {
      if (visible) return undefined;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        shownAtRef.current = Date.now();
        setVisible(true);
      }, delayMs);
    } else if (visible) {
      const elapsed = Date.now() - shownAtRef.current;
      const remaining = Math.max(0, minMs - elapsed);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setVisible(false);
      }, remaining);
    }
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [active, delayMs, minMs, visible]);

  return visible;
}
