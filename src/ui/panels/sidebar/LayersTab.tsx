/**
 * S11 `ui-panels` — 左侧栏「图层」页：主样机 / 场景陈设（set） / 文字图层
 * 单样机范式：主样机与场景陈设分组展示；多样机组合通过显式「一键排版」整理，不靠误触叠加。
 * 支持选中、键盘选择、双击重命名、显隐、锁定、复制、删除；文字层支持 Alt+↑/↓ 调整叠放次序。
 */

import { useState } from 'react';
import type React from 'react';
import {
  Box,
  Copy,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Plus,
  Trash,
  Type,
} from 'lucide-react';
import { clsx } from 'clsx';
import type { ArrangeLayout } from '@/store/sceneStore';
import { isSetModelId, useSceneStore } from '@/store/sceneStore';
import { Button, IconButton, Section } from '@/ui/kit';
import { renameObject, reorderTextLayer, setTextLayerFlags } from '../storeActions';

const LAYOUT_OPTIONS: { value: ArrangeLayout; label: string; tip: string }[] = [
  { value: 'row', label: '并排', tip: '并排排列全部主样机' },
  { value: 'cascade', label: '错落', tip: '前后错落排列全部主样机' },
  { value: 'fan', label: '扇形', tip: '扇形展开排列全部主样机' },
];

const nameStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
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
  nameHint?: string;
  onSelect: () => void;
  onRename: (name: string) => void;
  onReorder?: (dir: -1 | 1) => void;
  actions: React.ReactNode;
  visibilityAction: React.ReactNode;
}

function LayerRow({
  selected,
  dimmed,
  icon,
  name,
  nameHint,
  onSelect,
  onRename,
  onReorder,
  actions,
  visibilityAction,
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
      className={clsx(
        'af-layer-row',
        selected && 'af-layer-row--selected',
        dimmed && 'af-layer-row--hidden',
      )}
      role="option"
      aria-selected={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        } else if (onReorder && e.altKey && e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          onReorder(1);
        } else if (onReorder && e.altKey && e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          onReorder(-1);
        }
      }}
    >
      <span style={{ color: 'var(--af-text-dim)', display: 'inline-flex', flexShrink: 0 }}>
        {icon}
      </span>
      {editing ? (
        <input
          className="af-input"
          autoFocus
          value={draft}
          maxLength={40}
          aria-label="重命名图层"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              setDraft(name);
              setEditing(false);
            }
          }}
          style={{ flex: 1, minWidth: 0, height: 24, fontSize: 'var(--af-text-xs)', padding: '0 4px' }}
        />
      ) : (
        <span
          style={{ ...nameStyle, color: selected ? 'var(--af-text)' : undefined }}
          title={nameHint ? `${nameHint} · 双击重命名` : '双击重命名'}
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
        style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {visibilityAction}
      </div>
      <div
        className="af-layer-row__actions"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {actions}
      </div>
    </div>
  );
}

interface ObjectRowsProps {
  items: { id: string; name: string; visible: boolean; locked: boolean; modelId: string }[];
  selectedObjectId: string | null;
  emptyText: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  listLabel: string;
}

