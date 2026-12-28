/**
 * S11 `ui-panels` — 左侧栏「图层」页：样机对象 + 文字图层列表
 * 支持选中、显隐、锁定、上下移、复制、删除、双击重命名
 */

import { useState } from 'react';
import type React from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Plus,
  Trash,
  Type,
} from 'lucide-react';
import { useSceneStore } from '@/store/sceneStore';
import { IconButton, Section } from '@/ui/kit';
import { renameObject, reorderTextLayer, setTextLayerFlags } from '../storeActions';

const selectedRowStyle: React.CSSProperties = {
  borderColor: 'var(--af-accent)',
  background: 'rgba(216, 255, 74, 0.07)',
};

const nameStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  fontSize: 12,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  userSelect: 'none',
};

interface RowShellProps {
  selected: boolean;
  dimmed: boolean;
  icon: React.ReactNode;
  name: string;
  onSelect: () => void;
  onRename: (name: string) => void;
  actions: React.ReactNode;
}

function LayerRow({
  selected,
  dimmed,
  icon,
  name,
  onSelect,
  onRename,
  actions,
}: RowShellProps): React.JSX.Element {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (next && next !== name) onRename(next);
    else setDraft(name);
  };

  return (
    <div
      className="af-layer-row"
      onClick={onSelect}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '4px 6px',
        borderRadius: 'var(--af-radius)',
        border: '1px solid transparent',
        cursor: 'pointer',
        opacity: dimmed ? 0.5 : 1,
        ...(selected ? selectedRowStyle : null),
      }}
    >
      <span style={{ color: selected ? 'var(--af-accent)' : 'var(--af-text-mute)', display: 'inline-flex' }}>
        {icon}
      </span>
      {editing ? (
        <input
          className="af-input"
          autoFocus
          value={draft}
          maxLength={40}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              setDraft(name);
              setEditing(false);
            }
          }}
          style={{ flex: 1, minWidth: 0, height: 22, fontSize: 12, padding: '0 6px' }}
        />
      ) : (
        <span
          style={{ ...nameStyle, color: selected ? 'var(--af-text)' : 'var(--af-text-dim)' }}
          title="双击重命名"
          onDoubleClick={(e) => {
            e.stopPropagation();
            setDraft(name);
            setEditing(true);
          }}
        >
          {name}
        </span>
      )}
      <div
        style={{ display: 'inline-flex', alignItems: 'center', gap: 1, flexShrink: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        {actions}
      </div>
    </div>
  );
}

