/**
 * 包装样机共享：旋转体剖面构造与参数化曲面工具
 *
 * 约定（与 THREE.LatheGeometry 法线方向一致）：
 *   剖面点按 **(r, y) 平面逆时针** 排列 —— 从瓶底中心出发，沿底面向外、
 *   沿外壁向上、越过瓶口向内、沿内壁向下回到内底中心。
 *   这样 LatheGeometry 计算出的法线处处朝外，厚壁玻璃与内腔折射才正确。
 *
 * 圆柱/旋转体角度约定：
 *   x = r * sin(theta), z = r * cos(theta)
 *   theta = 0 → 正面(+Z)；theta = ±π → 背面(-Z)。
 *   因此环绕标签统一使用 phiStart = -wrap / 2：
 *     - 360° 全包时接缝精确落在背面(theta = ±π)
 *     - 不足 360° 时标签居中于正面，u 从左(-X)到右(+X)递增，画面不镜像。
 */

import * as THREE from 'three';
import { clamp } from './params';

const EPS = 1e-5;

/** 链式剖面构造器：直线、二次贝塞尔、圆弧、向心 Catmull-Rom 样条 */
export class Profile {
  private pts: THREE.Vector2[] = [];

  moveTo(r: number, y: number): this {
    this.pts.push(new THREE.Vector2(Math.max(0, r), y));
    return this;
  }

  lineTo(r: number, y: number): this {
    return this.moveTo(r, y);
  }

  /** 二次贝塞尔过渡（从当前点出发），用于瓶肩、杯口圆润过渡 */
  quadTo(cr: number, cy: number, r: number, y: number, steps = 12): this {
    const p0 = this.last();
    const c = new THREE.Vector2(cr, cy);
    const p1 = new THREE.Vector2(Math.max(0, r), y);
    const curve = new THREE.QuadraticBezierCurve(p0, c, p1);
    const sampled = curve.getPoints(steps);
    for (let i = 1; i < sampled.length; i++) this.pts.push(sampled[i]);
    return this;
  }

  /** 三次贝塞尔过渡，可分别控制出/入切线 */
  cubicTo(
    c1r: number,
    c1y: number,
    c2r: number,
    c2y: number,
    r: number,
    y: number,
    steps = 16,
  ): this {
    const p0 = this.last();
    const curve = new THREE.CubicBezierCurve(
      p0,
      new THREE.Vector2(c1r, c1y),
      new THREE.Vector2(c2r, c2y),
      new THREE.Vector2(Math.max(0, r), y),
    );
    const sampled = curve.getPoints(steps);
    for (let i = 1; i < sampled.length; i++) this.pts.push(sampled[i]);
    return this;
  }

  /** 圆弧（圆心 cr,cy；角度单位：度，逆时针为正） */
  arc(cr: number, cy: number, radius: number, startDeg: number, endDeg: number, steps = 12): this {
    const a0 = THREE.MathUtils.degToRad(startDeg);
    const a1 = THREE.MathUtils.degToRad(endDeg);
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const r = Math.max(0, cr + Math.cos(a) * radius);
      const y = cy + Math.sin(a) * radius;
      if (i === 0 && this.pts.length > 0 && this.last().distanceTo(new THREE.Vector2(r, y)) < EPS) {
        continue;
      }
      this.pts.push(new THREE.Vector2(r, y));
    }
    return this;
  }

  /**
   * 样条过渡：经过 controls 中的每个点（当前点自动作为起点）。
   * THREE.SplineCurve 使用向心 Catmull-Rom，不会自交，适合瓶肩与罐底。
   */
  splineTo(controls: [number, number][], samples = 24): this {
    const ctrl = [this.last(), ...controls.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y))];
    const curve = new THREE.SplineCurve(ctrl);
    const sampled = curve.getPoints(samples);
    for (let i = 1; i < sampled.length; i++) {
      this.pts.push(new THREE.Vector2(Math.max(0, sampled[i].x), sampled[i].y));
    }
    return this;
  }

  private last(): THREE.Vector2 {
    if (this.pts.length === 0) throw new Error('Profile: call moveTo() first');
    return this.pts[this.pts.length - 1];
  }

  /** 输出去重后的剖面点 */
  points(): THREE.Vector2[] {
    return dedupeProfile(this.pts);
  }
}

export function dedupeProfile(points: THREE.Vector2[]): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  for (const p of points) {
    const q = new THREE.Vector2(Math.max(0, p.x), p.y);
    if (out.length === 0 || out[out.length - 1].distanceTo(q) > EPS) out.push(q);
  }
  return out;
}

/** 由剖面点创建旋转体（默认 64 段，足以保证高光边缘顺滑且三角面远低于 40k） */
export function latheGeometry(
  points: THREE.Vector2[],
  segments = 64,
  phiStart = 0,
  phiLength = Math.PI * 2,
): THREE.LatheGeometry {
  return new THREE.LatheGeometry(dedupeProfile(points), segments, phiStart, phiLength);
}

/** 在单调递增的剖面折线上按 y 线性插值半径 */
function radiusAtY(profile: THREE.Vector2[], y: number): number {
  if (profile.length === 0) return 0;
  if (y <= profile[0].y) return profile[0].x;
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i];
    const b = profile[i + 1];
    if (y >= a.y && y <= b.y) {
      const t = b.y - a.y < EPS ? 0 : (y - a.y) / (b.y - a.y);
      return a.x + (b.x - a.x) * t;
    }
  }
  return profile[profile.length - 1].x;
}

