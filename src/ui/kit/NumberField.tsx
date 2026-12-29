import {
  useEffect,
  useId,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { clsx } from 'clsx';
import { ChevronsUpDown } from 'lucide-react';
import { clamp, decimalsOf, snapToStep, stepMultiplier } from './utils';

export interface NumberFieldProps {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  onChange: (v: number) => void;
  disabled?: boolean;
  className?: string;
  /** 紧凑变体（如 X/Y/Z 三列网格）：标签在上、数值占满盒宽、隐藏拖拽把手并支持拖 label 改值 */
  compact?: boolean;
}

/** 每移动 4px 变化 1 个 step（Blender / AE 手感） */
const PX_PER_STEP = 4;
const DRAG_THRESHOLD = 2;

interface DragState {
  pointerId: number;
  startY: number;
  startValue: number;
  moved: boolean;
  fromInput: boolean;
}

function formatField(v: number, step: number): string {
  if (!Number.isFinite(v)) return '0';
  const digits = decimalsOf(step);
  return digits > 0 ? v.toFixed(digits) : String(Math.round(v));
}

export function NumberField({
  label,
  value,
  step = 1,
  min = -Infinity,
  max = Infinity,
  unit,
  onChange,
  disabled = false,
  className,
  compact = false,
}: NumberFieldProps): JSX.Element {
  const labelId = useId();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const [dragging, setDragging] = useState(false);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatField(value, step));

  useEffect(() => {
    if (!focused && !dragging) setDraft(formatField(value, step));
  }, [value, step, focused, dragging]);

  /* 卸载时兜底清理全局拖拽光标 */
  useEffect(() => {
    return () => {
      if (dragRef.current) document.body.classList.remove('af-is-scrubbing');
    };
  }, []);

  const commit = (raw: number): void => {
    if (disabled || !Number.isFinite(raw)) return;
    const next = snapToStep(raw, min, max, step);
    setDraft(formatField(next, step));
    if (next !== value) onChange(next);
  };

  const beginDrag = (e: ReactPointerEvent<HTMLElement>, fromInput: boolean): void => {
    if (disabled || e.button !== 0) return;
    if (fromInput && focused) return; // 已聚焦时保持正常文本编辑
    e.preventDefault(); // 延迟聚焦：区分点击选中与拖拽改值
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startValue: value,
      moved: false,
      fromInput,
    };
  };

  const moveDrag = (e: ReactPointerEvent<HTMLElement>): void => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dy = st.startY - e.clientY;
    if (!st.moved && Math.abs(dy) < DRAG_THRESHOLD) return;
    if (!st.moved) {
      st.moved = true;
      setDragging(true);
      document.body.classList.add('af-is-scrubbing');
      if (st.fromInput) inputRef.current?.blur();
    }
    const steps = dy / PX_PER_STEP;
    commit(st.startValue + steps * step * stepMultiplier(e));
  };

  const endDrag = (e: ReactPointerEvent<HTMLElement>): void => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    document.body.classList.remove('af-is-scrubbing');
    setDragging(false);
    if (!st.moved && st.fromInput && !disabled) {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    }
  };

  /* 滚轮微调：仅在已聚焦或正在拖拽时响应，其余放行检查器滚动 */
  useEffect(() => {
    const el = boxRef.current;
    if (!el || disabled) return undefined;
    const onWheel = (e: WheelEvent): void => {
      if (e.deltaY === 0 || e.ctrlKey || e.metaKey) return;
      if (dragRef.current === null && !el.contains(document.activeElement)) return;
      e.preventDefault();
      e.stopPropagation();
      const dir = e.deltaY < 0 ? 1 : -1;
      const next = snapToStep(value + dir * step * stepMultiplier(e), min, max, step);
      if (next !== value) onChange(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [disabled, max, min, onChange, step, value]);

  const onInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (disabled) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const dir = e.key === 'ArrowUp' ? 1 : -1;
      commit(value + dir * step * stepMultiplier(e));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const parsed = Number.parseFloat(draft.trim());
      if (Number.isFinite(parsed)) commit(parsed);
      else setDraft(formatField(clamp(value, min, max), step));
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDraft(formatField(clamp(value, min, max), step));
      e.currentTarget.blur();
    }
  };

  return (
    <div
      className={clsx('af-numberfield', compact && 'af-numberfield--compact', className)}
      data-dragging={dragging ? 'true' : 'false'}
      data-disabled={disabled ? 'true' : 'false'}
    >
      <span
        className="af-label af-numberfield__label"
        id={labelId}
        title="上下拖拽改值"
        onPointerDown={(e) => beginDrag(e, false)}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {label}
      </span>
      <div ref={boxRef} className="af-numberfield__box">
        <span
          className="af-numberfield__scrub"
          title="上下拖拽改值；聚焦后可用滚轮微调（Shift ×10 / Alt ×0.1）"
          aria-hidden="true"
          onPointerDown={(e) => beginDrag(e, false)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <ChevronsUpDown size={12} strokeWidth={1.75} />
        </span>
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          className="af-numberfield__input"
          aria-labelledby={labelId}
          disabled={disabled}
          value={draft}
          onFocus={(e) => {
            setFocused(true);
            e.currentTarget.select();
          }}
          onBlur={() => {
            setFocused(false);
            if (dragRef.current?.moved) return;
            const parsed = Number.parseFloat(draft.trim());
            if (Number.isFinite(parsed)) commit(parsed);
            else setDraft(formatField(clamp(value, min, max), step));
          }}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onInputKeyDown}
          onPointerDown={(e) => beginDrag(e, true)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        />
        {unit && <span className="af-numberfield__unit">{unit}</span>}
      </div>
    </div>
  );
}
