/**
 * S11 `ui-panels` — 右侧属性检查器：对象 | 场景 | 文字
 */

import type React from 'react';
import { Box, Sun, Type } from 'lucide-react';
import { useSceneStore } from '@/store/sceneStore';
import type { InspectorTab } from '@/store/sceneStore';
import { Segmented } from '@/ui/kit';
import { ObjectTab } from './inspector/ObjectTab';
import { SceneTab } from './inspector/SceneTab';
import { TextTab } from './inspector/TextTab';

const TAB_OPTIONS: { value: InspectorTab; label: string; icon: React.ReactNode }[] = [
  { value: 'object', label: '对象', icon: <Box size={13} /> },
  { value: 'scene', label: '场景', icon: <Sun size={13} /> },
  { value: 'text', label: '文字', icon: <Type size={13} /> },
];

export function RightInspector(): React.JSX.Element | null {
  const open = useSceneStore((s) => s.inspectorOpen);
  const hudHidden = useSceneStore((s) => s.hudHidden);
  const tab = useSceneStore((s) => s.inspectorTab);
  const setUI = useSceneStore((s) => s.setUI);

  if (!open || hudHidden) return null;

  return (
    <aside className="af-inspector" aria-label="属性检查器">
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
          onChange={(next) => setUI({ inspectorTab: next })}
        />
      </div>

      <div style={{ padding: 10, overflowY: 'auto', flex: 1, minHeight: 0 }}>
        {tab === 'object' && <ObjectTab />}
        {tab === 'scene' && <SceneTab />}
        {tab === 'text' && <TextTab />}
      </div>
    </aside>
  );
}
