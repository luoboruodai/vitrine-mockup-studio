/**
 * S07 scene-stage 公共出口（严格对齐 docs/CONTRACTS.md §3.3）
 */

export { SceneCanvas } from './SceneCanvas';
export { StageRig, STAGE_LAYER_BACKDROP, STAGE_LAYER_UI } from './StageRig';
export { CameraRig, focalLengthToFov } from './CameraRig';
export { SceneObjects } from './SceneObjects';
export { PostFX } from './PostFX';
export {
  HDRI_PRESETS,
  HDRI_LIGHTFORMERS,
  HdriEnvironment,
  type HdriEnvironmentProps,
  type HdriPresetMeta,
  type LightformerSpec,
} from './hdriPresets';
export {
  registerCanvasGetter,
  getActiveCanvas,
  renderFrameAt,
  clearFrameOverride,
  getLatestPose,
  type CanvasGetter,
} from './canvasBridge';
