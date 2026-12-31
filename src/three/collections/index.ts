/**
 * 商业陈列样机 barrel（src/three/collections/**）
 *
 * 前 4 款（保持原顺序不变）：
 * - print-lightbox        超薄 LED 灯箱（带 U 型金属支架）
 * - print-poster-triptych 三联装裱海报（三幅独立框/卡纸/覆面 + 展脚）
 * - pack-coffee-pouch     八边封自立咖啡袋（区别于原有枕形 pack-pouch-bag）
 * - pack-paper-cup        16oz 外带咖啡纸杯（厚壁杯身 + 可选杯套 + 三款盖/无盖液面）
 *
 * 第 4 席 1.3.0 追加 4 款原创高商业价值样机（编号 42–45，单位 cm、局部底面 y=0、默认离地 0.03–0.04cm）：
 * - pack-perfume-bottle   方形厚底玻璃香水瓶（厚底玻璃折射 + 金属喷头 + 正标贴图）
 * - pack-shopping-bag     精品纸质购物袋（棉绳/缎带提手 + 侧风琴折 + 正反双面贴图）
 * - print-magazine-cover  立式杂志封面陈列（封面 + 书脊 + 封底 + 微微翻页）
 * - print-table-tent      桌面三角立牌/桌卡（A 字厚卡 + 顶部圆折脊 + 双面贴图）
 *
 * 追加 2 款原创高完成度样机（复古 CRT 一体机 + 棉纸双折文件夹，追加在 COLLECTION_MODELS 末尾，既有 8 款顺序不变）：
 * - device-retro-computer   复古 CRT 一体机（一体成型圆角 ABS + 斜收底座 + 4:3 弧面屏幕 + 软驱/滚花旋钮 + 四色机身）
 * - print-paper-folder      棉纸双折文件夹（U 型圆折书脊 + 风琴插袋/舌片 + 对折包边舌片 + 1:√2 封面 + 开合角参数）
 *
 * 取景尺寸信息：
 * - COLLECTION_GEOMETRY_INFO（本文件导出，含全部 10 款 collections 型号的默认尺寸/包围盒/焦点距离）；
 * - COMMERCIAL_GEOMETRY_INFO（保持 1.3.0 商业 4 款子集不变）；
 * - 纯函数 computeCommercialBounds(modelId, params)（先查 commercialShapes 既有 4 款，再回退本批 2 款纯几何构建器，
 *   零 React/DOM 依赖，可按任意当前参数计算精确局部包围盒，供 framing 取景安全集成而不引入 React 依赖）。
 */

import type { ModelDefinition } from '@/types/scene';
import { LIGHTBOX_MODEL } from './Lightbox';
import { POSTER_TRIPTYCH_MODEL } from './PosterTriptych';
import { COFFEE_POUCH_MODEL } from './CoffeePouch';
import { PAPER_CUP_MODEL } from './PaperCup';
import { PERFUME_BOTTLE_MODEL } from './PerfumeBottle';
import { SHOPPING_BAG_MODEL } from './ShoppingBag';
import { MAGAZINE_COVER_MODEL } from './MagazineCover';
import { TABLE_TENT_MODEL } from './TableTent';
import {
  COMMERCIAL_MODEL_IDS,
  computeCommercialBounds as computeLegacyCommercialBounds,
} from './commercialShapes';
import type { LocalBounds } from './commercialShapes';
import {
  RETRO_COMPUTER_ID,
  RETRO_COMPUTER_MODEL,
  PAPER_FOLDER_ID,
  PAPER_FOLDER_MODEL,
  RETRO_FOLDER_MODEL_IDS,
  computeRetroFolderBounds,
} from './retroAndFolder';
import {
  CERAMIC_MUG_ID,
  STREET_LIGHTBOX_ID,
  SKINCARE_SET_ID,
  CERAMIC_MUG_MODEL,
  STREET_LIGHTBOX_MODEL,
  SKINCARE_SET_MODEL,
  EXTRA_MODELS,
  EXTRA_MODEL_IDS,
  computeExtraMockupBounds,
} from './extraMockups';

