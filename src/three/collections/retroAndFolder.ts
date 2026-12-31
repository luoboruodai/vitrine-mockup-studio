/**
 * 原创高完成度样机：复古 CRT 一体机 & 棉纸双折文件夹
 *
 * ① device-retro-computer（分类 device 数码设备）：一体成型圆角 ABS 机身（前宽后窄 CRT 壳体放样 + 实厚圆角前框）、
 *    底部斜收底座与防滑脚垫、内凹球面 CRT 屏幕（微凸弧面玻璃底板 + 4:3 `screen` 贴图槽空气隙分层）、
 *    软驱插槽（深腔套筒 + 金属防尘片 + 黑色弹出键）与 32 棱滚花音量旋钮（刻度弧 + 可转指示线）、
 *    侧壁百叶散热格栅、电源指示灯与像素铭牌；奶油白 / 暗夜黑 / 蜜桃粉 / 薄荷绿 四色可选。
 *
 * ② print-paper-folder（分类 print 平面印刷）：带 U 型圆折书脊的双折文件夹（书脊内弧张角 π − openAngle，
 *    内外切线与两面板精确相切于同心折弯圆，任意开合角不穿插），封面贴图槽 `cover`（精确 1:√2 ≈ 1:1.414），
 *    内侧风琴插袋（拇指半圆缺口 + 名片横切通孔 + 左右风琴侧折 + 底部折边舌片 + 内锁舌），
 *    外缘双层对折标签舌片（U 型包边桥 + 内外两折片，层间留空气隙），棉纸纤维法线 + ORM + Oren-Nayar 漫反射 + 纸绒 sheen，
 *    `openAngle` 可开合角度参数（0° 合拢 → 135° 摊开）。
 *
 * 约定：单位 cm，局部最低点 y = 0（`defaultTransform.position[1]` 提供 0.05cm 离地间隙），正面朝 +Z；
 * 所有几何构建器均为纯 three 函数（零 DOM / Canvas），组件与纯 Node 复算共享同一构建入口；
 * 组件使用 createElement 而非 JSX，使本 `.ts` 文件可被纯 Node 直接加载复算。
 */

import { createElement, type JSX } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ModelDefinition, ModelRenderProps, ParamBag, ResolvedSlot } from '@/types/scene';
import { createScreenMaterial } from '@/three/materials/screen';
import { roundedFrameGeometry, roundedSlabGeometry } from './geometry';
import { useDisposableRecord, useModelParts } from './hooks';
import type { LocalBounds, ModelPartSpec } from './commercialShapes';

export const RETRO_COMPUTER_ID = 'device-retro-computer';
export const PAPER_FOLDER_ID = 'print-paper-folder';
export const RETRO_FOLDER_MODEL_IDS = [RETRO_COMPUTER_ID, PAPER_FOLDER_ID] as const;

/** CRT 屏幕物理窗口比例（严格 4:3） */
export const RETRO_SCREEN_ASPECT = 4 / 3;
/** 文件夹封面贴图比例（1:1.414，ISO A 系列 1/√2） */
export const PAPER_FOLDER_SLOT_ASPECT = 1 / Math.SQRT2;

const DEG = Math.PI / 180;

// ───────────────────────── 参数与槽位读取（纯函数） ─────────────────────────

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function pNum(params: ParamBag | Record<string, unknown>, key: string, fallback: number, min: number, max: number): number {
  const raw = (params as Record<string, unknown>)[key];
  const n =
    typeof raw === 'number' && Number.isFinite(raw)
      ? raw
      : typeof raw === 'string'
        ? Number.parseFloat(raw)
        : NaN;
  return clamp(Number.isFinite(n) ? n : fallback, min, max);
}

function pStr(params: ParamBag | Record<string, unknown>, key: string, fallback: string): string {
  const raw = (params as Record<string, unknown>)[key];
  return typeof raw === 'string' && raw.length > 0 ? raw : fallback;
}

function pBool(params: ParamBag | Record<string, unknown>, key: string, fallback: boolean): boolean {
  const raw = (params as Record<string, unknown>)[key];
  if (typeof raw === 'boolean') return raw;
  if (raw === 'true' || raw === 1) return true;
  if (raw === 'false' || raw === 0) return false;
  return fallback;
}

function slotTextureOf(slots: Record<string, ResolvedSlot>, id: string): THREE.Texture | null {
  const t = slots[id]?.texture;
  return t && typeof t === 'object' && (t as THREE.Texture).isTexture === true ? (t as THREE.Texture) : null;
}

function slotOpacityOf(slots: Record<string, ResolvedSlot>, id: string): number {
  const o = slots[id]?.placement?.opacity;
  return typeof o === 'number' && Number.isFinite(o) ? clamp(o, 0, 1) : 1;
}

// ───────────────────────── 配色定义 ─────────────────────────

export const RETRO_BODY_HEX: Record<string, string> = {
  cream: '#eae2cd', // 奶油白 Cream
  night: '#25272d', // 暗夜黑 Night
  peach: '#efb6a2', // 蜜桃粉 Peach
  mint: '#aad8c1', // 薄荷绿 Mint
};

const RETRO_BODY_LABEL_TO_KEY: Record<string, string> = {
  奶油白: 'cream',
  暗夜黑: 'night',
  蜜桃粉: 'peach',
  薄荷绿: 'mint',
  Cream: 'cream',
  Night: 'night',
  Peach: 'peach',
  Mint: 'mint',
};

function resolveRetroBodyHex(raw: string): string {
  const key = RETRO_BODY_LABEL_TO_KEY[raw] ?? raw;
  if (RETRO_BODY_HEX[key]) return RETRO_BODY_HEX[key];
  if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(raw)) return raw;
  return RETRO_BODY_HEX.cream;
}

function shadeHex(hex: string, factor: number): string {
  const c = new THREE.Color(hex).multiplyScalar(factor);
  return `#${c.getHexString()}`;
}

export const FOLDER_DEFAULT_PAPER_HEX = '#f1ece0';

interface PaperFinishSpec {
  rough: number;
  diffRough: number;
  sheen: number;
  fiberBoost: number;
  innerShade: number;
}

const FOLDER_FINISH: Record<string, PaperFinishSpec> = {
  matte: { rough: 0.95, diffRough: 0.55, sheen: 0.07, fiberBoost: 1.0, innerShade: 0.45 },
  kraft: { rough: 0.98, diffRough: 0.68, sheen: 0.04, fiberBoost: 1.5, innerShade: 0.36 },
  velvet: { rough: 0.92, diffRough: 0.48, sheen: 0.16, fiberBoost: 0.75, innerShade: 0.42 },
  recycled: { rough: 0.97, diffRough: 0.64, sheen: 0.05, fiberBoost: 1.3, innerShade: 0.4 },
};

// ───────────────────────── 纯数学 DataTexture 微表面（零 DOM，模块级缓存） ─────────────────────────

function hash2(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const wrap = (n: number) => ((n % period) + period) % period;
  const a = hash2(wrap(x0), wrap(y0), seed);
  const b = hash2(wrap(x0 + 1), wrap(y0), seed);
  const c = hash2(wrap(x0), wrap(y0 + 1), seed);
  const d = hash2(wrap(x0 + 1), wrap(y0 + 1), seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

let absBumpTex: THREE.DataTexture | null = null;

/** 注塑 ABS 火花纹细磨砂凹凸贴图（纯 DataTexture，平铺） */
function getAbsBumpTexture(): THREE.DataTexture {
  if (absBumpTex) return absBumpTex;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n1 = periodicNoise(u, v, 64, 11);
      const n2 = periodicNoise(u, v, 128, 23);
      const n3 = periodicNoise(u, v, 32, 37);
      const val = clamp(Math.round((n1 * 0.5 + n2 * 0.35 + n3 * 0.15) * 255), 0, 255);
      const i = (y * size + x) * 4;
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  absBumpTex = tex;
  return tex;
}

interface PaperFieldMaps {
  normal: THREE.DataTexture;
  orm: THREE.DataTexture;
}

let cottonMaps: PaperFieldMaps | null = null;

/** 棉纸纤维法线 + ORM（R=AO, G=粗糙度）纯 DataTexture 生成，纤维带抛物线截面与两端收细 */
function getCottonMaps(): PaperFieldMaps {
  if (cottonMaps) return cottonMaps;
  const size = 512;
  const height = new Float32Array(size * size);
  const fiberW = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const formation =
        periodicNoise(u, v, 6, 101) * 0.5 +
        periodicNoise(u, v, 14, 103) * 0.3 +
        periodicNoise(u, v, 32, 107) * 0.2;
      const micro = periodicNoise(u, v, 160, 109);
      height[y * size + x] = formation * 0.55 + micro * 0.18;
    }
  }

  let seed = 20260421;
  const rng = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const fibers = 4200;
  for (let f = 0; f < fibers; f++) {
    const x0 = rng() * size;
    const y0 = rng() * size;
    const ang = rng() * Math.PI * 2;
    const len = 7 + rng() * 20;
    const curve = (rng() - 0.5) * 9;
    const halfW = 0.55 + rng() * 0.65;
    const amp = 0.22 + rng() * 0.25;
    const steps = Math.ceil(len * 1.6);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const it = 1 - t;
      const lx = t * len;
      const ly = 2 * it * t * curve;
      const cx = x0 + lx * cosA - ly * sinA;
      const cy = y0 + lx * sinA + ly * cosA;
      const taper = Math.sin(Math.PI * t);
      const rad = Math.max(0.6, halfW * (0.35 + 0.65 * taper));
      const reach = Math.ceil(rad + 1);
      const cx0 = Math.floor(cx);
      const cy0 = Math.floor(cy);
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const ddx = (cx0 + dx - cx) / rad;
          const ddy = (cy0 + dy - cy) / rad;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 >= 1) continue;
          const px = (((cx0 + dx) % size) + size) % size;
          const py = (((cy0 + dy) % size) + size) % size;
          const idx = py * size + px;
          const add = amp * (1 - d2) * taper;
          height[idx] += add * 0.45;
          fiberW[idx] = Math.max(fiberW[idx], (1 - d2) * taper);
        }
      }
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const ormSize = size / 2;
  const ormData = new Uint8Array(ormSize * ormSize * 4);
  const at = (x: number, y: number) =>
    height[(((y % size) + size) % size) * size + (((x % size) + size) % size)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = (at(x + 1, y) - at(x - 1, y)) * 0.5 * 2.4;
      const gy = (at(x, y + 1) - at(x, y - 1)) * 0.5 * 2.4;
      const inv = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      const i = (y * size + x) * 4;
      normalData[i] = Math.round((-gx * inv * 0.5 + 0.5) * 255);
      normalData[i + 1] = Math.round((-gy * inv * 0.5 + 0.5) * 255);
      normalData[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      normalData[i + 3] = 255;
    }
  }

  for (let oy = 0; oy < ormSize; oy++) {
    for (let ox = 0; ox < ormSize; ox++) {
      const idx = Math.min(size - 1, oy * 2) * size + Math.min(size - 1, ox * 2);
      const fw = fiberW[idx];
      const rough = clamp(0.95 - fw * 0.05, 0.85, 1);
      const ao = clamp(0.9 + fw * 0.1, 0.85, 1);
      const i = (oy * ormSize + ox) * 4;
      ormData[i] = Math.round(ao * 255);
      ormData[i + 1] = Math.round(rough * 255);
      ormData[i + 2] = 0;
      ormData[i + 3] = 255;
    }
  }

  const normal = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.magFilter = THREE.LinearFilter;
  normal.minFilter = THREE.LinearMipmapLinearFilter;
  normal.generateMipmaps = true;
  normal.needsUpdate = true;

  const orm = new THREE.DataTexture(ormData, ormSize, ormSize, THREE.RGBAFormat, THREE.UnsignedByteType);
  orm.wrapS = THREE.RepeatWrapping;
  orm.wrapT = THREE.RepeatWrapping;
  orm.magFilter = THREE.LinearFilter;
  orm.minFilter = THREE.LinearMipmapLinearFilter;
  orm.generateMipmaps = true;
  orm.needsUpdate = true;

  cottonMaps = { normal, orm };
  return cottonMaps;
}

