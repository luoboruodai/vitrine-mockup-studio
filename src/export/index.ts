// S10 export-cli：导出管线统一入口（严格对齐 docs/CONTRACTS.md §3.5）

export type { ExportResult } from './frame';

export {
  computeExportSize,
  parseAspectRatio,
  toEven,
  ASPECT_RATIOS,
  MAX_EXPORT_EDGE,
  MIN_EXPORT_EDGE,
} from './sizing';

export { exportStill } from './still';
export { exportVideo } from './video';
export { downloadResult, arrayBufferToBase64 } from './download';

export {
  getSupportedVideoFormats,
  probeVideoFormats,
  resolveVideoConfig,
  estimateVideoBitrate,
  hasWebCodecs,
  type VideoFormatSupport,
  type ResolvedVideoConfig,
  type MuxVideoCodec,
} from './capabilities';

export {
  exportBatch,
  exportSocialSizes,
  SOCIAL_SIZE_PRESETS,
  type BatchExportItem,
  type BatchExportOutcome,
  type SocialSizePreset,
} from './batch';

export { drawTextLayers } from './textOverlay';
