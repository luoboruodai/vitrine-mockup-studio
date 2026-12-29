/**
 * S11 `ui-panels` — 右侧检查器「对象」页：模型切换 / ParamControls / 媒体槽位 / 变换
 */

import { useMemo, useState } from 'react';
import type React from 'react';
import { Box, Copy, Trash } from 'lucide-react';
import { defaultPlacement, isSetModelId, isSetObject, useSceneStore } from '@/store/sceneStore';
import { CATEGORY_LABELS, getModel, listModels, resolveParams } from '@/three/registry';
import { IconButton, ParamControls, Section, SelectField } from '@/ui/kit';
import { renameObject } from '../storeActions';
import { MediaSlotCard } from './MediaSlotCard';
import { TransformSection } from './TransformSection';

export function ObjectTab(): React.JSX.Element {
  const objects = useSceneStore((s) => s.objects);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const setObjectParam = useSceneStore((s) => s.setObjectParam);
  const switchObjectModel = useSceneStore((s) => s.switchObjectModel);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const removeObject = useSceneStore((s) => s.removeObject);
  const setUI = useSceneStore((s) => s.setUI);
  const toast = useSceneStore((s) => s.toast);

  const object = objects.find((o) => o.id === selectedObjectId) ?? null;
  const def = object ? getModel(object.modelId) : undefined;

  // 按当前对象类别过滤可选型号：产品只列非 set 型号，陈设只列 set 型号，避免跨类替换丢贴图
  const currentIsSet = object ? isSetObject(object) : false;
  const modelOptions = useMemo(
    () =>
      listModels()
        .filter((m) => (currentIsSet ? isSetModelId(m.id) : !isSetModelId(m.id)))
        .map((m) => ({
          value: m.id,
          label: `${CATEGORY_LABELS[m.category]} · ${m.nameZh}`,
        })),
    [currentIsSet],
  );

  const [nameDraft, setNameDraft] = useState<string | null>(null);

  if (!object) {
    return (
      <div className="af-empty" style={{ padding: '28px 12px', textAlign: 'center' }}>
        <Box size={26} style={{ opacity: 0.45, marginBottom: 8 }} />
        <div style={{ marginBottom: 12 }}>未选中样机对象</div>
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
  const hasParamGroups = def.params.some((p) => Boolean(p.group && p.group.trim()));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {/* 对象标题：名称 + 复制/删除 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 0 8px' }}>
        <input
          className="af-input"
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
          style={{
            flex: 1,
            minWidth: 0,
            height: 28,
            fontSize: 'var(--af-text-md)',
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

      {/* 模型切换：原位替换当前对象，保留 ID、摆位与可迁移贴图 */}
      <div style={{ marginBottom: 8 }}>
        <SelectField
          label="切换样机模型"
          value={object.modelId}
          options={
            modelOptions.some((o) => o.value === object.modelId)
              ? modelOptions
              : [{ value: object.modelId, label: object.name }, ...modelOptions]
          }
          onChange={(nextId) => {
            if (nextId === object.modelId) return;
            switchObjectModel(object.id, nextId);
          }}
        />
        <div
          style={{
            fontSize: 'var(--af-text-xs)',
            color: 'var(--af-text-dim)',
            marginTop: 4,
            lineHeight: 1.45,
          }}
        >
          原位替换型号，保留摆位与可迁移贴图
        </div>
        {def.blurb && (
          <div
            style={{
              fontSize: 'var(--af-text-2xs)',
              color: 'var(--af-text-dim)',
              marginTop: 4,
              lineHeight: 1.45,
            }}
          >
            {def.blurb}
          </div>
        )}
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
          <div className="af-empty" style={{ padding: '12px 8px' }}>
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
