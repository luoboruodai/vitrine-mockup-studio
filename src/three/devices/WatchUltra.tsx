/**
 * device-watch-ultra — 49mm 运动手表
 * 钛金属方圆表壳 + 橙圈数码表冠 + 行动按钮
 * 双支闭环佩戴结构：两条实厚表带分别嵌接上下表耳，在腕背由对应五金/搭扣闭合成环（无跨表壳伪弦、无飘带碎片）。
 * - ocean：连续纵向波浪管纹（沿曲面扫掠一体成型）+ 真实椭圆冲孔 + 钛合金针扣与表圈
 * - loop：细密尼龙编织法线 + 过毛/毛面魔术贴搭扣 + 一体织带提拉袢
 * - leather：植鞣革粒面 + 两侧虚线车线 + 椭圆冲孔 + 金属表扣与双皮圈
 */

import React from 'react';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  SCREEN_LAYER_GAP,
  ScreenPlane,
  colorParam,
  createPillGeometry,
  createSlabGeometry,
  numParam,
  roundedRectShape,
  slotRoughness,
  slotTexture,
  strParam,
  useDisposable,
  useDisposableList,
  usePhysicalMaterial,
  usePreset,
  useStandardMaterial,
} from './shared';

const CASE_W = 4.4;
const CASE_H = 4.9;
const CASE_D = 1.4;
const FACE_W = 3.65;
const FACE_H = FACE_W * 1.2;
const FACE_R = 0.95;
const CRYSTAL_D = 0.08;
const CRYSTAL_FRONT_Z = CASE_D / 2 + 0.045;
const FACE_SCREEN_Z = CRYSTAL_FRONT_Z + SCREEN_LAYER_GAP;
const ORANGE = '#ff5a1f';
const WRIST_CENTER = new THREE.Vector3(0, 4.55, -1.15);
const WORLD_X = new THREE.Vector3(1, 0, 0);

const CASE_COLORS: Record<string, string> = {
  'titanium-natural': '#a69f94',
  'space-black': '#2c2d32',
  'desert-titanium': '#c2a88d',
};

type BandStyle = 'ocean' | 'loop' | 'leather';
type BandMaterialKey = 'band' | 'metal' | 'dark' | 'stitch' | 'accent';