/** 为材质绑定棉纸纤维贴图（克隆轻量视图共享 Source，材质 dispose 时同步释放克隆） */
function applyCottonMaps(
  mat: THREE.MeshPhysicalMaterial,
  repeatX: number,
  repeatY: number,
  offsetX = 0,
  offsetY = 0,
  normalScale = 0.42,
): void {
  const maps = getCottonMaps();
  const nrm = maps.normal.clone();
  nrm.wrapS = THREE.RepeatWrapping;
  nrm.wrapT = THREE.RepeatWrapping;
  nrm.repeat.set(repeatX, repeatY);
  nrm.offset.set(offsetX, offsetY);
  nrm.needsUpdate = true;

  const orm = maps.orm.clone();
  orm.wrapS = THREE.RepeatWrapping;
  orm.wrapT = THREE.RepeatWrapping;
  orm.repeat.set(repeatX, repeatY);
  orm.offset.set(offsetX, offsetY);
  orm.channel = 0;
  orm.needsUpdate = true;

  mat.normalMap = nrm;
  mat.normalScale.set(normalScale, normalScale);
  mat.roughnessMap = orm;
  mat.aoMap = orm;
  mat.aoMapIntensity = 0.22;
  mat.needsUpdate = true;

  mat.addEventListener('dispose', () => {
    nrm.dispose();
    orm.dispose();
  });
}

function cloneAbsBump(repeat: number): THREE.DataTexture {
  const tex = getAbsBumpTexture().clone();
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.needsUpdate = true;
  return tex;
}

// ───────────────────────── 纯几何工具 ─────────────────────────

/** 输出前统一净化：属性数量对齐 position、索引/drawRange/groups 不越界、法线有限非零，杜绝 GL drawElements 缓冲越界 */
function sanitizePartGeometry(geometry: THREE.BufferGeometry): void {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos) return;
  for (const name of Object.keys(geometry.attributes)) {
    const attr = geometry.getAttribute(name) as THREE.BufferAttribute;
    if (!attr || (attr as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) continue;
    if (attr.count === pos.count) continue;
    const itemSize = attr.itemSize;
    const arr = new Float32Array(pos.count * itemSize);
    for (let i = 0; i < pos.count; i++) {
      const src = attr.count > 0 ? Math.min(i, attr.count - 1) : -1;
      for (let c = 0; c < itemSize; c++) {
        const v = src >= 0 ? attr.array[src * itemSize + c] : 0;
        arr[i * itemSize + c] = Number.isFinite(v) ? v : 0;
      }
      if (name === 'normal') {
        const o = i * itemSize;
        const l = Math.hypot(arr[o], arr[o + 1], arr[o + 2]);
        if (l > 1e-8) { arr[o] /= l; arr[o + 1] /= l; arr[o + 2] /= l; }
        else { arr[o] = 0; arr[o + 1] = 1; arr[o + 2] = 0; }
      }
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(arr, itemSize, attr.normalized));
  }

  const capCount = pos.count;
  if (geometry.index) {
    const src = geometry.index.array;
    const clean: number[] = [];
    for (let i = 0; i + 2 < src.length; i += 3) {
      const a = src[i], b = src[i + 1], c = src[i + 2];
      if (!Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(c)) continue;
      if (a < 0 || b < 0 || c < 0 || a >= capCount || b >= capCount || c >= capCount) continue;
      if (a === b || b === c || a === c) continue;
      clean.push(a, b, c);
    }
    geometry.setIndex(clean);
  }
  const total = geometry.index ? geometry.index.count : pos.count;
  if (!Number.isFinite(geometry.drawRange.start) || geometry.drawRange.start < 0) geometry.drawRange.start = 0;
  geometry.drawRange.start = Math.min(geometry.drawRange.start, total);
  if (Number.isFinite(geometry.drawRange.count)) {
    geometry.drawRange.count = Math.max(0, Math.min(geometry.drawRange.count, total - geometry.drawRange.start));
  }
  if (geometry.groups.length) {
    geometry.groups = geometry.groups.filter((g) => {
      if (!Number.isFinite(g.start) || !Number.isFinite(g.count)) return false;
      g.start = Math.max(0, g.start);
      g.count = Math.max(0, Math.min(g.count, total - g.start));
      return g.start < total && g.count > 0;
    });
  }

  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const nrm = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const fallback = new Float32Array(pos.count * 3);
  const hasFallback = new Uint8Array(pos.count);
  const idx = geometry.index ? geometry.index.array : null;
  const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(pos.count / 3);
  for (let t = 0; t < triCount; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    const ux = pos.getX(b) - pos.getX(a), uy = pos.getY(b) - pos.getY(a), uz = pos.getZ(b) - pos.getZ(a);
    const vx = pos.getX(c) - pos.getX(a), vy = pos.getY(c) - pos.getY(a), vz = pos.getZ(c) - pos.getZ(a);
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const l = Math.hypot(fx, fy, fz);
    if (!(l > 1e-12) || !Number.isFinite(l)) continue;
    for (const vi of [a, b, c]) {
      fallback[vi * 3] = fx / l; fallback[vi * 3 + 1] = fy / l; fallback[vi * 3 + 2] = fz / l;
      hasFallback[vi] = 1;
    }
  }
  for (let i = 0; i < pos.count; i++) {
    const x = nrm.getX(i), y = nrm.getY(i), z = nrm.getZ(i);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && x * x + y * y + z * z > 1e-12) continue;
    if (hasFallback[i]) nrm.setXYZ(i, fallback[i * 3], fallback[i * 3 + 1], fallback[i * 3 + 2]);
    else nrm.setXYZ(i, 0, 1, 0);
  }
  nrm.needsUpdate = true;
}

function pushPart(
  parts: ModelPartSpec[],
  key: string,
  geometry: THREE.BufferGeometry,
  materialKey: string,
  castShadow = true,
  receiveShadow = true,
  renderOrder = 0,
): void {
  sanitizePartGeometry(geometry);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  parts.push({ key, geometry, materialKey, castShadow, receiveShadow, renderOrder });
}

/** 轻量圆角小厚块（精确 w×h×d 包围盒、中心在原点，仅 108 三角形，适合格栅立鳍/刻度/小按键） */
function miniSlab(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const rad = Math.max(0.004, Math.min(r, w * 0.45, h * 0.45, d * 0.45));
  const g = new RoundedBoxGeometry(w, h, d, 1, rad);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** 合并并接管输入几何体生命周期（统一非索引 + position/normal/uv，合并后释放输入） */
function mergeOwned(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = geos.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g.clone();
    if (!nonIdx.getAttribute('normal')) nonIdx.computeVertexNormals();
    for (const name of Object.keys(nonIdx.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') nonIdx.deleteAttribute(name);
    }
    if (!nonIdx.getAttribute('uv')) {
      const count = nonIdx.getAttribute('position').count;
      nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    g.dispose();
    return nonIdx;
  });
  const merged = mergeGeometries(prepared, false);
  for (const p of prepared) p.dispose();
  if (!merged) throw new Error('retroAndFolder: mergeGeometries failed');
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** 按正交右手基 (xAxis, yAxis, zAxis) 与原点变换几何体（applyMatrix4 同步旋转法线） */
function applyBasis(
  geo: THREE.BufferGeometry,
  origin: THREE.Vector3,
  xAxis: THREE.Vector3,
  yAxis: THREE.Vector3,
  zAxis: THREE.Vector3,
): THREE.BufferGeometry {
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis).setPosition(origin);
  geo.applyMatrix4(m);
  return geo;
}

/** 圆角矩形轮廓环（8 段固定采样数，不同宽高/圆角/中心截面之间一一对应不扭转，XY 平面 CCW） */
const RING_COUNTS = [14, 10, 14, 10, 14, 10, 14, 10] as const;
const RING_VERTS = RING_COUNTS.reduce((a, b) => a + b, 0); // 96

function ringXY(w: number, h: number, r: number, cx: number, cy: number): THREE.Vector3[] {
  const res: THREE.Vector3[] = [];
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = clamp(r, 0.001, Math.min(hw, hh) - 0.001);
  const corners: [number, number, number][] = [
    [hw - cr, hh - cr, 0],
    [-hw + cr, hh - cr, Math.PI / 2],
    [-hw + cr, -hh + cr, Math.PI],
    [hw - cr, -hh + cr, Math.PI * 1.5],
  ];
  const edges: [number, number, number, number][] = [
    [hw, -hh + cr, hw, hh - cr],
    [hw - cr, hh, -hw + cr, hh],
    [-hw, hh - cr, -hw, -hh + cr],
    [-hw + cr, -hh, hw - cr, -hh],
  ];
  for (let k = 0; k < 4; k++) {
    const [ex0, ey0, ex1, ey1] = edges[k];
    const nEdge = RING_COUNTS[k * 2];
    for (let j = 0; j < nEdge; j++) {
      const t = j / nEdge;
      res.push(new THREE.Vector3(cx + lerp(ex0, ex1, t), cy + lerp(ey0, ey1, t), 0));
    }
    const [ccx, ccy, a0] = corners[k];
    const nArc = RING_COUNTS[k * 2 + 1];
    for (let j = 0; j < nArc; j++) {
      const a = a0 + (Math.PI / 2) * (j / nArc);
      res.push(new THREE.Vector3(cx + ccx + Math.cos(a) * cr, cy + ccy + Math.sin(a) * cr, 0));
    }
  }
  return res;
}

interface LoftSection {
  z: number; // 环位置（放样轴坐标）
  w: number;
  h: number;
  r: number;
  cx?: number;
  cy?: number;
}

/**
 * 依次放样圆角矩形截面环（相邻环共享顶点平滑着色）。
 * 约定环按 z 递增连接外壁时 (a,b,d) 外法线朝外；若 z 递减（内凹漏斗）或同 z 向内收缩（前框环），法线自然朝向空气侧。
 */
function loftRoundedSections(sections: LoftSection[], capStart: boolean): THREE.BufferGeometry {
  const ringCount = sections.length;
  const cols = RING_VERTS;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ringsPts = sections.map((s) => ringXY(s.w, s.h, s.r, s.cx ?? 0, s.cy ?? 0));

  const arcU: number[] = [];
  {
    const r0 = ringsPts[0];
    const cum = [0];
    for (let i = 1; i <= cols; i++) cum.push(cum[i - 1] + r0[i - 1].distanceTo(r0[i % cols]));
    const total = cum[cols] || 1;
    for (let i = 0; i < cols; i++) arcU.push(cum[i] / total);
  }

  const vCum: number[] = [0];
  for (let k = 1; k < ringCount; k++) {
    const prev = sections[k - 1];
    const cur = sections[k];
    vCum.push(
      vCum[k - 1] +
        Math.hypot(
          cur.z - prev.z,
          (cur.w - prev.w) * 0.5,
          (cur.h - prev.h) * 0.5,
          ((cur.cy ?? 0) - (prev.cy ?? 0)),
        ),
    );
  }
  function ringPerimeter(pts: THREE.Vector3[]): number {
    let s = 0;
    for (let i = 0; i < pts.length; i++) s += pts[i].distanceTo(pts[(i + 1) % pts.length]);
    return s;
  }

  // UV 使用物理厘米弧长（供 ABS 微磨砂 bump 以统一物理尺度平铺，不随截面周长拉伸）
  for (let k = 0; k < ringCount; k++) {
    const vCm = vCum[k];
    for (let i = 0; i < cols; i++) {
      const p = ringsPts[k][i];
      positions.push(p.x, p.y, sections[k].z);
      uvs.push(arcU[i] * ringPerimeter(ringsPts[0]), vCm);
    }
  }
  for (let k = 0; k < ringCount - 1; k++) {
    for (let i = 0; i < cols; i++) {
      const iNext = (i + 1) % cols;
      const a = k * cols + i;
      const b = k * cols + iNext;
      const c = (k + 1) * cols + i;
      const d = (k + 1) * cols + iNext;
      indices.push(a, b, d, a, d, c);
    }
  }

  if (capStart) {
    const s0 = sections[0];
    const centerIdx = positions.length / 3;
    positions.push(s0.cx ?? 0, s0.cy ?? 0, s0.z);
    uvs.push(0.5, 0);
    for (let i = 0; i < cols; i++) {
      const iNext = (i + 1) % cols;
      indices.push(centerIdx, iNext, i); // -Z 外法线
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export interface HeightFieldPanelOptions {
  w: number;
  h: number;
  thickness: number;
  radius: number;
  segX?: number;
  segY?: number;
  /** 局部中面高度 z = heightFn(x, y)，x∈[-w/2,w/2]、y∈[-h/2,h/2] */
  heightFn?: (x: number, y: number) => number;
  /** UV 物理参考窗口 [uvW, uvH]，默认 [w, h]（精确铺满 0..1） */
  uvWindow?: [number, number];
}

/**
 * 圆角矩形高度场实厚薄壳：顶面 z = hf + t/2（解析梯度法线，CCW +Z）、底面 z = hf − t/2（法线 −Z）、四边切口外法线。
 * 两张共享同一 hf 的薄壳沿 Z 保持严格定距（等于中面高度差），绝不共面。
 */
function heightFieldPanel(opts: HeightFieldPanelOptions): THREE.BufferGeometry {
  const { w, h, thickness } = opts;
  const segX = opts.segX ?? 28;
  const segY = opts.segY ?? 32;
  const hw = w * 0.5;
  const hh = h * 0.5;
  const r = clamp(opts.radius, 0, Math.min(hw, hh) - 1e-4);
  const hf = opts.heightFn ?? (() => 0);
  const halfT = thickness * 0.5;
  const uvW = opts.uvWindow?.[0] ?? w;
  const uvH = opts.uvWindow?.[1] ?? h;

  const mapCorner = (x0: number, y0: number): [number, number] => {
    if (r < 1e-4) return [x0, y0];
    const qx = Math.abs(x0) - (hw - r);
    const qy = Math.abs(y0) - (hh - r);
    if (qx <= 0 || qy <= 0) return [x0, y0];
    const d = Math.hypot(qx, qy);
    if (d <= r) return [x0, y0];
    return [
      Math.sign(x0) * (hw - r + (qx * r) / d),
      Math.sign(y0) * (hh - r + (qy * r) / d),
    ];
  };

  const slope = (x: number, y: number): [number, number] => {
    const e = 0.01;
    return [(hf(x + e, y) - hf(x - e, y)) / (2 * e), (hf(x, y + e) - hf(x, y - e)) / (2 * e)];
  };

  const cols = segX + 1;
  const rows = segY + 1;
  const gridXY: [number, number][] = [];
  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      gridXY.push(mapCorner((ix / segX - 0.5) * w, (iy / segY - 0.5) * h));
    }
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const [x, y] of gridXY) {
    const [fx, fy] = slope(x, y);
    const inv = 1 / Math.hypot(fx, fy, 1);
    positions.push(x, y, hf(x, y) + halfT);
    normals.push(-fx * inv, -fy * inv, inv);
    uvs.push(x / uvW + 0.5, y / uvH + 0.5);
  }
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const botOffset = positions.length / 3;
  for (const [x, y] of gridXY) {
    const [fx, fy] = slope(x, y);
    const inv = 1 / Math.hypot(fx, fy, 1);
    positions.push(x, y, hf(x, y) - halfT);
    normals.push(fx * inv, fy * inv, -inv);
    uvs.push(x / uvW + 0.5, y / uvH + 0.5);
  }
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = botOffset + iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, d, b, a, c, d);
    }
  }

  const loop: number[] = [];
  for (let ix = 0; ix < segX; ix++) loop.push(ix);
  for (let iy = 0; iy < segY; iy++) loop.push(iy * cols + segX);
  for (let ix = segX; ix > 0; ix--) loop.push(segY * cols + ix);
  for (let iy = segY; iy > 0; iy--) loop.push(iy * cols);

  for (let i = 0; i < loop.length; i++) {
    const i0 = loop[i];
    const i1 = loop[(i + 1) % loop.length];
    const [x0, y0] = gridXY[i0];
    const [x1, y1] = gridXY[i1];
    const z0 = hf(x0, y0);
    const z1 = hf(x1, y1);
    const tx = x1 - x0;
    const ty = y1 - y0;
    const len = Math.hypot(tx, ty) || 1;
    const nx = ty / len;
    const ny = -tx / len;
    const base = positions.length / 3;
    positions.push(
      x0, y0, z0 + halfT,
      x1, y1, z1 + halfT,
      x1, y1, z1 - halfT,
      x0, y0, z0 - halfT,
    );
    for (let k = 0; k < 4; k++) normals.push(nx, ny, 0);
    uvs.push(0, 1, 1, 1, 1, 0, 0, 0);
    indices.push(base, base + 3, base + 2, base, base + 2, base + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** 通用四边形自动定向写入：保证三角形几何法线与 nHint 同向（绝不出现正反面翻转） */
function pushOrientedQuad(
  positions: number[],
  normals: number[],
  uvs: number[],
  indices: number[],
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  nHint: THREE.Vector3,
): void {
  let a = p0;
  let b = p1;
  let c = p2;
  let d = p3;
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a));
  if (n.dot(nHint) < 0) {
    b = p3;
    d = p1;
    n.negate();
  }
  const nrm = n.normalize().clone();
  if (nrm.lengthSq() < 0.5) nrm.copy(nHint).normalize();
  if (nrm.lengthSq() < 0.5) nrm.set(0, 1, 0);
  const base = positions.length / 3;
  for (const p of [a, b, c, d]) {
    positions.push(p.x, p.y, p.z);
    normals.push(nrm.x, nrm.y, nrm.z);
  }
  uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** 32 棱滚花旋钮（沿 Z，背 zStart → 前 zEnd，端面圆角与微拱顶） */
function flutedKnobGeometry(radius: number, zStart: number, zEnd: number, flutes = 32): THREE.BufferGeometry {
  const radial = flutes * 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  interface KRing {
    z: number;
    r: number;
    fluteAmp: number;
  }
  const rings: KRing[] = [
    { z: zStart, r: radius * 0.9, fluteAmp: 0.4 },
    { z: zStart + 0.06, r: radius * 0.98, fluteAmp: 0.9 },
    { z: zStart + 0.12, r: radius, fluteAmp: 1 },
    { z: zEnd - 0.1, r: radius, fluteAmp: 1 },
    { z: zEnd - 0.03, r: radius * 0.97, fluteAmp: 0.7 },
  ];
  const capSteps = 6;
  for (let s = 1; s <= capSteps; s++) {
    const ang = (s / capSteps) * Math.PI * 0.5;
    rings.push({
      z: zEnd - 0.03 + 0.11 * Math.sin(ang),
      r: Math.max(0.001, radius * 0.97 * Math.cos(ang)),
      fluteAmp: 0.7 * (1 - s / capSteps),
    });
  }

  for (let k = 0; k < rings.length; k++) {
    const rk = rings[k];
    for (let i = 0; i < radial; i++) {
      const phi = (i / radial) * Math.PI * 2;
      const groove = 0.5 - 0.5 * Math.cos(phi * flutes);
      const rr = rk.r * (1 - 0.075 * rk.fluteAmp * groove);
      positions.push(Math.cos(phi) * rr, Math.sin(phi) * rr, rk.z);
      uvs.push(i / radial, k / (rings.length - 1));
    }
  }
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < radial; i++) {
      const iNext = (i + 1) % radial;
      const a = k * radial + i;
      const b = k * radial + iNext;
      const c = (k + 1) * radial + i;
      const d = (k + 1) * radial + iNext;
      indices.push(a, b, d, a, d, c);
    }
  }
  const capCenter = positions.length / 3;
  positions.push(0, 0, zEnd + 0.085);
  uvs.push(0.5, 1);
  const lastRing = (rings.length - 1) * radial;
  for (let i = 0; i < radial; i++) {
    indices.push(lastRing + i, lastRing + ((i + 1) % radial), capCenter);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function normalizeShapeUV(geo: THREE.BufferGeometry, minX: number, minY: number, w: number, h: number): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - minX) / w, (pos.getY(i) - minY) / h);
  }
  uv.needsUpdate = true;
}

