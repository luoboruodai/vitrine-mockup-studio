/**
 * S11 `ui-panels` — 顶部悬浮胶囊组（左 / 中 / 右固定位置，kubai 033 §2 / 028）
 * 左：侧栏开关 + Vitrine 字标 + 可编辑项目名（常显同一处，不随侧栏开合增删；macOS 避开红绿灯 92px）
 * 中：画质切换 + 画幅选择（比例与尺寸浮层），居中独立成组
 * 右：辅助线折叠菜单 / 帮助 / 隐藏界面 / 检查器开关 / 导出（进行中点击重开进度，⌘/Ctrl+E 见 hooks.ts）
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type React from 'react';
import {
  Check,
  ChevronDown,
  CircleQuestionMark,
  Download,
  Eye,
  EyeOff,
  Grid3x3,
  LoaderCircle,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { computeExportSize, parseAspectRatio } from '@/export/sizing';
import { useSceneStore } from '@/store/sceneStore';
import { IconButton, Segmented } from '@/ui/kit';
import { ASPECT_OPTIONS, QUALITY_OPTIONS } from './constants';
import { HELP_EVENT, isEditableTarget, openHelpModal, useGlobalShortcuts } from './hooks';
import { useCompositionGuides } from './TextOverlayLayer';
import type { GuideKey } from './TextOverlayLayer';

function useViewportSize(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1920 : window.innerWidth,
    height: typeof window === 'undefined' ? 1080 : window.innerHeight,
  }));

  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return size;
}

function AspectRatioGlyph({
  ratio,
  size = 14,
}: {
  ratio: number;
  size?: number;
}): React.JSX.Element {
  const safeRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : 16 / 9;
  const maxSide = 10.5;
  const w = safeRatio >= 1 ? maxSide : maxSide * safeRatio;
  const h = safeRatio >= 1 ? maxSide / safeRatio : maxSide;
  const x = Number(((16 - w) / 2).toFixed(2));
  const y = Number(((16 - h) / 2).toFixed(2));

  return (
    <svg
      className="af-aspect-glyph"
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x={x}
        y={y}
        width={Number(w.toFixed(2))}
        height={Number(h.toFixed(2))}
        rx="1.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
      />
    </svg>
  );
}

export function ProjectNameField(): React.JSX.Element {
  const projectName = useSceneStore((s) => s.projectName);
  const setProjectName = useSceneStore((s) => s.setProjectName);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(projectName);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipCommitRef = useRef(false);

  useEffect(() => {
    if (!editing) setDraft(projectName);
  }, [projectName, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = () => {
    const next = draft.trim() || '未命名作品';
    setEditing(false);
    if (next !== useSceneStore.getState().projectName) {
      setProjectName(next);
    }
  };

  return (
    <div className="af-topbar-project">
      {editing ? (
        <input
          ref={inputRef}
          className="af-input af-topbar-project__input"
          value={draft}
          maxLength={48}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (skipCommitRef.current) {
              skipCommitRef.current = false;
              return;
            }
            commit();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              skipCommitRef.current = true;
              setDraft(projectName);
              setEditing(false);
            }
          }}
          aria-label="作品名称"
        />
      ) : (
        <button
          type="button"
          className="af-topbar-project__btn"
          title="点击重命名作品"
          onClick={() => {
            skipCommitRef.current = false;
            setDraft(projectName);
            setEditing(true);
          }}
        >
          <span className="af-topbar-project__text">{projectName}</span>
        </button>
      )}
    </div>
  );
}

interface PopoverLayout {
  width: number;
  left: number;
  top: number;
  maxHeight: number;
  placement: 'top' | 'bottom';
  originX: number;
}

/**
 * 顶栏浮层共用定位与关闭逻辑（kubai 026 / 009）：
 * - portal 到 body，8px 间距、16px 视口留白，下方不足翻转上方并限高内滚，左右平移避让边缘
 * - 打开、缩放、滚动、尺寸变化时重算；外点关闭（不抢焦点），Esc 关闭归还焦点，焦点外移/失焦收起
 */
