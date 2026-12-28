/**
 * S11 `ui-panels` — 左侧样机库抽屉：样机 | 预设 | 图层 | 素材
 */

import type React from 'react';
import { Box, Images, Layers, Sparkles } from 'lucide-react';
import { useSceneStore } from '@/store/sceneStore';
import type { SidebarTab } from '@/store/sceneStore';
import { Segmented } from '@/ui/kit';
import { MockupsTab } from './sidebar/MockupsTab';
import { PresetsTab } from './sidebar/PresetsTab';
import { LayersTab } from './sidebar/LayersTab';
import { AssetsTab } from './sidebar/AssetsTab';

const TAB_OPTIONS: { value: SidebarTab; label: string; icon: React.ReactNode }[] = [
  { value: 'mockups', label: '样机', icon: <Box size={13} /> },
  { value: 'presets', label: '预设', icon: <Sparkles size={13} /> },
  { value: 'layers', label: '图层', icon: <Layers size={13} /> },
  { value: 'assets', label: '素材', icon: <Images size={13} /> },
];

export function LeftSidebar(): React.JSX.Element | null {
  const open = useSceneStore((s) => s.sidebarOpen);
  const hudHidden = useSceneStore((s) => s.hudHidden);
  const tab = useSceneStore((s) => s.sidebarTab);
  const setUI = useSceneStore((s) => s.setUI);

  if (!open || hudHidden) return null;

  return (
    <aside className="af-sidebar" aria-label="样机库与素材">
      <div
        style={{
          padding: '10px 10px 8px',
          borderBottom: '1px solid var(--af-line)',
          position: 'sticky',
          top: 0,
          zIndex: 2,
          background: 'var(--af-surface)',
        }}
      >
        <Segmented
          size="sm"
          value={tab}
          options={TAB_OPTIONS}
          onChange={(next) => setUI({ sidebarTab: next })}
        />
      </div>

      <div style={{ padding: 10, overflowY: 'auto', flex: 1, minHeight: 0 }}>
        {tab === 'mockups' && <MockupsTab />}
        {tab === 'presets' && <PresetsTab />}
        {tab === 'layers' && <LayersTab />}
        {tab === 'assets' && <AssetsTab />}
      </div>
    </aside>
  );
}
