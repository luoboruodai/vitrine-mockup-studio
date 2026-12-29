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
  Layers,
  Lock,
  LockOpen,
  Plus,
  Trash,
  Type,
} from 'lucide-react';
import { clsx } from 'clsx';
import type { ArrangeLayout } from '@/store/sceneStore';
import { isSetModelId, useSceneStore } from '@/store/sceneStore';
import { IconButton, Section } from '@/ui/kit';
import { renameObject, reorderTextLayer, setTextLayerFlags } from '../storeActions';

const LAYOUT_OPTIONS: { value: ArrangeLayout; label: string; tip: string }[] = [
  { value: 'row', label: '并排', tip: '一键并排排列所有主样机' },
  { value: 'cascade', label: '错落', tip: '一键前后错落排列所有主样机' },
  { value: 'fan', label: '扇形', tip: '一键扇形展开并偏转所有主样机' },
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
          title={`${nameHint ? `${nameHint} · ` : ''}双击重命名`}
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
  rowHint?: string;
  listLabel: string;
}

function ObjectLayerList({
  items,
  selectedObjectId,
  emptyText,
  rowHint,
  listLabel,
}: ObjectRowsProps): React.JSX.Element {
  const selectObject = useSceneStore((s) => s.selectObject);
  const toggleObjectVisible = useSceneStore((s) => s.toggleObjectVisible);
  const toggleObjectLocked = useSceneStore((s) => s.toggleObjectLocked);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const removeObject = useSceneStore((s) => s.removeObject);

  if (items.length === 0) {
    return (
      <div className="af-empty" style={{ fontSize: 'var(--af-text-xs)', lineHeight: 1.5 }}>
        {emptyText}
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
          nameHint={rowHint}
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
              <IconButton title="删除对象（可 ⌘Z 撤销）" onClick={() => removeObject(o.id)}>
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
            aria-label="多样机一键排版"
            title={
              canArrange
                ? '对全部主样机生效（不影响场景陈设）'
                : '至少 2 个主样机才能排版（可在「样机」页点卡片右上角 + 添加）'
            }
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            {LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className="af-pill"
                disabled={!canArrange}
                title={canArrange ? opt.tip : '至少 2 个主样机才能排版'}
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
          emptyText="还没有主样机。去「样机」页点击卡片即可放入当前样机，或点卡片右上角 + 添加多个主样机。"
          rowHint="主样机：样机页点击卡片将替换它的型号"
        />
      </Section>

      <Section title={`场景陈设 (${setObjects.length})`} defaultOpen>
        <ObjectLayerList
          items={setObjects}
          selectedObjectId={selectedObjectId}
          listLabel="场景陈设列表"
          emptyText="展台、拱门等场景陈设单独列在这里，点击装置卡只会替换陈设，不会顶掉主样机。"
          rowHint="场景陈设：不会被主样机切换覆盖"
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
          <div className="af-empty" style={{ fontSize: 'var(--af-text-xs)' }}>
            还没有文字图层，点右上角 + 新建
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
                  nameHint="文字图层 · Alt+↑/↓ 调整叠放次序"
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
                        title="删除文字（可 ⌘Z 撤销）"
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

      {productObjects.length >= 2 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            fontSize: 'var(--af-text-2xs)',
            color: 'var(--af-text-dim)',
          }}
        >
          <Layers size={11} aria-hidden />
          <span>顶部「并排 / 错落 / 扇形」可一键整理多个主样机</span>
        </div>
      )}
    </div>
  );
}
