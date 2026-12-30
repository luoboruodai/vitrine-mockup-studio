import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { clsx } from 'clsx';
import { clamp, formatNumeric, snapToStep, stepMultiplier } from './utils';
import { Tooltip } from './Tooltip';

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  /** 精确输入时的显示倍率（如 0..1 以 % 展示时传 100），默认 1 按原始值输入 */
  editScale?: number;
  disabled?: boolean;
  className?: string;
}

function isLabelTruncated(el: HTMLElement): boolean {
  return el.scrollWidth > el.clientWidth + 1;
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  format,
  editScale = 1,
  disabled = false,
  className,
}: SliderProps): JSX.Element {
  const labelId = useId();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const draggingRef = useRef(false);
  const editingRef = useRef(false);
  const restoreFocusRef = useRef(false);

  const [dragging, setDragging] = useState(false);
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  // scrubValue 仅在指针拖拽期间覆盖显示；键盘/滚轮/外部重置直接跟随 store value，避免读数卡死
  const current = scrubValue ?? clamp(value, min, max);
  const span = max - min;
  const ratio = span > 0 ? clamp((current - min) / span, 0, 1) : 0;
  const pct = ratio * 100;

  const display = useCallback(
    (v: number): string => {
      const body = format ? format(v) : formatNumeric(v, step);
      return unit ? `${body}${unit}` : body;
    },
    [format, step, unit],
  );

  const commit = useCallback(
    (raw: number): void => {
      if (disabled || !Number.isFinite(raw)) return;
      const next = snapToStep(raw, min, max, step);
      if (draggingRef.current) setScrubValue(next);
      if (next !== value) onChange(next);
    },
    [disabled, min, max, step, value, onChange],
  );

  const valueFromClientX = useCallback(
    (clientX: number): number => {
      const el = trackRef.current;
      if (!el || span <= 0) return min;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return min;
      const r = clamp((clientX - rect.left) / rect.width, 0, 1);
      return min + r * span;
    },
    [min, span],
  );

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 合成事件或指针已释放时忽略捕获异常
    }
    e.currentTarget.focus({ preventScroll: true });
    draggingRef.current = true;
    setDragging(true);
    commit(valueFromClientX(e.clientX));
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!draggingRef.current || disabled) return;
    commit(valueFromClientX(e.clientX));
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    setScrubValue(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // 捕获已释放时无需重复释放
      }
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (draggingRef.current && !disabled) commit(valueFromClientX(e.clientX));
    endDrag(e);
  };

  useEffect(() => {
    if (!disabled) return;
    draggingRef.current = false;
    setDragging(false);
    setScrubValue(null);
  }, [disabled]);

  /* 滚轮微调：仅在已聚焦或正在拖拽时响应，其余放行面板滚动（避免滚轮误改参数） */
  useEffect(() => {
    const el = trackRef.current;
    if (!el || disabled) return undefined;
    const onWheel = (e: WheelEvent): void => {
      if (e.deltaY === 0 || e.ctrlKey || e.metaKey) return;
      if (!draggingRef.current && !el.contains(document.activeElement)) return;
      e.preventDefault();
      e.stopPropagation();
      const dir = e.deltaY < 0 ? 1 : -1;
      const base = step > 0 ? step : (max - min) / 100 || 1;
      const delta = dir * base * stepMultiplier(e);
      const next = snapToStep(clamp(value, min, max) + delta, min, max, step);
      if (next !== value) onChange(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [disabled, max, min, onChange, step, value]);

  const scale = Number.isFinite(editScale) && editScale > 0 ? editScale : 1;

  const startEdit = useCallback((): void => {
    if (disabled) return;
    setDraft(formatNumeric(clamp(value, min, max) * scale, step * scale));
    editingRef.current = true;
    setEditing(true);
  }, [disabled, max, min, scale, step, value]);

  useEffect(() => {
    if (editing) {
      const el = inputRef.current;
      if (el) {
        el.focus({ preventScroll: true });
        el.select();
      }
      return;
    }
    if (restoreFocusRef.current) {
      restoreFocusRef.current = false;
      trackRef.current?.focus({ preventScroll: true });
    }
  }, [editing]);

  const finishEdit = (commitValue: boolean, restoreFocus: boolean): void => {
    if (!editingRef.current) return;
    editingRef.current = false;
    if (commitValue) {
      const parsed = Number.parseFloat(draft.replace(/,/g, '').trim());
      if (Number.isFinite(parsed)) {
        const next = snapToStep(parsed / scale, min, max, step);
        if (next !== value) onChange(next);
      }
    }
    // 仅键盘确认/取消/Tab 时收回轨道焦点；鼠标点别处 blur 时尊重目标焦点，不抢回
    restoreFocusRef.current = restoreFocus;
    setEditing(false);
  };

  const onTrackKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (disabled) return;
    const base = step > 0 ? step : (max - min) / 100 || 1;
    const mult = stepMultiplier(e);
    let next: number | null = null;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        next = current + base * mult;
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        next = current - base * mult;
        break;
      case 'PageUp':
        next = current + base * 10 * mult;
        break;
      case 'PageDown':
        next = current - base * 10 * mult;
        break;
      case 'Home':
        next = min;
        break;
      case 'End':
        next = max;
        break;
      case 'Enter':
      case 'F2':
        e.preventDefault();
        startEdit();
        return;
      default:
        return;
    }
    e.preventDefault();
    commit(next);
  };

  return (
    <div
      className={clsx('af-slider', className)}
      data-dragging={dragging ? 'true' : 'false'}
      data-disabled={disabled ? 'true' : 'false'}
    >
      <div className="af-row af-slider__head">
        <Tooltip content={label} isTruncated={isLabelTruncated}>
          <span className="af-label" id={labelId} onDoubleClick={startEdit}>
            {label}
          </span>
        </Tooltip>
        {editing ? (
          <input
            ref={inputRef}
            className="af-slider__input"
            type="text"
            inputMode="decimal"
            aria-label={`${label} 精确数值`}
            value={draft}
            placeholder={unit ?? undefined}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => finishEdit(true, false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                finishEdit(true, true);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                finishEdit(false, true);
              } else if (e.key === 'Tab') {
                // 输入框随提交卸载，显式接管 Tab 焦点避免浏览器回落到 body
                e.preventDefault();
                finishEdit(true, true);
              }
            }}
          />
        ) : (
          <button
            type="button"
            tabIndex={-1}
            className="af-slider__value"
            title={disabled ? undefined : '点击输入精确数值'}
            aria-label={`${label}：${display(current)}，点击输入精确数值`}
            disabled={disabled}
            onClick={startEdit}
          >
            {display(current)}
          </button>
        )}
      </div>
      <div
        ref={trackRef}
        className="af-slider__track"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        title={disabled ? undefined : '拖拽调整；方向键微调，Enter 输入精确值'}
        aria-labelledby={labelId}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(current.toFixed(4))}
        aria-valuetext={display(current)}
        aria-disabled={disabled || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={onTrackKeyDown}
        onDoubleClick={startEdit}
      >
        <div className="af-slider__rail">
          <div className="af-slider__fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="af-slider__thumb" style={{ left: `${pct}%` }} aria-hidden="true" />
      </div>
    </div>
  );
}
