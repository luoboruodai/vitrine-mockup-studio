/**
 * wear-hoodie-ghost — 幽灵模特连帽卫衣
 *
 * 无头无手的 oversize 廓形：圆润落肩与包覆式袖山（闭合袖根、无破口无尖角）、
 * 中空立帽（毛圈内衬 + 立体褶皱与明暗层次）、袋鼠兜（真实插袋开口）、
 * 独立罗纹袖口/下摆罗纹带与物理弧长毛圈 UV（无 NaN）。
 */

import { useMemo } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  cavityMaterial,
  cordMaterial,
  fleeceMaterial,
  presetMaterial,
  printDecalMaterial,
  ribMaterial,
  tuneFabric,
  twillMaterial,
} from './materials';
import { scaleUVs, washFadeTexture } from './textures';
import {
  boolParam,
  buildParametricSurface,
  clamp,
  fbm2,
  lerp,
  numParam,
  shadeHex,
  smoothstep,
  slotTexture,
  strParam,
  useDisposable,
} from './utils';

const FABRIC_COLORS: Record<string, string> = {
  ink: '#1b1b1f',
  bone: '#e8e2d5',
  washedBlue: '#8aa6c4',
  oat: '#c9bba3',
  brick: '#9c4433',
};

const TORSO_H = 72;
const HEM_V = 0.085;
const SHOULDER_V = 0.81;
const CUFF_V = 0.86;

interface HoodieShape {
  puff: number;
}

/** 躯干参数曲面：theta=0 为正前（+Z），v=0 下摆底，v=1 领口。全段 y=72v 线性无折点，肩部余弦圆顺过渡 */
function torsoPoint(u: number, v: number, shape: HoodieShape, out: THREE.Vector3): THREE.Vector3 {
  const theta = u * Math.PI * 2;
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const n = 2.28;
  const px = Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
  const pz = Math.sign(c) * Math.pow(Math.abs(c), 2 / n);

  const yBase = TORSO_H * v;
  let y = yBase;
  let rx: number;
  let rz: number;
  const puff = shape.puff;

  if (v < HEM_V) {
    const t = smoothstep(0, 1, v / HEM_V);
    rx = lerp(25.2, 27.8, t);
    rz = lerp(10.4, 11.8, t);
  } else if (v < SHOULDER_V) {
    const t = (v - HEM_V) / (SHOULDER_V - HEM_V);
    rx = lerp(27.8, 33.5, smoothstep(0, 0.68, t));
    rz = lerp(11.8, 14.2 + puff * 2.2, smoothstep(0, 0.55, t)) + Math.sin(t * Math.PI) * (0.4 + puff * 0.7);
  } else {
    const uu = (v - SHOULDER_V) / (1 - SHOULDER_V);
    const cSh = Math.cos(uu * Math.PI * 0.5);
    rx = 10.4 + (33.5 - 10.4) * Math.pow(cSh, 0.92);
    rz = 9.2 + (14.2 + puff * 2.2 - 9.2) * Math.pow(cSh, 0.95);
    y -= Math.max(0, c) * 3.2 * smoothstep(0.88, 1.0, v);
  }

  let disp = 0;
  if (v < HEM_V) {
    const t = v / HEM_V;
    disp += Math.sin(theta * 132) * 0.08 * (0.55 + 0.45 * Math.sin(t * Math.PI));
  } else {
    const bodyMask = smoothstep(HEM_V, HEM_V + 0.06, v) * (1 - smoothstep(0.7, 0.86, v));
    const pinch = -0.34 * Math.exp(-Math.pow((v - (HEM_V + 0.012)) / 0.02, 2));
    const drape = Math.sin(theta * 6 + 0.5) * 0.38 + Math.sin(theta * 10 - 1.2) * 0.2;
    const gather = (1 - smoothstep(HEM_V, 0.35, v)) * Math.sin(theta * 13 + 0.3) * 0.52;
    const armpitEnv = Math.exp(-Math.pow((Math.abs(s) - 0.93) * 4.4, 2)) * Math.exp(-Math.pow((v - 0.71) / 0.075, 2));
    const armpit = armpitEnv * Math.sin(v * 36 + theta * 4.2) * 0.62;
    const organic = fbm2(c * 1.8 + 5.3, v * 2.6 + s * 1.8, 3) * 0.5;
    disp += (pinch + drape + gather + armpit + organic) * bodyMask * (1.04 - puff * 0.34);
  }

  out.set(px * (rx + disp), y, pz * (rz + disp));
  return out;
}

/** 袖子中心线：袖根起点深藏躯干内，自然下垂微前弯 */
const SLEEVE_P0 = new THREE.Vector3(23.4, 55.6, 0);
const SLEEVE_P1 = new THREE.Vector3(38.2, 44.8, 0.4);
const SLEEVE_P2 = new THREE.Vector3(42.8, 24.8, 2.6);
const SLEEVE_P3 = new THREE.Vector3(34.6, 8.4, 5.0);

function sleeveCenter(side: 1 | -1, v: number, out: THREE.Vector3): THREE.Vector3 {
  const t = v;
  const it = 1 - t;
  const b0 = it * it * it;
  const b1 = 3 * it * it * t;
  const b2 = 3 * it * t * t;
  const b3 = t * t * t;
  out.set(
    side * (b0 * SLEEVE_P0.x + b1 * SLEEVE_P1.x + b2 * SLEEVE_P2.x + b3 * SLEEVE_P3.x),
    b0 * SLEEVE_P0.y + b1 * SLEEVE_P1.y + b2 * SLEEVE_P2.y + b3 * SLEEVE_P3.y,
    b0 * SLEEVE_P0.z + b1 * SLEEVE_P1.z + b2 * SLEEVE_P2.z + b3 * SLEEVE_P3.z,
  );
  return out;
}