function ObjectLayerList({
  items,
  selectedObjectId,
  emptyText,
  emptyActionLabel,
  onEmptyAction,
  listLabel,
}: ObjectRowsProps): React.JSX.Element {
  const selectObject = useSceneStore((s) => s.selectObject);
  const toggleObjectVisible = useSceneStore((s) => s.toggleObjectVisible);
  const toggleObjectLocked = useSceneStore((s) => s.toggleObjectLocked);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const removeObject = useSceneStore((s) => s.removeObject);

  if (items.length === 0) {
    return (
      <div className="af-empty af-empty--row" role="status">
        <Box size={13} aria-hidden="true" className="af-empty__icon" />
        <span className="af-empty__text">{emptyText}</span>
        {emptyActionLabel && onEmptyAction && (
          <Button size="sm" variant="ghost" className="af-empty__action" onClick={onEmptyAction}>
            {emptyActionLabel}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div role="listbox" aria-label={listLabel} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {items.map((o) => (
        <LayerRow
          key={o.id}
          selected={o.id === selectedObjectId}
          dimmed={!o.visible}
          icon={<Box size={13} />}
          name={o.name}
          onSelect={() => selectObject(o.id)}
          onRename={(name) => renameObject(o.id, name)}
          visibilityAction={
            <IconButton
              title={o.visible ? '隐藏' : '显示'}
              active={!o.visible}
              onClick={() => toggleObjectVisible(o.id)}
            >
              {o.visible ? <Eye size={13} /> : <EyeOff size={13} />}
            </IconButton>
          }
          actions={
            <>
              <IconButton
                title={o.locked ? '解锁' : '锁定'}
                active={o.locked}
                onClick={() => toggleObjectLocked(o.id)}
              >
                {o.locked ? <Lock size={13} /> : <LockOpen size={13} />}
              </IconButton>
              <IconButton title="复制对象" onClick={() => duplicateObject(o.id)}>
                <Copy size={13} />
              </IconButton>
              <IconButton title="删除对象" shortcut="⌘Z" onClick={() => removeObject(o.id)}>
                <Trash size={13} />
              </IconButton>
            </>
          }
        />
      ))}
    </div>
  );
}

export function LayersTab(): React.JSX.Element {
  const objects = useSceneStore((s) => s.objects);
  const textLayers = useSceneStore((s) => s.textLayers);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const selectedTextId = useSceneStore((s) => s.selectedTextId);
  const selectText = useSceneStore((s) => s.selectText);
  const arrangeObjects = useSceneStore((s) => s.arrangeObjects);
  const addTextLayer = useSceneStore((s) => s.addTextLayer);
  const removeTextLayer = useSceneStore((s) => s.removeTextLayer);
  const setUI = useSceneStore((s) => s.setUI);

  // 主样机（可贴图产品）与场景陈设（set-* 0 槽位装置）分开呈现
  const productObjects = objects.filter((o) => !isSetModelId(o.modelId));
  const setObjects = objects.filter((o) => isSetModelId(o.modelId));
  const canArrange = productObjects.length >= 2;

  const orderedTexts = [...textLayers].reverse();

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <Section
        title={`主样机 (${productObjects.length})`}
        defaultOpen
        right={
          <div
            role="group"
            aria-label="主样机排列"
            title={
              canArrange
                ? '排列全部主样机（不影响陈设）'
                : '至少 2 个主样机可排版'
            }
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            {LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className="af-pill"
                disabled={!canArrange}
                title={canArrange ? opt.tip : '至少 2 个主样机可排版'}
                onClick={() => arrangeObjects(opt.value)}
                style={{
                  height: 24,
                  minHeight: 24,
                  padding: '0 8px',
                  fontSize: 'var(--af-text-xs)',
                  lineHeight: 1,
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        }
      >
        <ObjectLayerList
          items={productObjects}
          selectedObjectId={selectedObjectId}
          listLabel="主样机列表"
          emptyText="暂无主样机"
          emptyActionLabel="添加样机"
          onEmptyAction={() =>
            setUI({ sidebarOpen: true, sidebarTab: 'mockups', mockupCategory: 'all' })
          }
        />
      </Section>

      <Section title={`场景陈设 (${setObjects.length})`} defaultOpen>
        <ObjectLayerList
          items={setObjects}
          selectedObjectId={selectedObjectId}
          listLabel="场景陈设列表"
          emptyText="暂无陈设"
          emptyActionLabel="添加陈设"
          onEmptyAction={() =>
            setUI({ sidebarOpen: true, sidebarTab: 'mockups', mockupCategory: 'set' })
          }
        />
      </Section>

      <Section
        title={`文字图层 (${textLayers.length})`}
        defaultOpen
        right={
          <IconButton
            title="新建文字图层"
            onClick={() => {
              addTextLayer();
            }}
          >
            <Plus size={14} />
          </IconButton>
        }
      >
        {textLayers.length === 0 ? (
          <div className="af-empty af-empty--row" role="status">
            <Type size={13} aria-hidden="true" className="af-empty__icon" />
            <span className="af-empty__text">暂无文字图层</span>
            <Button size="sm" variant="ghost" className="af-empty__action" onClick={() => addTextLayer()}>
              新建文字
            </Button>
          </div>
        ) : (
          <div
            role="listbox"
            aria-label="文字图层列表"
            style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
          >
            {orderedTexts.map((t) => {
              const idx = textLayers.findIndex((x) => x.id === t.id);
              return (
                <LayerRow
                  key={t.id}
                  selected={t.id === selectedTextId}
                  dimmed={!t.visible}
                  icon={<Type size={13} />}
                  name={t.name}
                  nameHint="Alt+↑/↓ 调整顺序"
                  onSelect={() => selectText(t.id)}
                  onRename={(name) => setTextLayerFlags(t.id, { name })}
                  onReorder={(dir) => reorderTextLayer(t.id, dir)}
                  visibilityAction={
                    <IconButton
                      title={t.visible ? '隐藏' : '显示'}
                      active={!t.visible}
                      onClick={() => setTextLayerFlags(t.id, { visible: !t.visible })}
                    >
                      {t.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </IconButton>
                  }
                  actions={
                    <>
                      <IconButton
                        title={t.locked ? '解锁' : '锁定'}
                        active={t.locked}
                        onClick={() => setTextLayerFlags(t.id, { locked: !t.locked })}
                      >
                        {t.locked ? <Lock size={13} /> : <LockOpen size={13} />}
                      </IconButton>
                      <IconButton
                        title="复制文字"
                        onClick={() => {
                          const { id: _omit, ...rest } = t;
                          addTextLayer({
                            ...rest,
                            name: `${t.name} 副本`,
                            y: Math.min(0.98, t.y + 0.06),
                          });
                        }}
                      >
                        <Copy size={13} />
                      </IconButton>
                      <IconButton
                        title="删除文字"
                        shortcut="⌘Z"
                        onClick={() => removeTextLayer(t.id)}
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