export interface CollectionGeometryInfo {
  /** 默认参数下的局部 x/y/z 方向尺寸（cm，y 从局部底面 0 起，已计厚度与贴图层偏移） */
  sizeLocal: [number, number, number];
  /** 主贴图物理尺寸说明（cm） */
  slotSizeCm: string;
  /** 推荐相机取景/对焦距离（cm），与 ModelDefinition.focusDistance 严格一致 */
  focusDistance: number;
  /** 默认世界离地间隙（cm，= defaultTransform.position[1]，局部最低点 y=0） */
  groundClearance: number;
  /** 默认参数下的精确局部包围盒（真实顶点级，min.y = 0） */
  boundsLocal?: { min: [number, number, number]; max: [number, number, number] };
  /** 默认参数下的局部包围盒中心（可作取景 target 参考） */
  centerLocal?: [number, number, number];
  /** 各贴图槽位推荐宽高比（w/h） */
  slotAspects?: Record<string, number>;
}

export const COLLECTION_MODELS: ModelDefinition[] = [
  LIGHTBOX_MODEL,
  POSTER_TRIPTYCH_MODEL,
  COFFEE_POUCH_MODEL,
  PAPER_CUP_MODEL,
  PERFUME_BOTTLE_MODEL,
  SHOPPING_BAG_MODEL,
  MAGAZINE_COVER_MODEL,
  TABLE_TENT_MODEL,
  RETRO_COMPUTER_MODEL,
  PAPER_FOLDER_MODEL,
  ...EXTRA_MODELS,
];

function defaultBagOf(def: ModelDefinition): Record<string, string | number | boolean> {
  const bag: Record<string, string | number | boolean> = {};
  for (const p of def.params) bag[p.key] = p.default;
  return bag;
}

/**
 * 纯 three 局部包围盒统一入口：既有 4 款商业样机走原 commercialShapes 构建器；
 * 复古 CRT 与文件夹走 retroAndFolder 纯构建器；本席 3 款新品类走 extraMockups 纯构建器
 * （均与 React 画布网格共享同一 build*Parts，结果严格一致）。
 */
export function computeCommercialBounds(
  modelId: string,
  params: Record<string, unknown> = {},
): LocalBounds | null {
  if (modelId === RETRO_COMPUTER_ID || modelId === PAPER_FOLDER_ID) {
    return computeRetroFolderBounds(modelId, params);
  }
  if (
    modelId === CERAMIC_MUG_ID ||
    modelId === STREET_LIGHTBOX_ID ||
    modelId === SKINCARE_SET_ID
  ) {
    return computeExtraMockupBounds(modelId, params);
  }
  return computeLegacyCommercialBounds(modelId, params);
}

function measuredInfo(
  def: ModelDefinition,
  slotSizeCm: string,
): CollectionGeometryInfo {
  const b: LocalBounds | null = computeCommercialBounds(def.id, defaultBagOf(def));
  const boundsLocal = b ? { min: b.min, max: b.max } : undefined;
  const sizeLocal: [number, number, number] = b
    ? b.size
    : [10, 10, 10];
  const slotAspects: Record<string, number> = {};
  for (const s of def.slots) slotAspects[s.id] = s.aspect;
  return {
    sizeLocal,
    slotSizeCm,
    focusDistance: def.focusDistance,
    groundClearance: def.defaultTransform.position[1],
    ...(boundsLocal ? { boundsLocal, centerLocal: b?.center } : {}),
    slotAspects,
  };
}

/** 后 4 款（第 4 席 1.3.0 新增）取景几何信息：由真实几何体顶点实测计算，非手填估值 */
export const COMMERCIAL_GEOMETRY_INFO: Record<string, CollectionGeometryInfo> = {
  'pack-perfume-bottle': measuredInfo(
    PERFUME_BOTTLE_MODEL,
    '正标 4.2 × 5.6（aspect 0.75 = 3:4）',
  ),
  'pack-shopping-bag': measuredInfo(
    SHOPPING_BAG_MODEL,
    '正/反各一：artW × artH（aspect 0.8 = 4:5，默认 30.4 × 38.0）',
  ),
  'print-magazine-cover': measuredInfo(
    MAGAZINE_COVER_MODEL,
    '封面 aspect 0.75（默认画窗 22.11 × 29.48）；书脊默认 1.8 × 27（aspect 1/15）',
  ),
  'print-table-tent': measuredInfo(
    TABLE_TENT_MODEL,
    '正/反各一：aspect 2:3（bordered 默认约 10.9 × 16.35）',
  ),
};