export interface WatchBandPart {
  key: string;
  geometry: THREE.BufferGeometry;
  materialKey: BandMaterialKey;
  useEdge?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

interface StrapHole {
  x: number;
  s: number;
  rx: number;
  rs: number;
}

export interface WatchBandAssembly {
  style: BandStyle;
  parts: WatchBandPart[];
  strapParts: [WatchBandPart, WatchBandPart];
  holeCount: number;
  liftY: number;
  dispose: () => void;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function smooth01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function ensureIndex(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.getIndex()) {
    const n = g.getAttribute('position').count;
    const arr = new Uint32Array(n);
    for (let i = 0; i < n; i++) arr[i] = i;
    g.setIndex(new THREE.BufferAttribute(arr, 1));
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function outwardNormalFor(point: THREE.Vector3, tangent: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  out.crossVectors(WORLD_X, tangent).normalize();
  const radial = new THREE.Vector3().subVectors(point, WRIST_CENTER);
  if (out.dot(radial) < 0) out.negate();
  return out;
}

/** 由 (x 横向, s 弧长) 二维轮廓 + 精确椭圆孔三角化后自适应共形细分并映射到曲面上，生成上下表面、切口壁与冲孔内壁 */
function buildCurvedStrapGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  length: number,
  widthAt: (t: number) => number,
  thickness: number,
  holes: readonly StrapHole[],
  uvScale = 0.5,
  crownAmp = 0,
  targetEdge = 0.3,
): THREE.BufferGeometry {
  const nx = 32;
  const ns = Math.max(56, Math.ceil(length / Math.max(0.065, targetEdge * 0.26)));
  const cols = nx + 1;
  const total = (ns + 1) * cols;
  const px = new Float64Array(total);
  const ps = new Float64Array(total);
  for (let i = 0; i <= ns; i++) {
    const s = (length * i) / ns;
    const halfW = widthAt(i / ns) * 0.5;
    for (let j = 0; j <= nx; j++) {
      const id = i * cols + j;
      px[id] = (j / nx - 0.5) * halfW * 2;
      ps[id] = s;
    }
  }
  const holeCell = new Uint8Array(ns * nx);
  for (let i = 0; i < ns; i++) for (let j = 0; j < nx; j++) {
    const a = i * cols + j, d = (i + 1) * cols + j + 1;
    const xc = (px[a] + px[d]) * 0.5, sc = (ps[a] + ps[d]) * 0.5;
    for (const h of holes) {
      if (Math.pow((xc - h.x) / h.rx, 2) + Math.pow((sc - h.s) / h.rs, 2) < 1) { holeCell[i * nx + j] = 1; break; }
    }
  }
  const cellState = (i: number, j: number) => (i < 0 || i >= ns || j < 0 || j >= nx ? 0 : holeCell[i * nx + j]);
  for (let i = 1; i < ns; i++) for (let j = 1; j < nx; j++) {
    const id = i * cols + j;
    const st = [cellState(i, j), cellState(i - 1, j), cellState(i, j - 1), cellState(i - 1, j - 1)];
    if (!st.some((v) => v === 1) || !st.some((v) => v === 0)) continue;
    let bestH: StrapHole | null = null, bestQ = Infinity;
    for (const h of holes) {
      const q = Math.hypot((px[id] - h.x) / h.rx, (ps[id] - h.s) / h.rs);
      if (q < bestQ) { bestQ = q; bestH = h; }
    }
    if (bestH && bestQ > 1e-5) {
      const blend = 0.85;
      px[id] += ((bestH.x + (px[id] - bestH.x) / bestQ) - px[id]) * blend;
      ps[id] += ((bestH.s + (ps[id] - bestH.s) / bestQ) - ps[id]) * blend;
    }
  }

  // 顶点注册表按 (参数网格 id, 层 0/1) 唯一索引，上下表面、外切口与冲孔壁共享同一顶点 ID
  const posArr: number[] = [];
  const uvArr: number[] = [];
  const vMap = new Map<string, number>();
  const vIndex = (pid: number, layer: 0 | 1): number => {
    const key = pid + ':' + layer;
    let idx = vMap.get(key);
    if (idx !== undefined) return idx;
    const x = px[pid], s = THREE.MathUtils.clamp(ps[pid], 0, length);
    const t = clamp01(s / length);
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const n = outwardNormalFor(p, tan, new THREE.Vector3());
    const crown = crownAmp * (1 - Math.pow((2 * x) / widthAt(t), 2));
    const off = layer === 0 ? thickness * 0.5 + crown : -thickness * 0.5;
    const q = p.clone().addScaledVector(WORLD_X, x).addScaledVector(n, off);
    idx = posArr.length / 3;
    posArr.push(q.x, q.y, q.z);
    uvArr.push(x * uvScale, s * uvScale);
    vMap.set(key, idx);
    return idx;
  };
  const idxArr: number[] = [];
  const pTmp = (idx: number) => new THREE.Vector3().fromArray(posArr, idx * 3);
  const pushTriRef = (ia: number, ib: number, ic: number, ref: THREE.Vector3, required: boolean) => {
    const a = pTmp(ia), b = pTmp(ib), c = pTmp(ic);
    const fn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (fn.lengthSq() < 1e-12) { if (required) return false; return false; }
    if (fn.dot(ref) < 0) idxArr.push(ia, ic, ib); else idxArr.push(ia, ib, ic);
    return true;
  };

  const quadLoops: Array<[number, number, number, number]> = [];
  for (let i = 0; i < ns; i++) for (let j = 0; j < nx; j++) {
    if (holeCell[i * nx + j]) continue;
    const a = i * cols + j, b = (i + 1) * cols + j, c = (i + 1) * cols + j + 1, d = i * cols + j + 1;
    const loop: [number, number, number, number] = handSign(curve) > 0 ? [a, b, c, d] : [a, d, c, b];
    quadLoops.push(loop);
    const nUp = new THREE.Vector3();
    for (const q of loop) {
      const f = curve.getTangentAt(clamp01(ps[q] / length)).normalize();
      nUp.add(outwardNormalFor(curve.getPointAt(clamp01(ps[q] / length)), f, new THREE.Vector3()));
    }
    nUp.normalize();
    const nDn = nUp.clone().negate();
    pushTriRef(vIndex(loop[0], 0), vIndex(loop[1], 0), vIndex(loop[2], 0), nUp, true);
    pushTriRef(vIndex(loop[0], 0), vIndex(loop[2], 0), vIndex(loop[3], 0), nUp, true);
    pushTriRef(vIndex(loop[0], 1), vIndex(loop[2], 1), vIndex(loop[1], 1), nDn, true);
    pushTriRef(vIndex(loop[0], 1), vIndex(loop[3], 1), vIndex(loop[2], 1), nDn, true);
  }
  const faceIndexCount = idxArr.length;

  const edges = new Map<string, { count: number; a: number; b: number; c: THREE.Vector3 }>();
  for (const loop of quadLoops) {
    const c = new THREE.Vector3();
    for (const pid of loop) c.add(vIndexPosRead(posArr, vMap, pid, 0));
    c.multiplyScalar(0.25);
    for (const [pa, pb] of [[loop[0], loop[1]], [loop[1], loop[2]], [loop[2], loop[3]], [loop[3], loop[0]]] as const) {
      const key = pa < pb ? pa + '_' + pb : pb + '_' + pa;
      const cur = edges.get(key);
      if (cur) cur.count++;
      else edges.set(key, { count: 1, a: pa, b: pb, c });
    }
  }
  for (const e of edges.values()) {
    if (e.count !== 1) continue;
    const ta = vIndex(e.a, 0), tb = vIndex(e.b, 0), ba = vIndex(e.a, 1), bb = vIndex(e.b, 1);
    const hint = new THREE.Vector3().addVectors(pTmp(ta), pTmp(tb)).multiplyScalar(0.5).sub(e.c).normalize();
    pushTriRef(ta, tb, bb, hint, false);
    pushTriRef(ta, bb, ba, hint, false);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.setIndex(idxArr);
  geo.addGroup(0, faceIndexCount, 0);
  geo.addGroup(faceIndexCount, idxArr.length - faceIndexCount, 1);
  geo.computeVertexNormals();
  return ensureIndex(geo);
}

function handSign(curve: THREE.Curve<THREE.Vector3>): number {
  const p = curve.getPointAt(0.5), t = curve.getTangentAt(0.5).normalize();
  return new THREE.Vector3().crossVectors(WORLD_X, t).dot(outwardNormalFor(p, t, new THREE.Vector3())) >= 0 ? 1 : -1;
}

function vIndexPosRead(pos: number[], map: Map<string, number>, pid: number, layer: 0 | 1): THREE.Vector3 {
  const idx = map.get(pid + ':' + layer)!;
  return new THREE.Vector3().fromArray(pos, idx * 3);
}

/** 圆角矩形环板（五金扣框、表带圈、表耳套箍通用；中心在原点，厚度沿局部 Z） */
function ringSlabGeometry(
  wOut: number,
  hOut: number,
  rOut: number,
  wIn: number,
  hIn: number,
  rIn: number,
  depth: number,
  bevel = 0.025,
): THREE.BufferGeometry {
  const b = Math.min(bevel, depth * 0.35, (wOut - wIn) * 0.2, (hOut - hIn) * 0.2);
  const outer = roundedRectShape(wOut, hOut, rOut);
  outer.holes.push(roundedRectShape(wIn, hIn, rIn));
  const raw = new THREE.ExtrudeGeometry(outer, {
    depth: Math.max(0.01, depth - 2 * b),
    bevelEnabled: b > 1e-4,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 14,
    steps: 1,
  });
  raw.center();
  const creased = toCreasedNormals(raw, Math.PI / 3);
  if (creased !== raw) raw.dispose();
  const indexed = mergeVertices(creased, 1e-4);
  creased.dispose();
  return ensureIndex(indexed);
}

/** 圆截面闭环端盖管（波浪筋一体收口，无开口腔体与 Frenet 翻转） */
function closedCordGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  radiusAt: (t: number) => number,
  steps = 96,
  radial = 10,
  normalHint?: THREE.Vector3,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let prevT = curve.getTangentAt(0).normalize();
  let n = (normalHint ? normalHint.clone() : new THREE.Vector3(1, 0, 0));
  n.addScaledVector(prevT, -n.dot(prevT));
  if (n.lengthSq() < 1e-6) n.set(1, 0, 0);
  n.normalize();

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    n.addScaledVector(tan, -n.dot(tan)).normalize();
    const b = new THREE.Vector3().crossVectors(tan, n).normalize();
    const r = radiusAt(t);
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const x = p.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * r;
      const y = p.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * r;
      const z = p.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * r;
      positions.push(x, y, z);
      uvs.push(t, j / radial);
    }
    prevT = tan;
  }
  void prevT;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < radial; j++) {
      const jn = (j + 1) % radial;
      const a = i * radial + j;
      const d = i * radial + jn;
      const c = (i + 1) * radial + j;
      const e = (i + 1) * radial + jn;
      indices.push(a, c, e, a, e, d);
    }
  }
  const capStart = positions.length / 3;
  const p0 = curve.getPointAt(0);
  positions.push(p0.x, p0.y, p0.z);
  uvs.push(0, 0.5);
  const capEnd = positions.length / 3;
  const p1 = curve.getPointAt(1);
  positions.push(p1.x, p1.y, p1.z);
  uvs.push(1, 0.5);
  const emitChecked = (ia: number, ib: number, ic: number, hint: THREE.Vector3) => {
    const a = new THREE.Vector3().fromArray(positions, ia * 3);
    const b = new THREE.Vector3().fromArray(positions, ib * 3);
    const c = new THREE.Vector3().fromArray(positions, ic * 3);
    const fn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (fn.dot(hint) >= 0) indices.push(ia, ib, ic);
    else indices.push(ia, ic, ib);
  };
  const t0 = curve.getTangentAt(0).multiplyScalar(-1);
  const t1 = curve.getTangentAt(1);
  for (let j = 0; j < radial; j++) {
    const jn = (j + 1) % radial;
    emitChecked(capStart, jn, j, t0);
    emitChecked(capEnd, steps * radial + j, steps * radial + jn, t1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return ensureIndex(geo);
}

function matrixOf(pos: THREE.Vector3, quat?: THREE.Quaternion): THREE.Matrix4 {
  return new THREE.Matrix4().compose(pos, quat || new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
}

function pushBaked(parts: WatchBandPart[], key: string, geometry: THREE.BufferGeometry, materialKey: BandMaterialKey, m?: THREE.Matrix4, useEdge = false): void {
  if (m) geometry.applyMatrix4(m);
  ensureIndex(geometry);
  parts.push({ key, geometry, materialKey, useEdge, castShadow: materialKey !== 'stitch', receiveShadow: true });
}

function masterBandCurve(): THREE.CatmullRomCurve3 {
  const pts = [
    [0, 7.24, 0.78],
    [0, 7.92, 0.34],
    [0, 8.22, -0.45],
    [0, 8.0, -1.65],
    [0, 7.15, -2.72],
    [0, 6.05, -3.2],
    [0, 4.8, -3.32],
    [0, 3.45, -3.22],
    [0, 2.15, -2.76],
    [0, 1.05, -2.0],
    [0, 0.52, -1.12],
    [0, 0.46, -0.18],
    [0, 0.98, 0.52],
    [0, 1.55, 0.78],
    [0, 2.06, 0.78],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  c.arcLengthDivisions = 800;
  c.updateArcLengths();
  return c;
}

function closestMasterS(master: THREE.CatmullRomCurve3, target: THREE.Vector3): number {
  const L = master.getLength();
  let bestS = 0;
  let bestD = Infinity;
  for (let i = 0; i <= 1600; i++) {
    const s = (i / 1600) * L;
    const d = master.getPointAt(s / L).distanceToSquared(target);
    if (d < bestD) { bestD = d; bestS = s; }
  }
  return bestS;
}

function sampleMasterSubcurve(master: THREE.CatmullRomCurve3, sFrom: number, sTo: number, offsetFn: (s: number) => number): THREE.CatmullRomCurve3 {
  const L = master.getLength();
  const n = Math.max(48, Math.ceil(Math.abs(sTo - sFrom) / 0.1));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const s = sFrom + ((sTo - sFrom) * i) / n;
    const u = clamp01(s / L);
    const p = master.getPointAt(u);
    const t = master.getTangentAt(u).normalize();
    const normal = outwardNormalFor(p, t, new THREE.Vector3());
    pts.push(p.addScaledVector(normal, offsetFn(s)));
  }
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  c.arcLengthDivisions = 600;
  c.updateArcLengths();
  return c;
}

function localArcForMasterS(curve: THREE.Curve<THREE.Vector3>, master: THREE.CatmullRomCurve3, sMaster: number): number {
  const Lm = master.getLength();
  const target = master.getPointAt(clamp01(sMaster / Lm));
  let a = 0, b = 1;
  for (let i = 0; i < 32; i++) {
    const m1 = a + (b - a) / 3;
    const m2 = b - (b - a) / 3;
    if (curve.getPointAt(m1).distanceToSquared(target) < curve.getPointAt(m2).distanceToSquared(target)) b = m2;
    else a = m1;
  }
  const u = (a + b) * 0.5;
  return u * curve.getLength();
}

function curveFrame(curve: THREE.Curve<THREE.Vector3>, sLocal: number): { p: THREE.Vector3; t: THREE.Vector3; n: THREE.Vector3; basis: THREE.Matrix4 } {
  const len = curve.getLength();
  const u = clamp01(sLocal / len);
  const p = curve.getPointAt(u);
  const t = curve.getTangentAt(u).normalize();
  const n = outwardNormalFor(p, t, new THREE.Vector3());
  const ex = new THREE.Vector3().crossVectors(t, n).normalize();
  const basis = new THREE.Matrix4().makeBasis(ex, t, n);
  return { p, t, n, basis };
}

function subCurveOnOuterSurface(curve: THREE.Curve<THREE.Vector3>, s0: number, s1: number, offset: number): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  const lo = Math.min(s0, s1), hi = Math.max(s0, s1);
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const s = lo + ((hi - lo) * i) / n;
    const f = curveFrame(curve, s);
    pts.push(f.p.clone().addScaledVector(f.n, offset));
  }
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

/** 构建三种表带及全部扣具（几何全部烘焙到手表局部空间，与 React 渲染完全一致） */
export function buildWatchBandAssembly(styleInput: string): WatchBandAssembly {
  const style: BandStyle = styleInput === 'leather' ? 'leather' : styleInput === 'loop' ? 'loop' : 'ocean';
  const hA = style === 'leather' ? 0.17 : style === 'loop' ? 0.19 : 0.21;
  const hB = hA;
  const master = masterBandCurve();
  const Lm = master.getLength();
  const overlapCenter = closestMasterS(master, new THREE.Vector3(0, 4.75, -3.3));
  const sAEnd = overlapCenter + 2.0;
  const sBEnd = overlapCenter - 2.4;
  const layerOffset = (hA + hB) * 0.5 + 0.018;
  const ramp = 1.4;

  const curveA = sampleMasterSubcurve(master, 0, sAEnd, () => 0);
  const curveB = sampleMasterSubcurve(master, Lm, sBEnd, (s) => layerOffset * smooth01((sAEnd + ramp - s) / ramp));
  const lenA = curveA.getLength();
  const lenB = curveB.getLength();
  const wA = (t: number) => THREE.MathUtils.lerp(2.34, 2.18, smooth01(t));
  const tipW = style === 'leather' ? 1.98 : style === 'loop' ? 2.24 : 2.12;
  const wB = (t: number) => THREE.MathUtils.lerp(2.34, tipW, Math.pow(clamp01(t), 0.85));

  // 五金位置对应的曲线 B 局部弧长
  const sBuckleLocalB = localArcForMasterS(curveB, master, sAEnd - 0.55);
  const sBuckleLocalClamped = THREE.MathUtils.clamp(sBuckleLocalB, 1.8, lenB - 1.6);
  const holeSpecsB: StrapHole[] = [];
  if (style === 'ocean') {
    for (let k = 0; k < 5; k++) {
      const sMaster = sAEnd - 0.55 - k * 0.68;
      const sLocal = localArcForMasterS(curveB, master, sMaster);
      holeSpecsB.push({ x: 0, s: sLocal, rx: 0.145, rs: 0.205 });
    }
  } else if (style === 'leather') {
    for (let k = 0; k < 6; k++) {
      const sMaster = sAEnd - 0.2 - k * 0.6;
      const sLocal = localArcForMasterS(curveB, master, sMaster);
      holeSpecsB.push({ x: 0, s: sLocal, rx: 0.105, rs: 0.13 });
    }
  }

  const uvScale = style === 'loop' ? 0.85 : style === 'leather' ? 0.52 : 0.8;
  const geoA = buildCurvedStrapGeometry(curveA, lenA, wA, hA, [], uvScale, style === 'leather' ? 0.012 : 0.006);
  const geoB = buildCurvedStrapGeometry(curveB, lenB, wB, hB, holeSpecsB, uvScale, style === 'leather' ? 0.012 : 0.006);
  const parts: WatchBandPart[] = [];
  pushBaked(parts, 'strap-a', geoA, 'band', undefined, true);
  pushBaked(parts, 'strap-b', geoB, 'band', undefined, true);

  // 上下表耳钛合金套箍（内孔包络留隙，套住表带起点并嵌入表耳体）
  const addSleeve = (key: string, curve: THREE.Curve<THREE.Vector3>, sCenter: number, w: number, h: number, metal: boolean, depth = 0.48) => {
    const f = curveFrame(curve, sCenter);
    const ex = new THREE.Vector3(1, 0, 0);
    const ey = f.n.clone();
    const ez = new THREE.Vector3().crossVectors(ex, ey).normalize();
    const basis = new THREE.Matrix4().makeBasis(ex, ey, ez);
    basis.setPosition(f.p);
    const g = ringSlabGeometry(w + 0.26, h + 0.22, 0.11, w + 0.11, h + 0.14, 0.06, depth, 0.02);
    pushBaked(parts, key, g, metal ? 'metal' : 'band', basis, !metal);
  };
  addSleeve('lug-collar-top', curveA, 0.3, wA(0.3 / lenA), hA, true);
  addSleeve('lug-collar-bottom', curveB, 0.3, wB(0.3 / lenB), hB, true);

  if (style === 'ocean') {
    // 6 道连续纵向流动波浪筋，分置中央冲孔通道两侧，从不跨越孔洞
    for (const [tag, curve, wFn, h] of [['a', curveA, wA, hA], ['b', curveB, wB, hB]] as const) {
      const len = curve.getLength();
      const ribGeos: THREE.BufferGeometry[] = [];
      for (const baseB of [-0.97, -0.66, -0.33, 0.33, 0.66, 0.97]) {
        const pts: THREE.Vector3[] = [];
        const s0 = 0.62, s1 = len - 0.5;
        for (let i = 0; i <= 90; i++) {
          const s = s0 + ((s1 - s0) * i) / 90;
          const f = curveFrame(curve, s);
          const lateral = Math.min(wFn(s / len) * 0.5 - 0.11, baseB + 0.055 * Math.sin(s * 1.85));
          pts.push(f.p.clone().addScaledVector(WORLD_X, lateral).addScaledVector(f.n, h * 0.5 - 0.014));
        }
        const rc = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
        rc.arcLengthDivisions = 300;
        rc.updateArcLengths();
        const rg = closedCordGeometry(rc, (t) => 0.054 * (0.32 + 0.68 * Math.pow(Math.sin(Math.PI * t), 0.45)), 96, 9, new THREE.Vector3(1, 0, 0));
        ribGeos.push(rg);
      }
      const merged = mergeGeometries(ribGeos, false);
      for (const g of ribGeos) g.dispose();
      pushBaked(parts, `ocean-waves-${tag}`, merged!, 'band');
    }

    // 海洋钛针扣（针扣框 + 斜插进真实椭圆孔的扣针 + 单带层固定圈）
    const fB = curveFrame(curveB, sBuckleLocalClamped);
    const pinSLocal = holeSpecsB[0].s;
    const fPin = curveFrame(curveB, pinSLocal);
    const groupBasis = fPin.basis.clone().setPosition(fPin.p);
    const wBuckle = wB(pinSLocal / lenB);
    const innerH = 0.82;
    const frameDepth = 0.15;
    const zFrame = hB * 0.5 + frameDepth * 0.5 + 0.008;
    const frameG = ringSlabGeometry(wBuckle + 0.42, 1.24, 0.16, wBuckle + 0.12, innerH, 0.1, frameDepth, 0.025);
    frameG.translate(0, -0.28, zFrame);
    pushBaked(parts, 'ocean-ti-buckle-frame', frameG, 'metal', groupBasis);

    const prongCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.15, zFrame),
      new THREE.Vector3(0, 0.08, hB * 0.5 + 0.03),
      new THREE.Vector3(0, 0, -0.025),
    ], false, 'centripetal');
    const prongG = closedCordGeometry(prongCurve, () => 0.048, 24, 10, new THREE.Vector3(1, 0, 0));
    pushBaked(parts, 'ocean-ti-buckle-pin', prongG, 'metal', groupBasis);
    void fB;

    const keeperS = localArcForMasterS(curveB, master, sAEnd + 1.05);
    addSleeve('ocean-ti-keeper', curveB, keeperS, wB(keeperS / lenB), hB, true, 0.4);
  } else if (style === 'leather') {
    // 两侧连续车线（虚线 alphaMap 针距纹理）
    const stitchGeos: THREE.BufferGeometry[] = [];
    for (const [curve, wFn] of [[curveA, wA], [curveB, wB]] as const) {
      const len = curve.getLength();
      for (const side of [-1, 1]) {
        const pts: THREE.Vector3[] = [];
        const s0 = 0.78, s1 = len - 0.62;
        for (let i = 0; i <= 110; i++) {
          const s = s0 + ((s1 - s0) * i) / 110;
          const f = curveFrame(curve, s);
          const lateral = side * (wFn(s / len) * 0.5 - 0.16);
          pts.push(f.p.clone().addScaledVector(WORLD_X, lateral).addScaledVector(f.n, hA * 0.5 + 0.012));
        }
        const sc = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
        const lenSc = sc.getLength();
        const tube = new THREE.TubeGeometry(sc, Math.ceil(lenSc * 9), 0.022, 6, false);
        const uv = tube.getAttribute('uv') as THREE.BufferAttribute;
        const repeats = Math.max(8, Math.round(lenSc / 0.38));
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * repeats);
        ensureIndex(tube);
        stitchGeos.push(tube);
      }
    }
    const mergedStitch = mergeGeometries(stitchGeos, false);
    for (const g of stitchGeos) g.dispose();
    pushBaked(parts, 'leather-stitches', mergedStitch!, 'stitch');

    // 不锈钢表扣 + 扣针穿入椭圆孔 + 双皮圈
    const fPin = curveFrame(curveB, holeSpecsB[0].s);
    const groupBasis = fPin.basis.clone().setPosition(fPin.p);
    const wBuckle = wB(holeSpecsB[0].s / lenB);
    const innerH = 0.86;
    const frameDepth = 0.15;
    const zFrame = hB * 0.5 + frameDepth * 0.5 + 0.008;
    const zFrameLeather = hB * 0.5 + frameDepth * 0.5 + 0.035;
    const frameG = ringSlabGeometry(wBuckle + 0.46, 1.34, 0.22, wBuckle + 0.14, innerH, 0.13, frameDepth, 0.03);
    frameG.translate(0, -0.3, zFrameLeather);
    pushBaked(parts, 'leather-buckle-frame', frameG, 'metal', groupBasis);
    const prongCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.16, zFrameLeather),
      new THREE.Vector3(0, 0.05, hB * 0.5 + 0.02),
      new THREE.Vector3(0, 0, -0.02),
    ], false, 'centripetal');
    const prongG = closedCordGeometry(prongCurve, () => 0.043, 24, 10, new THREE.Vector3(1, 0, 0));
    pushBaked(parts, 'leather-buckle-pin', prongG, 'metal', groupBasis);

    for (const [i, ds] of [0.95, 1.95].entries()) {
      const ks = localArcForMasterS(curveB, master, sAEnd + ds);
      addSleeve(`leather-keeper-${i}`, curveB, ks, wB(ks / lenB), hB, false, 0.38);
    }
  } else {
    // 回环款：外露过毛魔术贴带 + 内层毛面贴 + 织带一体提拉袢（两端嵌回外表面）
    const makePatch = (key: string, curve: THREE.Curve<THREE.Vector3>, s0: number, s1: number, h: number, w: number) => {
      const lo = Math.min(s0, s1), hi = Math.max(s0, s1);
      const mid = (lo + hi) * 0.5;
      const patchCurve = subCurveOnOuterSurface(curve, lo, hi, h * 0.5 + 0.006 + 0.022);
      const patchLen = Math.hypot(hi - lo, 0.001) + 0.2;
      const g = buildCurvedStrapGeometry(patchCurve, patchCurve.getLength(), () => w, 0.04, [], 1.6, 0, 0.32);
      pushBaked(parts, key, g, 'accent', undefined, true);
      void patchLen;
      void mid;
    };
    const b1 = localArcForMasterS(curveB, master, sBEnd + 1.25);
    const b2 = localArcForMasterS(curveB, master, sBEnd + 3.2);
    makePatch('loop-velcro-loop-pad', curveB, b1, b2, hB, wB((b1 + b2) * 0.5 / lenB) - 0.22);
    const a1 = localArcForMasterS(curveA, master, sBEnd - 1.2);
    const a2 = localArcForMasterS(curveA, master, sBEnd - 0.16);
    makePatch('loop-velcro-hook-pad', curveA, a1, a2, hA, wA((a1 + a2) * 0.5 / lenA) - 0.24);

    const t1 = localArcForMasterS(curveB, master, sBEnd + 0.06);
    const t2 = localArcForMasterS(curveB, master, sBEnd + 1.08);
    const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
    const tabPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 32; i++) {
      const t = i / 32;
      const s = lo + (hi - lo) * t;
      const f = curveFrame(curveB, s);
      const offset = hB * 0.5 - 0.035 + 0.31 * Math.pow(Math.sin(Math.PI * t), 0.9);
      tabPts.push(f.p.clone().addScaledVector(f.n, offset));
    }
    const tabCurve = new THREE.CatmullRomCurve3(tabPts, false, 'centripetal');
    const tabGeo = buildCurvedStrapGeometry(tabCurve, tabCurve.getLength(), () => 0.88, 0.085, [], uvScale, 0, 0.3);
    pushBaked(parts, 'loop-woven-pull-tab', tabGeo, 'band', undefined, true);
  }

  let minY = Infinity;
  const allGeos: THREE.BufferGeometry[] = [];
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    minY = Math.min(minY, p.geometry.boundingBox!.min.y);
    allGeos.push(p.geometry);
  }
  return {
    style,
    parts,
    strapParts: [parts[0], parts[1]],
    holeCount: holeSpecsB.length,
    liftY: -minY,
    dispose: () => {
      for (const g of allGeos) g.dispose();
    },
  };
}

