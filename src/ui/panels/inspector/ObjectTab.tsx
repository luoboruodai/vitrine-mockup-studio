/**
 * S11 `ui-panels` — 右侧检查器「对象」页：模型切换 / ParamControls / 媒体槽位 / 变换
 */

import { useMemo, useState } from 'react';
import type React from 'react';
import { Box, Copy, Trash } from 'lucide-react';
import { defaultPlacement, useSceneStore } from '@/store/sceneStore';
import { CATEGORY_LABELS, getModel, listModels, resolveParams } from '@/three/registry';
import { IconButton, ParamControls, Section, SelectField } from '@/ui/kit';
import { renameObject, switchObjectModel } from '../storeActions';
import { MediaSlotCard } from './MediaSlotCard';
import { TransformSection } from './TransformSection';

export function ObjectTab(): React.JSX.Element {
  const objects = useSceneStore((s) => s.objects);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const setObjectParam = useSceneStore((s) => s.setObjectParam);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const removeObject = useSceneStore((s) => s.removeObject);
  const setUI = useSceneStore((s) => s.setUI);
  const toast = useSceneStore((s) => s.toast);

  const object = objects.find((o) => o.id === selectedObjectId) ?? null;
  const def = object ? getModel(object.modelId) : undefined;

  const modelOptions = useMemo(
    () =>
      listModels().map((m) => ({
        value: m.id,
        label: `${CATEGORY_LABELS[m.category]} · ${m.nameZh}`,
      })),
    [],
  );

  const [nameDraft, setNameDraft] = useState<string | null>(null);

  if (!object) {
    return (
      <div className="af-empty" style={{ padding: '28px 12px', textAlign: 'center' }}>
        <Box size={26} style={{ opacity: 0.45, marginBottom: 8 }} />
        <div style={{ marginBottom: 10 }}>未选中样机对象</div>
        <button
          type="button"
          className="af-pill af-pill--active"
          onClick={() => setUI({ sidebarOpen: true, sidebarTab: 'mockups' })}
        >
          打开样机库
        </button>
      </div>
    );
  }

  if (!def) {
    return (
      <div className="af-empty" style={{ padding: 20 }}>
        模型「{object.modelId}」尚未在注册表中就绪
      </div>
    );
  }

  const resolved = resolveParams(def, object.params);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {/* 对象标题：名称 + 复制/删除 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '2px 0 6px' }}>
        <input
          className="af-input"
          value={nameDraft ?? object.name}
          aria-label="对象名称"
          onChange={(e) => setNameDraft(e.target.value)}
          onFocus={() => setNameDraft(object.name)}
          onBlur={() => {
            if (nameDraft && nameDraft.trim() && nameDraft.trim() !== object.name) {
              renameObject(object.id, nameDraft);
              toast(`已重命名为「${nameDraft.trim()}」`);
            }
            setNameDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setNameDraft(null);
          }}
          style={{
            flex: 1,
            minWidth: 0,
            height: 28,
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--af-text)',
          }}
        />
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

      {/* 模型切换 */}
      <div style={{ marginBottom: 6 }}>
        <SelectField
          label="切换样机模型"
          value={object.modelId}
          options={
            modelOptions.some((o) => o.value === object.modelId)
              ? modelOptions
              : [{ value: object.modelId, label: object.name }, ...modelOptions]
          }
          onChange={(nextId) => {
            const nextDef = getModel(nextId);
            if (switchObjectModel(object.id, nextId)) {
              toast(`已切换为「${nextDef?.nameZh ?? nextId}」（保留姿态与同名贴图）`, 'success');
            }
          }}
        />
        <div style={{ fontSize: 10.5, color: 'var(--af-text-mute)', marginTop: 4, lineHeight: 1.4 }}>
          {def.blurb}
        </div>
      </div>

      {/* 模型声明式参数 */}
      <Section title="模型参数" defaultOpen>
        {def.params.length === 0 ? (
          <div className="af-empty" style={{ padding: '10px 6px' }}>
            该模型没有可调参数
          </div>
        ) : (
          <ParamControls
            specs={def.params}
            values={resolved}
            onChange={(key, value) => setObjectParam(object.id, key, value)}
          />
        )}
      </Section>

      {/* 媒体槽位 */}
      <Section title={`媒体槽位 (${def.slots.length})`} defaultOpen>
        {def.slots.length === 0 ? (
          <div className="af-empty" style={{ padding: '10px 6px' }}>
            场景装置类模型无贴图槽位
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
