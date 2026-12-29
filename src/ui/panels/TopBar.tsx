/**
 * S11 `ui-panels` — 顶部悬浮胶囊组
 * 左：侧栏开关 / 品牌字标 / 可编辑项目名
 * 中右：画质 / 画幅（比例图形与参考像素）/ 快捷入口 / 隐藏 HUD / 导出
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import {
  Box,
  CircleQuestionMark,
  Download,
  Eye,
  EyeOff,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Sun,
  Type,
} from 'lucide-react';
import type { AspectPresetId } from '@/types/scene';
import { ASPECT_RATIOS, computeExportSize } from '@/export/sizing';
import { useSceneStore } from '@/store/sceneStore';
import { Button, IconButton, Segmented } from '@/ui/kit';
import { ASPECT_OPTIONS, QUALITY_OPTIONS } from './constants';
import { isEditableTarget, openHelpModal, useGlobalShortcuts } from './hooks';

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

function AspectRatioGlyph({ ratio }: { ratio: number }): React.JSX.Element {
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
      width="14"
      height="14"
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

function ProjectNameField(): React.JSX.Element {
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
          {projectName}
        </button>
      )}
    </div>
  );
}

export function TopBar(): React.JSX.Element {
  useGlobalShortcuts();

  const sidebarOpen = useSceneStore((s) => s.sidebarOpen);
  const inspectorOpen = useSceneStore((s) => s.inspectorOpen);
  const inspectorTab = useSceneStore((s) => s.inspectorTab);
  const sidebarTab = useSceneStore((s) => s.sidebarTab);
  const hudHidden = useSceneStore((s) => s.hudHidden);
  const quality = useSceneStore((s) => s.quality);
  const aspect = useSceneStore((s) => s.aspect);
  const longEdge = useSceneStore((s) => s.exportSettings.longEdge);
  const exporting = useSceneStore((s) => s.exporting);
  const setUI = useSceneStore((s) => s.setUI);
  const setQuality = useSceneStore((s) => s.setQuality);
  const setAspect = useSceneStore((s) => s.setAspect);

  const viewport = useViewportSize();
  const [restorePeek, setRestorePeek] = useState(false);
  const restoreTimerRef = useRef<number | null>(null);
  const isMacElectron = typeof window !== 'undefined' && window.vitrine?.platform === 'darwin';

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

  const ratio =
    aspect === 'auto'
      ? viewport.width > 0 && viewport.height > 0
        ? viewport.width / viewport.height
        : 16 / 9
      : ASPECT_RATIOS[aspect];
  const targetSize = computeExportSize(longEdge, aspect, viewport.width, viewport.height);
  const targetPixels = `${targetSize.width}×${targetSize.height}`;

  const sceneActive = inspectorOpen && inspectorTab === 'scene';
  const textActive = inspectorOpen && inspectorTab === 'text';
  const mockupsActive = sidebarOpen && sidebarTab === 'mockups';

  return (
    <header className="af-hud-top" data-macos={isMacElectron ? 'true' : 'false'}>
      {/* 左：侧栏开关 + 字标 + 项目名 */}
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

      {/* 右：画质 / 画幅 / 快捷入口 / 导出 */}
      <div className="af-pill-group af-topbar-group af-topbar-group--right">
        <div className="af-topbar-quality">
          <Segmented
            size="sm"
            ariaLabel="渲染画质"
            value={quality}
            options={QUALITY_OPTIONS}
            onChange={(q) => setQuality(q)}
          />
        </div>

        <label
          className="af-aspect-control"
          title={`画布画幅 · 导出参考像素 ${targetPixels}（长边 ${longEdge} px）`}
        >
          <span className="af-aspect-control__icon" aria-hidden="true">
            <AspectRatioGlyph ratio={ratio} />
          </span>
          <select
            className="af-select af-aspect-control__select"
            value={aspect}
            onChange={(e) => setAspect(e.target.value as AspectPresetId)}
            aria-label={`画布画幅比例，导出参考像素 ${targetPixels}`}
          >
            {ASPECT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <span className="af-aspect-control__pixels" aria-hidden="true">
            {targetPixels}
          </span>
        </label>

        <div className="af-topbar-shortcuts">
          <IconButton
            title={sceneActive ? '收起环境光照与背景' : '环境光照与背景'}
            active={sceneActive}
            onClick={() =>
              setUI(
                sceneActive
                  ? { inspectorOpen: false }
                  : { inspectorOpen: true, inspectorTab: 'scene' },
              )
            }
          >
            <Sun size={16} />
          </IconButton>
          <IconButton
            title={textActive ? '收起文字排版' : '文字排版'}
            active={textActive}
            onClick={() =>
              setUI(
                textActive
                  ? { inspectorOpen: false }
                  : { inspectorOpen: true, inspectorTab: 'text' },
              )
            }
          >
            <Type size={16} />
          </IconButton>
          <IconButton
            title={mockupsActive ? '收起样机库' : '样机库'}
            active={mockupsActive}
            onClick={() =>
              setUI(
                mockupsActive
                  ? { sidebarOpen: false }
                  : { sidebarOpen: true, sidebarTab: 'mockups' },
              )
            }
          >
            <Box size={16} />
          </IconButton>
        </div>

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
          <Button
            variant="primary"
            size="sm"
            className="af-topbar-export"
            loading={exporting}
            onClick={() => setUI({ exportDialogOpen: true })}
          >
            <span className="af-topbar-export__inner">
              <Download size={14} aria-hidden="true" />
              <span>导出</span>
            </span>
          </Button>
        </span>
      </div>
    </header>
  );
}
