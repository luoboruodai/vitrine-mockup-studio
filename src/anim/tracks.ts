/**
 * 关键帧轨道的不可变增删改 + 场景属性读取/列举
 *
 * 所有编辑函数均不修改入参，始终返回**新的 tracks 数组**（未受影响的轨道保持原引用，
 * 便于 React 依赖引用相等做渲染剪枝）。本模块不触碰 store，由调用方 `setTracks(...)` 落盘。
 */

import type {
  AnimatablePath,
  EasingId,
  Keyframe,
  KeyframeTrack,
  Vec3,
} from '@/types/scene';
import type { SceneStoreState } from '@/store/sceneStore';
import { isEasingId } from './easings';
import { cloneVec3, isVec3 } from './interpolate';
import {
  animPath,
  formatPathLabel,
  getPathGroup,
  getPathUnit,
  getPathValueType,
  PATH_GROUP_LABELS,
  parseAnimatablePath,
} from './paths';

/**
 * 同轨道合并阈值（秒）：新关键帧与已有帧时间差 ≤ 0.02s 时视为同一帧覆盖，而非堆叠。
 * UI 做吸附 / 命中测试时建议复用同一常量。
 */
export const KEYFRAME_MERGE_EPSILON = 0.02;

/**
 * 生成轨道 / 关键帧 id。
 * 不使用模块级自增计数器，避免任何跨调用的可变模块状态；优先用标准 `crypto.randomUUID()`。
 */