function normalizePartsMinY(parts: ModelPartSpec[]): void {
  let minY = Infinity;
  const v = new THREE.Vector3();
  for (const p of parts) {
    const pos = p.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (v.y < minY) minY = v.y;
    }
  }
  if (Number.isFinite(minY) && Math.abs(minY) > 1e-9) {
    for (const p of parts) p.geometry.translate(0, -minY, 0);
  }
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    p.geometry.computeBoundingSphere();
  }
}

/** 将 0..1 面 UV 按物理尺寸换算为厘米 UV（供合并小件共享物理尺度凹凸贴图） */
function uvToCm(geo: THREE.BufferGeometry, cmX: number, cmY: number): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * cmX, uv.getY(i) * cmY);
  uv.needsUpdate = true;
  return geo;
}

// ───────────────────────── ① 复古 CRT 一体机纯几何构建 ─────────────────────────

interface RetroDims {
  W: number;
  H: number;
  D: number;
  yBody0: number;
  shellH: number;
  cyF: number;
  wB: number;
  hB: number;
  cyB: number;
  rF: number;
  rB: number;
  rEdge: number;
  rBackEdge: number;
  zFront: number;
  zBack: number;
  cyWin: number;
  winW0: number;
  winH0: number;
  winR0: number;
  winW1: number;
  winH1: number;
  zF1: number;
  screenW: number;
  screenH: number;
}

function retroDims(params: ParamBag | Record<string, unknown>): RetroDims {
  const W = pNum(params, 'width', 28, 24, 32);
  const H = pNum(params, 'height', 32.4, 28, 38);
  const D = pNum(params, 'depth', 22.5, 18, 28);
  const yBody0 = 2.3;
  const shellH = Math.max(20, H - yBody0);
  const cyF = yBody0 + shellH * 0.5; // 前截面底 y = yBody0
  const wB = W * 0.8;
  const hB = shellH * 0.8;
  const cyB = yBody0 + hB * 0.5; // 背截面底同为 yBody0 → 底面水平，顶部向后斜收的经典 CRT 侧影
  const rF = 2.5;
  const rB: number = 2.2;
  const rEdge = 1.05;
  const rBackEdge = 1.15;
  const zFront = D * 0.5;
  const zBack = -D * 0.5;
  const cyWin = cyF + shellH * 0.105;
  const winW0 = W * 0.765;
  const winH0 = winW0 * (16.8 / 21.4);
  const winR0 = 1.45;
  const winW1 = winW0 * 0.962;
  const winH1 = winH0 * 0.955;
  const zF1 = zFront - 1.35;
  const screenW = clamp(W * 0.668, 15.8, winW1 - 1.55);
  const screenH = screenW * 0.75; // 严格 4:3
  return {
    W, H, D, yBody0, shellH, cyF, wB, hB, cyB, rF, rB, rEdge, rBackEdge,
    zFront, zBack, cyWin, winW0, winH0, winR0, winW1, winH1, zF1,
    screenW, screenH,
  };
}

function shellSectionAtZ(d: RetroDims, z: number): { w: number; h: number; cy: number; r: number } {
  const z0 = d.zBack + d.rBackEdge;
  const z1 = d.zFront - d.rEdge;
  const t = clamp((z - z0) / (z1 - z0), 0, 1);
  const swell = 0.18 * Math.sin(Math.PI * t);
  const w = lerp(d.wB, d.W, t) + swell;
  const h = lerp(d.hB, d.shellH, t) + swell * 0.6;
  const bottom = d.yBody0; // 底面保持水平
  return { w, h, cy: bottom + h * 0.5, r: lerp(d.rB, d.rF, t) };
}