export function LayersTab(): React.JSX.Element {
  const objects = useSceneStore((s) => s.objects);
  const textLayers = useSceneStore((s) => s.textLayers);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const selectedTextId = useSceneStore((s) => s.selectedTextId);
  const selectObject = useSceneStore((s) => s.selectObject);
  const selectText = useSceneStore((s) => s.selectText);
  const toggleObjectVisible = useSceneStore((s) => s.toggleObjectVisible);
  const toggleObjectLocked = useSceneStore((s) => s.toggleObjectLocked);
  const reorderObject = useSceneStore((s) => s.reorderObject);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const removeObject = useSceneStore((s) => s.removeObject);
  const addTextLayer = useSceneStore((s) => s.addTextLayer);
  const removeTextLayer = useSceneStore((s) => s.removeTextLayer);
  const toast = useSceneStore((s) => s.toast);

  // 倒序展示：后添加的在最上方（上移 = 数组索引 +1）
  const orderedObjects = [...objects].reverse();
  const orderedTexts = [...textLayers].reverse();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <Section title={`样机对象 (${objects.length})`} defaultOpen>
        {objects.length === 0 ? (
          <div className="af-empty">场景为空，去「样机」页添加一个吧</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {orderedObjects.map((o) => {
              const idx = objects.findIndex((x) => x.id === o.id);
              return (
                <LayerRow
                  key={o.id}
                  selected={o.id === selectedObjectId}
                  dimmed={!o.visible}
                  icon={<Box size={13} />}
                  name={o.name}
                  onSelect={() => selectObject(o.id)}
                  onRename={(name) => {
                    renameObject(o.id, name);
                    toast(`已重命名为「${name}」`);
                  }}
                  actions={
                    <>
                      <IconButton
                        title={o.visible ? '隐藏' : '显示'}
                        active={!o.visible}
                        onClick={() => toggleObjectVisible(o.id)}
                      >
                        {o.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                      </IconButton>
                      <IconButton
                        title={o.locked ? '解锁' : '锁定'}
                        active={o.locked}
                        onClick={() => toggleObjectLocked(o.id)}
                      >
                        {o.locked ? <Lock size={13} /> : <LockOpen size={13} />}
                      </IconButton>
                      <IconButton
                        title="上移一层"
                        onClick={() => {
                          if (idx >= objects.length - 1) return;
                          reorderObject(o.id, 1);
                        }}
                      >
                        <ChevronUp size={13} style={{ opacity: idx >= objects.length - 1 ? 0.3 : 1 }} />
                      </IconButton>
                      <IconButton
                        title="下移一层"
                        onClick={() => {
                          if (idx <= 0) return;
                          reorderObject(o.id, -1);
                        }}
                      >
                        <ChevronDown size={13} style={{ opacity: idx <= 0 ? 0.3 : 1 }} />
                      </IconButton>
                      <IconButton
                        title="复制对象"
                        onClick={() => {
                          duplicateObject(o.id);
                          toast(`已复制「${o.name}」`, 'success');
                        }}
                      >
                        <Copy size={13} />
                      </IconButton>
                      <IconButton
                        title="删除对象"
                        onClick={() => {
                          removeObject(o.id);
                          toast(`已删除「${o.name}」`);
                        }}
                      >
                        <Trash size={13} />
                      </IconButton>
                    </>
                  }
                />
              );
            })}
          </div>
        )}
      </Section>

      <Section
        title={`文字图层 (${textLayers.length})`}
        defaultOpen
        right={
          <IconButton
            title="新建文字图层"
            onClick={() => {
              addTextLayer();
              toast('已新建文字图层', 'success');
            }}
          >
            <Plus size={14} />
          </IconButton>
        }
      >
        {textLayers.length === 0 ? (
          <div className="af-empty">还没有文字图层，点右上角 + 新建</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {orderedTexts.map((t) => {
              const idx = textLayers.findIndex((x) => x.id === t.id);
              return (
                <LayerRow
                  key={t.id}
                  selected={t.id === selectedTextId}
                  dimmed={!t.visible}
                  icon={<Type size={13} />}
                  name={t.name}
                  onSelect={() => selectText(t.id)}
                  onRename={(name) => {
                    setTextLayerFlags(t.id, { name });
                    toast(`已重命名为「${name}」`);
                  }}
                  actions={
                    <>
                      <IconButton
                        title={t.visible ? '隐藏' : '显示'}
                        active={!t.visible}
                        onClick={() => setTextLayerFlags(t.id, { visible: !t.visible })}
                      >
                        {t.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                      </IconButton>
                      <IconButton
                        title={t.locked ? '解锁' : '锁定'}
                        active={t.locked}
                        onClick={() => setTextLayerFlags(t.id, { locked: !t.locked })}
                      >
                        {t.locked ? <Lock size={13} /> : <LockOpen size={13} />}
                      </IconButton>
                      <IconButton
                        title="上移一层"
                        onClick={() => {
                          if (idx >= textLayers.length - 1) return;
                          reorderTextLayer(t.id, 1);
                        }}
                      >
                        <ChevronUp size={13} style={{ opacity: idx >= textLayers.length - 1 ? 0.3 : 1 }} />
                      </IconButton>
                      <IconButton
                        title="下移一层"
                        onClick={() => {
                          if (idx <= 0) return;
                          reorderTextLayer(t.id, -1);
                        }}
                      >
                        <ChevronDown size={13} style={{ opacity: idx <= 0 ? 0.3 : 1 }} />
                      </IconButton>
                      <IconButton
                        title="复制文字"
                        onClick={() => {
                          const { id: _omit, ...rest } = t;
                          addTextLayer({ ...rest, name: `${t.name} 副本`, y: Math.min(0.98, t.y + 0.06) });
                          toast(`已复制「${t.name}」`, 'success');
                        }}
                      >
                        <Copy size={13} />
                      </IconButton>
                      <IconButton
                        title="删除文字"
                        onClick={() => {
                          removeTextLayer(t.id);
                          toast(`已删除「${t.name}」`);
                        }}
                      >
                        <Trash size={13} />
                      </IconButton>
                    </>
                  }
                />
              );
            })}
          </div>
        )}
      </Section>
    </div>
  );
}