function sleeveTangent(side: 1 | -1, v: number, out: THREE.Vector3): THREE.Vector3 {
  const it = 1 - v;
  const dx =
    3 * it * it * (SLEEVE_P1.x - SLEEVE_P0.x) +
    6 * it * v * (SLEEVE_P2.x - SLEEVE_P1.x) +
    3 * v * v * (SLEEVE_P3.x - SLEEVE_P2.x);
  const dy =
    3 * it * it * (SLEEVE_P1.y - SLEEVE_P0.y) +
    6 * it * v * (SLEEVE_P2.y - SLEEVE_P1.y) +
    3 * v * v * (SLEEVE_P3.y - SLEEVE_P2.y);
  const dz =
    3 * it * it * (SLEEVE_P1.z - SLEEVE_P0.z) +
    6 * it * v * (SLEEVE_P2.z - SLEEVE_P1.z) +
    3 * v * v * (SLEEVE_P3.z - SLEEVE_P2.z);
  out.set(side * dx, dy, dz).normalize();
  return out;
}

const _c = new THREE.Vector3();
const _t = new THREE.Vector3();
const _n = new THREE.Vector3();
const _b = new THREE.Vector3();
const _fwd = new THREE.Vector3(0, 0, 1);

/** 袖子半径廓形（不含罗纹袖口）：v∈[0,0.08] 袖山圆包弧从袖内中心长出，之后圆润收向袖口 */
function sleeveBodyRadius(v: number, puff: number): number {
  if (v < 0.08) return lerp(2.4, 10.2, Math.sin((v / 0.08) * Math.PI * 0.5));
  const s = (v - 0.08) / (CUFF_V - 0.08);
  return lerp(10.2, 8.75, smoothstep(0, 1, Math.pow(s, 1.08))) + Math.sin(s * Math.PI) * puff * 0.6;
}

/** 袖子参数曲面：u=0 朝外侧（臂外侧），u=0.25 朝正前；v=0 闭合圆袖山顶点（藏于躯干内），v=1 袖口端 */
function sleevePoint(side: 1 | -1, u: number, v: number, shape: HoodieShape, out: THREE.Vector3): THREE.Vector3 {
  sleeveCenter(side, v, _c);
  sleeveTangent(side, v, _t);
  _n.crossVectors(_fwd, _t).normalize();
  _b.crossVectors(_t, _n).normalize();
  if (_b.z < 0) {
    // 保证 _b 指向 +Z 前侧
    _b.negate();
    _n.negate();
  }

  let r: number;
  let fold = 0;
  if (v < CUFF_V) {
    r = sleeveBodyRadius(v, shape.puff);
    const s = clamp((v - 0.08) / (CUFF_V - 0.08), 0, 1);
    const phi = u * Math.PI * 2;
    const elbowEnv = Math.exp(-Math.pow((s - 0.52) / 0.19, 2)) * smoothstep(0, 0.18, s) * (1 - smoothstep(0.86, 1, s));
    // 斜向肘部省褶（相位随周向偏移形成斜褶，非横向圆环箍）
    const diagElbow = Math.sin(s * 21 + Math.cos(phi) * 2.6 + side * 0.8) * 0.48 * elbowEnv;
    const longFold = Math.sin(phi * 3 + s * 3.2 + side) * 0.3 * smoothstep(0.12, 0.45, s) * (1 - smoothstep(0.8, 1, s));
    const organic = fbm2(u * 3.2 + side * 7, s * 3.6, 2) * 0.36 * smoothstep(0.05, 0.3, s);
    fold = (diagElbow + longFold + organic) * (1 - shape.puff * 0.35);
  } else {
    const t = (v - CUFF_V) / (1 - CUFF_V);
    r = lerp(8.75, 6.3, smoothstep(0, 1, t));
    fold = Math.sin(u * Math.PI * 2 * 48) * 0.05;
  }

  const phi = u * Math.PI * 2;
  const rr = Math.max(0.5, r + fold);
  out.copy(_c)
    .addScaledVector(_n, Math.cos(phi) * rr)
    .addScaledVector(_b, Math.sin(phi) * rr * 0.96);
  return out;
}

/** 罗纹袖口贴面层（覆盖袖身袖口段并外扩 0.16cm 形成真实缝份台阶） */
function cuffOverlayPoint(side: 1 | -1, u: number, tv: number, shape: HoodieShape, out: THREE.Vector3): THREE.Vector3 {
  const v = lerp(CUFF_V - 0.004, 1.0, tv);
  sleevePoint(side, u, v, shape, out);
  sleeveCenter(side, v, _c);
  out.sub(_c).multiplyScalar(1.02).add(_c);
  return out;
}

/** 下摆罗纹贴面层（外扩 0.16cm，竖向罗纹清晰） */
function hemOverlayPoint(u: number, tv: number, shape: HoodieShape, out: THREE.Vector3): THREE.Vector3 {
  torsoPoint(u, tv * HEM_V, shape, out);
  const rl = Math.hypot(out.x, out.z) || 1;
  out.x += (out.x / rl) * 0.17;
  out.z += (out.z / rl) * 0.17;
  return out;
}