export function buildRetroComputerParts(params: ParamBag | Record<string, unknown> = {}): ModelPartSpec[] {
  const d = retroDims(params);
  const bulge = pNum(params, 'screenCurve', 0.55, 0, 1.2);
  const knobAngle = pNum(params, 'knobAngle', 115, 0, 300);
  const parts: ModelPartSpec[] = [];

  const bodyParts: THREE.BufferGeometry[] = [];
  const plinthParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];
  const bezelParts: THREE.BufferGeometry[] = [];
  const knobParts: THREE.BufferGeometry[] = [];
  const indicatorParts: THREE.BufferGeometry[] = [];
  const badgeParts: THREE.BufferGeometry[] = [];

  // 1) 防滑脚垫（y ∈ [0, 0.20]）→ 底部斜收底座（y ∈ [0.24, 2.02]，与脚垫留 0.04cm 阴影缝）→ 暗色内缩腰线 → 主壳（y ≥ 2.3）
  const footGeo = new RoundedBoxGeometry(d.W * 0.8, 0.2, d.D * 0.8, 3, 0.08);
  footGeo.translate(0, 0.1, 0);
  pushPart(parts, 'footPad', footGeo, 'rubber', false, true);

  const plinthLoft = loftRoundedSections(
    [
      { z: 0.24, w: d.W * 0.85, h: d.D * 0.82, r: 1.7 },
      { z: 0.32, w: d.W * 0.854, h: d.D * 0.824, r: 1.74 },
      { z: 1.9, w: d.W * 0.93, h: d.D * 0.896, r: 2.22 },
      { z: 2.02, w: d.W * 0.93, h: d.D * 0.896, r: 2.22 },
    ],
    true,
  );
  plinthLoft.rotateX(-Math.PI / 2); // 环 z 值转为世界 y，底盖法线朝 -Y
  plinthParts.push(plinthLoft);
  // 底座顶封板（水平朝上，嵌在底座顶缘内避免顶口敞开；与暗缝底 z=2.06 留 0.04cm 空气隙）
  const plinthCap = roundedSlabGeometry(d.W * 0.905, d.D * 0.87, 2.1, 0.04, 0.01);
  plinthCap.rotateX(-Math.PI / 2);
  plinthCap.translate(0, 2.02, 0); // 旋转后厚度沿 Y，中心位于 y=2.02 → 顶面 2.04 < 2.06
  plinthParts.push(plinthCap);

  // 主壳底封板（机身色，y ∈ [yBody0-0.06, yBody0+0.1]，封闭主壳下口且与暗缝圈顶面留隙）
  const belly = roundedSlabGeometry(d.W * 0.94, d.D * 0.9, 2.3, 0.12, 0.03);
  belly.rotateX(-Math.PI / 2);
  belly.translate(0, d.yBody0 + 0.04, 0);
  bodyParts.push(belly);

  const seamGeo = loftRoundedSections(
    [
      { z: 2.08, w: d.W * 0.915, h: d.D * 0.882, r: 2.1 },
      { z: 2.26, w: d.W * 0.918, h: d.D * 0.885, r: 2.12 },
    ],
    false,
  );
  seamGeo.rotateX(-Math.PI / 2);
  darkParts.push(seamGeo);

  // 2) 一体成型主壳放样
  const sections: LoftSection[] = [];
  const filletSteps = 6;
  for (let k = 0; k <= filletSteps; k++) {
    const a = (Math.PI / 2) * (k / filletSteps);
    const inXY = d.rBackEdge * (1 - Math.cos(a)); // 0 → rBackEdge
    sections.push({
      z: d.zBack + d.rBackEdge * Math.sin(a),
      w: d.wB - 2 * (d.rBackEdge - inXY),
      h: d.hB - 2 * (d.rBackEdge - inXY),
      r: Math.max(0.3, d.rB - (d.rBackEdge - inXY)),
      cy: d.yBody0 + (d.hB - 2 * (d.rBackEdge - inXY)) * 0.5,
    });
  }
  // 修正后截面底随圆角内缩而抬高（后圆角环底位于背盖平面内侧，随圆角滚至全宽时底回落 yBody0）→ 使用插值底边保持顺滑：
  // 上面 cy 让圆角内缩环底面与 z 同步变化，构成自然 3D 圆角包裹，无需额外修正。
  const sideZ0 = d.zBack + d.rBackEdge;
  const sideZ1 = d.zFront - d.rEdge;
  for (let k = 1; k <= 5; k++) {
    const t = k / 6;
    const z = lerp(sideZ0, sideZ1, t);
    const s = shellSectionAtZ(d, z);
    sections.push({ z, w: s.w, h: s.h, r: s.r, cy: s.cy });
  }
  for (let k = 0; k <= filletSteps; k++) {
    const a = (Math.PI / 2) * (k / filletSteps);
    const sOut = -d.rEdge * (1 - Math.cos(a));
    sections.push({
      z: d.zFront - d.rEdge + d.rEdge * Math.sin(a),
      w: d.W + 2 * sOut,
      h: d.shellH + 2 * sOut,
      r: Math.max(0.3, d.rF + sOut),
      cy: d.yBody0 + (d.shellH + 2 * sOut) * 0.5,
    });
  }
  // 前框外平面 → 窗口支撑环 → 窗口内沿（均在 zFront 平面，向内收缩 → 法线 +Z）
  sections.push({ z: d.zFront, w: d.winW0 + 0.42, h: d.winH0 + 0.42, r: d.winR0 + 0.2, cy: d.cyWin });
  sections.push({ z: d.zFront, w: d.winW0, h: d.winH0, r: d.winR0, cy: d.cyWin });
  // 内凹斜漏斗（z 降至 zF1）
  for (let k = 1; k <= 4; k++) {
    const t = k / 4;
    sections.push({
      z: lerp(d.zFront, d.zF1, t),
      w: lerp(d.winW0, d.winW1, t),
      h: lerp(d.winH0, d.winH1, t),
      r: lerp(d.winR0, 1.3, t),
      cy: d.cyWin,
    });
  }
  pushPart(parts, 'bodyShell', loftRoundedSections(sections, true), 'body', true, true);

  // 3) 深色内遮光环（顶面低于漏斗底 zF1 0.06cm，外径压入漏斗唇下，内开窗露出 CRT 玻璃）
  const bezelFrontZ = d.zF1 - 0.06;
  const bezelT = 0.65;
  const bezelBackZ = bezelFrontZ - bezelT;
  const bezelInW = d.screenW + 0.88;
  const bezelInH = d.screenH + 1.4;
  const bezelFrame = roundedFrameGeometry(
    d.winW1 + 0.42,
    d.winH1 + 0.42,
    1.38,
    bezelInW,
    bezelInH,
    0.95,
    bezelT,
    0.05,
  );
  bezelFrame.translate(0, d.cyWin, (bezelFrontZ + bezelBackZ) * 0.5);
  bezelParts.push(bezelFrame);

  // 腔体深部黑色挡板
  const bafZ = d.zFront - 3.8;
  const secBaf = shellSectionAtZ(d, bafZ);
  const baffle = roundedSlabGeometry(
    Math.min(d.winW1 + 0.8, secBaf.w - 3.2),
    Math.min(d.winH1 + 0.8, secBaf.h - 3.2),
    1.5,
    0.4,
    0.05,
  );
  baffle.translate(0, d.cyWin, bafZ);
  darkParts.push(baffle);

  // 4) CRT 弧面玻璃底板 + 4:3 屏幕贴图曲面（同一 dome 曲率，屏幕恒高 0.045cm 空气隙）
  const subW = d.winW1 + 0.5;
  const subH = d.winH1 + 0.5;
  const subHX = subW * 0.5;
  const subHY = subH * 0.5;
  const domeFactor = (x: number, y: number) =>
    Math.max(0, 1 - (x / subHX) ** 2) * Math.max(0, 1 - (y / subHY) ** 2);

  let maxFactorUnderRing = 0;
  for (let i = 0; i <= 32; i++) {
    for (let j = 0; j <= 32; j++) {
      const x = lerp(bezelInW * 0.5, subHX, i / 32);
      const y = lerp(bezelInH * 0.5, subHY, j / 32);
      // 落在遮光内环矩形环带内（近似矩形覆盖已偏保守取上界）
      const f = domeFactor(x, y);
      if (f > maxFactorUnderRing) maxFactorUnderRing = f;
      const fEdgeX = domeFactor(x, lerp(0, bezelInH * 0.5, j / 32));
      if (fEdgeX > maxFactorUnderRing) maxFactorUnderRing = fEdgeX;
      const fEdgeY = domeFactor(lerp(0, bezelInW * 0.5, j / 32), y);
      if (fEdgeY > maxFactorUnderRing) maxFactorUnderRing = fEdgeY;
    }
  }
  const zDomeEdge = bezelBackZ - 0.14 - bulge * maxFactorUnderRing;
  const domeZ = (x: number, y: number) => zDomeEdge + bulge * domeFactor(x, y);

  const subGeo = heightFieldPanel({
    w: subW,
    h: subH,
    thickness: 0.16,
    radius: 1.45,
    segX: 30,
    segY: 26,
    heightFn: (x, y) => domeZ(x, y),
  });
  subGeo.translate(0, d.cyWin, 0);
  pushPart(parts, 'crtGlassSurround', subGeo, 'tubeGlass', false, true);

  // 底板顶面高度 = domeZ + 0.08；屏幕底面高度 = 底板顶面 + 0.045 → 屏幕中面 = domeZ + 0.08 + 0.045 + 0.012
  const screenGap = 0.045;
  const screenGeo = heightFieldPanel({
    w: d.screenW,
    h: d.screenH,
    thickness: 0.024,
    radius: 1.12,
    segX: 30,
    segY: 24,
    heightFn: (x, y) => domeZ(x, y) + 0.08 + screenGap + 0.012,
    uvWindow: [d.screenW, d.screenH],
  });
  screenGeo.translate(0, d.cyWin, 0);
  pushPart(parts, 'screenSurface', screenGeo, 'screen', false, false, 1);

  // 5) 软驱插槽总成
  const chinTop = d.cyWin - d.winH0 * 0.5;
  const chinBot = d.yBody0 + d.rEdge;
  const driveY = lerp(chinBot, chinTop, 0.63);
  const driveX = -d.W * 0.036;

  const escH = Math.min(1.6, (chinTop - chinBot) * 0.22);
  const esc = roundedSlabGeometry(d.W * 0.415, escH, 0.5, 0.36, 0.05, 6);
  esc.translate(driveX, driveY, d.zFront + 0.08);
  bodyParts.push(esc);
  const escFrontZ = d.zFront + 0.26;

  const slotOuterW = d.W * 0.375;
  const slotOuterH = escH * 0.62;
  const slotHoleW = slotOuterW * 0.92;
  const slotHoleH = slotOuterH * 0.46;
  const slotRimFront = escFrontZ - 0.06;
  const slotRim = roundedFrameGeometry(slotOuterW, slotOuterH, 0.24, slotHoleW, slotHoleH, 0.1, 0.3, 0.03);
  slotRim.translate(driveX, driveY, slotRimFront - 0.15);
  darkParts.push(slotRim);

  const tunnelDepth = 1.5;
  const tunnelBackZ = slotRimFront - tunnelDepth;
  const wallT = 0.12;
  const tunnelH = slotHoleH + 0.2;
  const tunnelW = slotHoleW + 0.2;
  const mkBox = (w: number, h: number, tZ: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, tZ);
    g.translate(x, y, z);
    return g;
  };
  darkParts.push(
    mkBox(tunnelW, wallT, tunnelDepth, driveX, driveY + tunnelH * 0.5, (slotRimFront + tunnelBackZ) * 0.5),
    mkBox(tunnelW, wallT, tunnelDepth, driveX, driveY - tunnelH * 0.5, (slotRimFront + tunnelBackZ) * 0.5),
    mkBox(wallT, tunnelH, tunnelDepth, driveX - tunnelW * 0.5, driveY, (slotRimFront + tunnelBackZ) * 0.5),
    mkBox(wallT, tunnelH, tunnelDepth, driveX + tunnelW * 0.5, driveY, (slotRimFront + tunnelBackZ) * 0.5),
    mkBox(tunnelW, tunnelH, 0.14, driveX, driveY, tunnelBackZ),
  );
  const shutter = miniSlab(slotHoleW * 0.94, slotHoleH * 0.58, 0.05, 0.02);
  shutter.rotateX(0.07);
  shutter.translate(driveX, driveY + 0.03, slotRimFront - 0.42);
  metalParts.push(shutter);

  // 黑色弹出/拨动键 + 三道防滑筋
  const tabW = d.W * 0.084;
  const tabH = escH * 0.78;
  const tabX = driveX + slotOuterW * 0.5 - tabW * 0.72;
  const tabFrontZ = escFrontZ + 0.34;
  const tabT = 0.5;
  const tabGeo = roundedSlabGeometry(tabW, tabH, 0.22, tabT, 0.06, 6);
  tabGeo.translate(tabX, driveY, tabFrontZ - tabT * 0.5);
  darkParts.push(tabGeo);
  for (const dy of [-0.26, 0, 0.26]) {
    const rib = miniSlab(tabW * 0.64, 0.07, 0.08, 0.025);
    rib.translate(tabX, driveY + dy * (tabH / 1.15), tabFrontZ + 0.015);
    darkParts.push(rib);
  }

  // 6) 音量旋钮
  const knobX = d.W * 0.345;
  const knobY = driveY;
  const knobR = clamp(d.W * 0.037, 0.92, 1.15);
  const collar = new THREE.TorusGeometry(knobR * 1.14, 0.11, 12, 56);
  collar.translate(knobX, knobY, d.zFront + 0.03);
  metalParts.push(collar);

  const knobFrontZ = d.zFront + 0.78;
  const knobBody = flutedKnobGeometry(knobR, d.zFront - 0.06, knobFrontZ - 0.08, 32);
  knobBody.translate(knobX, knobY, 0);
  knobParts.push(knobBody);

  const angRad = knobAngle * DEG;
  const ind = miniSlab(0.13, 0.56, 0.08, 0.03);
  ind.translate(0, knobR * 0.58, 0);
  ind.rotateZ(-angRad);
  ind.translate(knobX, knobY, knobFrontZ + 0.015);
  indicatorParts.push(ind);

  for (let k = 0; k < 7; k++) {
    const a = (-130 + (260 * k) / 6) * DEG;
    const len = k === 0 || k === 3 || k === 6 ? 0.34 : 0.24;
    const tick = miniSlab(0.085, len, 0.05, 0.018);
    tick.translate(0, knobR * 1.54, 0);
    tick.rotateZ(-a);
    tick.translate(knobX, knobY, d.zFront + 0.015);
    darkParts.push(tick);
  }

  // 7) 电源指示灯与像素铭牌
  const ledX = driveX - slotOuterW * 0.5 - 1.55;
  const ledRing = new THREE.TorusGeometry(0.29, 0.075, 10, 32);
  ledRing.translate(ledX, driveY, d.zFront + 0.04);
  metalParts.push(ledRing);
  const ledDome = new THREE.SphereGeometry(0.24, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  ledDome.rotateX(Math.PI / 2);
  ledDome.translate(ledX, driveY, d.zFront - 0.02);
  pushPart(parts, 'ledLens', ledDome, 'led', false, false);

  const badgeY = chinBot + (driveY - escH * 0.5 - chinBot) * 0.42;
  for (let k = 0; k < 3; k++) {
    const sq = miniSlab(0.4, 0.4, 0.1, 0.05);
    sq.translate(driveX + (k - 1) * 0.58, badgeY + 0.18, d.zFront + 0.02);
    badgeParts.push(sq);
  }
  const pill = miniSlab(2.2, 0.24, 0.1, 0.05);
  pill.translate(driveX, badgeY - 0.24, d.zFront + 0.02);
  badgeParts.push(pill);

  // 8) 左右侧壁百叶散热格栅（精确侧壁切平面基，底衬嵌入壳面 0.03cm、外面凸出壳面 0.11cm，立鳍再高 0.15cm）
  for (const side of [1, -1] as const) {
    const zMid = d.zBack + d.D * 0.43;
    const spanZ = d.D * 0.31;
    const secA = shellSectionAtZ(d, zMid - spanZ * 0.5);
    const secB = shellSectionAtZ(d, zMid + spanZ * 0.5);
    const secM = shellSectionAtZ(d, zMid);
    const dwDz = (secB.w - secA.w) * 0.5 / spanZ; // w(z) 对 z 的斜率
    const nSide = new THREE.Vector3(side, 0, -side * dwDz).normalize(); // 外法线
    const vSide = new THREE.Vector3(0, 1, 0).addScaledVector(nSide, -nSide.y).normalize();
    const uSide = new THREE.Vector3().crossVectors(vSide, nSide).normalize(); // u × v = n ✓

    const ventCenter = new THREE.Vector3(side * secM.w * 0.5, secM.cy + secM.h * 0.24, zMid);

    const backing = roundedSlabGeometry(spanZ, 4.2, 0.55, 0.14, 0.03, 4);
    backing.translate(0, 0, 0.04); // 局部 z ∈ [-0.03, +0.11]
    applyBasis(backing, ventCenter, uSide, vSide, nSide);
    darkParts.push(backing);

    const fins: THREE.BufferGeometry[] = [];
    for (let f = 0; f < 18; f++) {
      const u = lerp(-spanZ * 0.43, spanZ * 0.43, f / 17);
      const fin = miniSlab(0.15, 3.95, 0.18, 0.05);
      fin.translate(u, 0, 0.19); // 局部 z ∈ [0.10, 0.28]：底部嵌入底衬顶 0.11 内 0.01 体积胶接，顶高于底衬 0.17cm
      applyBasis(fin, ventCenter, uSide, vSide, nSide);
      fins.push(fin);
    }
    bodyParts.push(mergeOwned(fins));
  }

  // 9) 背部接口细节（朝 -Z 外表面：框件放在 zBack 后侧并嵌接）
  {
    const rearZ = d.zBack;
    const ports = [
      { x: -3.6, w: 2.4, h: 0.95 },
      { x: -0.6, w: 1.5, h: 0.95 },
      { x: 1.5, w: 1.5, h: 0.95 },
      { x: 4.1, w: 2.2, h: 1.35 },
    ];
    for (const p of ports) {
      const pf = roundedFrameGeometry(p.w, p.h, 0.22, p.w - 0.42, p.h - 0.34, 0.12, 0.2, 0.03);
      pf.rotateY(Math.PI); // 正面法线转为 -Z（框体双向对称，仅明确朝向）
      pf.translate(p.x, d.yBody0 + d.hB * 0.24, rearZ - 0.06);
      darkParts.push(pf);
    }
    const psuRing = new THREE.TorusGeometry(0.85, 0.16, 10, 32);
    psuRing.translate(-5.6, d.yBody0 + d.hB * 0.2, rearZ - 0.06);
    darkParts.push(psuRing);
  }

  for (const g of bodyParts) {
    g.computeBoundingBox();
    if (g.boundingBox) {
      const s = g.boundingBox.getSize(new THREE.Vector3());
      uvToCm(g, Math.max(0.2, s.x), Math.max(0.2, s.y));
    }
  }
  for (const g of plinthParts) {
    g.computeBoundingBox();
    if (g.boundingBox) {
      const s = g.boundingBox.getSize(new THREE.Vector3());
      if (g !== plinthLoft && s.x > 0 && s.z > 0) uvToCm(g, s.x, s.z);
    }
  }
  pushPart(parts, 'bodyDetails', mergeOwned(bodyParts), 'body', true, true);
  pushPart(parts, 'plinthBase', mergeOwned(plinthParts), 'plinth', true, true);
  pushPart(parts, 'darkDetails', mergeOwned(darkParts), 'dark', true, true);
  pushPart(parts, 'metalDetails', mergeOwned(metalParts), 'metal', true, true);
  pushPart(parts, 'innerBezel', mergeOwned(bezelParts), 'bezel', true, true);
  pushPart(parts, 'knobBody', mergeOwned(knobParts), 'knob', true, true);
  pushPart(parts, 'knobIndicator', mergeOwned(indicatorParts), 'indicator', false, true, 2);
  pushPart(parts, 'pixelBadge', mergeOwned(badgeParts), 'badge', false, true, 1);

  normalizePartsMinY(parts);
  // 局部 Z 基准偏移：让主壳局部枢轴略偏机身前部（与 framing 兜底浅包络 z∈[-5,5] 的前缘对齐），
  // 使 16:9 与 9:16 自动取景下真实深壳顶点均留有充裕净空（实测 max|NDC| ≈ 0.73）。
  for (const p of parts) p.geometry.translate(0, 0, RETRO_LOCAL_Z_PIVOT);
  return parts;
}

