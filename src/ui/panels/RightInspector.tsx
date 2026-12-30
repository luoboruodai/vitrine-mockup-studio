/**
 * S11 `ui-panels` — 右侧属性检查器：对象 | 场景 | 文字
 */

import { useEffect, useLayoutEffect, useRef } from 'react';
import type React from 'react';
import { Box, Sun, Type } from 'lucide-react';
import { useSceneStore } from '@/store/sceneStore';
import type { InspectorTab } from '@/store/sceneStore';
import { Segmented } from '@/ui/kit';
import { ObjectTab } from './inspector/ObjectTab';
import { SceneTab } from './inspector/SceneTab';
import { TextTab } from './inspector/TextTab';
import { isEditableTarget } from './hooks';

const PANEL_ID = 'af-right-inspector-tabpanel';

const TAB_OPTIONS: { value: InspectorTab; label: string; icon: React.ReactNode; panelId: string }[] = [
  { value: 'object', label: '对象', icon: <Box size={14} />, panelId: PANEL_ID },
  { value: 'scene', label: '场景', icon: <Sun size={14} />, panelId: PANEL_ID },
  { value: 'text', label: '文字', icon: <Type size={14} />, panelId: PANEL_ID },
];

const TAB_ORDER: InspectorTab[] = ['object', 'scene', 'text'];

function useTabEnterDirection(value: InspectorTab): 1 | -1 {
  const index = Math.max(0, TAB_ORDER.indexOf(value));
  const prevRef = useRef(index);
  const direction: 1 | -1 = index >= prevRef.current ? 1 : -1;

  useEffect(() => {
    prevRef.current = index;
  }, [index]);

  return direction;
}

export function RightInspector(): React.JSX.Element {
  const open = useSceneStore((s) => s.inspectorOpen);
  const hudHidden = useSceneStore((s) => s.hudHidden);
  const tab = useSceneStore((s) => s.inspectorTab);
  const setUI = useSceneStore((s) => s.setUI);

  const visible = open && !hudHidden;
  const asideRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const wasVisibleRef = useRef(visible);
  const enterDirection = useTabEnterDirection(tab);

  // 切页后回到面板顶部，避免沿用上一页的滚动位置导致标题与参数被推到视口外
  useLayoutEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [tab]);

  useEffect(() => {
    if (wasVisibleRef.current && !visible) {
      const active = document.activeElement;
      if (!asideRef.current?.contains(active) && active !== document.body) {
        wasVisibleRef.current = visible;
        return;
      }
      const selector = hudHidden
        ? '.af-hud-restore button'
        : '.af-topbar-toggle-slot--inspector > button';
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
    setUI({ inspectorOpen: false });
  };

  return (
    <aside
      ref={asideRef}
      className="af-inspector"
      data-open={visible}
      aria-hidden={!visible}
      inert={!visible}
      aria-label="属性检查器"
      onKeyDown={handleKeyDown}
    >
      <div className="af-panel-tabs-bar">
        <Segmented
          size="sm"
          role="tablist"
          ariaLabel="检查器面板"
          className="af-panel-tabs"
          value={tab}
          options={TAB_OPTIONS}
          onChange={(next) => setUI({ inspectorTab: next })}
        />
      </div>

      <div
        ref={panelRef}
        className="af-panel-tabs__panel af-scroll af-right-inspector-tabpanel"
        role="tabpanel"
        id={PANEL_ID}
        data-tab={tab}
        aria-label={`${TAB_OPTIONS.find((opt) => opt.value === tab)?.label ?? ''}面板`}
      >
        <div
          key={tab}
          className="af-panel-tabs__content"
          style={{ '--af-tab-enter-x': `${enterDirection * 8}px` } as React.CSSProperties}
        >
          {tab === 'object' && <ObjectTab />}
          {tab === 'scene' && <SceneTab />}
          {tab === 'text' && <TextTab />}
        </div>
      </div>
    </aside>
  );
}