function hoodUpPoint(u: number, v: number, shape: HoodieShape, inset: number, out: THREE.Vector3): THREE.Vector3 {
  const phi = u * Math.PI * 2;
  const sp = Math.sin(phi);
  const cp = Math.cos(phi);
  const puff = shape.puff;

  const tilt = 0.34;
  const a = 12.4 + puff * 1.1 - inset;
  const b = 15.6 + puff * 1.0 - inset;

  const rx = a * sp * (1 + 0.08 * cp);
  const ry = b * cp;

  const shrink = Math.pow(Math.cos(v * Math.PI * 0.5), 0.68);
  const sweepZ = -20.5 * Math.sin(v * Math.PI * 0.5);
  const sweepY = -2.2 * v - 3.6 * v * v;
  const tiltV = tilt * (1 - smoothstep(0, 0.85, v));

  const lip = Math.exp(-Math.pow(v / 0.07, 2)) * 0.7;
  const foldMask = smoothstep(0.08, 0.3, v) * (1 - smoothstep(0.65, 0.95, v));
  const fold =
    (Math.sin(phi * 5 + v * 6) * 0.38 + fbm2(sp * 2.4 + 3, v * 3.1 + cp * 2.4, 2) * 0.65) *
    foldMask *
    (1 - puff * 0.35);

  const scale = shrink + (lip + fold) / 14;
  const lx = rx * scale;
  const ly = ry * scale;

  const y = 83.0 + sweepY + ly * Math.cos(tiltV);
  const z = 4.8 + sweepZ - ly * Math.sin(tiltV) - inset * 0.9 * smoothstep(0, 0.4, v);
  const chinTuck = smoothstep(0.04, 0.45, v) * Math.max(0, -cp) * 2.2;

  out.set(lx, y + chinTuck * 0.35, z - chinTuck * 0.4);
  return out;
}

const _hoodFocus = new THREE.Vector3(0, 80.2, -5.4);
const _hoodOut = new THREE.Vector3();
const _hoodRc = new THREE.Vector3();
const _hoodDir = new THREE.Vector3();
const _hoodRimAnchor = new THREE.Vector3();
const _hoodIn = new THREE.Vector3();

/**
 * 帽内衬曲面：含真实径向垂褶起伏（内衬始终位于外壳内侧 pull∈[0.13, 0.32]，绝不穿出外壳），
 * 帽口锚入滚边管内，配合带毛圈织纹的非纯黑内衬材质呈现自然明暗褶皱。
 */
function hoodInnerPoint(u: number, v: number, shape: HoodieShape, out: THREE.Vector3): THREE.Vector3 {
  const phi = u * Math.PI * 2;
  hoodUpPoint(u, v, shape, 0, _hoodOut);
  const foldWave = 0.5 + 0.5 * Math.sin(phi * 4 + v * 6.5 + Math.sin(phi * 2) * 0.7);
  const fold2 = 0.5 + 0.5 * Math.sin(phi * 5 - v * 4.5 + 1.3);
  const env = smoothstep(0.04, 0.22, v) * (1 - smoothstep(0.42, 0.85, v) * 0.85);
  const pull = 0.13 + env * (0.1 * foldWave + 0.05 * fold2 + 0.03);
  _hoodIn.copy(_hoodOut).lerp(_hoodFocus, pull);

  hoodUpPoint(u, 0.012, shape, 0.55, _hoodRc);
  _hoodDir.copy(_hoodFocus).sub(_hoodRc).normalize();
  _hoodRimAnchor.copy(_hoodRc).addScaledVector(_hoodDir, 0.2);
  return out.copy(_hoodRimAnchor).lerp(_hoodIn, smoothstep(0.015, 0.16, v));
}

// ── 毛圈织纹物理弧长 UV（保留无 NaN 修复与连续相位） ──
const TERRY_SPAN_U = 40;
const SLEEVE_TERRY_U = 16;

interface TorsoUVField {
  tileCm: number;
  at: (u: number, v: number) => [number, number];
}

function buildTorsoUVField(shape: HoodieShape): TorsoUVField {
  const nu = 512;
  const nv = 128;
  const rowsCum: Float64Array[] = [];
  const rowLen = new Float64Array(nv + 1);
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    const cum = new Float64Array(nu + 1);
    torsoPoint(0, v, shape, p0);
    for (let i = 1; i <= nu; i++) {
      torsoPoint(i / nu, v, shape, p1);
      cum[i] = cum[i - 1]! + p1.distanceTo(p0);
      p0.copy(p1);
    }
    rowsCum.push(cum);
    rowLen[j] = cum[nu]!;
  }
  const mer = new Float64Array(nv + 1);
  torsoPoint(0, 0, shape, p0);
  for (let j = 1; j <= nv; j++) {
    torsoPoint(0, j / nv, shape, p1);
    mer[j] = mer[j - 1]! + p1.distanceTo(p0);
    p0.copy(p1);
  }
  const chestRow = Math.round(0.45 * nv);
  const tileCm = rowLen[chestRow]! / TERRY_SPAN_U || 1;
  const sampleArr = (arr: Float64Array, t: number): number => {
    const last = arr.length - 1;
    if (last < 1) return arr[0] ?? 0;
    const x = clamp(Number.isFinite(t) ? t : 0, 0, 1) * last;
    const i0 = Math.min(last - 1, Math.floor(x));
    return lerp(arr[i0]!, arr[i0 + 1]!, x - i0);
  };
  const uFracRow = (j: number, u: number): number => {
    if (!Number.isFinite(u)) return 0;
    const rj = clamp(j, 0, rowsCum.length - 1);
    const len = rowLen[rj]! || 1;
    const base = Math.floor(u);
    return (sampleArr(rowsCum[rj]!, u - base) + base * len) / len;
  };
  return {
    tileCm: Number.isFinite(tileCm) && tileCm > 0 ? tileCm : 4,
    at: (u, v) => {
      const sv = Number.isFinite(v) ? v : 0;
      const su = Number.isFinite(u) ? u : 0;
      const jf = clamp(sv, 0, 1) * nv;
      const j0 = Math.min(nv - 1, Math.floor(jf));
      const fj = jf - j0;
      const uf = lerp(uFracRow(j0, su), uFracRow(j0 + 1, su), fj);
      const yf = sampleArr(mer, sv);
      return [uf * TERRY_SPAN_U, yf / tileCm];
    },
  };
}