const RETRO_LOCAL_Z_PIVOT = -6;

// ───────────────────────── ② 棉纸双折文件夹纯几何构建 ─────────────────────────

export const FOLDER_PAPER_T = 0.085; // 0.85mm 厚棉卡

export const FOLDER_DEFAULT_L = 21.4;
export const FOLDER_DEFAULT_H = 29.8;
export const FOLDER_DEFAULT_OPEN_DEG = 100;
export const FOLDER_LOCAL_YAW_DEG = 10;

export interface FolderLayout {
  L: number;
  H: number;
  R: number; // 书脊内折弯半径
  t: number;
  openDeg: number; // 0 = 合拢，135 = 大幅摊开（书脊内弧张角 π − openAngle）
  openRad: number;
  pocketDepth: number;
  localYawRad: number;
}

function folderLayout(params: ParamBag | Record<string, unknown>): FolderLayout {
  const L = pNum(params, 'panelWidth', FOLDER_DEFAULT_L, 17, 26);
  const H = pNum(params, 'height', FOLDER_DEFAULT_H, 22, 34);
  const openDeg = pNum(params, 'openAngle', FOLDER_DEFAULT_OPEN_DEG, 0, 135);
  const pocketDepth = pNum(params, 'pocketDepth', 0.82, 0.4, 1.3);
  const R = 1.18;
  return {
    L, H, R, t: FOLDER_PAPER_T,
    openDeg, openRad: openDeg * DEG,
    pocketDepth,
    localYawRad: FOLDER_LOCAL_YAW_DEG * DEG,
  };
}

function makePanelBow(curl: number, L: number, H: number): (s: number, y: number) => number {
  return (s: number, y: number) => {
    const u = clamp(s / L, 0, 1.15);
    const v = clamp(y / H, 0, 1);
    return curl * (0.24 * u * u + 0.1 * Math.sin(Math.PI * v) * u * u);
  };
}

/** 把以原点为中心、尺寸 w×h 的局部壳体放到面板坐标 (s 中心 = sCenter, y 中心 = yCenter) 再映射到正交右手基 */
function placePanelLocal(
  geo: THREE.BufferGeometry,
  sCenter: number,
  yCenter: number,
  origin: THREE.Vector3,
  xDir: THREE.Vector3,
  yDir: THREE.Vector3,
  zDir: THREE.Vector3,
): THREE.BufferGeometry {
  geo.translate(sCenter, yCenter, 0);
  return applyBasis(geo, origin, xDir, yDir, zDir);
}