function useTopBarPopover(preferredWidth: number) {
  const [open, setOpen] = useState(false);
  const [layout, setLayout] = useState<PopoverLayout | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const initialIndexRef = useRef(0);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    setLayout(null);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const openMenu = useCallback((initialIndex = 0) => {
    initialIndexRef.current = initialIndex;
    setOpen(true);
  }, []);

  const toggleMenu = useCallback(
    (initialIndex = 0) => {
      if (open) close(false);
      else openMenu(initialIndex);
    },
    [open, close, openMenu],
  );

  useLayoutEffect(() => {
    if (!open) return undefined;
    const update = (): void => {
      const trigger = triggerRef.current;
      const pop = popRef.current;
      if (!trigger || !pop) return;
      const tr = trigger.getBoundingClientRect();
      if (tr.width === 0 && tr.height === 0) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(preferredWidth, Math.max(160, vw - 32));
      const naturalH = pop.scrollHeight || pop.offsetHeight || 240;
      const belowTop = tr.bottom + 8;
      const belowRoom = vh - 16 - belowTop;
      const aboveRoom = tr.top - 8 - 16;
      const placement: 'top' | 'bottom' =
        belowRoom >= naturalH || belowRoom >= aboveRoom ? 'bottom' : 'top';
      const roomH = Math.max(120, placement === 'bottom' ? belowRoom : aboveRoom);
      const maxHeight = Math.round(Math.min(naturalH, roomH));
      const rawTop = placement === 'bottom' ? belowTop : tr.top - 8 - maxHeight;
      const top = Math.round(Math.min(Math.max(16, vh - 16 - maxHeight), Math.max(16, rawTop)));
      const left = Math.round(Math.min(Math.max(16, vw - 16 - width), Math.max(16, tr.left)));
      const originX = Math.round(Math.min(width - 12, Math.max(12, tr.left + tr.width / 2 - left)));
      setLayout((prev) =>
        prev &&
        prev.width === width &&
        prev.left === left &&
        prev.top === top &&
        prev.maxHeight === maxHeight &&
        prev.placement === placement &&
        prev.originX === originX
          ? prev
          : { width, left, top, maxHeight, placement, originX },
      );
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro) {
      if (triggerRef.current) ro.observe(triggerRef.current);
      if (popRef.current) ro.observe(popRef.current);
    }
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      ro?.disconnect();
    };
  }, [open, preferredWidth]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e: PointerEvent): void => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close(true);
    };
    const onFocusIn = (e: FocusEvent): void => {
      const target = e.target as Node | null;
      if (!target || !popRef.current) return;
      if (popRef.current.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    const onDismiss = (): void => close(false);

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('blur', onDismiss);
    window.addEventListener(HELP_EVENT, onDismiss);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('blur', onDismiss);
      window.removeEventListener(HELP_EVENT, onDismiss);
    };
  }, [open, close]);

  return { open, layout, triggerRef, popRef, initialIndexRef, close, openMenu, toggleMenu };
}

function popoverStyle(layout: PopoverLayout | null, preferredWidth: number): React.CSSProperties {
  return {
    width: layout?.width ?? preferredWidth,
    left: layout?.left ?? 16,
    top: layout?.top ?? 60,
    maxHeight: layout ? `${layout.maxHeight}px` : undefined,
    transformOrigin: layout
      ? `${layout.originX}px ${layout.placement === 'bottom' ? '0%' : '100%'}`
      : '0% 0%',
    visibility: layout ? 'visible' : 'hidden',
    ['--af-pop-from-y' as string]: layout?.placement === 'top' ? '4px' : '-4px',
  };
}