function applyParamUVs(
  geo: THREE.BufferGeometry,
  slices: number,
  stacks: number,
  fn: (u: number, v: number) => [number, number],
): void {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let j = 0; j <= stacks; j++) {
    for (let i = 0; i <= slices; i++) {
      const [uu, vv] = fn(i / slices, j / stacks);
      uv.setXY(j * (slices + 1) + i, uu, vv);
    }
  }
  uv.needsUpdate = true;
}

function applyHoodArcUV(geo: THREE.BufferGeometry, slices: number, stacks: number, tileCm: number): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const cols = slices + 1;
  const spanU = Math.max(8, Math.round(95 / tileCm));
  const mer = new Float64Array(stacks + 1);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let j = 1; j <= stacks; j++) {
    let sum = 0;
    let cnt = 0;
    for (let i = 0; i < slices; i += 4) {
      a.fromBufferAttribute(pos, (j - 1) * cols + i);
      b.fromBufferAttribute(pos, j * cols + i);
      sum += a.distanceTo(b);
      cnt++;
    }
    mer[j] = mer[j - 1]! + sum / Math.max(1, cnt);
  }
  for (let j = 0; j <= stacks; j++) {
    const cum = new Float64Array(cols);
    a.fromBufferAttribute(pos, j * cols);
    for (let i = 1; i < cols; i++) {
      b.fromBufferAttribute(pos, j * cols + i);
      cum[i] = cum[i - 1]! + a.distanceTo(b);
      a.copy(b);
    }
    const len = cum[slices]! || 1;
    for (let i = 0; i < cols; i++) {
      uv.setXY(j * cols + i, (cum[i]! / len) * spanU, mer[j]! / tileCm);
    }
  }
  uv.needsUpdate = true;
}

function hoodDownPoint(u: number, v: number, shape: HoodieShape, out: THREE.Vector3): THREE.Vector3 {
  const phi = u * Math.PI * 2;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const backMask = smoothstep(0, 0.32, v);
  const tip = smoothstep(0.68, 1.0, v);
  const rx = lerp(10.8, 16.2, Math.sin(v * Math.PI * 0.78)) * (1 - tip * 0.92);
  const rz = lerp(9.0, 6.4, backMask) * (1 - tip * 0.9);
  const cy = lerp(70.4, 57.5, Math.pow(v, 1.15));
  const cz = lerp(-0.6, -14.2, Math.pow(v, 0.72)) + tip * 2.4;

  const rimFold = Math.exp(-Math.pow((v - 0.36) / 0.11, 2)) * (1.4 + Math.sin(phi * 3) * 0.5);
  const crease = Math.sin(v * 17 + c * 1.4) * 0.55 * backMask * (1 - tip);
  const organic = fbm2(s * 2.2 + 9, v * 3.5, 2) * 0.7 * backMask * (1 - tip);
  const bump = (rimFold + crease + organic) * (1 - shape.puff * 0.3);

  const x = s * (rx + bump);
  const z = cz - Math.max(0, -c) * (rz + bump) * 1.15 + Math.max(0, c) * (rz + bump) * 0.75;
  const y = cy + c * rz * 0.32 * (1 - backMask * 0.5) - tip * 1.2;
  out.set(x, y, z);
  return out;
}

function pocketPoint(
  pu: number,
  pv: number,
  shape: HoodieShape,
  liftOverride: number | null,
  out: THREE.Vector3,
): THREE.Vector3 {
  const sx = pu * 2 - 1;
  const u = sx * lerp(0.11, 0.084, pv);
  const v = lerp(0.106, 0.35, pv);
  torsoPoint(u < 0 ? u + 1 : u, v, shape, out);

  let lift: number;
  if (liftOverride !== null) {
    lift = liftOverride;
  } else {
    const across = 0.5 + 0.5 * Math.cos(sx * Math.PI * 0.5);
    const vertical = Math.pow(Math.sin(pv * Math.PI), 0.8);
    const sideOpen = Math.pow(Math.abs(sx), 3.2) * 0.68 * vertical;
    lift = (1.25 + shape.puff * 0.5) * vertical * across + sideOpen;
  }
  const rl = Math.hypot(out.x, out.z) || 1;
  out.x += (out.x / rl) * lift;
  out.z += (out.z / rl) * lift;
  return out;
}