/** 本席 1.5.0 新增 3 款取景几何信息：由 extraMockups 真实几何顶点实测（与 def.focusDistance 严格一致） */
export const EXTRA_GEOMETRY_INFO: Record<string, CollectionGeometryInfo> = {
  [CERAMIC_MUG_ID]: measuredInfo(
    CERAMIC_MUG_MODEL,
    `杯身 360° 环绕带：aspect ≈ ${CERAMIC_MUG_MODEL.slots[0].aspect.toFixed(3)}（中高度圆周长 / 母线弧长，弧长积分精算）`,
  ),
  [STREET_LIGHTBOX_ID]: measuredInfo(
    STREET_LIGHTBOX_MODEL,
    'frontArt / backArt 双面各一：2:3（aspect 2/3，默认净窗 50 × 75 cm，随整体宽度等比缩放）',
  ),
  [SKINCARE_SET_ID]: measuredInfo(
    SKINCARE_SET_MODEL,
    `lidArt 18 × 10.8（5:3）；boxFront 12 × 4（3:1）；pumpLabel（aspect ≈ ${SKINCARE_SET_MODEL.slots[2].aspect.toFixed(3)}）与 dropperLabel（aspect ≈ ${SKINCARE_SET_MODEL.slots[3].aspect.toFixed(3)}）360° 环绕标`,
  ),
};

export const COLLECTION_GEOMETRY_INFO: Record<string, CollectionGeometryInfo> = {
  'print-lightbox': {
    sizeLocal: [58.0, 58.33, 22.0],
    slotSizeCm: '46 × 46（可视窗 1:1）',
    focusDistance: 156,
    groundClearance: 0.04,
  },
  'print-poster-triptych': {
    sizeLocal: [108.9, 53.5, 16.0],
    slotSizeCm: '可见窗 27.3 × 39（画芯 28 × 40，aspect 0.7）',
    focusDistance: 172,
    groundClearance: 0.04,
  },
  'pack-coffee-pouch': {
    sizeLocal: [13.84, 22.0, 6.87],
    slotSizeCm: '10.5 × 15（正/背各一，aspect 0.7）',
    focusDistance: 58,
    groundClearance: 0.04,
  },
  'pack-paper-cup': {
    sizeLocal: [9.54, 14.48, 9.54],
    slotSizeCm: '杯身环绕带弧长 ≈ 11.47、aspect ≈ 2.008；杯套环绕带高 5.84',
    focusDistance: 42,
    groundClearance: 0.03,
  },
  ...COMMERCIAL_GEOMETRY_INFO,
  ...EXTRA_GEOMETRY_INFO,
  [RETRO_COMPUTER_ID]: measuredInfo(
    RETRO_COMPUTER_MODEL,
    'screen：4:3（aspect 4/3，默认物理窗口约 18.70 × 14.03）',
  ),
  [PAPER_FOLDER_ID]: measuredInfo(
    PAPER_FOLDER_MODEL,
    'cover：1:1.414（aspect 1/√2，默认约 19.3 × 27.4，随留白边距参数微调且比例恒定）',
  ),
};

/** 新增 4 款型号 id 列表（供主控/取景席核对注册完整性，保持 1.3.0 原值不变） */
export const NEW_COMMERCIAL_MODEL_IDS = [...COMMERCIAL_MODEL_IDS];

/** 本批新增 2 款型号 id 列表（复古 CRT 一体机 + 棉纸双折文件夹） */
export const NEW_RETRO_FOLDER_MODEL_IDS = [...RETRO_FOLDER_MODEL_IDS];

/** 1.5.0 本席新增 3 款型号 id 列表（陶瓷马克杯 + 街头双面灯箱 + 护肤礼盒双瓶套装） */
export const NEW_EXTRA_MODEL_IDS = [...EXTRA_MODEL_IDS];

export { computeExtraMockupBounds } from './extraMockups';
export { CERAMIC_MUG_MODEL, STREET_LIGHTBOX_MODEL, SKINCARE_SET_MODEL } from './extraMockups';

export { computeRetroFolderBounds } from './retroAndFolder';
export { RETRO_COMPUTER_MODEL, PAPER_FOLDER_MODEL } from './retroAndFolder';
export type { LocalBounds } from './commercialShapes';
export type { ModelPartSpec } from './commercialShapes';

export { LIGHTBOX_MODEL, Lightbox } from './Lightbox';
export { POSTER_TRIPTYCH_MODEL, PosterTriptych } from './PosterTriptych';
export { COFFEE_POUCH_MODEL, CoffeePouch } from './CoffeePouch';
export { PAPER_CUP_MODEL, PaperCup } from './PaperCup';
export { PERFUME_BOTTLE_MODEL, PerfumeBottle } from './PerfumeBottle';
export { SHOPPING_BAG_MODEL, ShoppingBag } from './ShoppingBag';
export { MAGAZINE_COVER_MODEL, MagazineCover } from './MagazineCover';
export { TABLE_TENT_MODEL, TableTent } from './TableTent';
