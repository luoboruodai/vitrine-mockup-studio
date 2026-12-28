/**
 * S11 `ui-panels` — 补齐 sceneStore 尚未提供的细粒度 action
 *
 * 均通过 Zustand 公开 `setState` 或既有 action 组合实现，不修改 `src/store/sceneStore.ts`。
 * 详见交付汇报「契约缺口」。
 */

import type { MediaAsset, MediaPlacement, ParamBag, TextLayer } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { getModel } from '@/three/registry';

/** 判断素材类型是否被槽位接受 */
export function slotAccepts(accept: 'image' | 'video' | 'both', kind: MediaAsset['kind']): boolean {
  return accept === 'both' || accept === kind;
}

/** 把素材填入对象的第一个兼容空槽位；无空槽位则替换第一个兼容槽位 */
export function applyAssetToObject(
  objectId: string,
  asset: MediaAsset,
): { ok: true; slotLabel: string; replaced: boolean } | { ok: false; reason: string } {
  const st = useSceneStore.getState();
  const obj = st.objects.find((o) => o.id === objectId);
  if (!obj) return { ok: false, reason: '请先选择一个样机对象' };
  const def = getModel(obj.modelId);
  const compatible = (def?.slots ?? []).filter((s) => slotAccepts(s.accept, asset.kind));
  if (compatible.length === 0) {
    const kindLabel = asset.kind === 'video' ? '视频' : '图片';
    return { ok: false, reason: `「${obj.name}」没有支持${kindLabel}的槽位` };
  }
  const empty = compatible.find((s) => !obj.media[s.id]?.assetId);
  const target = empty ?? compatible[0];
  st.assignMedia(objectId, target.id, asset.id);
  return { ok: true, slotLabel: target.label, replaced: !empty };
}

/** 重命名样机对象（sceneStore 暂无 renameObject） */
export function renameObject(id: string, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  useSceneStore.setState((s) => {
    const o = s.objects.find((x) => x.id === id);
    if (o) o.name = trimmed;
  });
}

/** 切换文字图层显隐 / 锁定 / 名称（updateTextLayer 在 locked 时会被忽略，无法解锁） */
export function setTextLayerFlags(
  id: string,
  patch: Partial<Pick<TextLayer, 'visible' | 'locked' | 'name'>>,
): void {
  useSceneStore.setState((s) => {
    const t = s.textLayers.find((x) => x.id === id);
    if (t) Object.assign(t, patch);
  });
}

/** 调整文字图层前后顺序（sceneStore 暂无 reorderTextLayer） */
export function reorderTextLayer(id: string, dir: -1 | 1): void {
  useSceneStore.setState((s) => {
    const i = s.textLayers.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= s.textLayers.length) return;
    const [item] = s.textLayers.splice(i, 1);
    s.textLayers.splice(j, 0, item);
  });
}

/** 切换对象模型，尽量保留姿态、同名槽位贴图与同名参数（sceneStore 暂无 setObjectModel） */
export function switchObjectModel(objectId: string, nextModelId: string): boolean {
  const st = useSceneStore.getState();
  const obj = st.objects.find((o) => o.id === objectId);
  if (!obj || obj.modelId === nextModelId) return false;
  const nextDef = getModel(nextModelId);
  if (!nextDef) return false;

  const keptMedia: Record<string, MediaPlacement> = {};
  for (const s of nextDef.slots) {
    if (obj.media[s.id]) keptMedia[s.id] = structuredClone(obj.media[s.id]);
  }
  const keptParams: ParamBag = {};
  for (const p of nextDef.params) {
    const prev = obj.params[p.key];
    keptParams[p.key] = prev !== undefined && typeof prev === typeof p.default ? prev : p.default;
  }

  st.addObject(nextModelId, {
    name: nextDef.nameZh,
    transform: structuredClone(obj.transform),
    visible: obj.visible,
    locked: obj.locked,
    params: keptParams,
    media: Object.keys(keptMedia).length > 0 ? keptMedia : undefined,
  });
  st.removeObject(objectId);
  return true;
}
