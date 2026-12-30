/**
 * 第 6 席新增商业陈列样机 barrel（src/three/collections/**）
 *
 * 四款原创程序化实体模型（零第三方资产、单位 cm、底面局部 y = 0、默认离地 0.03–0.04cm）：
 * - print-lightbox        超薄 LED 灯箱（带 U 型金属支架）
 * - print-poster-triptych 三联装裱海报（三幅独立框/卡纸/覆面 + 展脚）
 * - pack-coffee-pouch     八边封自立咖啡袋（区别于原有枕形 pack-pouch-bag）
 * - pack-paper-cup        16oz 外带咖啡纸杯（厚壁杯身 + 可选杯套 + 三款盖/无盖液面）
 *
 * 供主控与 4 号构图席参考的默认几何信息（与模型定义 focusDistance 一致）见 COLLECTION_GEOMETRY_INFO。
 */

import type { ModelDefinition } from '@/types/scene';
import { LIGHTBOX_MODEL } from './Lightbox';
import { POSTER_TRIPTYCH_MODEL } from './PosterTriptych';
import { COFFEE_POUCH_MODEL } from './CoffeePouch';
import { PAPER_CUP_MODEL } from './PaperCup';

export const COLLECTION_MODELS: ModelDefinition[] = [
  LIGHTBOX_MODEL,
  POSTER_TRIPTYCH_MODEL,
  COFFEE_POUCH_MODEL,
  PAPER_CUP_MODEL,
];

/** 默认参数下的包围盒尺寸（cm，已计模型局部几何、未计 defaultTransform 的微小离地偏移与世界 yaw） */
export const COLLECTION_GEOMETRY_INFO: Record<
  string,
  {
    /** 局部 x/y/z 方向尺寸（y 从底面 0 起） */
    sizeLocal: [number, number, number];
    /** 主贴图物理尺寸（cm） */
    slotSizeCm: string;
    focusDistance: number;
    groundClearance: number;
  }
> = {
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
};

export { LIGHTBOX_MODEL, Lightbox } from './Lightbox';
export { POSTER_TRIPTYCH_MODEL, PosterTriptych } from './PosterTriptych';
export { COFFEE_POUCH_MODEL, CoffeePouch } from './CoffeePouch';
export { PAPER_CUP_MODEL, PaperCup } from './PaperCup';
