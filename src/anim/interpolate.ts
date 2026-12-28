/**
 * 插值与角度数学工具（纯函数、零依赖、无副作用）
 *
 * 约定：
 * - 所有返回 Vec3 / Transform 的函数都返回**新对象**，绝不与入参共享引用
 *   （Zustand + Immer 在开发模式下会深冻结 state，共享引用既危险又会抛错）。
 * - 角度单位一律为「度」（见 `src/types/scene.ts` 顶部约定）。
 */

import type { Transform, Vec3 } from '@/types/scene';

/** 把 v 限制在 [min, max] 内；非有限数回退为 min */
export function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

/** 把 t 限制在 [0, 1] 内；非有限数回退为 0 */
export function clamp01(t: number): number {
  if (!Number.isFinite(t)) return 0;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

/** 有限数守卫：非有限数回退为 fallback */
export function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

/** 标量线性插值（t 不做夹紧，允许缓动过冲） */
export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/** 运行时收窄：判断 unknown 是否为合法 Vec3 */
export function isVec3(v: unknown): v is Vec3 {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number' &&
    typeof v[2] === 'number'
  );
}

/** 拷贝 Vec3（返回新元组） */
export function cloneVec3(v: Vec3): Vec3 {
  return [v[0], v[1], v[2]];
}

/** 拷贝 Transform（深一层，三个 Vec3 均为新数组） */
export function cloneTransform(t: Transform): Transform {
  return {
    position: cloneVec3(t.position),
    rotation: cloneVec3(t.rotation),
    scale: cloneVec3(t.scale),
  };
}

/** Vec3 逐分量线性插值，返回新元组 */
export function lerpVec3(from: Vec3, to: Vec3, t: number): Vec3 {
  return [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
    from[2] + (to[2] - from[2]) * t,
  ];
}

/** Vec3 逐分量相加，返回新元组 */
export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/** Vec3 逐分量相减（a - b），返回新元组 */
export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/** Vec3 标量缩放，返回新元组 */
export function scaleVec3(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

/** Vec3 欧氏长度 */
export function lengthVec3(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

/** Vec3 归一化；零向量回退为 fallback（默认 [0, 0, 1]） */
export function normalizeVec3(v: Vec3, fallback: Vec3 = [0, 0, 1]): Vec3 {
  const len = lengthVec3(v);
  if (!Number.isFinite(len) || len < 1e-9) return cloneVec3(fallback);
  return [v[0] / len, v[1] / len, v[2] / len];
}

/** Vec3 叉积 a × b，返回新元组 */
export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

/**
 * 把任意角度归一化到 [0, 360) 区间。
 * 例：-160 → 200，370 → 10。
 */
export function normalizeAngleDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

/**
 * 把任意角度折返到 (-180, 180] 区间。
 * 例：350 → -10，180 → 180，-180 → 180。
 */
export function wrapAngleDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let d = ((deg % 360) + 540) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

/**
 * 从 fromDeg 到 toDeg 的**最短有向角差**（度），结果落在 [-180, 180]。
 * 平手（恰好 180°）时保留原始转向符号，避免无意义的反向翻转。
 *
 * 例：shortestAngleDelta(350, 10) === 20（而非 -340）
 *     shortestAngleDelta(10, 350) === -20
 */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  const raw = toDeg - fromDeg;
  if (!Number.isFinite(raw)) return 0;
  let d = ((raw % 360) + 540) % 360 - 180;
  if (d === -180 && raw > 0) d = 180;
  return d;
}

/**
 * 角度最短路径插值（度）。
 * 返回值保持在 fromDeg 所在的连续数轴上（不做 [0,360) 折返），
 * 因此 t=0 精确等于 fromDeg，t=1 与 toDeg 同余（差 360 的整数倍），且负角度语义不丢失。
 *
 * 例：lerpAngleDeg(350, 10, 0.5) === 370（≡ 10°），而不是 180。
 */
export function lerpAngleDeg(fromDeg: number, toDeg: number, t: number): number {
  return fromDeg + shortestAngleDelta(fromDeg, toDeg) * t;
}

/** 欧拉角（度，Vec3）逐轴最短路径插值，返回新元组 */
export function lerpEulerDeg(from: Vec3, to: Vec3, t: number): Vec3 {
  return [
    lerpAngleDeg(from[0], to[0], t),
    lerpAngleDeg(from[1], to[1], t),
    lerpAngleDeg(from[2], to[2], t),
  ];
}

/**
 * Transform 插值，返回全新 Transform。
 * `shortestRotation` 默认 true：对 rotation 使用逐轴最短路径，
 * 避免两点动画里 350° → 10° 绕远路倒转 340°。
 */
export function lerpTransform(
  from: Transform,
  to: Transform,
  t: number,
  options?: { shortestRotation?: boolean },
): Transform {
  const shortest = options?.shortestRotation ?? true;
  return {
    position: lerpVec3(from.position, to.position, t),
    rotation: shortest ? lerpEulerDeg(from.rotation, to.rotation, t) : lerpVec3(from.rotation, to.rotation, t),
    scale: lerpVec3(from.scale, to.scale, t),
  };
}

/** 度 → 弧度 */
export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** 弧度 → 度 */
export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}
