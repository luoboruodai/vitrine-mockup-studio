/**
 * S11 `ui-panels` — 时间轴面板辅助（对 `@/anim` 的薄封装 + UI 展示工具）
 */

import type { AnimatablePath, EasingId, Keyframe, KeyframeTrack } from '@/types/scene';
import {
  EASING_CURVE_SAMPLES,
  listAnimatablePaths as animListPaths,
  moveKeyframe,
  readPathValue as animReadPathValue,
  removeTrack as animRemoveTrack,
  setKeyframeEasing,
} from '@/anim';
import type { AnimatablePathOption } from '@/anim';
import type { SceneStoreState } from '@/store/sceneStore';

export type AnimatableOption = AnimatablePathOption;

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function formatSeconds(t: number): string {
  const safe = Number.isFinite(t) ? Math.max(0, t) : 0;
  return `${safe.toFixed(2)}s`;
}

/** 列出当前场景全部可打关键帧的属性（委托 `@/anim`） */
export function listAnimatablePaths(state: SceneStoreState): AnimatableOption[] {
  try {
    const list = animListPaths(state);
    if (Array.isArray(list) && list.length > 0) return list;
  } catch {
    /* 兜底：至少提供相机路径 */
  }
  return [
    { path: 'camera.position', label: '相机 · 位置', group: '相机', valueType: 'vec3', unit: 'cm' },
    { path: 'camera.target', label: '相机 · 目标点', group: '相机', valueType: 'vec3', unit: 'cm' },
    { path: 'camera.focalLength', label: '相机 · 焦距', group: '相机', valueType: 'number', unit: 'mm' },
  ];
}

/** 读取某属性路径当前值（委托 `@/anim`） */
export function readPathValue(state: SceneStoreState, path: AnimatablePath): number | [number, number, number] | null {
  try {
    return animReadPathValue(state, path);
  } catch {
    return null;
  }
}

/** 更新单个关键帧的时间或缓动（委托 `@/anim`，自动合并重叠帧并重排） */
export function updateKeyframe(
  tracks: KeyframeTrack[],
  trackId: string,
  kfId: string,
  patch: Partial<Pick<Keyframe, 'time' | 'easing'>>,
): KeyframeTrack[] {
  let next = tracks;
  if (patch.time !== undefined) next = moveKeyframe(next, trackId, kfId, patch.time);
  if (patch.easing !== undefined) next = setKeyframeEasing(next, trackId, kfId, patch.easing);
  return next;
}

export function removeTrack(tracks: KeyframeTrack[], trackId: string): KeyframeTrack[] {
  return animRemoveTrack(tracks, trackId);
}

/** 24×24 视口内的缓动曲线 SVG path（用于关键帧缓动选择浮层预览） */
export function easingCurvePath(id: EasingId): string {
  const samples = (EASING_CURVE_SAMPLES as Partial<Record<EasingId, [number, number][]>>)?.[id];
  if (!samples || samples.length === 0) return 'M2 22 L22 2';
  const pts = samples.map(([x, y]) => {
    const px = 2 + clamp(x, 0, 1) * 20;
    const py = 22 - y * 20;
    return `${px.toFixed(2)} ${py.toFixed(2)}`;
  });
  return `M${pts.join(' L')}`;
}