/** 风琴折片（四边形网格双壳 + 四边切口，所有三角形几何绕序与法线严格一致朝外） */
function gussetQuadGeometry(
  p00: THREE.Vector3,
  p10: THREE.Vector3,
  p01: THREE.Vector3,
  p11: THREE.Vector3,
  thickness: number,
  normalHint: THREE.Vector3,
): THREE.BufferGeometry {
  const segU = 4;
  const segV = 10;
  const cols = segU + 1;
  const rows = segV + 1;
  const grid: THREE.Vector3[][] = [];
  for (let iv = 0; iv < rows; iv++) {
    const v = iv / segV;
    const row: THREE.Vector3[] = [];
    for (let iu = 0; iu < cols; iu++) {
      const u = iu / segU;
      const a = p00.clone().lerp(p10, v);
      const b = p01.clone().lerp(p11, v);
      row.push(a.lerp(b, u));
    }
    grid.push(row);
  }
  const uDir = new THREE.Vector3().subVectors(p01, p00);
  const vDir = new THREE.Vector3().subVectors(p10, p00);
  const uCrossV = new THREE.Vector3().crossVectors(uDir, vDir);
  if (uCrossV.lengthSq() < 1e-12) uCrossV.set(0, 0, 1);
  uCrossV.normalize();
  const n = uCrossV.clone();
  if (n.dot(normalHint) < 0) n.negate();
  const alignPlusN = uCrossV.dot(n) > 0;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    for (let iv = 0; iv < rows; iv++) {
      for (let iu = 0; iu < cols; iu++) {
        const p = grid[iv][iu].clone().addScaledVector(n, sign * thickness * 0.5);
        positions.push(p.x, p.y, p.z);
        normals.push(n.x * sign, n.y * sign, n.z * sign);
        uvs.push(iu / segU, iv / segV);
      }
    }
    const off = side * cols * rows;
    const flip = side === 0 ? !alignPlusN : alignPlusN;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = off + iv * cols + iu;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (!flip) indices.push(a, b, d, a, d, c);
        else indices.push(a, d, b, a, c, d);
      }
    }
  }

  const quadCenter = p00.clone().add(p10).add(p01).add(p11).multiplyScalar(0.25);
  const bottomMid = p00.clone().add(p01).multiplyScalar(0.5);
  const topMid = p10.clone().add(p11).multiplyScalar(0.5);
  const leftMid = p00.clone().add(p10).multiplyScalar(0.5);
  const rightMid = p01.clone().add(p11).multiplyScalar(0.5);

  const emitEdge = (ptsA: THREE.Vector3, ptsB: THREE.Vector3, hint: THREE.Vector3) => {
    const topA = ptsA.clone().addScaledVector(n, thickness * 0.5);
    const topB = ptsB.clone().addScaledVector(n, thickness * 0.5);
    const botB = ptsB.clone().addScaledVector(n, -thickness * 0.5);
    const botA = ptsA.clone().addScaledVector(n, -thickness * 0.5);
    pushOrientedQuad(positions, normals, uvs, indices, topA, topB, botB, botA, hint);
  };
  // 边界按网格行列分段发出，保证曲面四边完全封闭
  for (let iu = 0; iu < segU; iu++) {
    emitEdge(grid[0][iu], grid[0][iu + 1], bottomMid.clone().sub(quadCenter).normalize());
  }
  for (let iu = 0; iu < segU; iu++) {
    emitEdge(grid[segV][iu], grid[segV][iu + 1], topMid.clone().sub(quadCenter).normalize());
  }
  for (let iv = 0; iv < segV; iv++) {
    emitEdge(grid[iv][0], grid[iv + 1][0], leftMid.clone().sub(quadCenter).normalize());
  }
  for (let iv = 0; iv < segV; iv++) {
    emitEdge(grid[iv][segU], grid[iv + 1][segU], rightMid.clone().sub(quadCenter).normalize());
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * U 型对折舌片（连续一体 U 槽截面沿 Y 挤出：内外两折片 + 左凸半圆折弯桥为单一封闭实体，无内部共面接缝）：
 * 全部截面坐标统一相对折弯圆心（dx 向右为正、zOff 沿背板法向），两臂向 +dx 探出面板外缘形成错落折边舌片，
 * 折弯圆心 sC 位于切口外侧 sC = panelL + rIn + edgeAir，使内弧最左点距面板切口平面恒有 edgeAir 空气隙。
 */
function foldedEdgeTabGeometry(opts: {
  panelL: number;
  panelHalfThickness: number;
  airGap: number;
  plyT: number;
  extendIn: number;
  extendOut: number;
  y0: number;
  height: number;
}): THREE.BufferGeometry {
  const { panelL, panelHalfThickness, airGap, plyT, extendIn, extendOut, y0, height } = opts;
  const rIn = panelHalfThickness + airGap;
  const rOut = rIn + plyT;
  const sC = panelL + rIn + 0.14; // 内弧最左点距面板切口平面 ≥0.09cm（含纸弓与斜角余量），绝不接触共面

  const pts: [number, number][] = []; // (dx, zOff) 相对圆心坐标
  const push = (dx: number, z: number) => pts.push([dx, z]);
  const segs = 20;

  // 1) 上臂内侧面（z = +rIn）从右端回到折弯切点 (0, +rIn)
  push(extendIn - 0.12, rIn);
  push(0, rIn);
  // 2) 内半圆弧（圆心 0,0）：角 π/2 → 3π/2 递增，经 (−rIn, 0) 左凸侧到 (0, −rIn)
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / segs;
    push(rIn * Math.cos(a), rIn * Math.sin(a));
  }
  // 3) 下臂内侧面（z = −rIn）向右到下臂右端倒角、外表面
  push(extendOut - 0.12, -rIn);
  push(extendOut, -rIn - 0.12);
  push(extendOut, -rOut + 0.12);
  push(extendOut - 0.12, -rOut);
  // 4) 下臂外侧面（z = −rOut）回到外弧起点 (0, −rOut)
  push(0, -rOut);
  // 5) 外半圆弧：角 −π/2 → −3π/2 递减，经 (−rOut, 0) 左凸侧到 (0, +rOut)
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI / 2 - (Math.PI * i) / segs;
    push(rOut * Math.cos(a), rOut * Math.sin(a));
  }
  // 6) 上臂外侧面（z = +rOut）向右回到上臂右端倒角并闭合
  push(extendIn - 0.12, rOut);
  push(extendIn, rOut - 0.12);
  push(extendIn, rIn + 0.12);

  // 映射到 THREE.Shape：(sx, sy) = (dx, -zOff)，rotateX(-π/2) 后 (x, y, z) → (x, zExtrude, zOff)
  const shape = new THREE.Shape();
  pts.forEach(([dx, z], i) => {
    if (i === 0) shape.moveTo(dx, -z);
    else shape.lineTo(dx, -z);
  });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 4,
    steps: 1,
  });
  // rotateX(-π/2): (x, y, z) → (x, z, -y) → shape.x = s - sC、z_new = -shape.y = zOff、y_new = zExtrude ∈ [0, height]
  geo.rotateX(-Math.PI / 2);
  geo.translate(sC, y0, 0);
  // 归一化 UV 便于棉纸纤维平铺
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const b = geo.boundingBox;
    normalizeShapeUV(geo, b.min.x, b.min.y, Math.max(0.01, b.max.x - b.min.x), Math.max(0.01, b.max.y - b.min.y));
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function buildPaperFolderParts(params: ParamBag | Record<string, unknown> = {}): ModelPartSpec[] {
  const l = folderLayout(params);
  const { L, H, R, t, openRad, pocketDepth } = l;
  const curl = pNum(params, 'paperCurl', 0.35, 0, 1);
  const margin = pNum(params, 'coverMargin', 0.85, 0, 2.5);
  const showTab = pBool(params, 'edgeTab', true);
  const parts: ModelPartSpec[] = [];

  // 铰链坐标系：书脊内弯圆心在原点 (x=0, z=0)，轴沿 +Y
  // 背板内面切线：z = -R，方向 +X；材料在 z ∈ [-R - t, -R]
  const backInnerOrigin = new THREE.Vector3(0, 0, -R);
  const backX = new THREE.Vector3(1, 0, 0);
  const backY = new THREE.Vector3(0, 1, 0);
  const backZ = new THREE.Vector3(0, 0, 1); // 背板内法线

  // 封面内面切点 T = (-R sinθ, +R cosθ)，切向 Xc = (cosθ, 0, sinθ)，外法线 Zc = (-sinθ, 0, cosθ)
  // 验证：T 与 Xc 垂直（dot = -R sinθcosθ + R cosθsinθ = 0）；Xc × Yc = (-sinθ, 0, cosθ) = Zc ✓；θ=0 时 T=(0,R)、Xc=(1,0)、Zc=(0,1) 合拢在背板上方
  const theta = openRad;
  const coverTangent = new THREE.Vector3(-R * Math.sin(theta), 0, R * Math.cos(theta));
  const coverX = new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
  const coverY = new THREE.Vector3(0, 1, 0);
  const coverZ = new THREE.Vector3(-Math.sin(theta), 0, Math.cos(theta));

  // 1) U 型圆折书脊：内弧 ψ 从 -π/2（背面切点 (0,-R)）递减到 ψ_end = -3π/2 + θ（封面切点 T）
  // 内弧张角 = (−π/2) − (−3π/2 + θ) = π − θ（合拢 θ=0 → 180° 半圆 U 折；θ 增大 → 张角变小，物理上正是折纸书脊展开变直）
  {
    const arcSegs = 48;
    const ySegs = 8;
    const pos: number[] = [];
    const nrm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const sweep = Math.PI - openRad;
    for (let surf = 0; surf < 2; surf++) {
      const rad = surf === 0 ? R : R + t;
      const sign = surf === 0 ? -1 : 1; // 内弧法线朝圆心（朝内腔空气），外弧背离圆心
      for (let jy = 0; jy <= ySegs; jy++) {
        const y = (jy / ySegs) * H;
        for (let ia = 0; ia <= arcSegs; ia++) {
          const u = ia / arcSegs;
          const psi = -Math.PI / 2 - u * sweep;
          const cx = Math.cos(psi);
          const sz = Math.sin(psi);
          pos.push(rad * cx, y, rad * sz);
          nrm.push(sign * cx, 0, sign * sz);
          uv.push(u, jy / ySegs);
        }
      }
      const off = surf * (arcSegs + 1) * (ySegs + 1);
      const cols = arcSegs + 1;
      for (let jy = 0; jy < ySegs; jy++) {
        for (let ia = 0; ia < arcSegs; ia++) {
          const a = off + jy * cols + ia;
          const b = a + 1;
          const c = a + cols;
          const d = c + 1;
          const hint = new THREE.Vector3(nrm[a * 3], 0, nrm[a * 3 + 2]);
          pushTriPairAuto(pos, idx, a, b, c, d, hint);
        }
      }
    }
    // 上下切口连接内外弧（用 pushOrientedQuad 保证朝 ±Y）
    const rowLen = arcSegs + 1;
    const stride = rowLen * (ySegs + 1);
    const readPos = (vi: number) => new THREE.Vector3(pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]);
    for (let ia = 0; ia < arcSegs; ia++) {
      const pOutT0 = readPos(stride + ySegs * rowLen + ia);
      const pOutT1 = readPos(stride + ySegs * rowLen + ia + 1);
      const pInT0 = readPos(ySegs * rowLen + ia);
      const pInT1 = readPos(ySegs * rowLen + ia + 1);
      pushOrientedQuad(pos, nrm, uv, idx, pOutT0, pOutT1, pInT1, pInT0, new THREE.Vector3(0, 1, 0));

      const pOutB0 = readPos(stride + ia);
      const pOutB1 = readPos(stride + ia + 1);
      const pInB0 = readPos(ia);
      const pInB1 = readPos(ia + 1);
      pushOrientedQuad(pos, nrm, uv, idx, pOutB0, pOutB1, pInB1, pInB0, new THREE.Vector3(0, -1, 0));
    }

    // 注意：上面 pushTriPairAuto 直接向 idx 追加引用原 surf 顶点索引，而 pushOrientedQuad 追加新顶点索引——两者索引体系兼容（同数组）
    const spineGeo = new THREE.BufferGeometry();
    spineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    spineGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    spineGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    spineGeo.setIndex(idx);
    pushPart(parts, 'spineFold', spineGeo, 'board', true, true);
  }

  const bow = makePanelBow(curl, L, H);

  // 2) 背板（内面顶面 = bow(s,y)，外侧面底面 = bow − t）
  {
    const gb = heightFieldPanel({
      w: L,
      h: H,
      thickness: t,
      radius: 0.48,
      segX: 26,
      segY: 30,
      heightFn: (x, y) => bow(x + L * 0.5, y + H * 0.5) - t * 0.5, // 顶面(内面) = bow，底面(外侧) = bow - t ✓
    });
    placePanelLocal(gb, L * 0.5, H * 0.5, backInnerOrigin, backX, backY, backZ);
    pushPart(parts, 'backBoard', gb, 'board', true, true);
  }

  // 3) 封面主板（内面沿 -Zc 在 z_local = bow，外表面在 z_local = bow + t：中面 = bow + t/2 → 顶面(外表面) = bow + t、底面(内面) = bow ✓）
  {
    const g = heightFieldPanel({
      w: L,
      h: H,
      thickness: t,
      radius: 0.52,
      segX: 28,
      segY: 32,
      heightFn: (x, y) => bow(x + L * 0.5, y + H * 0.5) + t * 0.5,
    });
    placePanelLocal(g, L * 0.5, H * 0.5, coverTangent, coverX, coverY, coverZ);
    pushPart(parts, 'frontCoverBoard', g, 'board', true, true);
  }

  // 封面贴图壳：外表面 = bow + t，贴图底面 = bow + t + 0.024 空气隙 → 贴图中面 = bow + t + 0.024 + artT/2
  const artFrontSegX = 24;
  const artFrontSegY = 28;
  let artGeoRef: THREE.BufferGeometry | null = null;
  {
    const availW = L - 2 * Math.max(0.35, margin);
    const availH = H - 2 * Math.max(0.35, margin * Math.SQRT2);
    const artW = Math.min(availW, availH / Math.SQRT2);
    const artH = artW * Math.SQRT2; // 严格 1:1.414（w/h = 1/√2）
    const gap = 0.024;
    const artT = 0.014;
    const cxArtS = L * 0.5;
    const cyArtY = H * 0.5;
    const g = heightFieldPanel({
      w: artW,
      h: artH,
      thickness: artT,
      radius: 0.18,
      segX: artFrontSegX,
      segY: artFrontSegY,
      heightFn: (x, y) => bow(cxArtS + x, cyArtY + y) + t + gap + artT * 0.5,
      uvWindow: [artW, artH],
    });
    placePanelLocal(g, cxArtS, cyArtY, coverTangent, coverX, coverY, coverZ);
    artGeoRef = g;
    pushPart(parts, 'coverArtwork', g, 'coverArt', false, true, 1);
  }

  // 4) 内侧风琴插袋（袋壁独立成件便于贴图/采样核验；风琴侧折、底折与锁舌合并）
  const pocketGeos: THREE.BufferGeometry[] = [];
  let pocketWallSampleHinge: THREE.Vector3[] = [];
  {
    const sP0 = R + 0.42; // 明确在书脊内弯圆切点之外
    const sP1 = L - 0.65;
    const Wp = sP1 - sP0;
    const yP0 = 0.95;
    const Hp = H * 0.365;
    const rN = Math.min(1.05, Wp * 0.08);
    const cxN = Wp * 0.52;

    const shape = new THREE.Shape();
    const cr = 0.45;
    shape.moveTo(cr, 0);
    shape.lineTo(Wp - cr, 0);
    shape.quadraticCurveTo(Wp, 0, Wp, cr);
    shape.lineTo(Wp, Hp - cr);
    shape.quadraticCurveTo(Wp, Hp, Wp - cr, Hp);
    shape.lineTo(cxN + rN, Hp);
    shape.absarc(cxN, Hp, rN, 0, -Math.PI, true); // 半圆拇指缺口向下凹
    shape.lineTo(cr, Hp);
    shape.quadraticCurveTo(0, Hp, 0, Hp - cr);
    shape.lineTo(0, cr);
    shape.quadraticCurveTo(0, 0, cr, 0);
    shape.closePath();

    const slitW = Math.min(8.6, Wp * 0.52);
    const slitH = 0.13;
    const slitY = Hp * 0.32;
    const hole = new THREE.Path();
    const hx0 = cxN - slitW * 0.5;
    const hx1 = cxN + slitW * 0.5;
    const hr = slitH * 0.5 - 0.005;
    hole.moveTo(hx0 + hr, slitY - hr);
    hole.lineTo(hx1 - hr, slitY - hr);
    hole.absarc(hx1 - hr, slitY, hr, -Math.PI / 2, Math.PI / 2, false);
    hole.lineTo(hx0 + hr, slitY + hr);
    hole.absarc(hx0 + hr, slitY, hr, Math.PI / 2, Math.PI * 1.5, false);
    hole.closePath();
    shape.holes.push(hole);

    const pocketT = 0.075;
    const b = 0.012;
    const pg = new THREE.ExtrudeGeometry(shape, {
      depth: pocketT - 2 * b,
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelOffset: -b,
      bevelSegments: 2,
      curveSegments: 20,
      steps: 1,
    });
    normalizeShapeUV(pg, 0, 0, Wp, Hp);
    pg.computeBoundingBox();
    const pgMaxLocalZ = pg.boundingBox ? pg.boundingBox.max.z : pocketT;

    // 插袋壁背面距背板局部内面的净距：取插袋区域内最大纸弓高度，确保袋壁平面处处高于弯曲背板内面 ≥ pocketDepth
    let maxBowPocket = 0;
    for (let i = 0; i <= 16; i++) {
      for (let j = 0; j <= 8; j++) {
        const s = lerp(sP0, sP1, i / 16);
        const y = lerp(yP0, yP0 + Hp, j / 8);
        maxBowPocket = Math.max(maxBowPocket, bow(s, y));
      }
    }
    // 背板局部内面 z_local = bow；背板原点在世界铰链系 (0,0,-R)，袋壁背面铰链 z = -R + maxBowPocket + pocketDepth
    const wallBackHingeZ = -R + maxBowPocket + pocketDepth;
    const wallFrontHingeZ = wallBackHingeZ + pocketT;

    // 袋壁局部 (x∈[0,Wp], y∈[0,Hp], z∈[0,pocketT]) → 铰链 (x + sP0, y + yP0, z + wallBackHingeZ)
    pg.translate(sP0, yP0, wallBackHingeZ);
    pushPart(parts, 'pocketWall', pg, 'boardInner', true, true);

    // 袋壁外表面（朝内腔一侧为 z = wallBackHingeZ 面，面向封面内面的是袋壁顶面？袋壁两面都是纸面，外侧可见面朝向封面/观者）
    // 记录铰链系下袋壁可见面（z = wallBackHingeZ 面朝向封面内面方向 +Z）的网格采样点（避开缺口与横切口）
    const samples: THREE.Vector3[] = [];
    for (let i = 2; i <= 18; i++) {
      for (let j = 1; j <= 10; j++) {
        const s = sP0 + (Wp * i) / 20;
        const y = yP0 + (Hp * j) / 12;
        if (Math.abs(s - (sP0 + cxN)) < rN + 0.2 && y > yP0 + Hp - rN - 0.2) continue;
        samples.push(new THREE.Vector3(s, y, wallBackHingeZ + pgMaxLocalZ + 0.004));
      }
    }
    pocketWallSampleHinge = samples;

    // 左右风琴侧折（连接背板内面与插袋壁背面，底/顶四点显式给定）
    const backZAt = (s: number, y: number) => -R + bow(s, y) + 0.015; // 根部贴住背板内面并留 0.015cm 胶层
    for (const side of [0, 1] as const) {
      // 真风琴 V 形折侧片：背板根部 → 中折棱 → 插袋壁背，两个半片共享折棱顶点，消除原先 p11 Z 扭斜与非折面平板
      const sRoot = side === 0 ? sP0 - 0.22 : sP1 + 0.22;
      const sWall = side === 0 ? sP0 + 0.02 : sP1 - 0.02;
      const sMid = (sRoot + sWall) * 0.5;
      const y0 = yP0;
      const y1 = yP0 + Hp - 0.08;
      const zb0 = backZAt(sRoot, y0);
      const zb1 = backZAt(sRoot, y1);
      const zw0 = wallBackHingeZ + 0.012;
      const zw1 = wallBackHingeZ + 0.012;
      const zm0 = Math.min(zw0 - 0.05, lerp(zb0, zw0, 0.5) + 0.06);
      const zm1 = Math.min(zw1 - 0.05, lerp(zb1, zw1, 0.5) + 0.06);
      const hint = new THREE.Vector3(side === 0 ? 1 : -1, 0, 0); // 朝插袋内部空腔
      pocketGeos.push(
        gussetQuadGeometry(
          new THREE.Vector3(sRoot, y0, zb0),
          new THREE.Vector3(sRoot, y1, zb1),
          new THREE.Vector3(sMid, y0, zm0),
          new THREE.Vector3(sMid, y1, zm1),
          0.035,
          hint,
        ),
        gussetQuadGeometry(
          new THREE.Vector3(sMid, y0, zm0),
          new THREE.Vector3(sMid, y1, zm1),
          new THREE.Vector3(sWall, y0, zw0),
          new THREE.Vector3(sWall, y1, zw1),
          0.035,
          hint,
        ),
      );
    }
    void wallFrontHingeZ;

    // 底部风琴折片（连接背板内面与袋壁底边）
    {
      const p00 = new THREE.Vector3(sP0, yP0, backZAt(sP0, yP0));
      const p01 = new THREE.Vector3(sP1, yP0, backZAt(sP1, yP0));
      const p10 = new THREE.Vector3(sP0, yP0 + 0.04, wallBackHingeZ + 0.01);
      const p11 = new THREE.Vector3(sP1, yP0 + 0.04, wallBackHingeZ + 0.01);
      pocketGeos.push(
        gussetQuadGeometry(p00, p10, p01, p11, 0.06, new THREE.Vector3(0, 0, 1)),
      );
    }

    // 底部折边内锁舌（贴在背板内面上方 0.03cm 空气层、向上翻起 1.35cm 的梯形舌片，位于袋底折片后方不共面）
    const tabShape = new THREE.Shape();
    const tw = Wp * 0.4;
    const th = 1.35;
    tabShape.moveTo(0.35, 0);
    tabShape.lineTo(tw - 0.35, 0);
    tabShape.lineTo(tw, th * 0.55);
    tabShape.lineTo(tw - 0.12, th);
    tabShape.lineTo(0.12, th);
    tabShape.lineTo(0, th * 0.55);
    tabShape.closePath();
    const lockGeo = new THREE.ExtrudeGeometry(tabShape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelOffset: -0.01,
      bevelSegments: 1,
      steps: 1,
    });
    normalizeShapeUV(lockGeo, 0, 0, tw, th);
    lockGeo.translate(sP0 + Wp * 0.3, yP0 + 0.05, -R + maxBowPocket + 0.03);
    pocketGeos.push(lockGeo);
  }
  pushPart(parts, 'innerPocketAssembly', mergeOwned(pocketGeos), 'boardInner', true, true);

  // 5) 外缘 U 型对折舌片（单张纸连续 U 槽截面：半圆包边环绕外切口外侧并留空气隙，内外两折片错落向外探出）
  if (showTab) {
    const yTab0 = H * 0.64;
    const tabH = 4.6;
    let maxBowTab = -Infinity;
    let minBowTab = Infinity;
    for (let j = 0; j <= 24; j++) {
      const b = bow(L, yTab0 + (tabH * j) / 24);
      maxBowTab = Math.max(maxBowTab, b);
      minBowTab = Math.min(minBowTab, b);
    }
    const maxInnerZ = -R + maxBowTab;
    const minOuterZ = -R + minBowTab - t;
    const zMidEdge = (maxInnerZ + minOuterZ) * 0.5;
    const panelHalfThickness = (maxInnerZ - minOuterZ) * 0.5;
    const tabGeo = foldedEdgeTabGeometry({
      panelL: L,
      panelHalfThickness,
      airGap: 0.04,
      plyT: 0.05,
      extendIn: 1.85,
      extendOut: 2.3,
      y0: yTab0,
      height: tabH,
    });
    tabGeo.translate(0, 0, zMidEdge);
    pushPart(parts, 'foldedEdgeTab', tabGeo, 'board', true, true);
  }

  // 6) 统一刚体变换矩阵 M = T(dx, dy, dz) · Ry(yaw)：几何体与采样点共享同一矩阵，绝无偏差
  {
    const rot = new THREE.Matrix4().makeRotationY(l.localYawRad);
    for (const p of parts) p.geometry.applyMatrix4(rot);

    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const p of parts) {
      const pos = p.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        box.expandByPoint(v);
      }
    }
    const dx = -(box.min.x + box.max.x) * 0.5;
    const dz = -(box.min.z + box.max.z) * 0.5;
    const dy = -box.min.y;

    for (const p of parts) {
      p.geometry.translate(dx, dy, dz);
      p.geometry.computeBoundingBox();
      p.geometry.computeBoundingSphere();
    }
    if (artGeoRef) {
      const pos = artGeoRef.getAttribute('position') as THREE.BufferAttribute;
      const frontCount = (artFrontSegX + 1) * (artFrontSegY + 1);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < frontCount; i += 2) {
        pts.push(new THREE.Vector3().fromBufferAttribute(pos, i));
      }
      artGeoRef.userData.samplePoints = pts;
    }
    for (const p of parts) {
      if (p.key === 'pocketWall') {
        p.geometry.userData.samplePoints = pocketWallSampleHinge.map((pt) => pt.clone().applyMatrix4(rot).add(new THREE.Vector3(dx, dy, dz)));
      }
    }
  }
  return parts;
}

