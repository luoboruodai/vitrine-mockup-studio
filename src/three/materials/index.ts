/**
 * S02 `materials` 统一入口（严格对齐 docs/CONTRACTS.md §3.1）
 *
 * 下游模型/舞台/UI 席位统一通过 `@/three/materials` 引入材质预设、
 * 屏幕自发光材质、程序化贴图、法线转换与 Vitrine · 范样橱窗 色卡。
 */

export type { MaterialPresetId, MaterialOptions, MaterialPresetMeta } from './presets';
export { createPresetMaterial, usePresetMaterial, MATERIAL_PRESETS } from './presets';

export {
  createScreenMaterial,
  useScreenMaterial,
  SCREEN_OFF_COLOR,
  DEFAULT_SCREEN_EMISSIVE_INTENSITY,
} from './screen';

export type { ProceduralTextureKind, ProceduralTextureOptions } from './procedural';
export {
  getProceduralTexture,
  getVinylGrooveTexture,
  cloneTextureWithRepeat,
  disposeProceduralTextureCache,
} from './procedural';

export type { HeightSource } from './normalFromHeight';
export { normalFromHeight, disposeNormalCache } from './normalFromHeight';

export type {
  TextileKind,
  TextileMaps,
  BindTextileOptions,
  DebossedPaperSpec,
} from './textiles';
export {
  getTextileMaps,
  cloneTextileTexture,
  bindTextileMaterialMaps,
  trackMaterialTextures,
  createDebossedPaperMaps,
  subRectUV,
  disposeTextileCache,
} from './textiles';

export type { PaletteSwatch } from './colorUtils';
export {
  VITRINE_PALETTE,
  VITRINE_PALETTE_HEX,
  VITRINE_COLORS,
  normalizeHex,
  mixHex,
  shiftLightness,
} from './colorUtils';