/** 纯数学尼龙交织法线/粗糙度贴图（无 DOM 依赖，RepeatWrapping 周期连续） */
function createNylonWeaveMaps(): { normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture; dispose: () => void } {
  const size = 128;
  const heights = new Float32Array(size * size);
  const roughData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const h = 0.5 + 0.23 * Math.sin((u + v) * Math.PI * 2 * 8) + 0.23 * Math.sin((u - v) * Math.PI * 2 * 8) + 0.04 * Math.sin(u * Math.PI * 2 * 48);
      heights[y * size + x] = h;
      const r = Math.round(222 + 30 * clamp01(h));
      const idx = (y * size + x) * 4;
      roughData[idx] = r; roughData[idx + 1] = r; roughData[idx + 2] = r; roughData[idx + 3] = 255;
    }
  }
  const normalData = new Uint8Array(size * size * 4);
  const sample = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * 2.2;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * 2.2;
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round((n.x * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((n.y * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((n.z * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;
    }
  }
  const mk = (data: Uint8Array) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };
  const normalMap = mk(normalData);
  const roughnessMap = mk(roughData);
  return { normalMap, roughnessMap, dispose: () => { normalMap.dispose(); roughnessMap.dispose(); } };
}

/** 周期 Voronoi 皮纹颗粒法线与粗糙度（无外部贴图） */
function createLeatherMaps(): { normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture; dispose: () => void } {
  const size = 96;
  const gridN = 4;
  let seed = 918273;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const cells: Array<[number, number]> = [];
  for (let gy = 0; gy < gridN; gy++) for (let gx = 0; gx < gridN; gx++) {
    cells.push([(gx + 0.18 + rand() * 0.64) / gridN, (gy + 0.18 + rand() * 0.64) / gridN]);
  }
  const heights = new Float32Array(size * size);
  const roughData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size, v = (y + 0.5) / size;
      let f1 = 10, f2 = 10;
      for (const [cx, cy] of cells) {
        let dx = Math.abs(u - cx), dy = Math.abs(v - cy);
        if (dx > 0.5) dx = 1 - dx;
        if (dy > 0.5) dy = 1 - dy;
        const d = Math.hypot(dx, dy);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      const edge = clamp01((f2 - f1) / 0.035);
      const h = 0.25 + 0.75 * smooth01(edge);
      heights[y * size + x] = h;
      const r = Math.round(218 + 34 * h);
      const idx = (y * size + x) * 4;
      roughData[idx] = r; roughData[idx + 1] = r; roughData[idx + 2] = r; roughData[idx + 3] = 255;
    }
  }
  const normalData = new Uint8Array(size * size * 4);
  const sample = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * 2.8;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * 2.8;
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round((n.x * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((n.y * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((n.z * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;
    }
  }
  const mk = (data: Uint8Array) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };
  const normalMap = mk(normalData);
  const roughnessMap = mk(roughData);
  return { normalMap, roughnessMap, dispose: () => { normalMap.dispose(); roughnessMap.dispose(); } };
}

function createStitchDashTexture(): THREE.DataTexture {
  const w = 32, h = 4;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = x < 21 ? 255 : 0;
    const i = (y * w + x) * 4;
    data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function WatchUltraComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const caseColor = colorParam(params, 'caseColor', CASE_COLORS, 'titanium-natural');
  const rawBand = params['bandColor'];
  const bandColor = typeof rawBand === 'string' && rawBand.length > 0 ? rawBand : '#e86a2c';
  const bandStyle = strParam(params, 'bandStyle', 'ocean');
  const style: BandStyle = bandStyle === 'leather' ? 'leather' : bandStyle === 'loop' ? 'loop' : 'ocean';
  const screenBrightness = numParam(params, 'screenBrightness', 1.1, 0, 2);

  const faceTex = slotTexture(slots, 'face');
  const faceRough = slotRoughness(slots, 'face', 0.1);

  const caseMat = usePreset('titanium', {
    color: caseColor,
    roughness: 0.28,
    metalness: 0.93,
  });
  const buckleMetalMat = usePreset('brushed-metal', {
    color: style === 'ocean' ? caseColor : '#cfd2d7',
    roughness: 0.24,
    metalness: 0.96,
  });
  const metalMat = style === 'ocean' ? caseMat : buckleMetalMat;

  const orangeMat = usePhysicalMaterial(
    { color: ORANGE, roughness: 0.26, metalness: 0.15, clearcoat: 0.85, emissive: new THREE.Color(ORANGE), emissiveIntensity: 0.1 },
    [],
  );
  const crystalMat = usePhysicalMaterial(
    { color: '#050608', roughness: 0.04, metalness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02, ior: 1.76, envMapIntensity: 1.25 },
    [],
  );
  const sensorGlassMat = usePhysicalMaterial(
    { color: '#121a22', roughness: 0.12, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 },
    [],
  );
  const darkMat = useStandardMaterial({ color: '#0b0b0e', roughness: 0.65, metalness: 0.2 }, []);

  const weaveMaps = useDisposable(() => createNylonWeaveMaps(), []);
  const leatherMaps = useDisposable(() => createLeatherMaps(), []);
  const stitchTex = useDisposable(() => createStitchDashTexture(), []);

  const oceanBandMat = usePhysicalMaterial(
    {
      color: bandColor,
      roughness: 0.48,
      metalness: 0,
      clearcoat: 0.16,
      clearcoatRoughness: 0.34,
      sheen: 0.08,
      sheenRoughness: 0.7,
      envMapIntensity: 1.05,
    },
    [bandColor],
  );
  const loopBandMat = usePhysicalMaterial(
    {
      color: bandColor,
      roughness: 0.88,
      metalness: 0,
      sheen: 0.78,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color(bandColor).lerp(new THREE.Color('#ffffff'), 0.45),
      normalMap: weaveMaps.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: weaveMaps.roughnessMap,
      envMapIntensity: 0.95,
    },
    [bandColor, weaveMaps],
  );
  const leatherBandMat = usePhysicalMaterial(
    {
      color: bandColor,
      roughness: 0.5,
      metalness: 0,
      clearcoat: 0.18,
      clearcoatRoughness: 0.42,
      sheen: 0.18,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(bandColor).lerp(new THREE.Color('#ffffff'), 0.3),
      normalMap: leatherMaps.normalMap,
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughnessMap: leatherMaps.roughnessMap,
      envMapIntensity: 1.0,
    },
    [bandColor, leatherMaps],
  );
  const activeBandMat = style === 'ocean' ? oceanBandMat : style === 'loop' ? loopBandMat : leatherBandMat;
  const edgeMat = usePhysicalMaterial(
    {
      color: new THREE.Color(bandColor).multiplyScalar(style === 'leather' ? 0.62 : 0.8),
      roughness: style === 'leather' ? 0.38 : 0.68,
      clearcoat: style === 'leather' ? 0.3 : 0.06,
    },
    [bandColor, style],
  );
  const bandMatArray = React.useMemo(() => [activeBandMat, edgeMat], [activeBandMat, edgeMat]);
  const stitchMat = usePhysicalMaterial(
    {
      color: new THREE.Color(bandColor).lerp(new THREE.Color('#f3e7d3'), 0.58),
      roughness: 0.66,
      sheen: 0.5,
      sheenRoughness: 0.55,
      alphaMap: stitchTex,
      alphaTest: 0.45,
    },
    [bandColor, stitchTex],
  );
  const velcroMat = usePhysicalMaterial(
    {
      color: new THREE.Color(bandColor).multiplyScalar(0.78),
      roughness: 0.96,
      sheen: 0.42,
      sheenRoughness: 0.85,
      normalMap: weaveMaps.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
    },
    [bandColor, weaveMaps],
  );

  const bandAssembly = useDisposable(() => buildWatchBandAssembly(style), [style]);

  const caseGeom = useDisposable(() => createSlabGeometry(CASE_W, CASE_H, CASE_D, 1.25, 0.22, 18, 3), []);
  const bezelLipGeom = useDisposable(() => createSlabGeometry(4.22, 4.72, 0.16, 1.12, 0.04, 16, 2), []);
  const crystalGeom = useDisposable(() => createSlabGeometry(3.92, 4.56, CRYSTAL_D, 1.02, 0.015, 16, 1), []);
  const lugGeom = useDisposable(() => createSlabGeometry(2.64, 0.52, 0.82, 0.16, 0.05, 12, 2), []);

  const sideGeoms = useDisposableList(
    () => [
      createSlabGeometry(0.46, 1.68, 0.88, 0.18, 0.05, 10, 2), // 0 表冠护肩
      new THREE.CylinderGeometry(0.42, 0.42, 0.38, 32, 1), // 1 数码表冠
      new THREE.TorusGeometry(0.28, 0.048, 10, 28), // 2 表冠橙圈
      createPillGeometry(0.3, 1.1, 0.22, 0.03, 8), // 3 右侧边键
      createSlabGeometry(0.18, 1.28, 0.7, 0.12, 0.02, 8, 1), // 4 行动按钮凹槽
      createPillGeometry(0.44, 0.96, 0.24, 0.04, 10), // 5 橙色行动按钮
      createPillGeometry(0.14, 0.62, 0.06, 0.01, 6), // 6 扬声器槽
      new THREE.CylinderGeometry(1.42, 1.48, 0.12, 48), // 7 表背传感器陶瓷座
      new THREE.CylinderGeometry(1.12, 1.12, 0.04, 48), // 8 表背蓝宝石传感窗
      new THREE.TorusGeometry(1.25, 0.045, 10, 56), // 9 表背传感环
    ],
    [],
  );

  return (
    <group position={[0, bandAssembly.liftY, 0]}>
      {bandAssembly.parts.map((part) => (
        <mesh
          key={part.key}
          geometry={part.geometry}
          material={part.useEdge ? bandMatArray : part.materialKey === 'band' ? activeBandMat : part.materialKey === 'metal' ? metalMat : part.materialKey === 'stitch' ? stitchMat : part.materialKey === 'accent' ? velcroMat : darkMat}
          castShadow={part.castShadow ?? true}
          receiveShadow={part.receiveShadow ?? true}
        />
      ))}

      {/* 49mm 钛金属表壳主体（表耳与表带曲线共享局部坐标，随组同步离地归一化） */}
      <group position={[0, 4.65, 1.25]}>
        <mesh geometry={lugGeom} material={caseMat} position={[0, CASE_H / 2 + 0.08, -0.19]} castShadow />
        <mesh geometry={lugGeom} material={caseMat} position={[0, -(CASE_H / 2 + 0.08), -0.19]} castShadow />

        <mesh geometry={caseGeom} material={caseMat} castShadow receiveShadow />
        <mesh geometry={bezelLipGeom} material={caseMat} position={[0, 0, CASE_D / 2 - 0.06]} castShadow />
        <mesh geometry={crystalGeom} material={crystalMat} position={[0, 0, CRYSTAL_FRONT_Z - CRYSTAL_D / 2]} />

        <ScreenPlane
          width={FACE_W}
          height={FACE_H}
          radius={FACE_R}
          texture={faceTex}
          slot={slots.face}
          brightness={screenBrightness}
          roughness={faceRough}
          position={[0, 0, FACE_SCREEN_Z]}
        />

        {/* 表背传感模组（朝向腕侧 -Z） */}
        <mesh geometry={sideGeoms[7]} material={caseMat} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -CASE_D / 2 - 0.06]} />
        <mesh geometry={sideGeoms[8]} material={sensorGlassMat} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -CASE_D / 2 - 0.13]} />
        <mesh geometry={sideGeoms[9]} material={caseMat} position={[0, 0, -CASE_D / 2 - 0.125]} />

        {/* 右侧：表冠护肩 + 数码表冠（橙圈）+ 侧边按钮 */}
        <mesh geometry={sideGeoms[0]} material={caseMat} position={[CASE_W / 2 + 0.06, 0.22, 0]} castShadow />
        <mesh geometry={sideGeoms[1]} material={caseMat} rotation={[0, 0, Math.PI / 2]} position={[CASE_W / 2 + 0.34, 0.48, 0.08]} castShadow />
        <mesh geometry={sideGeoms[2]} material={orangeMat} rotation={[0, Math.PI / 2, 0]} position={[CASE_W / 2 + 0.535, 0.48, 0.08]} />
        <mesh geometry={sideGeoms[3]} material={caseMat} rotation={[0, Math.PI / 2, 0]} position={[CASE_W / 2 + 0.04, -0.68, 0.05]} castShadow />

        {/* 左侧：国际橙行动按钮 + 双扬声器槽 */}
        <mesh geometry={sideGeoms[4]} material={darkMat} rotation={[0, Math.PI / 2, 0]} position={[-CASE_W / 2 - 0.01, 0.22, 0.04]} />
        <mesh geometry={sideGeoms[5]} material={orangeMat} rotation={[0, Math.PI / 2, 0]} position={[-CASE_W / 2 - 0.05, 0.22, 0.04]} castShadow />
        <mesh geometry={sideGeoms[6]} material={darkMat} rotation={[0, Math.PI / 2, 0]} position={[-CASE_W / 2 - 0.005, 1.35, 0]} />
        <mesh geometry={sideGeoms[6]} material={darkMat} rotation={[0, Math.PI / 2, 0]} position={[-CASE_W / 2 - 0.005, -1.15, 0]} />
      </group>
    </group>
  );
}

