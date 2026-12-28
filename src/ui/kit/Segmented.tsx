import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { clsx } from 'clsx';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export interface SegmentedProps<T extends string> {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
}

interface ThumbRect {
  x: number;
  w: number;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
  disabled = false,
  className,
}: SegmentedProps<T>): JSX.Element {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [thumb, setThumb] = useState<ThumbRect | null>(null);

  const activeIndex = options.findIndex((o) => o.value === value);

  const measure = useCallback((): void => {
    const root = rootRef.current;
    const btn = activeIndex >= 0 ? btnRefs.current[activeIndex] : null;
    if (!root || !btn) {
      setThumb(null);
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    setThumb({ x: btnRect.left - rootRect.left, w: btnRect.width });
  }, [activeIndex]);

  useLayoutEffect(() => {
    measure();
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [measure, options.length, size]);

  const selectAt = (index: number): void => {
    const opt = options[index];
    if (!opt || disabled) return;
    onChange(opt.value);
    btnRefs.current[index]?.focus();
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (disabled || options.length === 0) return;
    const cur = activeIndex >= 0 ? activeIndex : 0;
    let next: number | null = null;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = (cur + 1) % options.length;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = (cur - 1 + options.length) % options.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = options.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    selectAt(next);
  };

  return (
    <div
      ref={rootRef}
      role="radiogroup"
      className={clsx('af-segmented', size === 'sm' && 'af-segmented--sm', className)}
      data-disabled={disabled ? 'true' : 'false'}
      onKeyDown={onKeyDown}
    >
      <span
        className="af-segmented__thumb"
        aria-hidden="true"
        style={{
          opacity: thumb ? 1 : 0,
          width: thumb ? `${thumb.w}px` : 0,
          transform: thumb ? `translateX(${thumb.x}px)` : 'translateX(0px)',
        }}
      />
      {options.map((opt, i) => {
        const checked = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              btnRefs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (activeIndex < 0 && i === 0) ? 0 : -1}
            disabled={disabled}
            title={opt.label}
            onClick={() => onChange(opt.value)}
          >
            {opt.icon !== undefined && (
              <span className="af-segmented__icon" aria-hidden="true">
                {opt.icon}
              </span>
            )}
            <span className="af-segmented__text">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
