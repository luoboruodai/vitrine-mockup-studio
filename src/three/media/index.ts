/**
 * S08 media-mapping · 对外统一入口（契约见 docs/CONTRACTS.md §3.2）
 */

// ── 契约 §3.2 必需导出 ──
export { useSlotTexture } from './useSlotTexture';
export { applyPlacementToTexture } from './placement';
export { ingestFile, ingestDataUrl } from './ingest';
export { disposeMediaCache } from './textureCache';
export { useFileDrop } from './useFileDrop';

// ── 扩展导出（Electron 导入 / 占位贴图 / 缓存与数学工具） ──
export { ingestFromElectron, detectMediaKind, isSupportedMediaFile, MAX_TEXTURE_EDGE } from './ingest';
export type { IngestOptions } from './ingest';

export { createPlaceholderTexture, disposePlaceholderCache } from './placeholder';

export {
  computePlacementUV,
  MIN_PLACEMENT_ZOOM,
  MAX_PLACEMENT_ZOOM,
} from './placement';
export type { PlacementUV } from './placement';

export {
  acquireMediaTexture,
  loadMediaTexture,
  subscribeMediaTexture,
  getMediaTextureSnapshot,
  evictMediaTexture,
  getMediaCacheStats,
  computeSyncedVideoTime,
  getMediaLoadFailures,
  collectVisibleAssetIds,
  subscribeMediaLoadState,
  waitForMediaSettled,
  classifyMediaError,
} from './textureCache';
export type {
  MediaTextureStatus,
  MediaTextureSnapshot,
  MediaCacheStats,
  MediaLoadFailure,
} from './textureCache';
