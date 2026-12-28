/**
 * 模型注册表（主控独占，子席位只读）
 *
 * 四个建模席位各自只维护自己的 barrel 文件：
 *   - devices/   → S03 导出 DEVICE_MODELS: ModelDefinition[]
 *   - print/     → S04 导出 PRINT_MODELS: ModelDefinition[]
 *   - packaging/ → S05 导出 PACKAGING_MODELS: ModelDefinition[]
 *   - apparel/   → S06 导出 APPAREL_MODELS: ModelDefinition[] 与 SET_MODELS: ModelDefinition[]
 * 这样没有任何两个席位会写同一个文件。
 */

import type { ModelDefinition, MockupCategory, ParamBag } from '@/types/scene';
import { DEVICE_MODELS } from './devices';
import { PRINT_MODELS } from './print';
import { PACKAGING_MODELS } from './packaging';
import { APPAREL_MODELS, SET_MODELS } from './apparel';

export const ALL_MODELS: ModelDefinition[] = [
  ...DEVICE_MODELS,
  ...PRINT_MODELS,
  ...PACKAGING_MODELS,
  ...APPAREL_MODELS,
  ...SET_MODELS,
];

const BY_ID = new Map<string, ModelDefinition>(ALL_MODELS.map((m) => [m.id, m]));

export function getModel(id: string): ModelDefinition | undefined {
  return BY_ID.get(id);
}

export function listModels(category?: MockupCategory): ModelDefinition[] {
  return category ? ALL_MODELS.filter((m) => m.category === category) : ALL_MODELS;
}

export function defaultParamsFor(def: ModelDefinition): ParamBag {
  const bag: ParamBag = {};
  for (const p of def.params) bag[p.key] = p.default;
  return bag;
}

export function resolveParams(def: ModelDefinition, given: ParamBag): ParamBag {
  return { ...defaultParamsFor(def), ...given };
}

export const CATEGORY_LABELS: Record<MockupCategory, string> = {
  device: '数码设备',
  print: '平面印刷',
  packaging: '包装器物',
  apparel: '服饰配件',
  set: '场景装置',
};
