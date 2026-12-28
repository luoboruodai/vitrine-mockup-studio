/**
 * S09 `animation` 公共出口（契约 §3.4）
 *
 * 纯函数、零外部运行时依赖（仅类型引用 `@/types/scene` 与 `@/store/sceneStore`）。
 */

// ── 契约 §3.4 必选符号 ──
export {
  EASINGS,
  EASING_LABELS,
  EASING_CURVE_SAMPLES,
  EASING_CURVE_SAMPLE_COUNT,
  EASING_IDS,
  EASING_NAMES_ZH,
  EASING_NAMES_EN,
  EASING_META,
  getEasing,
  isEasingId,
} from './easings';
export type { CurveSample, EasingFn, EasingMeta } from './easings';

export { sampleTrack, evaluateAt } from './sampler';
export type { EvaluatedPose, SampleTrackOptions } from './sampler';

export {
  KEYFRAME_MERGE_EPSILON,
  upsertKeyframe,
  removeKeyframe,
  removeTrack,
  moveKeyframe,
  setKeyframeEasing,
  readPathValue,
  listAnimatablePaths,
  getPathLabel,
  createAnimId,
} from './tracks';
export type { AnimatablePathOption } from './tracks';

export { MOTION_PRESETS, getMotionPreset, buildMotionPreset } from './motionPresets';
export type { MotionPreset, MotionPresetId } from './motionPresets';

// ── 插值与角度数学工具 ──
export {
  clamp,
  clamp01,
  finiteOr,
  lerp,
  lerpVec3,
  lerpAngleDeg,
  lerpEulerDeg,
  lerpTransform,
  shortestAngleDelta,
  normalizeAngleDeg,
  wrapAngleDeg,
  isVec3,
  cloneVec3,
  cloneTransform,
  addVec3,
  subVec3,
  scaleVec3,
  lengthVec3,
  normalizeVec3,
  crossVec3,
  degToRad,
  radToDeg,
} from './interpolate';

// ── 属性路径工具 ──
export {
  animPath,
  parseAnimatablePath,
  getPathValueType,
  getPathGroup,
  getPathUnit,
  isAngularPath,
  formatPathLabel,
  PATH_GROUP_LABELS,
} from './paths';
export type {
  ParsedAnimatablePath,
  CameraAnimField,
  ObjectAnimField,
  TextAnimField,
  PathNameLookup,
} from './paths';