export const WATCH_ULTRA_MODEL: ModelDefinition = {
  id: 'device-watch-ultra',
  name: 'Watch Ultra 49',
  nameZh: '49mm 运动手表',
  category: 'device',
  tags: ['手表', 'Apple Watch', '钛金属', '海洋表带', '穿戴'],
  blurb: '钛壳裹着一圈国际橙，把潮汐与心跳戴在手腕上。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -25, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 20,
  slots: [
    {
      id: 'face',
      label: '表盘',
      accept: 'both',
      aspect: 1 / 1.2,
      emissive: true,
      roughness: 0.1,
    },
  ],
  params: [
    {
      key: 'caseColor',
      label: '表壳配色',
      type: 'select',
      default: 'titanium-natural',
      group: '外观',
      options: [
        { value: 'titanium-natural', label: '钛原色' },
        { value: 'space-black', label: '深空黑' },
        { value: 'desert-titanium', label: '沙漠钛' },
      ],
    },
    {
      key: 'bandColor',
      label: '表带颜色',
      type: 'color',
      default: '#e86a2c',
      group: '外观',
    },
    {
      key: 'bandStyle',
      label: '表带款式',
      type: 'select',
      default: 'ocean',
      group: '结构',
      options: [
        { value: 'ocean', label: '海洋' },
        { value: 'loop', label: '回环' },
        { value: 'leather', label: '皮革' },
      ],
    },
    {
      key: 'screenBrightness',
      label: '表盘亮度',
      type: 'slider',
      default: 1.1,
      min: 0,
      max: 2,
      step: 0.05,
      group: '屏幕',
    },
  ],
  Component: WatchUltraComponent,
};
