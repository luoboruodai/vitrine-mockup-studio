import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useSceneStore, type ToastItem, type ToastKind } from '@/store/sceneStore';

/**
 * 与 kit.css `.af-toast[data-state='closed']` 的 opacity/transform 退场时长严格一致
 * （var(--af-dur-exit-sm) = 160ms，不早于 CSS 退场截断动画）。
 */
const EXIT_MS = 160;

interface ToastAction {
  label: string;
  onClick?: () => void;
  run?: () => void;
}

/** 向后兼容：R2 在 sceneStore 给 ToastItem 补可选 action / duration 后即自动生效 */
type RichToastItem = ToastItem & {
  action?: ToastAction;
  duration?: number;
};

interface ToastEntry {
  toast: ToastItem;
  state: 'open' | 'closed';
}

const ICONS: Record<ToastKind, ReactNode> = {
  info: <Info size={15} strokeWidth={1.75} />,
  success: <CircleCheck size={15} strokeWidth={1.75} />,
  error: <CircleAlert size={15} strokeWidth={1.75} />,
};

interface ToastCardProps {
  entry: ToastEntry;
  onDismiss: (id: string) => void;
  onExited: (id: string) => void;
}

function ToastCard({ entry, onDismiss, onExited }: ToastCardProps): JSX.Element {
  const { toast, state } = entry;
  const ext = toast as RichToastItem;
  /* kubai 016 §4A：status 3–5s（取 4s），带 action 的 ≥5s（取 6s），error 不自动消失直到关闭/处理 */
  const duration = ext.duration ?? (toast.kind === 'error' ? null : ext.action ? 6000 : 4000);

  const timerRef = useRef<number | null>(null);
  const remainingRef = useRef<number>(duration ?? 0);
  const startedAtRef = useRef(0);
  const hoverRef = useRef(false);
  const focusRef = useRef(false);

  const clearTimer = useCallback((): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startTimer = useCallback((): void => {
    clearTimer();
    if (duration === null || remainingRef.current <= 0) return;
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      onDismiss(toast.id);
    }, remainingRef.current);
  }, [clearTimer, duration, onDismiss, toast.id]);

  /* 鼠标悬停或焦点在 toast 内时暂停计时（kubai 016 §4A / hallmark microinteractions） */
  useEffect(() => {
    remainingRef.current = duration ?? 0;
    if (state === 'open' && !hoverRef.current && !focusRef.current) startTimer();
    else clearTimer();
    return clearTimer;
  }, [duration, state, startTimer, clearTimer]);

  const pause = (): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
    }
  };

  const maybeResume = (): void => {
    if (!hoverRef.current && !focusRef.current && state === 'open') startTimer();
  };

  const runAction = (action: ToastAction): void => {
    if (action.onClick) action.onClick();
    else if (action.run) action.run();
    onDismiss(toast.id);
  };

  return (
    <div
      className={clsx('af-toast', `af-toast--${toast.kind}`)}
      data-state={state}
      onPointerEnter={() => {
        hoverRef.current = true;
        pause();
      }}
      onPointerLeave={() => {
        hoverRef.current = false;
        maybeResume();
      }}
      onFocusCapture={() => {
        focusRef.current = true;
        pause();
      }}
      onBlurCapture={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        focusRef.current = false;
        maybeResume();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onDismiss(toast.id);
        }
      }}
      onTransitionEnd={(e) => {
        if (state === 'closed' && e.target === e.currentTarget && e.propertyName === 'opacity') {
          onExited(toast.id);
        }
      }}
    >
      <span className="af-toast__icon" aria-hidden="true">
        {ICONS[toast.kind]}
      </span>
      <span className="af-toast__msg">{toast.message}</span>
      {ext.action && (
        <button
          type="button"
          className="af-toast__action"
          onClick={() => ext.action && runAction(ext.action)}
        >
          {ext.action.label}
        </button>
      )}
      <button
        type="button"
        className="af-toast__close"
        aria-label="关闭提示"
        onClick={() => onDismiss(toast.id)}
      >
        <X size={13} strokeWidth={1.75} />
      </button>
    </div>
  );
}

/**
 * 读取 useSceneStore 的 toasts / dismissToast：
 * - 顶部居中（顶栏下方 12px）、一次一条（新替旧，grid 同格交叉淡入淡出）
 * - 新条目挂载即 data-state='open'，入场由 CSS keyframes 播放（不依赖 rAF 翻状态）；
 *   只有真正退场的条目才进入 'closed' 并启动 160ms 兜底卸载计时，绝不误删正在入场的新 toast
 * - popover="manual" 放 top layer，高于 modal 遮罩与原生 <dialog>；--af-z-toast 兜底亦高于 modal
 * - 单一常驻 role="status" 播报区放在 popover 外（隐藏 popover 不影响读屏播报）
 */