export function createAnimId(prefix: string): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') {
    return `${prefix}_${c.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function cloneValue(v: number | Vec3): number | Vec3 {
  return isVec3(v) ? cloneVec3(v) : v;
}

function sanitizeTime(t: number): number {
  if (!Number.isFinite(t)) return 0;
  return t < 0 ? 0 : t;
}

function sortByTime(kfs: Keyframe[]): Keyframe[] {
  return kfs.sort((a, b) => a.time - b.time);
}

/**
 * 插入或覆盖关键帧（不可变更新，返回新数组）。
 * - 轨道不存在时自动新建（使用传入的 `label`）；
 * - 同轨道内与 `kf.time` 相差 ≤ `KEYFRAME_MERGE_EPSILON`（0.02s）的帧被视为同一帧：
 *   保留原帧 `id`（维持 UI 选中态）并覆盖其 time / value / easing，不堆叠新帧；
 * - 结果按 `time` 升序排列。
 */
export function upsertKeyframe(
  tracks: KeyframeTrack[],
  path: AnimatablePath,
  label: string,
  kf: Omit<Keyframe, 'id'>,
): KeyframeTrack[] {
  const list = tracks ? tracks.slice() : [];
  const time = sanitizeTime(kf.time);
  const value = cloneValue(kf.value);
  const easing: EasingId = isEasingId(kf.easing) ? kf.easing : 'linear';

  const trackIndex = list.findIndex((tr) => tr.path === path);
  if (trackIndex < 0) {
    const newTrack: KeyframeTrack = {
      id: createAnimId('trk'),
      path,
      label: label || formatPathLabel(path),
      keyframes: [{ id: createAnimId('kf'), time, value, easing }],
    };
    list.push(newTrack);
    return list;
  }

  const track = list[trackIndex];
  const existing = track.keyframes;

  // 找出落在合并窗口内的帧，取最近的一帧保留 id 并覆盖，其余同窗口帧一并清除以自愈合
  let hitIndex = -1;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < existing.length; i++) {
    const d = Math.abs(existing[i].time - time);
    if (d <= KEYFRAME_MERGE_EPSILON && d < bestDist) {
      bestDist = d;
      hitIndex = i;
    }
  }

  const nextKfs: Keyframe[] = [];
  if (hitIndex >= 0) {
    const keptId = existing[hitIndex].id;
    for (let i = 0; i < existing.length; i++) {
      const cur = existing[i];
      if (i === hitIndex) {
        nextKfs.push({ id: keptId, time, value, easing });
      } else if (Math.abs(cur.time - time) > KEYFRAME_MERGE_EPSILON) {
        nextKfs.push(cur);
      }
    }
  } else {
    for (let i = 0; i < existing.length; i++) nextKfs.push(existing[i]);
    nextKfs.push({ id: createAnimId('kf'), time, value, easing });
  }

  list[trackIndex] = {
    ...track,
    label: label || track.label,
    keyframes: sortByTime(nextKfs),
  };
  return list;
}

/**
 * 删除指定关键帧（不可变更新，返回新数组）。
 * 当某轨道被删空时一并移除该空轨道——契约 §3.4 未提供 `removeTrack`，
 * 保留空轨道会导致时间轴出现无法清除的空行。
 */
export function removeKeyframe(
  tracks: KeyframeTrack[],
  trackId: string,
  kfId: string,
): KeyframeTrack[] {
  const list = tracks ? tracks.slice() : [];
  const trackIndex = list.findIndex((tr) => tr.id === trackId);
  if (trackIndex < 0) return list;

  const track = list[trackIndex];
  const nextKfs = track.keyframes.filter((k) => k.id !== kfId);
  if (nextKfs.length === track.keyframes.length) return list;

  if (nextKfs.length === 0) {
    list.splice(trackIndex, 1);
    return list;
  }

  list[trackIndex] = { ...track, keyframes: nextKfs };
  return list;
}

/** 整条移除某轨道（不可变更新，返回新数组） */
export function removeTrack(tracks: KeyframeTrack[], trackId: string): KeyframeTrack[] {
  const list = tracks ? tracks.slice() : [];
  const idx = list.findIndex((tr) => tr.id === trackId);
  if (idx >= 0) list.splice(idx, 1);
  return list;
}

/**
 * 拖动关键帧到新时间（不可变更新，返回新数组）。
 * - `newTime` 负值夹紧到 0，非有限数则原样返回拷贝；
 * - 若落点与**其他**关键帧相距 ≤ 0.02s，则被拖动的帧覆盖对方（保持不堆叠不变量）；
 * - 重新按时间升序排列。
 */
export function moveKeyframe(
  tracks: KeyframeTrack[],
  trackId: string,
  kfId: string,
  newTime: number,
): KeyframeTrack[] {
  const list = tracks ? tracks.slice() : [];
  if (!Number.isFinite(newTime)) return list;

  const trackIndex = list.findIndex((tr) => tr.id === trackId);
  if (trackIndex < 0) return list;

  const track = list[trackIndex];
  const target = track.keyframes.find((k) => k.id === kfId);
  if (!target) return list;

  const time = sanitizeTime(newTime);
  const nextKfs: Keyframe[] = [];
  for (let i = 0; i < track.keyframes.length; i++) {
    const cur = track.keyframes[i];
    if (cur.id === kfId) {
      nextKfs.push({ ...cur, time });
    } else if (Math.abs(cur.time - time) > KEYFRAME_MERGE_EPSILON) {
      nextKfs.push(cur);
    }
  }

  list[trackIndex] = { ...track, keyframes: sortByTime(nextKfs) };
  return list;
}

/** 修改某关键帧的缓动（不可变更新，返回新数组）；非法 easing 忽略 */
export function setKeyframeEasing(
  tracks: KeyframeTrack[],
  trackId: string,
  kfId: string,
  easing: EasingId,
): KeyframeTrack[] {
  const list = tracks ? tracks.slice() : [];
  if (!isEasingId(easing)) return list;

  const trackIndex = list.findIndex((tr) => tr.id === trackId);
  if (trackIndex < 0) return list;

  const track = list[trackIndex];
  let changed = false;
  const nextKfs = track.keyframes.map((k) => {
    if (k.id !== kfId) return k;
    changed = true;
    return { ...k, easing };
  });
  if (!changed) return list;

  list[trackIndex] = { ...track, keyframes: nextKfs };
  return list;
}

/**
 * 读取场景中某可动画属性的**当前值**，供「在当前时间打关键帧」使用。
 * 对象 / 文字层不存在或路径非法时返回 `null`；Vec3 返回新拷贝。
 */
export function readPathValue(
  state: SceneStoreState,
  path: AnimatablePath,
): number | Vec3 | null {
  const parsed = parseAnimatablePath(path);
  if (!parsed || !state) return null;

  switch (parsed.kind) {
    case 'camera': {
      const cam = state.camera;
      if (!cam) return null;
      if (parsed.field === 'focalLength') {
        return Number.isFinite(cam.focalLength) ? cam.focalLength : null;
      }
      const v = cam[parsed.field];
      return isVec3(v) ? cloneVec3(v) : null;
    }

    case 'object': {
      const obj = (state.objects ?? []).find((o) => o.id === parsed.objectId);
      if (!obj || !obj.transform) return null;
      const v = obj.transform[parsed.field];
      return isVec3(v) ? cloneVec3(v) : null;
    }

    case 'text': {
      const layer = (state.textLayers ?? []).find((t) => t.id === parsed.textId);
      if (!layer) return null;
      const v = layer[parsed.field];
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    }

    case 'env': {
      const v = state.environment?.rotation;
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    }

    case 'backdrop': {
      const v = state.backdrop?.opacity;
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    }
  }
}

/** UI 下拉框选项：一个可打关键帧的属性 */
export interface AnimatablePathOption {
  path: AnimatablePath;
  /** 中文标签，如「相机 · 焦距」「iPhone 16 Pro · 旋转」 */
  label: string;
  /** 分组名：相机 / 对象 / 文字 / 环境与背景 */
  group: string;
  valueType: 'number' | 'vec3';
  /** 展示单位（cm / ° / mm / × / 空串） */
  unit: string;
}

function makeOption(path: AnimatablePath, label: string): AnimatablePathOption {
  return {
    path,
    label,
    group: getPathGroup(path),
    valueType: getPathValueType(path) ?? 'number',
    unit: getPathUnit(path),
  };
}

/**
 * 列出当前场景所有可打关键帧的属性及中文标签，供 UI 下拉选择。
 * 顺序：相机 → 各场景对象（位置/旋转/缩放）→ 各文字图层（x/y/不透明度/旋转）→ 环境与背景。
 */
export function listAnimatablePaths(state: SceneStoreState): AnimatablePathOption[] {
  const out: AnimatablePathOption[] = [];

  out.push(makeOption(animPath.cameraPosition, '相机 · 位置'));
  out.push(makeOption(animPath.cameraTarget, '相机 · 目标点'));
  out.push(makeOption(animPath.cameraFocalLength, '相机 · 焦距'));

  const objects = state?.objects ?? [];
  for (let i = 0; i < objects.length; i++) {
    const o = objects[i];
    const name = o.name || o.id;
    out.push(makeOption(animPath.objectPosition(o.id), `${name} · 位置`));
    out.push(makeOption(animPath.objectRotation(o.id), `${name} · 旋转`));
    out.push(makeOption(animPath.objectScale(o.id), `${name} · 缩放`));
  }

  const texts = state?.textLayers ?? [];
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    const name = t.name || t.text || t.id;
    out.push(makeOption(animPath.textX(t.id), `${name} · 水平位置`));
    out.push(makeOption(animPath.textY(t.id), `${name} · 垂直位置`));
    out.push(makeOption(animPath.textOpacity(t.id), `${name} · 不透明度`));
    out.push(makeOption(animPath.textRotation(t.id), `${name} · 旋转`));
  }

  out.push(makeOption(animPath.envRotation, '环境光 · 旋转'));
  out.push(makeOption(animPath.backdropOpacity, '背景 · 不透明度'));

  return out;
}

/** 结合当前场景的对象名 / 文字名，生成某路径的中文标签（用于渲染已保存轨道） */
export function getPathLabel(state: SceneStoreState, path: AnimatablePath): string {
  const objects = state?.objects ?? [];
  const texts = state?.textLayers ?? [];
  return formatPathLabel(path, {
    objectName: (id) => objects.find((o) => o.id === id)?.name,
    textName: (id) => {
      const t = texts.find((x) => x.id === id);
      return t ? t.name || t.text : undefined;
    },
  });
}

export { PATH_GROUP_LABELS };
