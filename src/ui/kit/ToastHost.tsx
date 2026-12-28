import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useSceneStore, type ToastItem, type ToastKind } from '@/store/sceneStore';

const EXIT_MS = 220;

interface ToastEntry {
  toast: ToastItem;
  state: 'open' | 'closed';
}

const ICONS: Record<ToastKind, ReactNode> = {
  info: <Info size={14} strokeWidth={1.75} />,
  success: <CircleCheck size={14} strokeWidth={1.75} />,
  error: <CircleAlert size={14} strokeWidth={1.75} />,
};

/**
 * 读取 useSceneStore 的 toasts / dismissToast，右下角堆叠滑入。
 * 本地保留 220ms 退场副本，让 store 移除后仍有平滑退出动效。
 */
export function ToastHost(): JSX.Element | null {
  const toasts = useSceneStore((s) => s.toasts);
  const dismissToast = useSceneStore((s) => s.dismissToast);
  const [entries, setEntries] = useState<ToastEntry[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    setEntries((prev) => {
      const incoming = new Map(toasts.map((t) => [t.id, t]));
      const next: ToastEntry[] = prev.map((entry) =>
        incoming.has(entry.toast.id) ? entry : { ...entry, state: 'closed' },
      );
      const known = new Set(prev.map((e) => e.toast.id));
      for (const t of toasts) {
        if (!known.has(t.id)) next.push({ toast: t, state: 'closed' });
      }
      return next;
    });

    const raf = requestAnimationFrame(() => {
      setEntries((prev) => {
        const alive = new Set(toasts.map((t) => t.id));
        let changed = false;
        const next = prev.map((e) => {
          if (e.state === 'closed' && alive.has(e.toast.id)) {
            changed = true;
            return { ...e, state: 'open' as const };
          }
          return e;
        });
        return changed ? next : prev;
      });
    });

    return () => cancelAnimationFrame(raf);
  }, [toasts]);

  /* 退场结束后清理副本 */
  useEffect(() => {
    const timers = timersRef.current;
    for (const entry of entries) {
      if (entry.state === 'closed' && !timers.has(entry.toast.id)) {
        const id = entry.toast.id;
        const timer = window.setTimeout(() => {
          timers.delete(id);
          setEntries((prev) => prev.filter((e) => e.toast.id !== id));
        }, EXIT_MS);
        timers.set(id, timer);
      }
    }
  }, [entries]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="af-toast-host" role="region" aria-label="通知" aria-live="polite">
      {entries.map(({ toast, state }) => (
        <div
          key={toast.id}
          className={clsx('af-toast', `af-toast--${toast.kind}`)}
          data-state={state}
          role={toast.kind === 'error' ? 'alert' : 'status'}
        >
          <span className="af-toast__icon" aria-hidden="true">
            {ICONS[toast.kind]}
          </span>
          <span className="af-toast__msg">{toast.message}</span>
          <button
            type="button"
            className="af-toast__close"
            title="关闭提示"
            aria-label="关闭提示"
            onClick={() => dismissToast(toast.id)}
          >
            <X size={12} strokeWidth={1.75} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
