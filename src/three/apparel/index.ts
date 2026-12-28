/**
 * S06 服饰配件与场景装置 — 模型注册表
 *
 * 由 src/three/registry.ts 汇总进 ALL_MODELS。
 */

import type { ModelDefinition } from '@/types/scene';
import { CAP_MODEL } from './Cap';
import { CLAY_ARCH_MODEL } from './ClayArch';
import { DUNE_STAGE_MODEL } from './DuneStage';
import { GALLERY_WALL_MODEL } from './GalleryWall';
import { HANG_TAG_MODEL } from './HangTag';
import { HOODIE_GHOST_MODEL } from './HoodieGhost';
import { STAIR_NICHE_MODEL } from './StairNiche';
import { STONE_PODIUM_MODEL } from './StonePodium';
import { TEE_FLAT_MODEL } from './TeeFlat';

export const APPAREL_MODELS: ModelDefinition[] = [
  HOODIE_GHOST_MODEL,
  TEE_FLAT_MODEL,
  CAP_MODEL,
  HANG_TAG_MODEL,
];

export const SET_MODELS: ModelDefinition[] = [
  CLAY_ARCH_MODEL,
  STONE_PODIUM_MODEL,
  DUNE_STAGE_MODEL,
  GALLERY_WALL_MODEL,
  STAIR_NICHE_MODEL,
];
