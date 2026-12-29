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
import { Tooltip } from './Tooltip';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  /** role="tablist" 时可指向对应 tabpanel 的 id */
  panelId?: string;
}

export interface SegmentedProps<T extends string> {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
  /** radiogroup（默认，设值）；tablist（切换内容页，配 role="tab"）；group（aria-pressed 按钮组） */
  role?: 'radiogroup' | 'tablist' | 'group';
  /** 分组可访问名称（说明本控件设置什么） */
  ariaLabel?: string;
}

interface ThumbRect {
  x: number;
  scaleX: number;
  baseW: number;
}

/** 仅当文字真的被省略号截断时提示全文（kubai 029 §1c） */
function textTruncated(btn: HTMLElement): boolean {
  const textEl = btn.querySelector<HTMLElement>('.af-segmented__text');
  const el = textEl ?? btn;
  return el.scrollWidth > el.clientWidth + 1;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
  disabled = false,
  className,
  role = 'radiogroup',
  ariaLabel,
}: SegmentedProps<T>): JSX.Element {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [thumb, setThumb] = useState<ThumbRect | null>(null);

  const activeIndex = options.findIndex((o) => o.value === value);
  const enabledFlags = options.map((o) => !disabled && !o.disabled);
  const fallbackTabIndex = options.findIndex((_, i) => enabledFlags[i]);

  const measure = useCallback((): void => {
    const activeBtn = activeIndex >= 0 ? btnRefs.current[activeIndex] : null;
    if (!activeBtn) {
      setThumb(null);
      return;
    }
    let maxW = 1;
    for (const b of btnRefs.current) {
      if (b) maxW = Math.max(maxW, b.offsetWidth);
    }
    const w = activeBtn.offsetWidth;
    /* offsetLeft 相对 offsetParent 的 padding box，与绝对定位 left: 0 同一坐标系（消除 1px 边框偏差） */
    const x = activeBtn.offsetLeft;
    const scaleX = w / maxW;
    setThumb((prev) =>
      prev && prev.x === x && prev.baseW === maxW && Math.abs(prev.scaleX - scaleX) < 0.0001
        ? prev
        : { x, scaleX, baseW: maxW },
    );
  }, [activeIndex]);

  useLayoutEffect(() => {
    measure();
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    for (const b of btnRefs.current) {
      if (b) ro.observe(b);
    }
    return () => ro.disconnect();
  }, [measure, options.length, size]);

  const selectAt = (index: number): void => {
    const opt = options[index];
    if (!opt || disabled || opt.disabled) return;
    if (opt.value !== value) onChange(opt.value);
    btnRefs.current[index]?.focus();
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (disabled || options.length === 0) return;
    const focusedIdx = btnRefs.current.indexOf(document.activeElement as HTMLButtonElement);
    const cur = focusedIdx >= 0 ? focusedIdx : activeIndex >= 0 ? activeIndex : 0;

    const findNext = (step: 1 | -1): number | null => {
      for (let i = 1; i <= options.length; i += 1) {
        const idx = (cur + step * i + options.length * 2) % options.length;
        if (enabledFlags[idx]) return idx;
      }
      return null;
    };

    let next: number | null = null;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = findNext(1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = findNext(-1);
        break;
      case 'Home':
        next = options.findIndex((_, i) => enabledFlags[i]);
        break;
      case 'End':
        for (let i = options.length - 1; i >= 0; i -= 1) {
          if (enabledFlags[i]) {
            next = i;
            break;
          }
        }
        break;
      default:
        return;
    }
    if (next === null || next < 0) return;
    e.preventDefault();
    selectAt(next);
  };

  return (
    <div
      ref={rootRef}
      role={role}
      aria-label={ariaLabel}
      className={clsx('af-segmented', size === 'sm' && 'af-segmented--sm', className)}
      data-disabled={disabled ? 'true' : 'false'}
      onKeyDown={onKeyDown}
    >
      <span
        className="af-segmented__thumb"
        aria-hidden="true"
        style={{
          opacity: thumb ? 1 : 0,
          width: thumb ? `${thumb.baseW}px` : 0,
          transform: thumb
            ? `translateX(${thumb.x}px) scaleX(${thumb.scaleX})`
            : 'translateX(0px)',
        }}
      />
      {options.map((opt, i) => {
        const checked = opt.value === value;
        const itemDisabled = disabled || Boolean(opt.disabled);
        const roleProps =
          role === 'tablist'
            ? { role: 'tab' as const, 'aria-selected': checked, 'aria-controls': opt.panelId }
            : role === 'group'
              ? { 'aria-pressed': checked }
              : { role: 'radio' as const, 'aria-checked': checked };

        const btn = (
          <button
            ref={(el) => {
              btnRefs.current[i] = el;
            }}
            type="button"
            {...roleProps}
            tabIndex={!itemDisabled && (checked || (activeIndex < 0 && i === fallbackTabIndex)) ? 0 : -1}
            disabled={itemDisabled}
            onClick={() => {
              if (!itemDisabled) onChange(opt.value);
            }}
          >
            {opt.icon !== undefined && (
              <span className="af-segmented__icon" aria-hidden="true">
                {opt.icon}
              </span>
            )}
            <span className="af-segmented__text">{opt.label}</span>
          </button>
        );

        return (
          <Tooltip key={opt.value} content={opt.label} isTruncated={textTruncated}>
            {btn}
          </Tooltip>
        );
      })}
    </div>
  );
}