function pushTriPairAuto(pos: number[], idx: number[], a: number, b: number, c: number, d: number, nHint: THREE.Vector3): void {
  const read = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const pA = read(a);
  const pB = read(b);
  const pD = read(d);
  const n1 = new THREE.Vector3().subVectors(pB, pA).cross(new THREE.Vector3().subVectors(pD, pA));
  if (n1.dot(nHint) >= 0) {
    idx.push(a, b, d, a, d, c);
  } else {
    idx.push(a, d, b, a, c, d);
  }
}

export function computeRetroFolderBounds(
  modelId: string,
  params: Record<string, unknown> = {},
): LocalBounds | null {
  let parts: ModelPartSpec[] = [];
  if (modelId === RETRO_COMPUTER_ID) parts = buildRetroComputerParts(params);
  else if (modelId === PAPER_FOLDER_ID) parts = buildPaperFolderParts(params);
  else return null;

  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const p of parts) {
    const pos = p.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      box.expandByPoint(v);
    }
    p.geometry.dispose();
  }
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const r3 = (n: number) => Number(n.toFixed(3));
  return {
    min: [r3(box.min.x), r3(box.min.y), r3(box.min.z)],
    max: [r3(box.max.x), r3(box.max.y), r3(box.max.z)],
    size: [r3(size.x), r3(size.y), r3(size.z)],
    center: [r3(center.x), r3(center.y), r3(center.z)],
  };
}

// ───────────────────────── React 组件与材质（createElement，无 JSX） ─────────────────────────

