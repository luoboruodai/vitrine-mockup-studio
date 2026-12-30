/**
 * pack-coffee-pouch — 八边封方底咖啡袋（500g 规格）纯几何与曲面方程
 *
 * 与既有 pack-pouch-bag（枕形自立袋 + W 型底折 + 深风琴侧褶）区分：
 * 本款为扁平方底盒袋：方正圆角截面、平底站立、四道竖向折角、顶部收成平直热封边，
 * 外加独立热封压纹上封鳍、铁线封条 / 自封骨条、单向排气阀与可切换底纸的弧面贴图标签。
 */

import * as THREE from 'three';
import {
  LatheProfile,
  lerp,
  offsetAlongNormals,
  parametricSurfaceGeometry,
  smooth01,
} from './geometry';

export const POUCH_H = 21.4; // 袋身本体顶面高度（伸入上封鳍内部）
export const POUCH_BASE_HW = 6.8; // 主体半宽（主体宽 13.6cm，饱满中段最宽 13.84cm）
export const POUCH_PATCH_W = 10.5;
export const POUCH_PATCH_H = 15.0;
export const POUCH_PATCH_Y0 = 2.0; // 贴图下缘 y（上缘 17.0）
export const POUCH_VALVE_Y = 18.85; // 排气阀中心高度（位于贴图底纸上缘与封鳍下缘之间）
export const POUCH_CARD_W = 11.6; // 不干胶底纸宽（比贴图四周各宽出 0.55cm 纸边）
export const POUCH_CARD_H = 16.1; // 不干胶底纸高（y ∈ [1.45, 17.55]，与贴图同中心 y=9.5）
export const POUCH_PATCH_CENTER_Y = POUCH_PATCH_Y0 + POUCH_PATCH_H * 0.5; // 9.5
export const POUCH_FIN_BOTTOM_Y = 20.4;
export const POUCH_FIN_H = 1.6;
export const POUCH_FIN_CENTER_Y = POUCH_FIN_BOTTOM_Y + POUCH_FIN_H * 0.5; // 21.2
export const POUCH_FIN_HALF_W = 6.42; // 大于袋顶半宽 6.36
export const POUCH_FIN_HALF_T = 0.3; // 封鳍半厚 0.30cm（大于袋顶半厚 0.12）

const P_EXP = 0.36; // 超椭圆指数（p-norm ≈ 5.5 的圆角方截面）

export function pouchHalfWidth(v: number): number {
  const t = Math.min(1, Math.max(0, v));
  if (t < 0.08) return lerp(6.56, POUCH_BASE_HW, smooth01(0, 0.08, t));
  if (t < 0.74) return POUCH_BASE_HW + 0.12 * Math.sin((Math.PI * (t - 0.08)) / 0.66);
  if (t < 0.92) return lerp(POUCH_BASE_HW, 6.36, smooth01(0.74, 0.92, t));
  return 6.36;
}

export function pouchHalfDepth(v: number, fullness: number): number {
  const f = Math.min(1, Math.max(0, fullness));
  const t = Math.min(1, Math.max(0, v));
  const bellyD = 2.05 + 1.9 * f;
  const baseD = 1.4 + 1.15 * f;
  if (t < 0.12) return lerp(baseD * 0.92, bellyD, smooth01(0, 0.12, t));
  if (t < 0.74) return bellyD * (1 + 0.035 * Math.sin((Math.PI * (t - 0.12)) / 0.62));
  if (t < 0.92) return lerp(bellyD, 0.12, smooth01(0.74, 0.92, t));
  return 0.12;
}

/** 袋身闭环参数化曲面：u ∈ [0,1] 环绕（u=0.5 为正前方 +Z，接缝在背面 -Z），v ∈ [0,1] 高度 */
export function pouchSurfacePoint(
  theta: number,
  v: number,
  fullness: number,
  target: THREE.Vector3,
): THREE.Vector3 {
  const sx = Math.sin(theta);
  const cz = Math.cos(theta);
  const hw = pouchHalfWidth(v);
  const hd = pouchHalfDepth(v, fullness);
  const x = Math.sign(sx) * hw * Math.pow(Math.abs(sx), P_EXP);
  const z = Math.sign(cz) * hd * Math.pow(Math.abs(cz), P_EXP);
  return target.set(x, v * POUCH_H, z);
}