export function ToastHost(): JSX.Element | null {
  const toasts = useSceneStore((s) => s.toasts);
  const dismissToast = useSceneStore((s) => s.dismissToast);
  const [entries, setEntries] = useState<ToastEntry[]>([]);
  const [announcement, setAnnouncement] = useState('');
  const [modalDialog, setModalDialog] = useState<HTMLDialogElement | null>(null);
  const timersRef = useRef<Map<string, number>>(new Map());
  const hostRef = useRef<HTMLDivElement | null>(null);
  const lastPromotedIdRef = useRef<string | null>(null);
  const lastAnnounceIdRef = useRef<string | null>(null);
  const announceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const latestId = toasts.length > 0 ? toasts[toasts.length - 1].id : null;
    const incoming = new Map(toasts.map((t) => [t.id, t]));

    setEntries((prev) => {
      const known = new Set(prev.map((e) => e.toast.id));
      const next: ToastEntry[] = [];
      for (const entry of prev) {
        /* 已关闭且仍在退场副本列表中的旧条目不再重复追加；已不在 toasts 里的标为 closed 播退场 */
        const fresh = incoming.get(entry.toast.id);
        if (entry.state === 'closed') {
          if (entry.toast.id !== latestId) next.push(entry);
          else next.push({ toast: fresh ?? entry.toast, state: 'open' });
          continue;
        }
        next.push({
          toast: fresh ?? entry.toast,
          state: entry.toast.id === latestId ? 'open' : 'closed',
        });
      }
      for (const t of toasts) {
        /* 同批到达的非最新 toast 从未展示过，无需进退场副本；保证任何时刻最多一条 'open'（016 §4A） */
        if (!known.has(t.id) && t.id === latestId) next.push({ toast: t, state: 'open' });
      }
      return next;
    });

    if (latestId && latestId !== lastAnnounceIdRef.current) {
      lastAnnounceIdRef.current = latestId;
      const latestMsg = toasts[toasts.length - 1]?.message ?? '';
      if (announceTimerRef.current !== null) window.clearTimeout(announceTimerRef.current);
      setAnnouncement('');
      announceTimerRef.current = window.setTimeout(() => {
        announceTimerRef.current = null;
        setAnnouncement(latestMsg);
      }, 30);
    }
  }, [toasts]);

  const handleExited = useCallback((id: string): void => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setEntries((prev) => prev.filter((e) => !(e.toast.id === id && e.state === 'closed')));
  }, []);

  /* 退场兜底计时器：仅针对真正处于 'closed' 的退场条目（新条目挂载即为 'open'） */
  useEffect(() => {
    const timers = timersRef.current;
    for (const entry of entries) {
      if (entry.state === 'closed' && !timers.has(entry.toast.id)) {
        const id = entry.toast.id;
        const timer = window.setTimeout(() => {
          timers.delete(id);
          setEntries((prev) => prev.filter((e) => !(e.toast.id === id && e.state === 'closed')));
        }, EXIT_MS);
        timers.set(id, timer);
      } else if (entry.state === 'open' && timers.has(entry.toast.id)) {
        window.clearTimeout(timers.get(entry.toast.id)!);
        timers.delete(entry.toast.id);
      }
    }
  }, [entries]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
      if (announceTimerRef.current !== null) window.clearTimeout(announceTimerRef.current);
    };
  }, []);

  const latestOpenId =
    entries.filter((e) => e.state === 'open').slice(-1)[0]?.toast.id ?? null;

  /* 检测当前打开的原生模态 <dialog>：模态打开期间把 toast 直接挂进 dialog 子树（kubai 016 §5），
   * 既不受页面 inert 影响，也不会被模态 backdrop / top layer 顺序压到后面 */
  useEffect(() => {
    const findOpenModal = (): void => {
      const dlg = document.querySelector<HTMLDialogElement>('dialog[open][aria-modal="true"]');
      setModalDialog((prev) => (prev === dlg ? prev : dlg));
    };
    findOpenModal();
    if (typeof MutationObserver === 'undefined') return undefined;
    const mo = new MutationObserver(findOpenModal);
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open'],
    });
    return () => mo.disconnect();
  }, []);

  /* 非模态场景：popover="manual" 放 top layer 高于抽屉/面板；新 toast 到达时顶到最上 */
  useLayoutEffect(() => {
    if (modalDialog) return;
    const host = hostRef.current;
    if (!host || typeof host.showPopover !== 'function') return;
    try {
      if (!host.matches(':popover-open')) {
        host.showPopover();
        lastPromotedIdRef.current = latestOpenId;
      } else if (latestOpenId && latestOpenId !== lastPromotedIdRef.current) {
        host.hidePopover();
        host.showPopover();
        lastPromotedIdRef.current = latestOpenId;
      }
    } catch {
      /* Popover API 不可用时退化为 fixed + --af-z-toast（已高于 modal） */
    }
  }, [latestOpenId, entries.length, modalDialog]);

  if (typeof document === 'undefined') return null;

  const ordered = [...entries].sort((a, b) => {
    if (a.state === b.state) return 0;
    return a.state === 'closed' ? -1 : 1;
  });

  const cards = ordered.map((entry) => (
    <ToastCard
      key={entry.toast.id}
      entry={entry}
      onDismiss={dismissToast}
      onExited={handleExited}
    />
  ));

  return (
    <>
      {createPortal(
        <div className="af-sr-only" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>,
        document.body,
      )}
      {entries.length > 0 &&
        (modalDialog
          ? createPortal(
              <div className="af-toast-host" data-in-dialog="true">
                {cards}
              </div>,
              modalDialog,
            )
          : createPortal(
              <div ref={hostRef} popover="manual" className="af-toast-host">
                {cards}
              </div>,
              document.body,
            ))}
    </>
  );
}
