import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { X } from 'lucide-react';
import { visibleFocusable } from './utils';
import { IconButton } from './IconButton';

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  className?: string;
  /** 固定底栏插槽：渲染在滚动区之外，按钮不被长内容挤出可视区（kubai 026 §3） */
  footer?: ReactNode;
}

/**
 * 与 kit.css `.af-modal[data-state='closed']` 的 transform/opacity 退场时长严格一致
 * （var(--af-dur-exit-md) = 180ms，kubai 011：退场取进场约 65% 并用 --af-ease-in）。
 */
const EXIT_MS = 180;

export function Modal({
  open,
  title,
  onClose,
  children,
  width,
  className,
  footer,
}: ModalProps): JSX.Element | null {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const exitTimerRef = useRef<number | null>(null);
  const backdropDownRef = useRef(false);
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  const clearExitTimer = useCallback((): void => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const finishClose = useCallback((): void => {
    clearExitTimer();
    if (openRef.current) return;
    const dlg = dialogRef.current;
    if (dlg && dlg.open) dlg.close();
    setMounted(false);
    setVisible(false);
    const prev = restoreFocusRef.current;
    restoreFocusRef.current = null;
    if (prev && prev.isConnected) prev.focus({ preventScroll: true });
  }, [clearExitTimer]);

  /* 进出场：open → 挂载 <dialog> 后由 layout effect showModal 并下一帧置 open；
   * 关闭 → 保留 dialog 打开播完整 180ms 退场（top layer 与背景 inert 维持到动画结束）再 close + 卸载 */
  useEffect(() => {
    if (open) {
      clearExitTimer();
      if (!mounted) setMounted(true);
      return undefined;
    }
    if (!mounted) return undefined;
    setVisible(false);
    clearExitTimer();
    exitTimerRef.current = window.setTimeout(finishClose, EXIT_MS);
    return clearExitTimer;
  }, [open, mounted, clearExitTimer, finishClose]);

  /* showModal / 初始焦点（body 内首个输入控件优先，绝不默认落在关闭 X 上） */
  useLayoutEffect(() => {
    if (!mounted || !open) return undefined;
    const dlg = dialogRef.current;
    if (!dlg) return undefined;

    if (!dlg.open) {
      restoreFocusRef.current = document.activeElement as HTMLElement | null;
      dlg.showModal();
    }
    void dlg.offsetHeight;
    let done = false;
    const reveal = (): void => {
      if (done) return;
      done = true;
      setVisible(true);
      const body = bodyRef.current;
      const inputSel =
        'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';
      const firstInput = body ? visibleFocusable(body, inputSel)[0] : undefined;
      const firstBodyControl = firstInput ?? (body ? visibleFocusable(body)[0] : undefined);
      (firstBodyControl ?? dlg).focus({ preventScroll: true });
    };
    const raf = requestAnimationFrame(reveal);
    const timer = window.setTimeout(reveal, 20);
    return () => {
      done = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [mounted, open]);

  /* 卸载兜底清理 */
  useEffect(() => {
    return () => {
      clearExitTimer();
      const dlg = dialogRef.current;
      if (dlg && dlg.open) dlg.close();
    };
  }, [clearExitTimer]);

  if (!mounted || typeof document === 'undefined') return null;

  /* 焦点陷阱：Tab / Shift+Tab 在弹窗内循环（原生 modal 之外再加一道保险） */
  const trapFocus = (e: ReactKeyboardEvent<HTMLDialogElement>): void => {
    if (e.key !== 'Tab') return;
    const root = dialogRef.current;
    if (!root) return;
    const nodes = visibleFocusable(root);
    if (nodes.length === 0) {
      e.preventDefault();
      root.focus();
      return;
    }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !root.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !root.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };

  const isOnBackdrop = (e: ReactMouseEvent<HTMLDialogElement>): boolean => {
    if (e.target !== e.currentTarget) return false;
    const rect = e.currentTarget.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  const style = width
    ? ({ ['--af-modal-w']: `${width}px` } as CSSProperties)
    : undefined;

  return createPortal(
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      className={clsx('af-modal', className)}
      style={style}
      data-state={open && visible ? 'open' : 'closed'}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (openRef.current) onClose();
      }}
      onMouseDown={(e) => {
        backdropDownRef.current = isOnBackdrop(e);
      }}
      onClick={(e) => {
        if (backdropDownRef.current && isOnBackdrop(e)) onClose();
        backdropDownRef.current = false;
      }}
      onKeyDown={(e) => {
        trapFocus(e);
        /* 阻止 keydown 继续冒泡到 window（避免 Space 播放、Delete 删除背景对象等全局快捷键穿透）；
         * 内部子控件的 React onKeyDown 与浏览器默认输入行为在此之前均已执行 */
        e.stopPropagation();
        e.nativeEvent.stopPropagation();
      }}
      onTransitionEnd={(e) => {
        if (!openRef.current && e.target === e.currentTarget && e.propertyName === 'transform') {
          finishClose();
        }
      }}
    >
      <div className="af-modal__head">
        <h2 className="af-modal__title" id={titleId}>
          {title}
        </h2>
        <IconButton title="关闭" variant="pill" onClick={onClose}>
          <X size={15} strokeWidth={1.75} />
        </IconButton>
      </div>
      <div ref={bodyRef} className="af-modal__body">
        {children}
      </div>
      {footer !== undefined && footer !== null && (
        <div className="af-modal__footer">{footer}</div>
      )}
    </dialog>,
    document.body,
  );
}
