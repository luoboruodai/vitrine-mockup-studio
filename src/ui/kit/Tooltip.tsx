import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent as ReactFocusEvent,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipProps {
  /** 提示正文（纯文本标签） */
  content: ReactNode;
  /** 可选快捷键键帽，如 `⌘Z` */
  shortcut?: string;
  placement?: TooltipPlacement;
  /** 首次悬停延迟，默认 500ms（kubai 025 §1a）；同组切换自动免等待 */
  delayMs?: number;
  disabled?: boolean;
  /** 仅在文本真截断时才提示时传入（kubai 029 §1c） */
  isTruncated?: (anchor: HTMLElement) => boolean;
  children: ReactElement;
}

type Phase = 'hidden' | 'open' | 'closed';

interface TooltipPos {
  x: number;
  y: number;
  side: TooltipPlacement;
}

/** 退场纯透明度过渡 60ms（kubai 025 §3），与 kit.css .af-tooltip__bubble[data-state='closed'] 一致 */
const EXIT_MS = 60;
const GAP = 8;
const VIEWPORT_PAD = 16;
const GROUP_SKIP_MS = 400;

/* 全局只同时存在一个 Tooltip，且同组内切换免等待（kubai 025 §1a/§2） */
let activeToken: symbol | null = null;
let activeImmediateClose: (() => void) | null = null;
let lastHideAt = -Infinity;

const OPPOSITE: Record<TooltipPlacement, TooltipPlacement> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

const ORIGIN_OF_SIDE: Record<TooltipPlacement, string> = {
  top: '50% 100%',
  bottom: '50% 0%',
  left: '100% 50%',
  right: '0% 50%',
};

/** 进出场从贴近触发器的一侧位移 4px + scale(0.97)（kubai 027 §2f、Popover origin Note） */
const OFFSET_OF_SIDE: Record<TooltipPlacement, { dx: string; dy: string }> = {
  top: { dx: '0px', dy: '4px' },
  bottom: { dx: '0px', dy: '-4px' },
  left: { dx: '4px', dy: '0px' },
  right: { dx: '-4px', dy: '0px' },
};

function callHandler(fn: unknown, e: unknown): void {
  if (typeof fn === 'function') (fn as (event: unknown) => void)(e);
}

/**
 * 轻量 Tooltip（kubai 009 §3 / 025 / 026 §4 / 029 §1c）：
 * - `popover="manual"` 放 top layer，不被侧栏 `overflow` 裁切，也不压不开 modal `<dialog>`
 * - 首次悬停 500ms、组内切换 0ms（离开组后 400ms 内免等待）、键盘 focus 0ms、Esc 即关
 * - 按下触发器即隐藏且移出前不再弹；与触发器间距 8px，视口留白 16px，靠边 flip/shift
 * - 不包裹额外 DOM，直接克隆单个触发子元素合并事件与 ref
 */