/** 袋身正/背表面在物理 (x, y) 处的精确 z 值（超椭圆解析逆解，保证贴图与袋身同源） */
export function pouchFaceZ(x: number, y: number, side: 'front' | 'back', fullness: number): number {
  const v = Math.min(1, Math.max(0, y / POUCH_H));
  const hw = pouchHalfWidth(v);
  const hd = pouchHalfDepth(v, fullness);
  const ratio = Math.min(1, Math.max(0, Math.abs(x) / hw));
  const sinMag = Math.pow(ratio, 1 / P_EXP);
  const cosMag = Math.sqrt(Math.max(0, 1 - sinMag * sinMag));
  const zMag = hd * Math.pow(cosMag, P_EXP);
  return side === 'front' ? zMag : -zMag;
}

export function pouchBodyGeometry(fullness: number): THREE.BufferGeometry {
  return parametricSurfaceGeometry(
    (u, v, target) => {
      pouchSurfacePoint((u - 0.5) * Math.PI * 2, v, fullness, target);
    },
    128,
    80,
    true,
  );
}

/** 袋底封口圆角方盘（y = 0 平面，外法线朝 -Y） */
export function pouchBottomGeometry(fullness: number): THREE.BufferGeometry {
  const ring = new THREE.Vector3();
  return parametricSurfaceGeometry(
    (u, v, target) => {
      pouchSurfacePoint((u - 0.5) * Math.PI * 2, 0, fullness, ring);
      target.set(ring.x * v, 0, ring.z * v);
    },
    96,
    6,
    false,
  );
}

/**
 * 贴合正/背面曲面的贴图网格：物理弦宽/高精确等于 width × height，UV 精确 [0,1]²，
 * 沿顶点法线外推 offset（cm），并在材质层叠加 polygonOffset，彻底杜绝共面闪烁。
 */
export function pouchPatchGeometry(
  side: 'front' | 'back',
  width: number,
  height: number,
  yBottom: number,
  fullness: number,
  offset: number,
): THREE.BufferGeometry {
  const base = parametricSurfaceGeometry(
    (u, v, target) => {
      const x = side === 'front' ? (u - 0.5) * width : (0.5 - u) * width;
      const y = yBottom + v * height;
      const z = pouchFaceZ(x, y, side, fullness);
      target.set(x, y, z);
    },
    56,
    64,
    false,
  );
  return offsetAlongNormals(base, offset);
}

/** 正前方排气阀表面切平面参考点与外法线 */
export function pouchValveFrame(fullness: number): { point: THREE.Vector3; normal: THREE.Vector3 } {
  const y = POUCH_VALVE_Y;
  const eps = 0.02;
  const z0 = pouchFaceZ(0, y, 'front', fullness);
  const dzdx = (pouchFaceZ(eps, y, 'front', fullness) - pouchFaceZ(-eps, y, 'front', fullness)) / (2 * eps);
  const dzdy = (pouchFaceZ(0, y + eps, 'front', fullness) - pouchFaceZ(0, y - eps, 'front', fullness)) / (2 * eps);
  void z0;
  const normal = new THREE.Vector3(-dzdx, -dzdy, 1).normalize();
  return { point: new THREE.Vector3(0, y, pouchFaceZ(0, y, 'front', fullness)), normal };
}

/** 单向排气阀剖面（沿 +Y 向上生成后旋转到 +Z 轴，底部嵌入袋身 0.06cm） */
export function pouchValveGeometry(): THREE.LatheGeometry {
  const pts = new LatheProfile()
    .moveTo(0, -0.06)
    .lineTo(1.02, -0.06)
    .lineTo(1.06, -0.03)
    .lineTo(1.06, 0.045)
    .quadTo(1.06, 0.065, 0.98, 0.065, 4)
    .lineTo(0.72, 0.065)
    .lineTo(0.68, 0.15)
    .quadTo(0.68, 0.17, 0.58, 0.17, 4)
    .lineTo(0.42, 0.17)
    .lineTo(0.38, 0.235)
    .quadTo(0.34, 0.26, 0, 0.26, 5)
    .points();
  const geo = new THREE.LatheGeometry(pts, 64);
  geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