function buildSpecLines(): THREE.BufferGeometry {
  const pts: number[] = [];
  const seg = (a: [number, number, number], b: [number, number, number]) => {
    pts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  };
  const hMeasure = (y: number, z: number, x0: number, x1: number, tick = 1.8) => {
    seg([x0, y, z], [x1, y, z]);
    seg([x0, y - tick, z], [x0, y + tick, z]);
    seg([x1, y - tick, z], [x1, y + tick, z]);
  };
  const vMeasure = (x: number, z: number, y0: number, y1: number, tick = 1.8) => {
    seg([x, y0, z], [x, y1, z]);
    seg([x - tick, y0, z], [x, y1, z]);
    seg([x - tick, y1, z], [x + tick, y1, z]);
  };
  hMeasure(46, 19.5, -34.5, 34.5);
  hMeasure(1.2, 15.5, -27.5, 27.5, 1.4);
  vMeasure(47.5, 2, 0.5, TORSO_H);
  seg([36.5, 60.5, 7.5], [42.5, 8.0, 10.5]);
  seg([35.0, 61.5, 7.5], [38.0, 59.5, 7.5]);
  seg([41.0, 9.0, 10.5], [44.0, 7.0, 10.5]);
  const cx = 12.2;
  const y0 = 31.5;
  const y1 = 52.5;
  const zf = 17.6;
  const arm = 2.6;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const px = sx * cx;
    const py = sy > 0 ? y1 : y0;
    const dy = sy > 0 ? -arm : arm;
    seg([px, py, zf], [px - sx * arm, py, zf]);
    seg([px, py, zf], [px, py + dy, zf]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

function HoodieGhostComponent({ params, slots }: ModelRenderProps) {
  const colorKey = strParam(params, 'fabricColor', 'ink');
  const baseColor = FABRIC_COLORS[colorKey] ?? FABRIC_COLORS.ink;
  const wash = clamp(numParam(params, 'wash', 0.25), 0, 1);
  const fabricRelief = clamp(numParam(params, 'fabricRelief', 0.8), 0, 1.6);
  const fabricSheen = clamp(numParam(params, 'fabricSheen', 0.85), 0, 1);
  const puff = clamp(numParam(params, 'puffiness', 0.55), 0, 1);
  const hoodUp = boolParam(params, 'hoodUp', true);
  const showSpec = boolParam(params, 'showSpec', false);

  const shape: HoodieShape = { puff };
  const washLevel = Math.round(wash * 10);

  const chestTex = slotTexture(slots, 'chestPrint');
  const backTex = slotTexture(slots, 'backPrint');
  const sleeveTex = slotTexture(slots, 'sleevePrint');

  const torsoUV = useMemo(() => buildTorsoUVField({ puff }), [puff]);
  const sleeveVSpan = 62 / torsoUV.tileCm;

  const torsoGeo = useDisposable(() => {
    const geo = buildParametricSurface((u, v, out) => torsoPoint(u, v, shape, out), {
      slices: 128,
      stacks: 64,
      closedU: true,
    });
    applyParamUVs(geo, 128, 64, torsoUV.at);
    return geo;
  }, [puff, torsoUV]);

  const sleeveGeos = useDisposable(() => {
    const mk = (side: 1 | -1) =>
      buildParametricSurface((u, v, out) => sleevePoint(side, u, v, shape, out), {
        slices: 40,
        stacks: 56,
        closedU: true,
      });
    const left = mk(-1);
    const right = mk(1);
    applyParamUVs(left, 40, 56, (u, v) => [u * SLEEVE_TERRY_U, v * sleeveVSpan]);
    applyParamUVs(right, 40, 56, (u, v) => [u * SLEEVE_TERRY_U, v * sleeveVSpan]);
    return {
      left,
      right,
      dispose: () => { left.dispose(); right.dispose(); },
    };
  }, [puff, torsoUV]);

  const ribBandGeos = useDisposable(() => {
    // 下摆罗纹带：repeat 烘入 UV（22 整数周向重复无缝，v=1/6 为 1/384 整数倍无缝）
    const hem = buildParametricSurface((u, v, out) => hemOverlayPoint(u, v, shape, out), {
      slices: 128,
      stacks: 8,
      closedU: true,
    });
    applyParamUVs(hem, 128, 8, (u, v) => [u * 22, v / 6]);
    // 袖口罗纹带（左右）
    const mkCuff = (side: 1 | -1) => {
      const g = buildParametricSurface((u, v, out) => cuffOverlayPoint(side, u, v, shape, out), {
        slices: 40,
        stacks: 10,
        closedU: true,
      });
      applyParamUVs(g, 40, 10, (u, v) => [u * 5, v * 0.25]);
      return g;
    };
    const cuffL = mkCuff(-1);
    const cuffR = mkCuff(1);
    return {
      hem,
      cuffL,
      cuffR,
      dispose: () => { hem.dispose(); cuffL.dispose(); cuffR.dispose(); },
    };
  }, [puff]);

  const hoodGeo = useDisposable(() => {
    if (hoodUp) {
      const outer = buildParametricSurface((u, v, out) => hoodUpPoint(u, v, shape, 0, out), {
        slices: 56,
        stacks: 34,
        closedU: true,
      });
      applyHoodArcUV(outer, 56, 34, torsoUV.tileCm);
      const inner = buildParametricSurface((u, v, out) => hoodInnerPoint(u, v, shape, out), {
        slices: 72,
        stacks: 44,
        closedU: true,
        flipWinding: true,
      });
      applyHoodArcUV(inner, 72, 44, torsoUV.tileCm);
      const rimPts: THREE.Vector3[] = [];
      for (let i = 0; i < 56; i++) rimPts.push(hoodUpPoint(i / 56, 0.012, shape, 0.45, new THREE.Vector3()));
      const rimCurve = new THREE.CatmullRomCurve3(rimPts, true);
      const rim = new THREE.TubeGeometry(rimCurve, 64, 0.62, 8, true);
      scaleUVs(rim, 10, 0.6);
      return {
        outer,
        inner,
        rim,
        dispose: () => { outer.dispose(); inner.dispose(); rim.dispose(); },
      };
    }
    const outer = buildParametricSurface((u, v, out) => hoodDownPoint(u, v, shape, out), {
      slices: 44,
      stacks: 26,
      closedU: true,
      flipWinding: true,
    });
    applyHoodArcUV(outer, 44, 26, torsoUV.tileCm);
    return {
      outer,
      inner: null as THREE.BufferGeometry | null,
      rim: null as THREE.BufferGeometry | null,
      dispose: () => { outer.dispose(); },
    };
  }, [puff, hoodUp, torsoUV]);

  const pocketGeo = useDisposable(() => {
    const pouch = buildParametricSurface((u, v, out) => pocketPoint(u, v, shape, null, out), {
      slices: 32,
      stacks: 22,
    });
    const tubes: THREE.BufferGeometry[] = [];
    for (const side of [0, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 20; i++) pts.push(pocketPoint(side, i / 20, shape, null, new THREE.Vector3()));
      const t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.32, 6, false);
      scaleUVs(t, 5, 0.8);
      tubes.push(t);
    }
    const topPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) topPts.push(pocketPoint(i / 24, 0.985, shape, null, new THREE.Vector3()));
    const topTube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topPts), 28, 0.24, 6, false);
    scaleUVs(topTube, 6, 0.8);
    tubes.push(topTube);

    const shadow = buildParametricSurface((u, v, out) => pocketPoint(u, v, shape, 0.12, out), {
      slices: 18,
      stacks: 12,
    });
    applyParamUVs(pouch, 32, 22, (u, v) => {
      const sx = u * 2 - 1;
      const tu = sx * lerp(0.11, 0.084, v);
      const tv = lerp(0.106, 0.35, v);
      return torsoUV.at(tu, tv);
    });
    const label = buildParametricSurface(
      (u, v, out) => {
        pocketPoint(0.86 + (u - 0.5) * 0.032, 0.11 + (v - 0.5) * 0.034, shape, null, out);
        const rl = Math.hypot(out.x, out.z) || 1;
        out.x += (out.x / rl) * 0.12;
        out.z += (out.z / rl) * 0.12;
      },
      { slices: 6, stacks: 4 },
    );
    return {
      pouch,
      tubes,
      shadow,
      label,
      dispose: () => { pouch.dispose(); shadow.dispose(); label.dispose(); for (const t of tubes) t.dispose(); },
    };
  }, [puff, torsoUV]);

  // 帽绳与穿绳气眼：绳端精确起于领口罗纹边缘的气眼环
  const cordGeo = useDisposable(() => {
    const parts: THREE.BufferGeometry[] = [];
    const aglets: THREE.BufferGeometry[] = [];
    const eyelets: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1] as const) {
      const uEye = side < 0 ? 0.958 : 0.042; // 前领两侧（theta 靠近 0 为正前）
      const surf = torsoPoint(uEye, 0.965, shape, new THREE.Vector3());
      const top = new THREE.Vector3(side * 5.3, hoodUp ? 69.4 : 68.8, Math.max(surf.z + 0.3, 10.2));
      const mid1 = new THREE.Vector3(side * 6.1, 63.0, top.z + 2.6);
      const mid2 = new THREE.Vector3(side * 6.6, 54.5, top.z + 3.8);
      const bot = new THREE.Vector3(side * 6.3, 47.0, top.z + 4.2);
      const curve = new THREE.CatmullRomCurve3([top, mid1, mid2, bot]);
      const t = new THREE.TubeGeometry(curve, 26, 0.31, 8, false);
      scaleUVs(t, 6, 1);
      parts.push(t);

      // 气眼金属环（贴合领口表面朝前）
      const ring = new THREE.TorusGeometry(0.46, 0.14, 8, 18);
      ring.translate(top.x, top.y, top.z - 0.08);
      eyelets.push(ring);

      const ag = new THREE.CylinderGeometry(0.34, 0.3, 1.9, 10);
      ag.translate(bot.x, bot.y - 0.8, bot.z);
      aglets.push(ag);
    }
    return {
      parts,
      aglets,
      eyelets,
      dispose: () => { for (const p of parts) p.dispose(); for (const a of aglets) a.dispose(); for (const e of eyelets) e.dispose(); },
    };
  }, [hoodUp]);

  // 下摆内腔底面：藏于下摆罗纹与衣身内部，不外露、不形成悬浮片
  const cavityGeo = useDisposable(() => {
    const hem = new THREE.CircleGeometry(1, 32);
    hem.rotateX(Math.PI / 2);
    hem.scale(24.2, 1, 9.8);
    hem.translate(0, 0.9, 0);
    return { discs: [hem], dispose: () => { hem.dispose(); } };
  }, []);

  const decalGeo = useDisposable(() => {
    const off = 0.16;
    const pushOut = (p: THREE.Vector3) => {
      const rl = Math.hypot(p.x, p.z) || 1;
      p.x += (p.x / rl) * off;
      p.z += (p.z / rl) * off;
    };
    const chest = buildParametricSurface(
      (u, v, out) => {
        const tu = lerp(-0.068, 0.068, u);
        const tv = lerp(0.43, 0.695, v);
        torsoPoint(tu < 0 ? tu + 1 : tu, tv, shape, out);
        pushOut(out);
      },
      { slices: 20, stacks: 20 },
    );
    const back = buildParametricSurface(
      (u, v, out) => {
        const tu = lerp(0.5 - 0.094, 0.5 + 0.094, u);
        const tv = lerp(0.215, 0.685, v);
        torsoPoint(tu, tv, shape, out);
        pushOut(out);
      },
      { slices: 20, stacks: 24 },
    );
    const centerTmp = new THREE.Vector3();
    const sleeveDecal = (side: 1 | -1) =>
      buildParametricSurface(
        (u, v, out) => {
          const su = side > 0 ? lerp(0.41, 0.09, u) : lerp(0.91, 0.59, u);
          const sv = lerp(0.76, 0.36, v);
          sleevePoint(side, su, sv, shape, out);
          sleeveCenter(side, sv, centerTmp);
          out.sub(centerTmp).multiplyScalar(1.02).add(centerTmp);
        },
        { slices: 10, stacks: 22 },
      );
    const sL = sleeveDecal(-1);
    const sR = sleeveDecal(1);
    applyParamUVs(chest, 20, 20, (u, v) => torsoUV.at(lerp(-0.068, 0.068, u), lerp(0.43, 0.695, v)));
    applyParamUVs(back, 20, 24, (u, v) => torsoUV.at(lerp(0.5 - 0.094, 0.5 + 0.094, u), lerp(0.215, 0.685, v)));
    for (const [g, side] of [[sL, -1], [sR, 1]] as const) {
      applyParamUVs(g, 10, 22, (u, v) => {
        const su = side > 0 ? lerp(0.41, 0.09, u) : lerp(0.91, 0.59, u);
        const sv = lerp(0.76, 0.36, v);
        return [su * SLEEVE_TERRY_U, sv * sleeveVSpan];
      });
    }
    return { chest, back, sL, sR, dispose: () => { chest.dispose(); back.dispose(); sL.dispose(); sR.dispose(); } };
  }, [puff, torsoUV]);

  const specGeo = useDisposable(() => buildSpecLines(), []);

  const mats = useDisposable(() => {
    const washedColor = new THREE.Color(baseColor);
    const hsl = { h: 0, s: 0, l: 0 };
    washedColor.getHSL(hsl);
    washedColor.setHSL(hsl.h, hsl.s, Math.min(0.96, hsl.l * (1 + wash * 0.75) + (1 - hsl.l) * wash * 0.004));
    const washed = `#${washedColor.getHexString()}`;
    const ribColor = `#${new THREE.Color(washed).multiplyScalar(0.93).getHexString()}`;
    const washMap = washFadeTexture(wash);
    const bodyWash = washMap.clone();
    bodyWash.wrapS = bodyWash.wrapT = THREE.MirroredRepeatWrapping;
    bodyWash.repeat.set(0.05, 0.05);
    bodyWash.needsUpdate = true;
    const body = fleeceMaterial(washed, bodyWash, lerp(0.92, 0.99, wash));
    const rib = ribMaterial(ribColor, null, null, { repeat: [1, 1], normalScale: 0.95, sheen: 0.45 });

    // 帽内衬：同色毛圈棉（深墨色抬高至可见深炭灰明度，不再 clamp 成 #000000 黑洞），带绒感与织纹
    const linHSL = { h: 0, s: 0, l: 0 };
    new THREE.Color(washed).getHSL(linHSL);
    const linL = linHSL.l < 0.16 ? Math.max(0.062, linHSL.l * 0.9) : Math.max(0.06, linHSL.l * 0.74);
    const linCol = new THREE.Color().setHSL(linHSL.h, linHSL.s, linL);
    const lining = fleeceMaterial(`#${linCol.getHexString()}`, null, 0.95, {
      normalScale: 0.62,
      sheen: 0.24,
    });
    // fleeceMaterial 第三参 washMap 仅作 map：传 null 会赋 map:null（安全），去掉类型强转由运行时处理

    const dark = cavityMaterial(shadeHex(baseColor, -0.06), THREE.DoubleSide);
    const cord = cordMaterial(shadeHex(baseColor, 0.08));
    const metal = presetMaterial('brushed-metal', { color: '#b8b4ac', roughness: 0.35, metalness: 0.9 });
    const labelShade = colorKey === 'bone' || colorKey === 'oat' ? -0.08 : 0.045;
    const woven = twillMaterial(shadeHex(washed, labelShade), {
      repeat: [2, 2],
      roughness: 0.94,
      normalScale: 0.4,
      sheen: 0.25,
    });
    woven.polygonOffset = true;
    woven.polygonOffsetFactor = -2;
    woven.polygonOffsetUnits = -2;

    const spec = new THREE.LineBasicMaterial({ color: '#d8ff4a', transparent: true, opacity: 0.9 });
    const chestPrint = printDecalMaterial(chestTex, {
      roughness: 0.86,
      fabricKind: 'french-terry',
      fabricRepeat: [1, 1],
      fabricOffset: [0, 0],
      normalScale: 0.2,
    });
    const backPrint = printDecalMaterial(backTex, {
      roughness: 0.86,
      fabricKind: 'french-terry',
      fabricRepeat: [1, 1],
      fabricOffset: [0, 0],
      normalScale: 0.2,
    });
    const sleevePrint = printDecalMaterial(sleeveTex, {
      roughness: 0.86,
      fabricKind: 'french-terry',
      fabricRepeat: [1, 1],
      fabricOffset: [0, 0],
      normalScale: 0.2,
    });
    const all = [body, rib, lining, dark, cord, metal, woven, spec, chestPrint, backPrint, sleevePrint];
    return {
      body,
      rib,
      lining,
      dark,
      cord,
      metal,
      woven,
      spec,
      chestPrint,
      backPrint,
      sleevePrint,
      dispose: () => {
        bodyWash.dispose();
        for (const m of all) m.dispose();
      },
    };
  }, [baseColor, colorKey, wash, washLevel, chestTex, backTex, sleeveTex]);

  tuneFabric(mats.body, fabricRelief, fabricSheen * 0.5, 0.78);
  tuneFabric(mats.rib, fabricRelief, fabricSheen, 1.15);
  tuneFabric(mats.lining, fabricRelief, fabricSheen * 0.45, 0.7);
  tuneFabric(mats.chestPrint, fabricRelief, undefined, 0.25);
  tuneFabric(mats.backPrint, fabricRelief, undefined, 0.25);
  tuneFabric(mats.sleevePrint, fabricRelief, undefined, 0.25);

  return (
    <group>
      <mesh geometry={torsoGeo} material={mats.body} castShadow receiveShadow />
      <mesh geometry={sleeveGeos.left} material={mats.body} castShadow receiveShadow />
      <mesh geometry={sleeveGeos.right} material={mats.body} castShadow receiveShadow />

      {/* 独立罗纹下摆与袖口 */}
      <mesh geometry={ribBandGeos.hem} material={mats.rib} castShadow receiveShadow />
      <mesh geometry={ribBandGeos.cuffL} material={mats.rib} castShadow receiveShadow />
      <mesh geometry={ribBandGeos.cuffR} material={mats.rib} castShadow receiveShadow />

      <mesh geometry={hoodGeo.outer} material={mats.body} castShadow receiveShadow />
      {hoodGeo.inner && <mesh geometry={hoodGeo.inner} material={mats.lining} receiveShadow />}
      {hoodGeo.rim && <mesh geometry={hoodGeo.rim} material={mats.body} castShadow receiveShadow />}

      <mesh geometry={pocketGeo.shadow} material={mats.dark} />
      <mesh geometry={pocketGeo.pouch} material={mats.body} castShadow receiveShadow />
      {pocketGeo.tubes.map((t, i) => (
        <mesh key={i} geometry={t} material={mats.body} castShadow receiveShadow />
      ))}
      <mesh geometry={pocketGeo.label} material={mats.woven} />

      {cordGeo.parts.map((p, i) => (
        <mesh key={i} geometry={p} material={mats.cord} castShadow />
      ))}
      {cordGeo.eyelets.map((e, i) => (
        <mesh key={i} geometry={e} material={mats.metal} castShadow />
      ))}
      {cordGeo.aglets.map((a, i) => (
        <mesh key={i} geometry={a} material={mats.metal} castShadow />
      ))}

      {cavityGeo.discs.map((d, i) => (
        <mesh key={i} geometry={d} material={mats.dark} />
      ))}

      {chestTex && <mesh geometry={decalGeo.chest} material={mats.chestPrint} />}
      {backTex && <mesh geometry={decalGeo.back} material={mats.backPrint} />}
      {sleeveTex && <mesh geometry={decalGeo.sL} material={mats.sleevePrint} />}
      {sleeveTex && <mesh geometry={decalGeo.sR} material={mats.sleevePrint} />}

      {showSpec && <lineSegments geometry={specGeo} material={mats.spec} />}
    </group>
  );
}

