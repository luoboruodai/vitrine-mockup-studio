/**
 * S11 `ui-panels` — 左侧样机库抽屉：样机 | 预设 | 图层 | 素材
 */

import { useEffect, useRef } from 'react';
import type React from 'react';
import { Box, Images, Layers, Sparkles } from 'lucide-react';
import { useSceneStore } from '@/store/sceneStore';
import type { SidebarTab } from '@/store/sceneStore';
import { Segmented } from '@/ui/kit';
import { MockupsTab } from './sidebar/MockupsTab';
import { PresetsTab } from './sidebar/PresetsTab';
import { LayersTab } from './sidebar/LayersTab';
import { AssetsTab } from './sidebar/AssetsTab';
import { isEditableTarget } from './hooks';

const PANEL_ID = 'af-left-sidebar-tabpanel';

const TAB_OPTIONS: { value: SidebarTab; label: string; icon: React.ReactNode; panelId: string }[] = [
  { value: 'mockups', label: '样机', icon: <Box size={14} />, panelId: PANEL_ID },
  { value: 'presets', label: '预设', icon: <Sparkles size={14} />, panelId: PANEL_ID },
  { value: 'layers', label: '图层', icon: <Layers size={14} />, panelId: PANEL_ID },
  { value: 'assets', label: '素材', icon: <Images size={14} />, panelId: PANEL_ID },
];

const TAB_ORDER: SidebarTab[] = ['mockups', 'presets', 'layers', 'assets'];

function useTabEnterDirection(value: SidebarTab): 1 | -1 {
  const index = Math.max(0, TAB_ORDER.indexOf(value));
  const prevRef = useRef(index);
  const direction: 1 | -1 = index >= prevRef.current ? 1 : -1;

  useEffect(() => {
    prevRef.current = index;
  }, [index]);

  return direction;
}

export function LeftSidebar(): React.JSX.Element {
  const open = useSceneStore((s) => s.sidebarOpen);
  const hudHidden = useSceneStore((s) => s.hudHidden);
  const tab = useSceneStore((s) => s.sidebarTab);
  const setUI = useSceneStore((s) => s.setUI);

  const visible = open && !hudHidden;
  const asideRef = useRef<HTMLElement>(null);
  const wasVisibleRef = useRef(visible);
  const enterDirection = useTabEnterDirection(tab);

  useEffect(() => {
    if (wasVisibleRef.current && !visible) {
      const active = document.activeElement;
      if (!asideRef.current?.contains(active) && active !== document.body) {
        wasVisibleRef.current = visible;
        return;
      }
      const selector = hudHidden
        ? '.af-hud-restore button'
        : '.af-topbar-toggle-slot--sidebar > button';
      document.querySelector<HTMLButtonElement>(selector)?.focus();
    }
    wasVisibleRef.current = visible;
  }, [visible, hudHidden]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing) return;
    if (isEditableTarget(e.target)) return;
    if (document.querySelector('[aria-modal="true"], dialog[open]')) return;
    e.preventDefault();
    e.stopPropagation();
    setUI({ sidebarOpen: false });
  };

  return (
    <aside
      ref={asideRef}
      className="af-sidebar"
      data-open={visible}
      aria-hidden={!visible}
      inert={!visible}
      aria-label="样机库与素材"
      onKeyDown={handleKeyDown}
    >
      <div className="af-sidebar-head">
        <div className="af-panel-tabs-bar">
          <Segmented
            size="sm"
            role="tablist"
            ariaLabel="左侧栏面板"
            className="af-panel-tabs"
            value={tab}
            options={TAB_OPTIONS}
            onChange={(next) => setUI({ sidebarTab: next })}
          />
        </div>
      </div>

      <div
        className="af-panel-tabs__panel af-scroll af-left-sidebar-tabpanel"
        role="tabpanel"
        id={PANEL_ID}
        aria-label={`${TAB_OPTIONS.find((opt) => opt.value === tab)?.label ?? ''}面板`}
      >
        <div
          key={tab}
          className="af-panel-tabs__content"
          style={{ '--af-tab-enter-x': `${enterDirection * 8}px` } as React.CSSProperties}
        >
          {tab === 'mockups' && <MockupsTab />}
          {tab === 'presets' && <PresetsTab />}
          {tab === 'layers' && <LayersTab />}
          {tab === 'assets' && <AssetsTab />}
        </div>
      </div>
    </aside>
  );
}