export function Tooltip({
  content,
  shortcut,
  placement = 'top',
  delayMs = 500,
  disabled = false,
  isTruncated,
  children,
}: TooltipProps): JSX.Element {
  const tooltipId = useId();
  const [token] = useState(() => Symbol('af-tooltip'));
  const anchorRef = useRef<HTMLElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const phaseRef = useRef<Phase>('hidden');
  const suppressedRef = useRef(false);
  const [phase, setPhase] = useState<Phase>('hidden');
  const [pos, setPos] = useState<TooltipPos | null>(null);

  const setPhaseSync = useCallback((next: Phase): void => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearTimers = useCallback((): void => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const hideImmediate = useCallback((): void => {
    clearTimers();
    if (activeToken === token) {
      activeToken = null;
      activeImmediateClose = null;
    }
    lastHideAt = performance.now();
    setPhaseSync('hidden');
  }, [clearTimers, setPhaseSync, token]);

  useEffect(() => {
    return () => {
      clearTimers();
      if (activeToken === token) {
        activeToken = null;
        activeImmediateClose = null;
      }
    };
  }, [clearTimers, token]);

  useEffect(() => {
    if (disabled && phaseRef.current !== 'hidden') hideImmediate();
  }, [disabled, hideImmediate]);

  const scheduleClose = useCallback(
    (immediate = false): void => {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      if (phaseRef.current === 'hidden') return;
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      if (activeToken === token) {
        activeToken = null;
        activeImmediateClose = null;
      }
      lastHideAt = performance.now();
      if (immediate) {
        setPhaseSync('hidden');
        return;
      }
      setPhaseSync('closed');
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        if (phaseRef.current === 'closed') setPhaseSync('hidden');
      }, EXIT_MS);
    },
    [setPhaseSync, token],
  );

  const canShow = useCallback((): boolean => {
    if (disabled || content === null || content === undefined || content === '') return false;
    if (suppressedRef.current) return false;
    const anchor = anchorRef.current;
    if (!anchor || !anchor.isConnected) return false;
    if (isTruncated && !isTruncated(anchor)) return false;
    return true;
  }, [content, disabled, isTruncated]);

  const showNow = useCallback((): void => {
    if (!canShow()) return;
    if (activeToken !== null && activeToken !== token && activeImmediateClose) {
      activeImmediateClose();
    }
    clearTimers();
    activeToken = token;
    activeImmediateClose = hideImmediate;
    setPhaseSync('open');
  }, [canShow, clearTimers, hideImmediate, setPhaseSync, token]);

  const scheduleOpen = useCallback(
    (fromKeyboard: boolean): void => {
      if (!canShow()) return;
      if (openTimerRef.current !== null) window.clearTimeout(openTimerRef.current);
      if (fromKeyboard) {
        showNow();
        return;
      }
      if (phaseRef.current === 'open') return;
      const warm = activeToken !== null || performance.now() - lastHideAt < GROUP_SKIP_MS;
      const wait = warm ? 0 : delayMs;
      if (wait <= 0) showNow();
      else {
        openTimerRef.current = window.setTimeout(() => {
          openTimerRef.current = null;
          showNow();
        }, wait);
      }
    },
    [canShow, delayMs, showNow],
  );

  /* top layer 打开 + 定位（8px 间距、16px 视口留白、flip/shift、滚动与缩放跟随） */
  useLayoutEffect(() => {
    if (phase === 'hidden') return undefined;
    const pop = popRef.current;
    const anchor = anchorRef.current;
    if (!pop || !anchor) return undefined;

    if (phase === 'open' && !pop.matches(':popover-open') && typeof pop.showPopover === 'function') {
      try {
        pop.showPopover();
      } catch {
        /* 已打开或不支持时保持 fixed 定位兜底 */
      }
    }

    const place = (): void => {
      const rect = anchor.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      const tipW = pop.offsetWidth;
      const tipH = pop.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const coordsFor = (side: TooltipPlacement): { x: number; y: number } => {
        switch (side) {
          case 'top':
            return { x: rect.left + rect.width / 2 - tipW / 2, y: rect.top - GAP - tipH };
          case 'bottom':
            return { x: rect.left + rect.width / 2 - tipW / 2, y: rect.bottom + GAP };
          case 'left':
            return { x: rect.left - GAP - tipW, y: rect.top + rect.height / 2 - tipH / 2 };
          case 'right':
            return { x: rect.right + GAP, y: rect.top + rect.height / 2 - tipH / 2 };
        }
      };

      const fits = (side: TooltipPlacement): boolean => {
        const c = coordsFor(side);
        return (
          c.x >= VIEWPORT_PAD &&
          c.x + tipW <= vw - VIEWPORT_PAD &&
          c.y >= VIEWPORT_PAD &&
          c.y + tipH <= vh - VIEWPORT_PAD
        );
      };

      let side = placement;
      if (!fits(side) && fits(OPPOSITE[side])) side = OPPOSITE[side];
      const c = coordsFor(side);
      const maxX = Math.max(VIEWPORT_PAD, vw - VIEWPORT_PAD - tipW);
      const maxY = Math.max(VIEWPORT_PAD, vh - VIEWPORT_PAD - tipH);
      const x = Math.round(Math.min(maxX, Math.max(VIEWPORT_PAD, c.x)));
      const y = Math.round(Math.min(maxY, Math.max(VIEWPORT_PAD, c.y)));

      setPos((prev) => (prev && prev.x === x && prev.y === y && prev.side === side ? prev : { x, y, side }));
    };

    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(place);
      ro.observe(anchor);
      ro.observe(pop);
    }
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      ro?.disconnect();
    };
  }, [phase, placement, content, shortcut]);

  /* 打开期间 Esc 立即关闭并拦截（避免同时触发 Modal 的 Esc 关闭，kubai 009 §3） */
  useEffect(() => {
    if (phase === 'hidden') return undefined;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      scheduleClose(true);
    };
    const onWindowBlur = (): void => scheduleClose(true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [phase, scheduleClose]);

  const child = (isValidElement(children) ? children : null) as ReactElement<Record<string, unknown>> | null;
  if (!child) return <>{children}</>;

  const childProps = child.props;
  const childRef = childProps.ref as Ref<HTMLElement> | undefined;

  const setMergedRef = (node: HTMLElement | null): (() => void) | void => {
    anchorRef.current = node;
    let cleanup: (() => void) | void = undefined;
    if (typeof childRef === 'function') {
      cleanup = (childRef as (instance: HTMLElement | null) => (() => void) | void)(node);
    } else if (childRef && typeof childRef === 'object') {
      (childRef as { current: HTMLElement | null }).current = node;
    }
    return typeof cleanup === 'function'
      ? () => {
          anchorRef.current = null;
          cleanup();
        }
      : undefined;
  };

  const prevDescribedBy = childProps['aria-describedby'] as string | undefined;
  const describedBy =
    phase === 'open'
      ? [prevDescribedBy, tooltipId].filter(Boolean).join(' ')
      : prevDescribedBy;

  const merged: Record<string, unknown> = {
    ref: setMergedRef,
    title: undefined,
    'aria-describedby': describedBy,
    onPointerEnter: (e: ReactPointerEvent<HTMLElement>) => {
      callHandler(childProps.onPointerEnter, e);
      if (e.pointerType === 'touch') return;
      scheduleOpen(false);
    },
    onPointerLeave: (e: ReactPointerEvent<HTMLElement>) => {
      callHandler(childProps.onPointerLeave, e);
      suppressedRef.current = false;
      scheduleClose(false);
    },
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      callHandler(childProps.onPointerDown, e);
      suppressedRef.current = true;
      scheduleClose(true);
    },
    onFocus: (e: ReactFocusEvent<HTMLElement>) => {
      callHandler(childProps.onFocus, e);
      scheduleOpen(true);
    },
    onBlur: (e: ReactFocusEvent<HTMLElement>) => {
      callHandler(childProps.onBlur, e);
      scheduleClose(false);
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      callHandler(childProps.onKeyDown, e);
      if (e.key === 'Escape' && phaseRef.current !== 'hidden') {
        scheduleClose(true);
      }
    },
  };

  const activeSide = pos?.side ?? placement;
  const offset = OFFSET_OF_SIDE[activeSide];
  const popStyle: CSSProperties = {
    transform: pos ? `translate3d(${pos.x}px, ${pos.y}px, 0)` : undefined,
    visibility: pos ? undefined : 'hidden',
  };

  return (
    <>
      {cloneElement(child, merged)}
      {phase !== 'hidden' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            id={tooltipId}
            popover="manual"
            className="af-tooltip"
            data-side={activeSide}
            style={popStyle}
            role="tooltip"
          >
            <div
              className="af-tooltip__bubble"
              data-state={phase}
              style={
                {
                  transformOrigin: ORIGIN_OF_SIDE[activeSide],
                  ['--af-tip-dx' as string]: offset.dx,
                  ['--af-tip-dy' as string]: offset.dy,
                } as CSSProperties
              }
            >
              <span className="af-tooltip__text">{content}</span>
              {shortcut && <kbd className="af-tooltip__kbd">{shortcut}</kbd>}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
