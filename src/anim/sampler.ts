/**
 * 关键帧采样与整场景求值（S07 渲染循环 / S10 导出管线每帧高频调用）
 *
 * 性能与纯度约定：
 * - `evaluateAt` 为**纯函数**：不修改 `state`，返回值中**不含任何指向 `state` 的可变引用**
 *   （因此调用方即使直接改写返回的 Vec3 也不会污染 store / Immer 冻结对象）。
 * - 不做任何 `structuredClone` 深拷贝；只对「确实被动画驱动」的对象/属性分配新值，
 *   未动画的对象不出现在补丁里，调用方保持其 store 原值即可（用户拖拽未动画对象不被打断）。
 * - 轨道已按时间有序时走 O(log n) 二分查找，仅在乱序时才拷贝排序。
 */

import type {
  CameraState,
  Keyframe,
  KeyframeTrack,
  SceneObject,
  TextLayer,
  Transform,
  Vec3,
} from '@/types/scene';
import type { SceneStoreState } from '@/store/sceneStore';
import { getEasing } from './easings';
import {
  clamp01,
  cloneVec3,
  isVec3,
  lerp,
  lerpAngleDeg,
  lerpEulerDeg,
  lerpTransform,
  lerpVec3,
} from './interpolate';
import { isAngularPath, parseAnimatablePath } from './paths';

/**
 * 场景在某一时刻的**状态补丁**（契约 §3.4）。
 * 只包含被 simple 两点动画或关键帧轨道驱动的字段，未出现的字段沿用 store 当前值。
 */
export interface EvaluatedPose {
  camera: Partial<CameraState>;
  objectTransforms: Record<string, Transform>;
  textPatches: Record<string, Partial<TextLayer>>;
  envRotation?: number;
  /**
   * 背景不透明度补丁（对应 `AnimatablePath` 的 `'backdrop.opacity'`）。
   * 契约 §3.4 的 `EvaluatedPose` 暂未列出该字段，此处以可选属性补齐，保持结构兼容。
   */
  backdropOpacity?: number;
}

export interface SampleTrackOptions {
  /**
   * 对角度类路径（`*.transform.rotation`、`text:*.rotation`、`env.rotation`）启用最短路径插值。
   * 默认 `false`：严格按契约「Vec3 逐分量插值」，从而保留用户显式打出的 0°→360° 整圈旋转。
   */
  shortestAngle?: boolean;
}

const MIN_FOCAL_LENGTH = 1;

/** 拷贝关键帧输出值，杜绝把 store 内的 Vec3 引用泄露给调用方 */
function cloneSampleValue(v: number | Vec3): number | Vec3 {
  return typeof v === 'number' ? v : cloneVec3(v);
}

/** 若已按 time 升序则原样返回（零分配）；否则返回排序后的浅拷贝 */
function sortedKeyframes(keyframes: Keyframe[]): Keyframe[] {
  let ordered = true;
  for (let i = 1; i < keyframes.length; i++) {
    if (keyframes[i].time < keyframes[i - 1].time) {
      ordered = false;
      break;
    }
  }
  if (ordered) return keyframes;
  return keyframes.slice().sort((a, b) => a.time - b.time);
}

/**
 * 求某轨道在 `time` 秒的值。
 * - 空轨道返回 `null`；
 * - `time` 在首帧前返回首帧值，在末帧后返回末帧值；
 * - 区间内使用**前一脚关键帧的 `easing`** 插值；
 * - Vec3 逐分量插值（除非 `options.shortestAngle === true` 且该路径为角度路径）。
 */
export function sampleTrack(
  track: KeyframeTrack,
  time: number,
  options?: SampleTrackOptions,
): number | Vec3 | null {
  const raw = track?.keyframes;
  if (!raw || raw.length === 0) return null;

  const t = Number.isFinite(time) ? time : 0;
  if (raw.length === 1) return cloneSampleValue(raw[0].value);

  const kfs = sortedKeyframes(raw);
  const lastIndex = kfs.length - 1;
  const first = kfs[0];
  const last = kfs[lastIndex];

  if (t <= first.time) return cloneSampleValue(first.value);
  if (t >= last.time) return cloneSampleValue(last.value);

  // 二分定位区间 [lo, hi]，满足 kfs[lo].time <= t < kfs[hi].time
  let lo = 0;
  let hi = lastIndex;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (kfs[mid].time <= t) lo = mid;
    else hi = mid;
  }

  const a = kfs[lo];
  const b = kfs[hi];
  const span = b.time - a.time;
  if (!(span > 1e-9)) return cloneSampleValue(b.value);

  const localT = (t - a.time) / span;
  const eased = getEasing(a.easing)(localT);

  const av = a.value;
  const bv = b.value;
  const useShortest = options?.shortestAngle === true && isAngularPath(track.path);

  if (typeof av === 'number' && typeof bv === 'number') {
    if (!Number.isFinite(av)) return bv;
    if (!Number.isFinite(bv)) return av;
    return useShortest ? lerpAngleDeg(av, bv, eased) : lerp(av, bv, eased);
  }

  if (isVec3(av) && isVec3(bv)) {
    return useShortest ? lerpEulerDeg(av, bv, eased) : lerpVec3(av, bv, eased);
  }

  // 脏数据兜底：同一轨道里混了 number 与 Vec3，按就近原则返回，绝不产生 NaN
  return cloneSampleValue(eased < 0.5 ? av : bv);
}