/**
 * 从任意瓶身剖面截取 [yMin, yMax] 一段，生成贴合曲面的环绕标签网格。
 * UV 的 v 按弧长归一化，保证标签在瓶肩等斜面上也不会被纵向拉伸。
 */
export function latheBandGeometry(
  profile: THREE.Vector2[],
  yMin: number,
  yMax: number,
  wrapRad: number,
  radialOffset = 0.016,
  radialSegments = 96,
  heightSegments = 28,
): THREE.LatheGeometry {
  const clean = dedupeProfile(profile);
  const band: THREE.Vector2[] = [];
  for (let i = 0; i <= heightSegments; i++) {
    const y = yMin + ((yMax - yMin) * i) / heightSegments;
    band.push(new THREE.Vector2(Math.max(0, radiusAtY(clean, y) + radialOffset), y));
  }
  const wrap = clamp(wrapRad, 0.01, Math.PI * 2);
  const geo = new THREE.LatheGeometry(band, radialSegments, -wrap / 2, wrap);

  // 用弧长重写 v 坐标，消除曲面斜率带来的贴图拉伸
  const arc: number[] = [0];
  for (let i = 1; i < band.length; i++) {
    arc.push(arc[i - 1] + band[i].distanceTo(band[i - 1]));
  }
  const total = arc[arc.length - 1] || 1;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const rowLen = band.length;
  for (let i = 0; i <= radialSegments; i++) {
    for (let j = 0; j < rowLen; j++) {
      const idx = i * rowLen + j;
      uv.setXY(idx, i / radialSegments, arc[j] / total);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * 等半径圆柱环绕标签（开口、无盖）。
 * 接缝位于背面(theta = ±π)，正面居中，贴图从左到右正常阅读。
 */
export function cylinderLabelGeometry(
  radius: number,
  height: number,
  wrapDeg = 360,
  radialSegments = 96,
): THREE.CylinderGeometry {
  const wrap = THREE.MathUtils.degToRad(clamp(wrapDeg, 5, 360));
  return new THREE.CylinderGeometry(radius, radius, height, radialSegments, 1, true, -wrap / 2, wrap);
}

/** 把 ShapeGeometry 的 UV 从世界坐标归一化到 [0,1]²，方便贴图精准对位 */
export function normalizePlanarUVs(
  geo: THREE.BufferGeometry,
  minX: number,
  minY: number,
  width: number,
  height: number,
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) - minX) / (width || 1);
    const v = (pos.getY(i) - minY) / (height || 1);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geo;
}

export type SurfaceFn = (u: number, v: number, target: THREE.Vector3) => void;

export interface ParametricSurfaceOptions {
  /** u 方向是否首尾闭合（闭合时自动焊接接缝法线，消除背面明暗接缝） */
  closedU?: boolean;
  /** 翻转三角面绕序（当参数化方向导致法线朝内时开启） */
  flipWinding?: boolean;
}

/**
 * 通用参数化曲面网格：用于软管压扁过渡、自立袋鼓胀曲面及其贴合标签。
 * u ∈ [0,1]（环绕方向）、v ∈ [0,1]（高度方向），UV 直接对应 (u, v)。
 */
export function parametricSurfaceGeometry(
  fn: SurfaceFn,
  uSegments: number,
  vSegments: number,
  options: ParametricSurfaceOptions = {},
): THREE.BufferGeometry {
  const { closedU = false, flipWinding = false } = options;
  const cols = uSegments + 1;
  const rows = vSegments + 1;
  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices: number[] = [];
  const p = new THREE.Vector3();

  for (let j = 0; j < rows; j++) {
    const v = j / vSegments;
    for (let i = 0; i < cols; i++) {
      const u = i / uSegments;
      fn(u, v, p);
      const idx = j * cols + i;
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let j = 0; j < vSegments; j++) {
    for (let i = 0; i < uSegments; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // 默认绕序对应 ∂p/∂u × ∂p/∂v 朝外（theta 递增 + v 向上时为外法线）
      if (flipWinding) {
        indices.push(a, d, b, a, c, d);
      } else {
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  if (closedU) {
    // 焊接 u=0 与 u=1 两列法线，避免背面出现明暗接缝
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    for (let j = 0; j < rows; j++) {
      const i0 = j * cols;
      const i1 = j * cols + uSegments;
      const nx = nrm.getX(i0) + nrm.getX(i1);
      const ny = nrm.getY(i0) + nrm.getY(i1);
      const nz = nrm.getZ(i0) + nrm.getZ(i1);
      const len = Math.hypot(nx, ny, nz) || 1;
      nrm.setXYZ(i0, nx / len, ny / len, nz / len);
      nrm.setXYZ(i1, nx / len, ny / len, nz / len);
    }
    nrm.needsUpdate = true;
  }
  return geo;
}

/** 沿顶点法线整体偏移网格（让贴合标签浮在表面上方，彻底避免 z-fighting） */
export function offsetAlongNormals(geo: THREE.BufferGeometry, distance: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + nrm.getX(i) * distance,
      pos.getY(i) + nrm.getY(i) * distance,
      pos.getZ(i) + nrm.getZ(i) * distance,
    );
  }
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
  return geo;
}