export const HOODIE_GHOST_MODEL: ModelDefinition = {
  id: 'wear-hoodie-ghost',
  name: 'Ghost Hoodie',
  nameZh: '幽灵模特连帽卫衣',
  category: 'apparel',
  tags: ['卫衣', '连帽', '幽灵模特', '街头', 'oversize', '背印'],
  blurb: '看不见身体，只看见廓形——把深夜画廊的松弛感穿在空气上。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 135,
  slots: [
    { id: 'chestPrint', label: '前胸印花', accept: 'both', aspect: 1, roughness: 0.86 },
    { id: 'backPrint', label: '后背印花', accept: 'both', aspect: 3 / 4, roughness: 0.86 },
    { id: 'sleevePrint', label: '袖臂印花', accept: 'both', aspect: 1 / 3, roughness: 0.86 },
  ],
  params: [
    {
      key: 'fabricColor',
      label: '面料配色',
      type: 'select',
      default: 'ink',
      group: '面料',
      options: [
        { value: 'ink', label: '墨黑' },
        { value: 'bone', label: '骨白' },
        { value: 'washedBlue', label: '水洗蓝' },
        { value: 'oat', label: '燕麦' },
        { value: 'brick', label: '砖红' },
      ],
    },
    { key: 'wash', label: '水洗做旧', type: 'slider', default: 0.25, min: 0, max: 1, step: 0.01, group: '面料' },
    { key: 'fabricRelief', label: '织纹凹凸', type: 'slider', default: 0.8, min: 0, max: 1.6, step: 0.05, group: '面料' },
    { key: 'fabricSheen', label: '绒感光泽', type: 'slider', default: 0.85, min: 0, max: 1, step: 0.05, group: '面料' },
    { key: 'puffiness', label: '蓬松度', type: 'slider', default: 0.55, min: 0, max: 1, step: 0.01, group: '廓形' },
    { key: 'hoodUp', label: '兜帽立起', type: 'toggle', default: true, group: '廓形' },
    { key: 'showSpec', label: '下摆规格线', type: 'toggle', default: false, group: '标注' },
  ],
  Component: HoodieGhostComponent,
};
