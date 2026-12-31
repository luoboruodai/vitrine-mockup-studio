/**
 * 模型注册表
 *
 * 各建模席位维护各自的 barrel 文件，由本表汇总（保持既有 45 款顺序不变，新样机追加在后）：
 *   - devices/     → DEVICE_MODELS: ModelDefinition[]
 *   - print/       → PRINT_MODELS: ModelDefinition[]
 *   - packaging/   → PACKAGING_MODELS: ModelDefinition[]
 *   - apparel/     → APPAREL_MODELS: ModelDefinition[] 与 SET_MODELS: ModelDefinition[]
 *   - collections/ → COLLECTION_MODELS（既有 4 款 + 1.3.0 商业 4 款 + 复古 CRT/棉纸文件夹 2 款 + 1.5.0 陶瓷马克杯/街头灯箱/护肤礼盒 3 款）
 */

import type { ModelDefinition, MockupCategory, ParamBag } from '@/types/scene';
import { DEVICE_MODELS } from './devices';
import { PRINT_MODELS } from './print';
import { PACKAGING_MODELS } from './packaging';
import { APPAREL_MODELS, SET_MODELS } from './apparel';
import { COLLECTION_MODELS } from './collections';

export const ALL_MODELS: ModelDefinition[] = [
  ...DEVICE_MODELS,
  ...PRINT_MODELS,
  ...PACKAGING_MODELS,
  ...APPAREL_MODELS,
  ...SET_MODELS,
  ...COLLECTION_MODELS,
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

// 供取景使用的尺寸信息导出（默认包围盒 + 任意参数纯函数包围盒，供取景席读取）
export {
  COLLECTION_GEOMETRY_INFO,
  COMMERCIAL_GEOMETRY_INFO,
  NEW_COMMERCIAL_MODEL_IDS,
  NEW_RETRO_FOLDER_MODEL_IDS,
  NEW_EXTRA_MODEL_IDS,
  EXTRA_GEOMETRY_INFO,
  computeCommercialBounds,
  computeExtraMockupBounds,
  computeRetroFolderBounds,
} from './collections';
export type { CollectionGeometryInfo, LocalBounds } from './collections';
