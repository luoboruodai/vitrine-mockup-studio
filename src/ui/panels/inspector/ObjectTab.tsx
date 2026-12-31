/**
 * S11 `ui-panels` — 右侧检查器「对象」页：对象操作 / ParamControls / 媒体槽位 / 变换
 * 型号选择统一走左侧样机库；未选中时直接列出场景已有样机供选择。
 */

import { useRef, useState } from 'react';
import type React from 'react';
import { Box, ChevronRight, Copy, Trash } from 'lucide-react';
import { defaultPlacement, isSetObject, useSceneStore } from '@/store/sceneStore';
import { getModel, resolveParams } from '@/three/registry';
import { IconButton, ParamControls, Section } from '@/ui/kit';
import { renameObject } from '../storeActions';
import { MediaSlotCard } from './MediaSlotCard';
import { TransformSection } from './TransformSection';

export function ObjectTab(): React.JSX.Element {
  const objects = useSceneStore((s) => s.objects);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const setObjectParam = useSceneStore((s) => s.setObjectParam);
  const selectObject = useSceneStore((s) => s.selectObject);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const removeObject = useSceneStore((s) => s.removeObject);
  const setUI = useSceneStore((s) => s.setUI);
  const toast = useSceneStore((s) => s.toast);

  const object = objects.find((o) => o.id === selectedObjectId) ?? null;
  const def = object ? getModel(object.modelId) : undefined;

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const pickItemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  if (!object) {
    const handlePickKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
      if (objects.length === 0) return;
      const cur = pickItemRefs.current.indexOf(document.activeElement as HTMLButtonElement);
      let next: number | null = null;
      if (e.key === 'ArrowDown') next = cur < 0 ? 0 : (cur + 1) % objects.length;
      else if (e.key === 'ArrowUp')
        next = cur < 0 ? objects.length - 1 : (cur - 1 + objects.length) % objects.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = objects.length - 1;
      if (next === null) return;
      e.preventDefault();
      pickItemRefs.current[next]?.focus({ preventScroll: true });
    };

    return (
      <div className="af-object-empty">
        <div className="af-object-empty__head">
          <Box size={22} aria-hidden="true" className="af-object-empty__icon" />
          <div className="af-object-empty__title">
            {objects.length > 0 ? '选择要编辑的样机' : '尚未放置样机'}
          </div>
        </div>

        {objects.length > 0 && (
          <div
            className="af-object-pick-list"
            role="group"
            aria-label="场景中的已有样机"
            onKeyDown={handlePickKeyDown}
          >
            {objects.map((o, idx) => {
              const modelDef = getModel(o.modelId);
              const slotMeta = isSetObject(o)
                ? '场景陈设'
                : modelDef
                  ? `${modelDef.slots.length} 个贴图位`
                  : o.modelId;
              const meta =
                modelDef && modelDef.nameZh !== o.name
                  ? `${modelDef.nameZh} · ${slotMeta}`
                  : slotMeta;
              return (
                <button
                  key={o.id}
                  ref={(el) => {
                    pickItemRefs.current[idx] = el;
                  }}
                  type="button"
                  className="af-object-pick-item"
                  onClick={() => selectObject(o.id)}
                >
                  <Box size={14} aria-hidden="true" className="af-object-pick-item__icon" />
                  <span className="af-object-pick-item__text">
                    <span className="af-object-pick-item__name">{o.name}</span>
                    <span className="af-object-pick-item__meta">{meta}</span>
                  </span>
                  <ChevronRight size={14} aria-hidden="true" className="af-object-pick-item__chevron" />
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          className={`af-btn ${objects.length > 0 ? 'af-btn--ghost' : 'af-btn--primary'} af-btn--sm af-object-empty__library`}
          onClick={() => setUI({ sidebarOpen: true, sidebarTab: 'mockups' })}
        >
          打开样机库
        </button>
      </div>
    );
  }

  if (!def) {
    return (
      <div className="af-empty af-empty--row" role="status">
        <Box size={14} aria-hidden="true" className="af-empty__icon" />
        <span className="af-empty__text">未找到模型「{object.modelId}」</span>
      </div>
    );
  }

  const resolved = resolveParams(def, object.params);
  const hasParamGroups = def.params.some((p) => Boolean(p.group && p.group.trim()));

  return (
    <div className="af-object-tab">
      {/* 对象标题：名称 + 复制/删除 */}
      <div className="af-object-head">
        <input
          className="af-input af-object-head__name"
          value={nameDraft ?? object.name}
          aria-label="对象名称"
          onChange={(e) => setNameDraft(e.target.value)}
          onFocus={() => setNameDraft(object.name)}
          onBlur={() => {
            if (nameDraft && nameDraft.trim() && nameDraft.trim() !== object.name) {
              renameObject(object.id, nameDraft);
            }
            setNameDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setNameDraft(null);
          }}
        />
        <div className="af-object-head__actions">
          <IconButton
            title="复制对象"
            onClick={() => {
              duplicateObject(object.id);
              toast(`已复制「${object.name}」`, 'success');
            }}
          >
            <Copy size={14} />
          </IconButton>
          <IconButton
            title="删除对象"
            onClick={() => {
              removeObject(object.id);
              toast(`已删除「${object.name}」`);
            }}
          >
            <Trash size={14} />
          </IconButton>
        </div>
      </div>

      {/* 模型声明式参数：有分组时让 ParamControls 的分组与槽位/变换平级，避免手风琴套手风琴 */}
      {def.params.length > 0 &&
        (hasParamGroups ? (
          <ParamControls
            specs={def.params}
            values={resolved}
            onChange={(key, value) => setObjectParam(object.id, key, value)}
          />
        ) : (
          <Section title="模型参数" defaultOpen>
            <ParamControls
              specs={def.params}
              values={resolved}
              onChange={(key, value) => setObjectParam(object.id, key, value)}
            />
          </Section>
        ))}

      {/* 媒体槽位 */}
      <Section title={`媒体槽位 (${def.slots.length})`} defaultOpen>
        {def.slots.length === 0 ? (
          <div className="af-empty af-empty--row">
            <Box size={13} aria-hidden="true" className="af-empty__icon" />
            <span className="af-empty__text">此模型无贴图槽位</span>
          </div>
        ) : (
          def.slots.map((spec) => (
            <MediaSlotCard
              key={spec.id}
              objectId={object.id}
              spec={spec}
              placement={object.media[spec.id] ?? defaultPlacement()}
            />
          ))
        )}
      </Section>

      {/* 变换 */}
      <TransformSection object={object} />
    </div>
  );
}