/**
 * 计算整个场景在 `time` 秒的状态补丁。
 *
 * 求值顺序（优先级从低到高）：
 * 1. `timeline.simple` 两点动画：仅当 `enabled && startCamera && endCamera` 同时成立时生效，
 *    按 `clamp01(time / duration)` 经 `simple.easing` 插值相机 position/target/focalLength
 *    以及 `startPoses` 与 `endPoses` 中**同时存在且未被删除**的对象 transform；
 * 2. `timeline.tracks` 关键帧轨道：逐条叠加，**同属性覆盖** simple 的结果
 *    （例如某对象有 position 轨道时，其 rotation / scale 仍由 simple 驱动）。
 *
 * 纯函数：不修改 `state`，返回值与 `state` 无共享引用。
 */
export function evaluateAt(state: SceneStoreState, time: number): EvaluatedPose {
  const t = Number.isFinite(time) ? time : 0;

  const camera: Partial<CameraState> = {};
  const objectTransforms: Record<string, Transform> = {};
  const textPatches: Record<string, Partial<TextLayer>> = {};
  let envRotation: number | undefined;
  let backdropOpacity: number | undefined;

  const objects = state?.objects ?? [];
  const textLayers = state?.textLayers ?? [];
  const timeline = state?.timeline;

  // 惰性索引：仅当确实需要按 id 查表时才分配 Map
  let objectMap: Map<string, SceneObject> | null = null;
  const getObject = (id: string): SceneObject | undefined => {
    if (!objectMap) {
      objectMap = new Map<string, SceneObject>();
      for (let i = 0; i < objects.length; i++) objectMap.set(objects[i].id, objects[i]);
    }
    return objectMap.get(id);
  };

  let textMap: Map<string, TextLayer> | null = null;
  const getText = (id: string): TextLayer | undefined => {
    if (!textMap) {
      textMap = new Map<string, TextLayer>();
      for (let i = 0; i < textLayers.length; i++) textMap.set(textLayers[i].id, textLayers[i]);
    }
    return textMap.get(id);
  };

  // ── 1. simple 两点动画（低优先级） ──
  const simple = timeline?.simple;
  if (simple && simple.enabled && simple.startCamera && simple.endCamera) {
    const duration = timeline.duration;
    const progress = duration > 0 ? clamp01(t / duration) : t >= 0 ? 1 : 0;
    const k = getEasing(simple.easing)(progress);

    const sc = simple.startCamera;
    const ec = simple.endCamera;
    if (isVec3(sc.position) && isVec3(ec.position)) {
      camera.position = lerpVec3(sc.position, ec.position, k);
    }
    if (isVec3(sc.target) && isVec3(ec.target)) {
      camera.target = lerpVec3(sc.target, ec.target, k);
    }
    if (Number.isFinite(sc.focalLength) && Number.isFinite(ec.focalLength)) {
      camera.focalLength = Math.max(MIN_FOCAL_LENGTH, lerp(sc.focalLength, ec.focalLength, k));
    }

    const startPoses = simple.startPoses;
    const endPoses = simple.endPoses;
    if (startPoses && endPoses) {
      for (const id in startPoses) {
        if (!Object.prototype.hasOwnProperty.call(startPoses, id)) continue;
        if (!Object.prototype.hasOwnProperty.call(endPoses, id)) continue;
        const from = startPoses[id];
        const to = endPoses[id];
        if (!from || !to) continue;
        // 已被删除的对象优雅跳过
        if (!getObject(id)) continue;
        // 两点动画没有多关键帧可表达整圈旋转，故 rotation 走最短路径避免 350°→10° 倒转 340°
        objectTransforms[id] = lerpTransform(from, to, k, { shortestRotation: true });
      }
    }
  }

  // ── 2. 关键帧轨道（高优先级，按属性覆盖 simple） ──
  const tracks = timeline?.tracks;
  if (tracks && tracks.length > 0) {
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (!track || !track.keyframes || track.keyframes.length === 0) continue;

      const parsed = parseAnimatablePath(track.path);
      if (!parsed) continue;

      const value = sampleTrack(track, t);
      if (value === null) continue;

      switch (parsed.kind) {
        case 'camera': {
          if (parsed.field === 'focalLength') {
            if (typeof value === 'number' && Number.isFinite(value)) {
              camera.focalLength = Math.max(MIN_FOCAL_LENGTH, value);
            }
          } else if (isVec3(value)) {
            camera[parsed.field] = value;
          }
          break;
        }

        case 'object': {
          if (!isVec3(value)) break;
          const obj = getObject(parsed.objectId);
          if (!obj) break; // 对象已删除：优雅跳过
          let tr = objectTransforms[parsed.objectId];
          if (!tr) {
            // 以对象当前 transform 为基底拷贝一份，保证未动画分量跟随 store 且不共享引用
            const base = obj.transform;
            tr = {
              position: cloneVec3(base.position),
              rotation: cloneVec3(base.rotation),
              scale: cloneVec3(base.scale),
            };
            objectTransforms[parsed.objectId] = tr;
          }
          tr[parsed.field] = value;
          break;
        }

        case 'text': {
          if (typeof value !== 'number' || !Number.isFinite(value)) break;
          if (!getText(parsed.textId)) break; // 文字层已删除：优雅跳过
          let patch = textPatches[parsed.textId];
          if (!patch) {
            patch = {};
            textPatches[parsed.textId] = patch;
          }
          patch[parsed.field] = parsed.field === 'opacity' ? clamp01(value) : value;
          break;
        }

        case 'env': {
          if (typeof value === 'number' && Number.isFinite(value)) {
            envRotation = value;
          }
          break;
        }

        case 'backdrop': {
          if (typeof value === 'number' && Number.isFinite(value)) {
            backdropOpacity = clamp01(value);
          }
          break;
        }
      }
    }
  }

  const pose: EvaluatedPose = { camera, objectTransforms, textPatches };
  if (envRotation !== undefined) pose.envRotation = envRotation;
  if (backdropOpacity !== undefined) pose.backdropOpacity = backdropOpacity;
  return pose;
}
