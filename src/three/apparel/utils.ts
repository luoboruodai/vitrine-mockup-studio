/**
 * S06 服饰与场景装置 — 公共工具
 *
 * 单位：厘米（cm），角度对外用度，内部转弧度。
 * 所有自建几何体 / 材质 / 贴图均通过 useDisposable 缓存并在卸载时释放；
 * 来自 slots 的外部贴图由 media 席位管理，这里绝不 dispose。
 */

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { MediaPlacement, ParamBag } from '@/types/scene';

// ───────────────────────── 参数读取 ─────────────────────────

export function numParam(params: ParamBag, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function strParam(params: ParamBag, key: string, fallback: string): string {
  const v = params[key];
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

export function boolParam(params: ParamBag, key: string, fallback: boolean): boolean {
  const v = params[key];
  return typeof v === 'boolean' ? v : fallback;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export const DEG = THREE.MathUtils.degToRad;

// ───────────────────────── 资源生命周期 ─────────────────────────

interface Disposable {
  dispose: () => void;
}

/** 缓存一个可释放资源（几何体 / 材质 / 自建贴图），依赖变化或卸载时自动 dispose */
export function useDisposable<T extends Disposable>(factory: () => T, deps: readonly unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const resource = useMemo(factory, deps);
  useEffect(() => {
    return () => {
      resource.dispose();
    };
  }, [resource]);
  return resource;
}

/** 批量释放一组自建资源 */
export function useDisposableGroup<T extends Disposable>(factory: () => T[], deps: readonly unknown[]): T[] {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(factory, deps);
  useEffect(() => {
    return () => {
      for (const item of list) item.dispose();
    };
  }, [list]);
  return list;
}

/** 从 slots 中安全取出外部纹理（不拥有其生命周期） */
export function slotTexture(slots: Record<string, { texture: unknown | null }>, id: string): THREE.Texture | null {
  const raw = slots[id]?.texture;
  return raw instanceof THREE.Texture ? raw : null;
}

// ───────────────────────── 槽位摆放参数（材质侧） ─────────────────────────

// MediaPlacement 的 fit / offsetX / offsetY / zoom / rotation 已由上游
// useSlotTexture → applyPlacementToTexture 写入纹理 UV 矩阵，模型侧不得重复叠加；
// opacity 按契约作用于材质（纹理可能被多槽位共享，不能改写纹理像素）。

/** 读取槽位 placement.opacity：有限数值收窄到 0..1，缺省或非法值回退 1 */
export function slotPlacementOpacity(
  slots: Record<string, { placement?: Pick<MediaPlacement, 'opacity'> | undefined }>,
  id: string,
): number {
  const raw = slots[id]?.placement?.opacity;
  return typeof raw === 'number' && Number.isFinite(raw) ? clamp(raw, 0, 1) : 1;
}

/**
 * 将不透明度应用到印花 / 贴片材质：
 * - opacity < 1 时显式开启 transparent，并关闭 depthWrite，避免与衣身或其它透明贴片穿插时互相遮挡；
 * - opacity = 1 时保留材质原有的 transparent 设置（印花贴片的 PNG alpha 通道仍需混合）。
 */
export function applyPlacementOpacity(material: THREE.Material, opacity: number): void {
  const alpha = Number.isFinite(opacity) ? clamp(opacity, 0, 1) : 1;
  material.opacity = alpha;
  if (alpha < 1) {
    material.transparent = true;
    material.depthWrite = false;
  }
  material.needsUpdate = true;
}

// ───────────────────────── 确定性噪声 ─────────────────────────

function hash2(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function hash3(ix: number, iy: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** 2D 平滑值噪声，返回 0..1 */
export function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

/** 3D 平滑值噪声，返回 0..1 */
export function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const c000 = hash3(ix, iy, iz);
  const c100 = hash3(ix + 1, iy, iz);
  const c010 = hash3(ix, iy + 1, iz);
  const c110 = hash3(ix + 1, iy + 1, iz);
  const c001 = hash3(ix, iy, iz + 1);
  const c101 = hash3(ix + 1, iy, iz + 1);
  const c011 = hash3(ix, iy + 1, iz + 1);
  const c111 = hash3(ix + 1, iy + 1, iz + 1);
  const x00 = lerp(c000, c100, ux);
  const x10 = lerp(c010, c110, ux);
  const x01 = lerp(c001, c101, ux);
  const x11 = lerp(c011, c111, ux);
  return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz);
}

/** 2D 分形噪声，返回 -1..1 */
export function fbm2(x: number, y: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += (noise2(x * freq + i * 17.3, y * freq - i * 9.1) * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return norm > 0 ? sum / norm : 0;
}

// ───────────────────────── 参数化曲面构建 ─────────────────────────

export interface GridSurfaceOptions {
  /** u 方向分段数 */
  slices: number;
  /** v 方向分段数 */
  stacks: number;
  /** u 方向是否首尾闭合（管状曲面） */
  closedU?: boolean;
  /** 反转三角形绕序（用于背面/内壁） */
  flipWinding?: boolean;
}

/**
 * 由 (u, v) -> 顶点 回调生成光滑 BufferGeometry 并计算顶点法线。
 * u, v ∈ [0, 1]；默认 uv 与参数一致（v=1 对应上方）。
 */
export function buildParametricSurface(
  fn: (u: number, v: number, out: THREE.Vector3) => void,
  opts: GridSurfaceOptions,
): THREE.BufferGeometry {
  const { slices, stacks, closedU = false, flipWinding = false } = opts;
  const cols = slices + 1;
  const rows = stacks + 1;
  const count = cols * rows;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const p = new THREE.Vector3();

  for (let j = 0; j < rows; j++) {
    const v = j / stacks;
    for (let i = 0; i < cols; i++) {
      const u = i / slices;
      fn(u, v, p);
      const idx = j * cols + i;
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  const indices: number[] = [];
  for (let j = 0; j < stacks; j++) {
    for (let i = 0; i < slices; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (flipWinding) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // 闭合管状曲面：把首尾接缝处法线取平均，消除硬接缝高光
  if (closedU) {
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const n = new THREE.Vector3();
    for (let j = 0; j < rows; j++) {
      const i0 = j * cols;
      const i1 = j * cols + slices;
      n.set(
        nrm.getX(i0) + nrm.getX(i1),
        nrm.getY(i0) + nrm.getY(i1),
        nrm.getZ(i0) + nrm.getZ(i1),
      );
      if (n.lengthSq() > 1e-10) {
        n.normalize();
        nrm.setXYZ(i0, n.x, n.y, n.z);
        nrm.setXYZ(i1, n.x, n.y, n.z);
      }
    }
    nrm.needsUpdate = true;
  }
  return geo;
}

/** 统计几何体三角面数（自查用） */
export function triangleCount(geo: THREE.BufferGeometry): number {
  const index = geo.getIndex();
  if (index) return index.count / 3;
  const pos = geo.getAttribute('position');
  return pos ? pos.count / 3 : 0;
}

/** 沿 X 轴镜像几何体，并同步翻转三角形绕序与重算法线（兼容索引 / 非索引几何体） */
export function mirrorGeometryX(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.scale(-1, 1, 1);
  const index = geo.getIndex();
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      index.setX(i, index.getX(i + 2));
      index.setX(i + 2, a);
    }
    index.needsUpdate = true;
  } else {
    // 非索引几何体（如 ExtrudeGeometry）：逐三角形交换第 1、3 个顶点
    for (const name of ['position', 'uv'] as const) {
      const attr = geo.getAttribute(name) as THREE.BufferAttribute | undefined;
      if (!attr) continue;
      const size = attr.itemSize;
      for (let i = 0; i < attr.count; i += 3) {
        for (let k = 0; k < size; k++) {
          const tmp = attr.getComponent(i, k);
          attr.setComponent(i, k, attr.getComponent(i + 2, k));
          attr.setComponent(i + 2, k, tmp);
        }
      }
      attr.needsUpdate = true;
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** 把 ShapeGeometry 的 UV 归一化到 0..1（用于吊牌等平面印刷面） */
export function normalizePlanarUVs(geo: THREE.BufferGeometry, minX: number, maxX: number, minY: number, maxY: number): void {
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (!pos || !uv) return;
  const w = maxX - minX || 1;
  const h = maxY - minY || 1;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - minX) / w, (pos.getY(i) - minY) / h);
  }
  uv.needsUpdate = true;
}

/**
 * 物理尺度盒式 UV 投影：按顶点法线主轴选择投影平面，UV = 局部坐标 / cmPerUnit。
 * 使 1 个 UV 单位对应固定的物理尺寸（如 10cm），避免 Extrude 原始厘米坐标与 Cylinder 0..1 UV
 * 共用材质时气孔/织纹尺度相差百倍。仅修改 UV，不改变顶点位置与法线（不影响取景）。
 */
export function applyBoxUVs(geo: THREE.BufferGeometry, cmPerUnit: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  if (!pos) return geo;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const nrm = geo.getAttribute('normal');
  let uv = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!uv || uv.count !== pos.count) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geo.setAttribute('uv', uv);
  }
  const inv = 1 / (cmPerUnit || 1);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = nrm ? Math.abs(nrm.getX(i)) : 0;
    const ny = nrm ? Math.abs(nrm.getY(i)) : 1;
    const nz = nrm ? Math.abs(nrm.getZ(i)) : 0;
    if (nx >= ny && nx >= nz) {
      uv.setXY(i, pz * inv, py * inv);
    } else if (ny >= nx && ny >= nz) {
      uv.setXY(i, px * inv, pz * inv);
    } else {
      uv.setXY(i, px * inv, py * inv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/** 圆角矩形 Shape（中心在原点） */
export function roundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const r = Math.min(radius, width / 2, height / 2);
  const hw = width / 2;
  const hh = height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

/** 圆拱外轮廓（底部在 y=0，顶部半圆） */
export function archOutlinePath(width: number, height: number, path: THREE.Path | THREE.Shape = new THREE.Shape()): THREE.Path | THREE.Shape {
  const r = width / 2;
  const straight = Math.max(0, height - r);
  path.moveTo(-r, 0);
  path.lineTo(-r, straight);
  path.absarc(0, straight, r, Math.PI, 0, true);
  path.lineTo(r, 0);
  path.lineTo(-r, 0);
  return path;
}

/** 混合两个十六进制颜色 */
export function mixHex(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  ca.lerp(cb, clamp(t, 0, 1));
  return `#${ca.getHexString()}`;
}

/** 调整颜色明度（amount > 0 提亮，< 0 压暗） */
export function shadeHex(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, clamp(hsl.l + amount, 0, 1));
  return `#${c.getHexString()}`;
}