/** 画幅选择器：保持当前值可见，列表含比例图示、名称与导出参考像素 */
function AspectRatioPicker(): React.JSX.Element {
  const aspect = useSceneStore((s) => s.aspect);
  const longEdge = useSceneStore((s) => s.exportSettings.longEdge);
  const setAspect = useSceneStore((s) => s.setAspect);
  const viewport = useViewportSize();
  const listboxId = useId();
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const {
    open,
    layout,
    triggerRef,
    popRef,
    initialIndexRef,
    close,
    openMenu,
    toggleMenu,
  } = useTopBarPopover(268);

  const foundIndex = ASPECT_OPTIONS.findIndex((o) => o.value === aspect);
  const selectedIndex = foundIndex >= 0 ? foundIndex : 0;
  const currentLabel = ASPECT_OPTIONS[selectedIndex]?.label ?? String(aspect);
  const sepIndex = currentLabel.indexOf(' · ');
  const prefix = sepIndex >= 0 ? `${currentLabel.slice(0, sepIndex)} · ` : '';
  const mainLabel = sepIndex >= 0 ? currentLabel.slice(sepIndex + 3) : currentLabel;

  const ratio = parseAspectRatio(aspect, viewport.width, viewport.height);
  const targetSize = computeExportSize(longEdge, aspect, viewport.width, viewport.height);
  const targetPixels = `${targetSize.width}×${targetSize.height}`;

  useLayoutEffect(() => {
    if (!open) return;
    const idx = Math.min(Math.max(0, initialIndexRef.current), ASPECT_OPTIONS.length - 1);
    itemRefs.current[idx]?.focus({ preventScroll: true });
  }, [open, initialIndexRef]);

  const chooseAt = (index: number): void => {
    const opt = ASPECT_OPTIONS[index];
    if (!opt) return;
    if (opt.value !== useSceneStore.getState().aspect) setAspect(opt.value);
    close(true);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      if (open) itemRefs.current[selectedIndex]?.focus({ preventScroll: true });
      else openMenu(selectedIndex);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      toggleMenu(selectedIndex);
    }
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Tab') {
      e.preventDefault();
      close(true);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      const idx = itemRefs.current.indexOf(document.activeElement as HTMLButtonElement);
      if (idx >= 0) chooseAt(idx);
      return;
    }
    const cur = itemRefs.current.indexOf(document.activeElement as HTMLButtonElement);
    let next: number | null = null;
    if (e.key === 'ArrowDown') next = cur < 0 ? 0 : (cur + 1) % ASPECT_OPTIONS.length;
    else if (e.key === 'ArrowUp')
      next = cur < 0 ? ASPECT_OPTIONS.length - 1 : (cur - 1 + ASPECT_OPTIONS.length) % ASPECT_OPTIONS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = ASPECT_OPTIONS.length - 1;
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    itemRefs.current[next]?.focus({ preventScroll: true });
  };

  return (
    <div className="af-aspect-picker">
      <button
        ref={triggerRef}
        type="button"
        className="af-pill af-aspect-trigger"
        data-open={open ? 'true' : 'false'}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={`画布画幅比例：${currentLabel}，导出参考像素 ${targetPixels}`}
        title="画布画幅比例"
        onClick={() => toggleMenu(selectedIndex)}
        onKeyDown={handleTriggerKeyDown}
      >
        <AspectRatioGlyph ratio={ratio} />
        <span className="af-aspect-trigger__text">
          {prefix && <span className="af-aspect-trigger__prefix">{prefix}</span>}
          <span>{mainLabel}</span>
        </span>
        <ChevronDown size={12} className="af-topbar-chevron" aria-hidden="true" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            id={listboxId}
            role="listbox"
            aria-label="画布画幅比例"
            className="af-topbar-popover af-aspect-popover"
            onKeyDown={handleListKeyDown}
            style={popoverStyle(layout, 268)}
          >
            {ASPECT_OPTIONS.map((opt, idx) => {
              const selected = opt.value === aspect;
              const optSize = computeExportSize(
                longEdge,
                opt.value,
                viewport.width,
                viewport.height,
              );
              const optRatio = parseAspectRatio(opt.value, viewport.width, viewport.height);
              const labelSep = opt.label.indexOf(' · ');
              const name = labelSep >= 0 ? opt.label.slice(0, labelSep) : opt.label;
              const ratioText = labelSep >= 0 ? opt.label.slice(labelSep + 3) : '';
              return (
                <button
                  key={opt.value}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={selected}
                  className="af-topbar-pop-item af-aspect-option"
                  onClick={() => chooseAt(idx)}
                >
                  <span className="af-aspect-option__glyph">
                    <AspectRatioGlyph ratio={optRatio} size={16} />
                  </span>
                  <span className="af-aspect-option__label">
                    <span className="af-aspect-option__name">{name}</span>
                    {ratioText && <span className="af-aspect-option__ratio">{ratioText}</span>}
                  </span>
                  <span className="af-aspect-option__size">{`${optSize.width}×${optSize.height}`}</span>
                  <span className="af-topbar-pop-check" aria-hidden="true">
                    <Check size={13} strokeWidth={2.2} />
                  </span>
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}

const GUIDE_MENU_ITEMS: { key: GuideKey; label: string; title: string }[] = [
  { key: 'thirds', label: '三分法', title: '三分法九宫格参考线（不进导出图）' },
  { key: 'center', label: '中心十字', title: '中心十字参考线（不进导出图）' },
  { key: 'safe916', label: '9:16 安全区', title: '9:16 竖屏画框与社媒安全区参考线（不进导出图）' },
];

/** 构图辅助线折叠菜单：收进顶栏，不遮主体；多选开关勾选后不自动关菜单，键盘完整可用 */
function GuidesMenu(): React.JSX.Element {
  const { flags, storeShowGuides, toggleGuide, clearGuides } = useCompositionGuides();
  const menuId = useId();
  const {
    open,
    layout,
    triggerRef,
    popRef,
    initialIndexRef,
    close,
    openMenu,
    toggleMenu,
  } = useTopBarPopover(192);

  const anyOn = storeShowGuides && (flags.thirds || flags.center || flags.safe916);

  const getItems = useCallback((): HTMLButtonElement[] => {
    if (!popRef.current) return [];
    return Array.from(
      popRef.current.querySelectorAll<HTMLButtonElement>(
        '[role="menuitemcheckbox"], [role="menuitem"]',
      ),
    );
  }, [popRef]);

  useLayoutEffect(() => {
    if (!open) return;
    const items = getItems();
    if (items.length === 0) return;
    const idx =
      initialIndexRef.current < 0
        ? items.length - 1
        : Math.min(initialIndexRef.current, items.length - 1);
    items[idx]?.focus({ preventScroll: true });
  }, [open, getItems, initialIndexRef]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      if (open) {
        const items = getItems();
        items[e.key === 'ArrowDown' ? 0 : items.length - 1]?.focus({ preventScroll: true });
      } else {
        openMenu(e.key === 'ArrowDown' ? 0 : -1);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      toggleMenu(0);
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Tab') {
      e.preventDefault();
      close(true);
      return;
    }
    const items = getItems();
    if (items.length === 0) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      const active = document.activeElement as HTMLButtonElement;
      if (items.includes(active)) active.click();
      return;
    }
    const cur = items.indexOf(document.activeElement as HTMLButtonElement);
    let next: number | null = null;
    if (e.key === 'ArrowDown') next = cur < 0 ? 0 : (cur + 1) % items.length;
    else if (e.key === 'ArrowUp')
      next = cur < 0 ? items.length - 1 : (cur - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    items[next]?.focus({ preventScroll: true });
  };

  return (
    <div className="af-topbar-guide-slot">
      <button
        ref={triggerRef}
        type="button"
        className="af-icon-btn af-topbar-guide-trigger"
        data-open={open ? 'true' : 'false'}
        data-active={anyOn ? 'true' : 'false'}
        aria-label="构图辅助线"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title="构图辅助线"
        onClick={() => toggleMenu(0)}
        onKeyDown={handleTriggerKeyDown}
      >
        <Grid3x3 size={15} aria-hidden="true" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            id={menuId}
            role="menu"
            aria-label="构图辅助线"
            className="af-topbar-popover af-guides-popover"
            onKeyDown={handleMenuKeyDown}
            style={popoverStyle(layout, 192)}
          >
            {GUIDE_MENU_ITEMS.map((item) => {
              const checked = storeShowGuides && flags[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={checked}
                  title={item.title}
                  className="af-topbar-pop-item af-guide-option"
                  onClick={() => toggleGuide(item.key)}
                >
                  <span className="af-guide-check" aria-hidden="true">
                    <Check size={10} strokeWidth={3} />
                  </span>
                  <span className="af-guide-option__label">{item.label}</span>
                </button>
              );
            })}
            {anyOn && (
              <>
                <div className="af-topbar-pop-sep" aria-hidden="true" />
                <button
                  type="button"
                  role="menuitem"
                  className="af-topbar-pop-item af-guide-option"
                  onClick={() => {
                    const first = getItems()[0];
                    clearGuides();
                    first?.focus({ preventScroll: true });
                  }}
                >
                  <span className="af-guide-check af-guide-check--action" aria-hidden="true" />
                  <span className="af-guide-option__label">全部关闭</span>
                </button>
              </>
            )}
            <div className="af-topbar-pop-note">仅预览显示，不进导出图</div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export function TopBar(): React.JSX.Element {
  useGlobalShortcuts();

  const sidebarOpen = useSceneStore((s) => s.sidebarOpen);
  const inspectorOpen = useSceneStore((s) => s.inspectorOpen);
  const hudHidden = useSceneStore((s) => s.hudHidden);
  const quality = useSceneStore((s) => s.quality);
  const exporting = useSceneStore((s) => s.exporting);
  const exportProgress = useSceneStore((s) => s.exportProgress);
  const setUI = useSceneStore((s) => s.setUI);
  const setQuality = useSceneStore((s) => s.setQuality);

  const [restorePeek, setRestorePeek] = useState(false);
  const restoreTimerRef = useRef<number | null>(null);
  const bridgePlatform = typeof window !== 'undefined' ? window.vitrine?.platform : undefined;
  const isMacElectron = bridgePlatform === 'darwin';
  const exportPct = Math.round(Math.min(1, Math.max(0, exportProgress)) * 100);

  const scheduleRestoreHide = useCallback(() => {
    if (restoreTimerRef.current !== null) window.clearTimeout(restoreTimerRef.current);
    restoreTimerRef.current = window.setTimeout(() => {
      restoreTimerRef.current = null;
      setRestorePeek(false);
    }, 2000);
  }, []);

  const revealRestore = useCallback(() => {
    setRestorePeek(true);
    scheduleRestoreHide();
  }, [scheduleRestoreHide]);

  useEffect(() => {
    if (!hudHidden) {
      if (restoreTimerRef.current !== null) {
        window.clearTimeout(restoreTimerRef.current);
        restoreTimerRef.current = null;
      }
      setRestorePeek(false);
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.clientY <= 56 && e.clientX <= (isMacElectron ? 240 : 160)) {
        setRestorePeek(true);
        scheduleRestoreHide();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || isEditableTarget(e.target)) return;
      if (document.querySelector('[aria-modal="true"], dialog[open]')) return;
      e.preventDefault();
      setUI({ hudHidden: false });
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', onKeyDown);
      if (restoreTimerRef.current !== null) {
        window.clearTimeout(restoreTimerRef.current);
        restoreTimerRef.current = null;
      }
    };
  }, [hudHidden, isMacElectron, scheduleRestoreHide, setUI]);

  useEffect(
    () => () => {
      if (restoreTimerRef.current !== null) window.clearTimeout(restoreTimerRef.current);
    },
    [],
  );

  if (hudHidden) {
    return (
      <header
        className="af-hud-top af-hud-top--restore"
        data-macos={isMacElectron ? 'true' : 'false'}
        data-platform={bridgePlatform}
        data-peek={restorePeek ? 'true' : 'false'}
      >
        <div
          className="af-hud-restore"
          onPointerEnter={revealRestore}
          onPointerMove={scheduleRestoreHide}
          onPointerLeave={scheduleRestoreHide}
          onFocusCapture={revealRestore}
          onBlurCapture={scheduleRestoreHide}
        >
          <IconButton
            title="显示界面 (H / Esc)"
            variant="ghost"
            className="af-hud-restore__btn"
            onClick={() => setUI({ hudHidden: false })}
          >
            <Eye size={15} />
          </IconButton>
        </div>
      </header>
    );
  }

  return (
    <header
      className="af-hud-top"
      data-macos={isMacElectron ? 'true' : 'false'}
      data-platform={bridgePlatform}
    >
      {/* 左：开关 + 字标 + 项目名常显同一处，开合侧栏不挪位不换元素（kubai 028 / 036 §3） */}
      <div className="af-pill-group af-topbar-group af-topbar-group--left">
        <span className="af-topbar-toggle-slot af-topbar-toggle-slot--sidebar">
          <IconButton
            title={sidebarOpen ? '收起侧栏' : '展开侧栏'}
            active={sidebarOpen}
            onClick={() => setUI({ sidebarOpen: !sidebarOpen })}
          >
            {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </IconButton>
        </span>

        <div className="af-topbar-brand">
          <span className="af-topbar-brand__wordmark">Vitrine</span>
          <span className="af-sr-only"> · 范样橱窗</span>
        </div>

        <ProjectNameField />
      </div>

      {/* 中：画质切换 + 画幅选择 */}
      <div className="af-pill-group af-topbar-group af-topbar-group--center">
        <div className="af-topbar-quality">
          <Segmented
            size="sm"
            ariaLabel="渲染画质"
            value={quality}
            options={QUALITY_OPTIONS}
            onChange={(q) => setQuality(q)}
          />
        </div>

        <AspectRatioPicker />
      </div>

      {/* 右：辅助线 / 帮助 / HUD / 检查器开关 / 导出 */}
      <div className="af-pill-group af-topbar-group af-topbar-group--right">
        <GuidesMenu />

        <div className="af-topbar-utility">
          <IconButton title="快捷键与帮助" shortcut="?" onClick={openHelpModal}>
            <CircleQuestionMark size={16} />
          </IconButton>
          <IconButton title="隐藏界面" shortcut="H" onClick={() => setUI({ hudHidden: true })}>
            <EyeOff size={16} />
          </IconButton>
          <span className="af-topbar-toggle-slot af-topbar-toggle-slot--inspector">
            <IconButton
              title={inspectorOpen ? '收起属性检查器' : '展开属性检查器'}
              active={inspectorOpen}
              onClick={() => setUI({ inspectorOpen: !inspectorOpen })}
            >
              {inspectorOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
            </IconButton>
          </span>
        </div>

        <span className="af-topbar-export-slot">
          <button
            type="button"
            className="af-btn af-btn--primary af-btn--sm af-topbar-export"
            aria-busy={exporting || undefined}
            aria-label={exporting ? `导出进行中 ${exportPct}%，点击查看进度` : '导出作品'}
            title={exporting ? '查看导出进度' : '导出作品'}
            onClick={() => setUI({ exportDialogOpen: true })}
          >
            <span className="af-topbar-export__inner">
              {exporting ? (
                <>
                  <LoaderCircle size={13} className="af-spin" aria-hidden="true" />
                  <span className="af-topbar-export__pct">{exportPct}%</span>
                </>
              ) : (
                <>
                  <Download size={14} aria-hidden="true" />
                  <span>导出</span>
                </>
              )}
            </span>
          </button>
        </span>
      </div>
    </header>
  );
}
