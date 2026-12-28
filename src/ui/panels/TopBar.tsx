/**
 * S11 `ui-panels` — 顶部悬浮胶囊组
 * 左：侧栏开关 / 品牌徽记 / 可编辑项目名
 * 中右：画质 / 画幅 / 环境 / 检查器 / 帮助 / 隐藏 HUD / 导出主按钮
 */

import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import {
  Download,
  Eye,
  EyeOff,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  CircleQuestionMark,
  SlidersHorizontal,
  Sun,
  Type,
} from 'lucide-react';
import type { AspectPresetId } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { Button, IconButton, Segmented, SelectField } from '@/ui/kit';
import { ASPECT_OPTIONS, QUALITY_OPTIONS } from './constants';
import { openHelpModal, useGlobalShortcuts } from './hooks';

const dividerStyle: React.CSSProperties = {
  width: 1,
  height: 18,
  background: 'var(--af-line)',
  margin: '0 4px',
  flexShrink: 0,
};

function ProjectNameField(): React.JSX.Element {
  const projectName = useSceneStore((s) => s.projectName);
  const setProjectName = useSceneStore((s) => s.setProjectName);
  const toast = useSceneStore((s) => s.toast);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(projectName);
  const inputRef = useRef<HTMLInputElement>(null);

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
    if (next !== projectName) {
      setProjectName(next);
      toast(`作品已重命名为「${next}」`);
    }
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        className="af-input"
        value={draft}
        maxLength={48}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            setDraft(projectName);
            setEditing(false);
          }
        }}
        style={{ width: 150, height: 26, padding: '0 8px', fontSize: 12 }}
        aria-label="作品名称"
      />
    );
  }

  return (
    <button
      type="button"
      className="af-pill"
      title="点击重命名作品"
      onClick={() => setEditing(true)}
      style={{
        maxWidth: 180,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        color: 'var(--af-text)',
      }}
    >
      {projectName}
    </button>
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
  const exporting = useSceneStore((s) => s.exporting);
  const setUI = useSceneStore((s) => s.setUI);
  const setQuality = useSceneStore((s) => s.setQuality);
  const setAspect = useSceneStore((s) => s.setAspect);
  const toast = useSceneStore((s) => s.toast);

  const isMacElectron = typeof window !== 'undefined' && window.vitrine?.platform === 'darwin';

  if (hudHidden) {
    return (
      <header
        className="af-hud-top"
        style={{
          justifyContent: 'flex-start',
          paddingLeft: isMacElectron ? 78 : undefined,
          pointerEvents: 'none',
        }}
      >
        <div className="af-pill-group" style={{ pointerEvents: 'auto', opacity: 0.72 }}>
          <IconButton
            title="显示界面 (H)"
            variant="ghost"
            onClick={() => setUI({ hudHidden: false })}
          >
            <Eye size={15} />
          </IconButton>
          <span style={{ fontSize: 11, color: 'var(--af-text-mute)', paddingRight: 8 }}>
            按 H 恢复界面
          </span>
        </div>
      </header>
    );
  }

  return (
    <header
      className="af-hud-top"
      style={{
        paddingLeft: isMacElectron ? 78 : undefined,
        gap: 8,
      }}
    >
      {/* 左：侧栏 + 品牌 + 项目名 */}
      <div className="af-pill-group">
        <IconButton
          title={sidebarOpen ? '收起侧栏' : '展开侧栏'}
          active={sidebarOpen}
          onClick={() => setUI({ sidebarOpen: !sidebarOpen })}
        >
          {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
        </IconButton>

        <div style={dividerStyle} />

        <div
          title="Vitrine · 范样橱窗"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '0 6px 0 2px',
            userSelect: 'none',
          }}
        >
          <span
            aria-hidden
            style={{
              width: 22,
              height: 22,
              borderRadius: 6,
              background: 'var(--af-accent)',
              color: 'var(--af-accent-ink)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: 'var(--af-font-serif)',
              fontWeight: 700,
              fontSize: 13,
              lineHeight: 1,
            }}
          >
            V
          </span>
          <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.05 }}>
            <span
              style={{
                fontFamily: 'var(--af-font-serif)',
                fontSize: 13,
                fontWeight: 600,
                letterSpacing: '0.04em',
                color: 'var(--af-text)',
              }}
            >
              Vitrine
            </span>
            <span
              style={{
                fontFamily: 'var(--af-font-mono)',
                fontSize: 8.5,
                letterSpacing: '0.12em',
                color: 'var(--af-text-mute)',
              }}
            >
              范样橱窗
            </span>
          </span>
        </div>

        <div style={dividerStyle} />
        <ProjectNameField />
      </div>

      {/* 右：画质 / 画幅 / 快捷入口 / 导出 */}
      <div className="af-pill-group" style={{ gap: 6 }}>
        <Segmented
          size="sm"
          value={quality}
          options={QUALITY_OPTIONS}
          onChange={(q) => {
            setQuality(q);
            const label = QUALITY_OPTIONS.find((o) => o.value === q)?.label ?? q;
            toast(`渲染画质已切换为「${label}」`);
          }}
        />

        <div style={dividerStyle} />

        <div style={{ width: 132 }} title="画布画幅比例">
          <SelectField
            value={aspect}
            options={ASPECT_OPTIONS}
            onChange={(v) => setAspect(v as AspectPresetId)}
          />
        </div>

        <div style={dividerStyle} />

        <IconButton
          title="环境光照与背景"
          active={inspectorOpen && inspectorTab === 'scene'}
          onClick={() => setUI({ inspectorOpen: true, inspectorTab: 'scene' })}
        >
          <Sun size={16} />
        </IconButton>
        <IconButton
          title="文字排版"
          active={inspectorOpen && inspectorTab === 'text'}
          onClick={() => setUI({ inspectorOpen: true, inspectorTab: 'text' })}
        >
          <Type size={16} />
        </IconButton>
        <IconButton
          title="样机库"
          active={sidebarOpen && sidebarTab === 'mockups'}
          onClick={() => setUI({ sidebarOpen: true, sidebarTab: 'mockups' })}
        >
          <SlidersHorizontal size={16} />
        </IconButton>

        <div style={dividerStyle} />

        <IconButton title="快捷键与帮助 (?)" onClick={openHelpModal}>
          <CircleQuestionMark size={16} />
        </IconButton>
        <IconButton
          title="隐藏界面 (H)"
          onClick={() => {
            setUI({ hudHidden: true });
            toast('界面已隐藏，按 H 恢复');
          }}
        >
          <EyeOff size={16} />
        </IconButton>
        <IconButton
          title={inspectorOpen ? '收起属性检查器' : '展开属性检查器'}
          active={inspectorOpen}
          onClick={() => setUI({ inspectorOpen: !inspectorOpen })}
        >
          {inspectorOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
        </IconButton>

        <Button
          variant="primary"
          size="sm"
          disabled={exporting}
          onClick={() => setUI({ exportDialogOpen: true })}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Download size={14} />
            {exporting ? '导出中…' : '导出'}
          </span>
        </Button>
      </div>
    </header>
  );
}