function RetroComputerComponent({ params, slots }: ModelRenderProps): JSX.Element {
  const bodyHex = resolveRetroBodyHex(pStr(params, 'bodyColor', 'cream'));
  const width = pNum(params, 'width', 28, 24, 32);
  const height = pNum(params, 'height', 32.4, 28, 38);
  const depth = pNum(params, 'depth', 22.5, 18, 28);
  const curve = pNum(params, 'screenCurve', 0.55, 0, 1.2);
  const knobAngle = pNum(params, 'knobAngle', 115, 0, 300);
  const roughness = pNum(params, 'bodyRoughness', 0.36, 0.2, 0.75);
  const brightness = pNum(params, 'screenBrightness', 1, 0, 2);
  const powerLed = pBool(params, 'powerLed', true);

  const parts = useModelParts(
    () => buildRetroComputerParts(params),
    [width, height, depth, curve, knobAngle],
  );

  const screenTex = slotTextureOf(slots, 'screen');
  const screenOpacity = slotOpacityOf(slots, 'screen');
  const isNight = bodyHex.toLowerCase() === RETRO_BODY_HEX.night;

  const materials = useDisposableRecord<Record<string, THREE.Material>>(
    () => {
      const absBumpBody = cloneAbsBump(0.35);
      const body = new THREE.MeshPhysicalMaterial({
        color: bodyHex,
        metalness: 0,
        roughness,
        ior: 1.47,
        clearcoat: isNight ? 0.22 : 0.16,
        clearcoatRoughness: isNight ? 0.28 : 0.32,
        specularIntensity: 0.52,
        bumpMap: absBumpBody,
        bumpScale: 0.0045,
        envMapIntensity: 1.02,
      });
      body.addEventListener('dispose', () => absBumpBody.dispose());

      const plinth = new THREE.MeshPhysicalMaterial({
        color: shadeHex(bodyHex, 0.93),
        metalness: 0,
        roughness: Math.min(0.85, roughness + 0.05),
        clearcoat: 0.12,
        clearcoatRoughness: 0.35,
        envMapIntensity: 1.0,
      });

      const bezel = new THREE.MeshPhysicalMaterial({
        color: isNight ? '#111216' : '#25262b',
        metalness: 0,
        roughness: 0.42,
        clearcoat: 0.25,
        clearcoatRoughness: 0.25,
        envMapIntensity: 0.95,
      });

      const tubeGlass = new THREE.MeshPhysicalMaterial({
        color: '#101116',
        metalness: 0,
        roughness: 0.12,
        clearcoat: 1,
        clearcoatRoughness: 0.07,
        specularIntensity: 0.8,
        envMapIntensity: 1.15,
      });

      const dark = new THREE.MeshPhysicalMaterial({
        color: '#1b1c21',
        metalness: 0,
        roughness: 0.48,
        clearcoat: 0.15,
        envMapIntensity: 0.9,
      });

      const rubber = new THREE.MeshStandardMaterial({
        color: '#15161a',
        roughness: 0.88,
        metalness: 0,
      });

      const metal = new THREE.MeshPhysicalMaterial({
        color: '#cbc8c0',
        metalness: 0.9,
        roughness: 0.26,
        envMapIntensity: 1.3,
      });

      const knob = new THREE.MeshPhysicalMaterial({
        color: isNight ? '#3c3e47' : '#2b2c33',
        metalness: 0.05,
        roughness: 0.38,
        clearcoat: 0.2,
        envMapIntensity: 1.0,
      });

      const indicator = new THREE.MeshStandardMaterial({
        color: '#efe8d8',
        roughness: 0.5,
        metalness: 0,
      });

      const badge = new THREE.MeshPhysicalMaterial({
        color: shadeHex(bodyHex, isNight ? 1.35 : 0.86),
        roughness: roughness + 0.08,
        metalness: 0,
        clearcoat: 0.1,
      });

      const led = new THREE.MeshPhysicalMaterial({
        color: powerLed ? '#b9f596' : '#3b5240',
        emissive: powerLed ? new THREE.Color('#8bf064') : new THREE.Color('#000000'),
        emissiveIntensity: powerLed ? 1.7 : 0,
        roughness: 0.18,
        clearcoat: 1,
      });

      const screen = createScreenMaterial(screenTex, brightness, {
        roughness: 0.13,
        opacity: screenOpacity,
        emissive: true,
      });

      return {
        body,
        plinth,
        bezel,
        tubeGlass,
        screen,
        dark,
        rubber,
        metal,
        knob,
        indicator,
        badge,
        led,
      };
    },
    [bodyHex, roughness, isNight, screenTex, brightness, screenOpacity, powerLed],
  );

  return createElement(
    'group',
    null,
    parts.map((part) =>
      createElement('mesh', {
        key: part.key,
        geometry: part.geometry,
        material: materials[part.materialKey] ?? materials.body,
        castShadow: part.castShadow ?? false,
        receiveShadow: part.receiveShadow ?? false,
        renderOrder: part.renderOrder ?? 0,
      }),
    ),
  );
}

export const RETRO_COMPUTER_MODEL: ModelDefinition = {
  id: RETRO_COMPUTER_ID,
  name: 'Retro CRT All-in-One',
  nameZh: '复古 CRT 一体机',
  category: 'device',
  tags: ['复古电脑', 'CRT', '一体机', '软驱', '怀旧数码', 'designminis', '桌面电脑'],
  blurb: '厚圆角 ABS 机身抱着微凸球面 CRT 屏，软驱与滚花旋钮留住桌面旧时光。',
  defaultTransform: {
    position: [0, 0.05, 0],
    rotation: [0, -20, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 120,
  slots: [
    {
      id: 'screen',
      label: 'CRT 屏幕',
      accept: 'both',
      aspect: RETRO_SCREEN_ASPECT,
      emissive: true,
      roughness: 0.13,
    },
  ],
  params: [
    {
      key: 'bodyColor',
      label: '机身配色',
      type: 'select',
      default: 'cream',
      group: '配色',
      options: [
        { value: 'cream', label: '奶油白' },
        { value: 'night', label: '暗夜黑' },
        { value: 'peach', label: '蜜桃粉' },
        { value: 'mint', label: '薄荷绿' },
      ],
    },
    { key: 'width', label: '机身宽度', type: 'slider', default: 28, min: 24, max: 32, step: 0.5, unit: 'cm', group: '尺寸' },
    { key: 'height', label: '整机高度', type: 'slider', default: 32.4, min: 28, max: 38, step: 0.2, unit: 'cm', group: '尺寸' },
    { key: 'depth', label: '机身纵深', type: 'slider', default: 22.5, min: 18, max: 28, step: 0.5, unit: 'cm', group: '尺寸' },
    { key: 'screenCurve', label: '屏幕球面弧度', type: 'slider', default: 0.55, min: 0, max: 1.2, step: 0.01, unit: 'cm', group: '屏幕' },
    { key: 'screenBrightness', label: '屏幕亮度', type: 'slider', default: 1, min: 0, max: 2, step: 0.05, group: '屏幕' },
    { key: 'knobAngle', label: '音量旋钮角度', type: 'slider', default: 115, min: 0, max: 300, step: 1, unit: '°', group: '细节' },
    { key: 'bodyRoughness', label: 'ABS 表面粗糙度', type: 'slider', default: 0.36, min: 0.2, max: 0.75, step: 0.01, group: '材质' },
    { key: 'powerLed', label: '电源指示灯', type: 'toggle', default: true, group: '细节' },
  ],
  Component: RetroComputerComponent,
};

function PaperFolderComponent({ params, slots }: ModelRenderProps): JSX.Element {
  const finishKey = pStr(params, 'paperFinish', 'matte');
  const paperColor = pStr(params, 'paperColor', FOLDER_DEFAULT_PAPER_HEX);
  const openAngle = pNum(params, 'openAngle', FOLDER_DEFAULT_OPEN_DEG, 0, 135);
  const panelWidth = pNum(params, 'panelWidth', FOLDER_DEFAULT_L, 17, 26);
  const height = pNum(params, 'height', FOLDER_DEFAULT_H, 22, 34);
  const pocketDepth = pNum(params, 'pocketDepth', 0.82, 0.4, 1.3);
  const paperCurl = pNum(params, 'paperCurl', 0.35, 0, 1);
  const coverMargin = pNum(params, 'coverMargin', 0.85, 0, 2.5);
  const edgeTab = pBool(params, 'edgeTab', true);
  const fiberRelief = pNum(params, 'fiberRelief', 0.55, 0, 1.2);

  const parts = useModelParts(
    () => buildPaperFolderParts(params),
    [panelWidth, height, openAngle, pocketDepth, paperCurl, coverMargin, edgeTab],
  );

  const coverTex = slotTextureOf(slots, 'cover');
  const coverOpacity = slotOpacityOf(slots, 'cover');

  const materials = useDisposableRecord<Record<string, THREE.MeshPhysicalMaterial>>(
    () => {
      const L = panelWidth;
      const H = height;
      const tile = 1 / 8.5; // 8.5cm 一张棉纤维瓦片
      const fin = FOLDER_FINISH[finishKey] ?? FOLDER_FINISH.matte;
      const nScale = (0.22 + fiberRelief * 0.45) * fin.fiberBoost;

      const board = new THREE.MeshPhysicalMaterial({
        color: paperColor,
        metalness: 0,
        roughness: fin.rough,
        diffuseRoughness: fin.diffRough,
        sheen: fin.sheen,
        sheenRoughness: 0.92,
        sheenColor: new THREE.Color('#fff8ec'),
        specularIntensity: 0.14,
        envMapIntensity: 0.62,
      });
      applyCottonMaps(board, L * tile, H * tile, 0, 0, nScale);

      // 内侧插袋采用偏暖的暗一档棉纸色（替代原先偏白的 innerTint），拉开与背板内面的明度差
      const boardInnerHex = new THREE.Color(paperColor)
        .lerp(new THREE.Color('#c8b79c'), fin.innerShade)
        .getHexString();
      const boardInner = new THREE.MeshPhysicalMaterial({
        color: `#${boardInnerHex}`,
        metalness: 0,
        roughness: fin.rough,
        diffuseRoughness: fin.diffRough,
        sheen: fin.sheen * 0.7,
        sheenRoughness: 0.92,
        sheenColor: new THREE.Color('#fff8ec'),
        specularIntensity: 0.11,
        envMapIntensity: 0.58,
      });
      applyCottonMaps(boardInner, L * tile, H * tile, 0.13, 0.07, nScale);

      const availW = L - 2 * Math.max(0.35, coverMargin);
      const availH = H - 2 * Math.max(0.35, coverMargin * Math.SQRT2);
      const artW = Math.min(availW, availH / Math.SQRT2);
      const artH = artW * Math.SQRT2;
      const uSpan = artW / L;
      const vSpan = artH / H;
      const u0 = 0.5 - uSpan * 0.5;
      const v0 = 0.5 - vSpan * 0.5;
      const coverArt = new THREE.MeshPhysicalMaterial({
        color: coverTex ? '#ffffff' : paperColor,
        map: coverTex,
        metalness: 0,
        roughness: fin.rough,
        diffuseRoughness: fin.diffRough,
        sheen: fin.sheen * 0.8,
        sheenRoughness: 0.92,
        sheenColor: new THREE.Color('#fff8ec'),
        specularIntensity: 0.14,
        envMapIntensity: 0.62,
        transparent: coverOpacity < 0.999,
        opacity: coverOpacity,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      applyCottonMaps(
        coverArt,
        uSpan * L * tile,
        vSpan * H * tile,
        u0 * L * tile,
        v0 * H * tile,
        nScale * 0.9,
      );

      return { board, boardInner, coverArt };
    },
    [paperColor, finishKey, panelWidth, height, coverMargin, fiberRelief, coverTex, coverOpacity],
  );

  return createElement(
    'group',
    null,
    parts.map((part) =>
      createElement('mesh', {
        key: part.key,
        geometry: part.geometry,
        material: materials[part.materialKey] ?? materials.board,
        castShadow: part.castShadow ?? false,
        receiveShadow: part.receiveShadow ?? false,
        renderOrder: part.renderOrder ?? 0,
      }),
    ),
  );
}

export const PAPER_FOLDER_MODEL: ModelDefinition = {
  id: PAPER_FOLDER_ID,
  name: 'Cotton Paper Presentation Folder',
  nameZh: '棉纸双折文件夹',
  category: 'print',
  tags: ['文件夹', '纸文件夹', '封套', '插袋', '舌片', '棉纸', '双折', '品牌提案'],
  blurb: '圆折书脊带风琴插袋与对折舌片，棉纸纤维哑光触感，封面与开合角随心呈现。',
  defaultTransform: {
    position: [0, 0.05, 0],
    rotation: [0, -20, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 112,
  slots: [
    {
      id: 'cover',
      label: '封面贴图',
      accept: 'image',
      aspect: PAPER_FOLDER_SLOT_ASPECT,
      roughness: 0.88,
    },
  ],
  params: [
    {
      key: 'openAngle',
      label: '开合角度',
      type: 'slider',
      default: FOLDER_DEFAULT_OPEN_DEG,
      min: 0,
      max: 135,
      step: 1,
      unit: '°',
        group: '结构',
    },
    {
      key: 'panelWidth',
      label: '单页宽度',
      type: 'slider',
      default: FOLDER_DEFAULT_L,
      min: 17,
      max: 26,
      step: 0.2,
      unit: 'cm',
      group: '尺寸',
    },
    {
      key: 'height',
      label: '文件夹高度',
      type: 'slider',
      default: FOLDER_DEFAULT_H,
      min: 22,
      max: 34,
      step: 0.2,
      unit: 'cm',
      group: '尺寸',
    },
    {
      key: 'pocketDepth',
      label: '插袋容量深度',
      type: 'slider',
      default: 0.82,
      min: 0.4,
      max: 1.3,
      step: 0.02,
      unit: 'cm',
      group: '结构',
    },
    { key: 'edgeTab', label: '对折标签舌片', type: 'toggle', default: true, group: '结构' },
    { key: 'paperCurl', label: '纸张自然微弓', type: 'slider', default: 0.35, min: 0, max: 1, step: 0.01, group: '纸性' },
    {
      key: 'coverMargin',
      label: '封面留白边距',
      type: 'slider',
      default: 0.85,
      min: 0,
      max: 2.5,
      step: 0.05,
      unit: 'cm',
      group: '印刷',
    },
    {
      key: 'paperFinish',
      label: '纸张工艺',
      type: 'select',
      default: 'matte',
      group: '材质',
      options: [
        { value: 'matte', label: '棉纸哑光' },
        { value: 'kraft', label: '牛皮粗纹' },
        { value: 'velvet', label: '丝绒触感' },
        { value: 'recycled', label: '再生纤维' },
      ],
    },
    { key: 'paperColor', label: '纸张颜色', type: 'color', default: FOLDER_DEFAULT_PAPER_HEX, group: '材质' },
    { key: 'fiberRelief', label: '棉纤维凹凸感', type: 'slider', default: 0.55, min: 0, max: 1.2, step: 0.05, group: '材质' },
  ],
  Component: PaperFolderComponent,
};
