import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { clsx } from 'clsx';
import { clamp, formatNumeric, snapToStep, stepMultiplier } from './utils';

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  disabled?: boolean;
  className?: string;
}

const BUBBLE_HALF_W = 30;

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  format,
  disabled = false,
  className,
}: SliderProps): JSX.Element {
  const labelId = useId();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [dragging, setDragging] = useState(false);
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [trackWidth, setTrackWidth] = useState(0);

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
      setScrubValue(next);
      if (next !== value) onChange(next);
    },
    [disabled, min, max, step, value, onChange],
  );

  /* 轨道宽度观测：用于把数值气泡约束在面板内不被裁切 */
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const update = (): void => setTrackWidth(el.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    setDragging(true);
    commit(valueFromClientX(e.clientX));
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!dragging || disabled) return;
    commit(valueFromClientX(e.clientX));
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    setScrubValue(null);
  };

  /* 滚轮微调：原生非 passive 监听，避免被抽屉滚动吞掉 */
  useEffect(() => {
    const el = trackRef.current;
    if (!el || disabled) return;
    const onWheel = (e: WheelEvent): void => {
      if (e.deltaY === 0) return;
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

  const startEdit = (): void => {
    if (disabled) return;
    setDraft(formatNumeric(current, step));
    setEditing(true);
  };

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    if (el) {
      el.focus();
      el.select();
    }
  }, [editing]);

  const commitEdit = (): void => {
    const parsed = Number.parseFloat(draft.replace(/,/g, '').trim());
    if (Number.isFinite(parsed)) {
      const next = snapToStep(parsed, min, max, step);
      if (next !== value) onChange(next);
    }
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

  const bubbleLeft =
    trackWidth > BUBBLE_HALF_W * 2
      ? clamp(ratio * trackWidth, BUBBLE_HALF_W, trackWidth - BUBBLE_HALF_W)
      : ratio * trackWidth;

  return (
    <div
      className={clsx('af-slider', className)}
      data-dragging={dragging ? 'true' : 'false'}
      data-disabled={disabled ? 'true' : 'false'}
    >
      <div className="af-row af-slider__head">
        <span className="af-label" id={labelId} onDoubleClick={startEdit}>
          {label}
        </span>
        {editing ? (
          <input
            ref={inputRef}
            className="af-slider__input"
            type="text"
            inputMode="decimal"
            aria-label={`${label} 精确数值`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitEdit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setEditing(false);
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="af-slider__value"
            title="双击输入精确数值"
            disabled={disabled}
            onDoubleClick={startEdit}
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
        aria-labelledby={labelId}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(current.toFixed(4))}
        aria-valuetext={display(current)}
        aria-disabled={disabled || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onTrackKeyDown}
        onDoubleClick={startEdit}
      >
        <div className="af-slider__rail">
          <div className="af-slider__fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="af-slider__thumb" style={{ left: `${pct}%` }} aria-hidden="true" />
        <div className="af-slider__bubble" style={{ left: `${bubbleLeft}px` }} aria-hidden="true">
          {display(current)}
        </div>
      </div>
    </div>
  );
}
