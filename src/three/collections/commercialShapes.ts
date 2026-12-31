/**
 * 第 4 席新增 4 款高商业价值样机：纯几何与参数化部件构建（仅依赖 three，不触碰 DOM / React / 贴图缓存）
 *
 * 约定：
 * - 单位 cm，正面朝 +Z，局部底面最低点精确为 y = 0（由 defaultTransform.position[1] 提供 0.03–0.04cm 离地间隙）；
 * - 每个部件返回已烘焙到模型局部坐标的独立 BufferGeometry（实厚、倒角/圆角边、明确层间空气隙或结构嵌接），
 *   贴图层与基材之间统一沿真实外法线保留 0.018–0.03cm 空气隙，绝不共面叠片；
 * - 与 React 组件共享同一 build*Parts 函数，因此 computeCommercialBounds 的包围盒与画布渲染严格一致。
 */

import * as THREE from 'three';

export type Vec3Tuple = [number, number, number];

export interface ModelPartSpec {
  key: string;
  geometry: THREE.BufferGeometry;
  /** 由 React 组件映射到具体材质（值可为单个材质或 [外表面, 内表面/边] 材质数组） */
  materialKey: string;
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
}

export interface LocalBounds {
  min: Vec3Tuple;
  max: Vec3Tuple;
  size: Vec3Tuple;
  center: Vec3Tuple;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function pNum(params: Record<string, unknown>, key: string, fallback: number, min: number, max: number): number {
  const v = params[key];
  const n = typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' ? Number.parseFloat(v) : NaN;
  return clamp(Number.isFinite(n) ? n : fallback, min, max);
}

function pStr(params: Record<string, unknown>, key: string, fallback: string): string {
  const v = params[key];
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

function pBool(params: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const v = params[key];
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 1) return true;
  if (v === 'false' || v === 0) return false;
  return fallback;
}

// ───────────────────────── 基础圆角轮廓与厚板 ─────────────────────────

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.max(0, Math.min(r, hw - 1e-3, hh - 1e-3));
  const s = new THREE.Shape();
  if (cr < 1e-4) {
    s.moveTo(-hw, -hh);
    s.lineTo(hw, -hh);
    s.lineTo(hw, hh);
    s.lineTo(-hw, hh);
    s.closePath();
    return s;
  }
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.absarc(hw - cr, -hh + cr, cr, -Math.PI / 2, 0, false);
  s.lineTo(hw, hh - cr);
  s.absarc(hw - cr, hh - cr, cr, 0, Math.PI / 2, false);
  s.lineTo(-hw + cr, hh);
  s.absarc(-hw + cr, hh - cr, cr, Math.PI / 2, Math.PI, false);
  s.lineTo(-hw, -hh + cr);
  s.absarc(-hw + cr, -hh + cr, cr, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  return s;
}

/** 圆角厚板（X×Y 平面，Z 方向厚 thickness），最终包围盒精确 w × h × thickness，中心在原点 */
export function roundedSlabGeometry(
  w: number,
  h: number,
  r: number,
  thickness: number,
  bevel = 0.03,
): THREE.BufferGeometry {
  const b = Math.max(0, Math.min(bevel, thickness * 0.4, w * 0.1, h * 0.1));
  const depth = Math.max(0.01, thickness - 2 * b);
  const geo = new THREE.ExtrudeGeometry(roundedRectShape(w - 2 * b, h - 2 * b, Math.max(0, r - b)), {
    depth,
    bevelEnabled: b > 1e-4,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  if (!geo.getIndex()) {
    const n = geo.getAttribute('position').count;
    const seq = new Uint32Array(n);
    for (let i = 0; i < n; i++) seq[i] = i;
    geo.setIndex(new THREE.BufferAttribute(seq, 1));
  }
  return geo;
}

/** 平面印刷贴图板（UV 精确 [0,1]² 覆盖 winW × winH，几何外廓 w × h 略大藏边） */
export function planarPrintGeometry(w: number, h: number, winW: number, winH: number, thickness = 0.012): THREE.BufferGeometry {
  const geo = roundedSlabGeometry(w, h, Math.min(0.2, w * 0.08), thickness, Math.min(0.004, thickness * 0.25));
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / winW + 0.5, pos.getY(i) / winH + 0.5);
  }
  uv.needsUpdate = true;
  return geo;
}

// ───────────────────────── 圆角矩形截面周长均匀采样与环放样 ─────────────────────────

interface LoopPoint {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

interface LoopSegment {
  len: number;
  evalAt: (s: number) => { x: number; z: number; tx: number; tz: number };
}

/**
 * 圆角矩形周长按弧长均匀取 N 个点（外法线朝外，起始点为背面中点 (0, -d/2) 朝 -X 行进）。
 * 在正面 z = +d/2 处行进方向为 +X，配合环向上放样时 (b-a)×(d-a) 自动朝 +Z 外法线。
 */
function sampleRoundedRectLoop(w: number, d: number, r: number, count: number): LoopPoint[] {
  const hw = Math.max(1e-4, w * 0.5);
  const hd = Math.max(1e-4, d * 0.5);
  const cr = Math.max(0, Math.min(r, hw - 1e-4, hd - 1e-4));
  const sx = hw - cr; // 直线半长
  const sz = hd - cr;
  const arcLen = (Math.PI / 2) * cr;

  const line = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
  ): LoopSegment => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    return {
      len: Math.max(0, len),
      evalAt: (s) => {
        const t = len > 1e-9 ? clamp(s / len, 0, 1) : 0;
        return { x: lerp(x0, x1, t), z: lerp(z0, z1, t), tx: x1 - x0, tz: z1 - z0 };
      },
    };
  };
  const arc = (cx: number, cz: number, phiStart: number): LoopSegment => ({
    len: arcLen,
    evalAt: (s) => {
      const t = arcLen > 1e-9 ? clamp(s / arcLen, 0, 1) : 0;
      const phi = phiStart - t * (Math.PI / 2); // phi 递减保证外法线与行进方向一致
      return {
        x: cx + cr * Math.cos(phi),
        z: cz + cr * Math.sin(phi),
        tx: Math.sin(phi),
        tz: -Math.cos(phi),
      };
    },
  });

  const segs: LoopSegment[] = [
    line(0, -hd, -sx, -hd),
    arc(-sx, -sz, -Math.PI / 2),
    line(-hw, -sz, -hw, sz),
    arc(-sx, sz, -Math.PI),
    line(-sx, hd, sx, hd),
    arc(sx, sz, -Math.PI * 1.5),
    line(hw, sz, hw, -sz),
    arc(sx, -sz, -Math.PI * 2),
    line(sx, -hd, 0, -hd),
  ];
  const total = segs.reduce((acc, s) => acc + s.len, 0) || 1;

  const out: LoopPoint[] = [];
  for (let k = 0; k < count; k++) {
    let target = (k / count) * total;
    let seg = segs[segs.length - 1];
    for (const s of segs) {
      if (target <= s.len + 1e-9) {
        seg = s;
        break;
      }
      target -= s.len;
    }
    const p = seg.evalAt(Math.max(0, target));
    const tl = Math.hypot(p.tx, p.tz) || 1;
    const tx = p.tx / tl;
    const tz = p.tz / tl;
    out.push({ x: p.x, z: p.z, nx: -tz, nz: tx });
  }
  return out;
}

interface LoftRing {
  y: number;
  w: number;
  d: number;
  r: number;
}

function isPoleRing(rg: LoftRing): boolean {
  return rg.w < 1e-4 || rg.d < 1e-4;
}

/**
 * 圆角矩形环放样：支持首/尾极点（w=0 时收成单极点顶点）与封闭截面环（closedProfile=true）。
 * 非封闭且首末为极点时，从底/内侧中心极点出发、绕外壁/内壁行进到另一端极点，法线自动朝实体外。
 */
function buildRingLoftGeometry(
  inputRings: LoftRing[],
  radialCount = 96,
  closedProfile = false,
): THREE.BufferGeometry {
  const rings: LoftRing[] = [];
  for (const rg of inputRings) {
    const prev = rings[rings.length - 1];
    if (
      prev &&
      Math.abs(prev.y - rg.y) < 1e-5 &&
      Math.abs(prev.w - rg.w) < 1e-4 &&
      Math.abs(prev.d - rg.d) < 1e-4
    ) {
      continue;
    }
    rings.push(rg);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const ringStart: number[] = [];
  const ringCount: number[] = [];

  for (let j = 0; j < rings.length; j++) {
    const rg = rings[j];
    ringStart.push(positions.length / 3);
    if (isPoleRing(rg)) {
      ringCount.push(1);
      positions.push(0, rg.y, 0);
      uvs.push(0.5, j / Math.max(1, rings.length - 1));
    } else {
      ringCount.push(radialCount);
      const pts = sampleRoundedRectLoop(rg.w, rg.d, rg.r, radialCount);
      for (let i = 0; i < radialCount; i++) {
        positions.push(pts[i].x, rg.y, pts[i].z);
        uvs.push(i / radialCount, j / Math.max(1, rings.length - 1));
      }
    }
  }

  const idx = (j: number, i: number) => {
    const st = ringStart[j];
    const n = ringCount[j];
    return n === 1 ? st : st + (((i % n) + n) % n);
  };

  const indices: number[] = [];
  const pushQuad = (a: number, b: number, d: number, c: number) => {
    if (a === b || a === d || a === c || b === d || b === c || c === d) return;
    indices.push(a, b, d, a, d, c);
  };

  const stripCount = closedProfile ? rings.length : rings.length - 1;
  for (let j = 0; j < stripCount; j++) {
    const jn = (j + 1) % rings.length;
    const r0 = rings[j];
    const r1 = rings[jn];
    const p0 = isPoleRing(r0);
    const p1 = isPoleRing(r1);
    for (let i = 0; i < radialCount; i++) {
      const a = idx(j, i);
      const b = idx(j, i + 1);
      const d = idx(jn, i + 1);
      const c = idx(jn, i);
      if (p0 && p1) continue;
      if (p0) {
        indices.push(a, c, d);
      } else if (p1) {
        indices.push(a, d, b);
      } else {
        pushQuad(a, b, d, c);
      }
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

/** 回转圆环/圆盘截面（[r, y] 点列；closedLoop=true 表示截面自身闭合，首环 r=0 为底极点时 closedLoop=false） */
function revolveGeometry(profile: ReadonlyArray<readonly [number, number]>, closedLoop = true, segments = 64): THREE.BufferGeometry {
  const rings: LoftRing[] = profile.map(([r, y]) => ({ y, w: r * 2, d: r * 2, r }));
  return buildRingLoftGeometry(rings, segments, closedLoop);
}

/** 圆角矩形截面封闭金属环（圆角截面倒角，外径 outerR、内径 innerR、y ∈ [y0, y1]） */
function annularRingGeometry(innerR: number, outerR: number, y0: number, y1: number, bevel = 0.04, segments = 72): THREE.BufferGeometry {
  const b = Math.min(bevel, (outerR - innerR) * 0.4, (y1 - y0) * 0.35);
  const profile: [number, number][] = [
    [innerR + b, y0],
    [outerR - b, y0],
    [outerR, y0 + b],
    [outerR, y1 - b],
    [outerR - b, y1],
    [innerR + b, y1],
    [innerR, y1 - b],
    [innerR, y0 + b],
  ];
  return revolveGeometry(profile, true, segments);
}

/** 实心倒角圆盘（底面 y0、顶面 y1 精确） */
function beveledDiskGeometry(radius: number, y0: number, y1: number, bevel = 0.05, segments = 72): THREE.BufferGeometry {
  const b = Math.min(bevel, radius * 0.3, (y1 - y0) * 0.4);
  const profile: LoftRing[] = [
    { y: y0, w: 0, d: 0, r: 0 },
    { y: y0, w: (radius - b) * 2, d: (radius - b) * 2, r: radius - b },
  ];
  for (let k = 1; k <= 3; k++) {
    const a = (Math.PI / 2) * (k / 3);
    const r = radius - b + b * Math.sin(a);
    const y = y0 + b - b * Math.cos(a);
    profile.push({ y, w: r * 2, d: r * 2, r });
  }
  for (let k = 1; k <= 3; k++) {
    const a = (Math.PI / 2) * (k / 3);
    const r = radius - b + b * Math.cos(a);
    const y = y1 - b + b * Math.sin(a);
    profile.push({ y, w: r * 2, d: r * 2, r });
  }
  profile.push({ y: y1, w: 0, d: 0, r: 0 });
  return buildRingLoftGeometry(profile, segments, false);
}

// ───────────────────────── 沿真实外法线偏置的实厚薄壳（贴图层/纸层通用） ─────────────────────────

export type SurfacePointFn = (u: number, v: number, target: THREE.Vector3) => void;

function numericOutwardNormal(mid: SurfacePointFn, u: number, v: number, target: THREE.Vector3): THREE.Vector3 {
  const e = 1e-4;
  const u0 = clamp(u - e, 0, 1);
  const u1 = clamp(u + e, 0, 1);
  const v0 = clamp(v - e, 0, 1);
  const v1 = clamp(v + e, 0, 1);
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const pc = new THREE.Vector3();
  const pd = new THREE.Vector3();
  mid(u1, v, pa);
  mid(u0, v, pb);
  mid(u, v1, pc);
  mid(u, v0, pd);
  const tu = pa.sub(pb);
  const tv = pc.sub(pd);
  target.crossVectors(tu, tv);
  if (target.lengthSq() < 1e-14) target.set(0, 0, 1);
  return target.normalize();
}

export interface OffsetShellOptions {
  mid: SurfacePointFn;
  normal?: (u: number, v: number, target: THREE.Vector3) => void;
  /** 层内侧面沿外法线距 mid 的有符号距离 */
  offset: number;
  /** 层厚（>0），外侧位于 offset + thickness */
  thickness: number;
  segX: number;
  segY: number;
  /** 外表面 UV 窗口映射（默认 [u, v]） */
  uvMap?: (u: number, v: number) => [number, number];
  /** true 时 group 0 = 外表面、group 1 = 内表面与四边切口 */
  groups?: boolean;
}

/**
 * 实厚法向偏置薄壳：外表面法线精确朝外（由数值切向叉积保证），UV 与参数 (u,v) 同向（非镜像由调用方保证 u 沿右方）。
 */
export function normalOffsetShellGeometry(opts: OffsetShellOptions): THREE.BufferGeometry {
  const { mid, offset, thickness, segX, segY } = opts;
  const customNormal = opts.normal;
  const getN = customNormal
    ? (u: number, v: number, t: THREE.Vector3): void => {
        customNormal(u, v, t);
        t.normalize();
      }
    : (u: number, v: number, t: THREE.Vector3): void => {
        numericOutwardNormal(mid, u, v, t);
      };

  const cols = segX + 1;
  const rows = segY + 1;
  const gridCount = cols * rows;

  const midPts: THREE.Vector3[] = [];
  const norms: THREE.Vector3[] = [];
  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix < segX + 1; ix++) {
      const u = ix / segX;
      const p = new THREE.Vector3();
      const n = new THREE.Vector3();
      mid(u, v, p);
      getN(u, v, n);
      midPts.push(p);
      norms.push(n);
    }
  }

  // 判定参数域手性：du × dv 是否与外法线同向
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  mid(0.45, 0.5, pA);
  mid(0.55, 0.5, pB);
  mid(0.5, 0.6, pC);
  const du = pB.sub(pA);
  const dv = pC.sub(pA);
  const cr = new THREE.Vector3().crossVectors(du, dv);
  const nRef = norms[Math.floor(segY / 2) * cols + Math.floor(segX / 2)];
  const flip = cr.dot(nRef) < 0;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const dOuter = offset + thickness;
  for (let i = 0; i < gridCount; i++) {
    const p = midPts[i];
    const n = norms[i];
    positions.push(p.x + n.x * dOuter, p.y + n.y * dOuter, p.z + n.z * dOuter);
    normals.push(n.x, n.y, n.z);
    const ix = i % cols;
    const iy = Math.floor(i / cols);
    const u = ix / segX;
    const v = iy / segY;
    const [uu, vv] = opts.uvMap ? opts.uvMap(u, v) : [u, v];
    uvs.push(uu, vv);
  }

  const innerOffset = positions.length / 3;
  for (let i = 0; i < gridCount; i++) {
    const p = midPts[i];
    const n = norms[i];
    positions.push(p.x + n.x * offset, p.y + n.y * offset, p.z + n.z * offset);
    normals.push(-n.x, -n.y, -n.z);
    const ix = i % cols;
    const iy = Math.floor(i / cols);
    uvs.push(1 - ix / segX, iy / segY);
  }

  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (!flip) {
        indices.push(a, b, d, a, d, c);
      } else {
        indices.push(a, d, b, a, c, d);
      }
    }
  }
  const outerIndexCount = indices.length;

  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = innerOffset + iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (!flip) {
        indices.push(a, d, b, a, c, d);
      } else {
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  // 四条切口边（独立顶点 + 几何法线朝外校验）
  const tangentAt = (u: number, v: number, dirU: boolean) => {
    const e = 1e-3;
    const pa = new THREE.Vector3();
    const pb = new THREE.Vector3();
    if (dirU) {
      mid(clamp(u + e, 0, 1), v, pa);
      mid(clamp(u - e, 0, 1), v, pb);
    } else {
      mid(u, clamp(v + e, 0, 1), pa);
      mid(u, clamp(v - e, 0, 1), pb);
    }
    return pa.sub(pb).normalize();
  };

  const pushSideQuad = (ia: number, ib: number, hint: THREE.Vector3) => {
    const pAf = new THREE.Vector3().fromArray(positions, ia * 3);
    const pBf = new THREE.Vector3().fromArray(positions, ib * 3);
    const pAb = new THREE.Vector3().fromArray(positions, (ia + gridCount) * 3);
    const pBb = new THREE.Vector3().fromArray(positions, (ib + gridCount) * 3);
    const n = new THREE.Vector3().subVectors(pBf, pAf).cross(new THREE.Vector3().subVectors(pAb, pAf)).normalize();
    let quad: THREE.Vector3[];
    if (n.dot(hint) >= 0) quad = [pAf, pBf, pBb, pAb];
    else {
      n.negate();
      quad = [pAf, pAb, pBb, pBf];
    }
    const base = positions.length / 3;
    for (const p of quad) {
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
    }
    uvs.push(0, 1, 1, 1, 1, 0, 0, 0);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let ix = 0; ix < segX; ix++) {
    pushSideQuad(ix, ix + 1, tangentAt((ix + 0.5) / segX, 0, false).negate());
  }
  for (let ix = segX; ix > 0; ix--) {
    pushSideQuad(segY * cols + ix, segY * cols + ix - 1, tangentAt((ix - 0.5) / segX, 1, false));
  }
  for (let iy = segY; iy > 0; iy--) {
    pushSideQuad(iy * cols, (iy - 1) * cols, tangentAt(0, (iy - 0.5) / segY, true).negate());
  }
  for (let iy = 0; iy < segY; iy++) {
    pushSideQuad(iy * cols + segX, (iy + 1) * cols + segX, tangentAt(1, (iy + 0.5) / segY, true));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  if (opts.groups) {
    geo.addGroup(0, outerIndexCount, 0);
    geo.addGroup(1, indices.length - outerIndexCount, 1);
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** 将多个索引 BufferGeometry 合并为一个（用于多页纸叠一次 draw call） */
function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vTotal = 0;
  let iTotal = 0;
  for (const g of geos) {
    vTotal += (g.getAttribute('position') as THREE.BufferAttribute).count;
    iTotal += g.index ? g.index.count : (g.getAttribute('position') as THREE.BufferAttribute).count;
  }
  const pos = new Float32Array(vTotal * 3);
  const nrm = new Float32Array(vTotal * 3);
  const uv = new Float32Array(vTotal * 2);
  const idx = new Uint32Array(iTotal);
  let vo = 0;
  let io = 0;
  for (const g of geos) {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const n = g.getAttribute('normal') as THREE.BufferAttribute;
    const u = g.getAttribute('uv') as THREE.BufferAttribute;
    pos.set(p.array as Float32Array, vo * 3);
    if (n) nrm.set(n.array as Float32Array, vo * 3);
    if (u) uv.set(u.array as Float32Array, vo * 2);
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) idx[io + i] = (g.index.array as ArrayLike<number>)[i] + vo;
      io += g.index.count;
    } else {
      for (let i = 0; i < p.count; i++) idx[io + i] = vo + i;
      io += p.count;
    }
    vo += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

// ═════════════════════════ ① pack-perfume-bottle 方形玻璃香水瓶 ═════════════════════════

export const PERFUME_LABEL_W = 4.2;
export const PERFUME_LABEL_H = 5.6; // 4.2 / 5.6 = 0.75（3:4 精确）
export const PERFUME_SLOT_ASPECT = PERFUME_LABEL_W / PERFUME_LABEL_H;
const PERFUME_WALL = 0.55;
const PERFUME_NECK_OUT_R = 1.55;
const PERFUME_NECK_IN_R = 1.12;

interface PerfumeLayout {
  width: number;
  height: number;
  baseThickness: number;
  fillLevel: number;
  withCap: boolean;
  sticker: boolean;
  labelRadius: number;
  neckTopY: number;
  shoulderTopY: number;
  shoulderBottomY: number;
  labelBottomY: number;
}

function perfumeLayout(params: Record<string, unknown>): PerfumeLayout {
  const width = pNum(params, 'width', 8.0, 6.6, 10.0);
  const height = pNum(params, 'height', 14.0, 13.4, 17.0);
  const baseThickness = pNum(params, 'baseThickness', 2.0, 1.4, 2.4);
  const fillLevel = pNum(params, 'fillLevel', 0.72, 0.2, 0.92);
  const neckTopY = height - 2.35;
  const shoulderTopY = neckTopY - 0.7;
  const shoulderBottomY = shoulderTopY - 1.35;
  const labelBottomY = Math.max(
    baseThickness + 0.4,
    Math.min(3.2, shoulderBottomY - 0.45 - PERFUME_LABEL_H),
  );
  return {
    width,
    height,
    baseThickness,
    fillLevel,
    withCap: pBool(params, 'withCap', false),
    sticker: pStr(params, 'labelStyle', 'sticker') === 'sticker',
    labelRadius: pNum(params, 'labelRadius', 0.05, 0, 0.15),
    neckTopY,
    shoulderTopY,
    shoulderBottomY,
    labelBottomY,
  };
}

function perfumeGlassGeometry(l: PerfumeLayout): THREE.BufferGeometry {
  const W = l.width;
  const R = 1.15;
  const b0 = 0.32;
  const rings: LoftRing[] = [
    { y: 0, w: 0, d: 0, r: 0 },
    { y: 0, w: W - 2 * b0, d: W - 2 * b0, r: R - b0 },
  ];
  for (let k = 1; k <= 4; k++) {
    const a = (Math.PI / 2) * (k / 4);
    const w = W - 2 * b0 * (1 - Math.sin(a));
    const y = b0 * (1 - Math.cos(a));
    rings.push({ y, w, d: w, r: R - b0 * (1 - Math.sin(a)) });
  }
  rings.push({ y: l.shoulderBottomY * 0.5, w: W, d: W, r: R });
  rings.push({ y: l.shoulderBottomY, w: W, d: W, r: R });

  // 外肩：平滑过渡到圆颈（首尾竖直切线连续）
  const neckDia = PERFUME_NECK_OUT_R * 2;
  for (let k = 1; k <= 8; k++) {
    const t = k / 8;
    const s = smoothstep01(t);
    const w = lerp(W, neckDia, s);
    const r = lerp(R, PERFUME_NECK_OUT_R, s);
    rings.push({ y: lerp(l.shoulderBottomY, l.shoulderTopY, t), w, d: w, r });
  }
  // 瓶口外圆角 → 顶面环 → 内圆角
  rings.push({ y: l.neckTopY - 0.07, w: neckDia, d: neckDia, r: PERFUME_NECK_OUT_R });
  for (let k = 1; k <= 3; k++) {
    const a = (Math.PI / 2) * (k / 3);
    const rad = PERFUME_NECK_OUT_R - 0.07 + 0.07 * Math.cos(a);
    const y = l.neckTopY - 0.07 + 0.07 * Math.sin(a);
    rings.push({ y, w: rad * 2, d: rad * 2, r: rad });
  }
  const innerRimOuter = PERFUME_NECK_IN_R + 0.05;
  rings.push({ y: l.neckTopY, w: innerRimOuter * 2, d: innerRimOuter * 2, r: innerRimOuter });
  for (let k = 1; k <= 3; k++) {
    const a = (Math.PI / 2) * (1 - k / 3);
    const rad = innerRimOuter - 0.05 * Math.cos(a);
    const y = l.neckTopY - 0.05 + 0.05 * Math.sin(a);
    rings.push({ y, w: rad * 2, d: rad * 2, r: rad });
  }
  // 内壁向下（瓶颈内壁 → 内肩 → 内直壁 → 内底圆角 → 厚底内腔面）
  const innerShoulderTop = l.shoulderTopY - 0.33;
  const innerShoulderBot = l.shoulderBottomY - 0.22;
  rings.push({ y: innerShoulderTop, w: PERFUME_NECK_IN_R * 2, d: PERFUME_NECK_IN_R * 2, r: PERFUME_NECK_IN_R });
  const cavW = W - 2 * PERFUME_WALL;
  const cavR = Math.max(0.25, R - PERFUME_WALL);
  for (let k = 1; k <= 6; k++) {
    const t = k / 6;
    const s = smoothstep01(t);
    const w = lerp(PERFUME_NECK_IN_R * 2, cavW, s);
    const r = lerp(PERFUME_NECK_IN_R, cavR, s);
    rings.push({ y: lerp(innerShoulderTop, innerShoulderBot, t), w, d: w, r });
  }
  const f = 0.32;
  rings.push({ y: l.baseThickness + f, w: cavW, d: cavW, r: cavR });
  for (let k = 1; k <= 3; k++) {
    const a = (Math.PI / 2) * (k / 3);
    const hw = cavW / 2 - f + f * Math.cos(a);
    const y = l.baseThickness + f - f * Math.sin(a);
    rings.push({ y, w: hw * 2, d: hw * 2, r: Math.max(0.15, cavR - f * (1 - Math.sin(a))) });
  }
  rings.push({ y: l.baseThickness, w: 0, d: 0, r: 0 });
  return buildRingLoftGeometry(rings, 112, false);
}

function perfumeLiquidGeometry(l: PerfumeLayout): THREE.BufferGeometry {
  const cavW = l.width - 2 * PERFUME_WALL;
  const wL = cavW - 0.1; // 距玻璃内壁 0.05cm 径向净空
  const cavR = Math.max(0.25, 1.15 - PERFUME_WALL);
  const rL = Math.max(0.15, cavR - 0.05); // 与内腔圆角同心偏置 0.05cm，角部同样留隙不穿插
  // 玻璃内底圆角高 0.32cm（base..base+0.32），液体底面置于其上方 0.02cm，直筒段与内壁保持同心 0.05cm 净隙
  const yBottom = l.baseThickness + 0.34;
  const yTopCenter = Math.min(
    yBottom + 0.4 + l.fillLevel * (l.shoulderBottomY - yBottom - 0.4),
    l.shoulderBottomY - 0.7,
  );
  const meniscus = 0.13;
  const yEdge = yTopCenter + meniscus;
  const f = 0.03;
  const rings: LoftRing[] = [
    { y: yBottom, w: 0, d: 0, r: 0 },
    { y: yBottom, w: wL - 2 * f, d: wL - 2 * f, r: Math.max(0.08, rL - f) },
  ];
  for (let k = 1; k <= 3; k++) {
    const a = (Math.PI / 2) * (k / 3);
    const w = wL - 2 * f + 2 * f * Math.sin(a);
    const y = yBottom + f - f * Math.cos(a);
    rings.push({ y, w, d: w, r: rL - f * (1 - Math.sin(a)) });
  }
  rings.push({ y: yEdge, w: wL, d: wL, r: rL });
  for (let k = 1; k <= 4; k++) {
    const t = k / 5;
    const w = wL * (1 - t);
    const y = yEdge - meniscus * Math.sin(t * (Math.PI / 2));
    rings.push({ y, w, d: w, r: Math.min(w * 0.5 - 1e-3, rL * (1 - t)) });
  }
  rings.push({ y: yTopCenter, w: 0, d: 0, r: 0 });
  return buildRingLoftGeometry(rings, 96, false);
}

/** 方形玻璃外盖（∩ 形截面绕 Y 回转：内顶中心极点 → 内壁 → 下沿 → 外壁 → 外顶中心极点） */
function perfumeCapGeometry(l: PerfumeLayout): THREE.BufferGeometry {
  const collarY0 = l.neckTopY - 0.62;
  const lipTopY = collarY0 - 0.004; // 内扣唇上表面承托金属卡扣圈底面（0.04mm 非共面装配隙）
  const lipBotY = lipTopY - 0.12;
  const rSocket = 1.96; // 圆形内腔：与卡扣圈外径 1.88 留 0.08cm 径向净隙
  const rLip = 1.72; // 扣唇内孔避让瓶颈与肩顶圆角
  const wOut = 4.7;
  const capTop = l.height + 0.45;
  const capInnerCeil = l.height + 0.16; // 高于按压头顶面 0.16cm
  const b = 0.08;
  const rOut = 0.68;
  const rings: LoftRing[] = [
    { y: capInnerCeil, w: 0, d: 0, r: 0 },
    { y: capInnerCeil, w: (rSocket - b) * 2, d: (rSocket - b) * 2, r: rSocket - b },
  ];
  for (let k = 1; k <= 3; k++) {
    const a = (Math.PI / 2) * (k / 3);
    const rad = rSocket - b + b * Math.sin(a);
    rings.push({ y: capInnerCeil - b + b * Math.cos(a), w: rad * 2, d: rad * 2, r: rad });
  }
  rings.push({ y: lipTopY, w: rSocket * 2, d: rSocket * 2, r: rSocket });
  // 内扣唇顶面（向内收缩 → 法线 +Y 朝上托住卡扣圈底）
  rings.push({ y: lipTopY, w: rLip * 2, d: rLip * 2, r: rLip });
  rings.push({ y: lipBotY, w: rLip * 2, d: rLip * 2, r: rLip });
  // 外底面与外方壳（内圈圆形、外轮廓方圆结合）
  rings.push({ y: lipBotY, w: wOut - 2 * b, d: wOut - 2 * b, r: rOut - b });
  for (let k = 1; k <= 3; k++) {
    const a = (Math.PI / 2) * (k / 3);
    const hw = wOut / 2 - b + b * Math.sin(a);
    const y = lipBotY + b - b * Math.cos(a);
    rings.push({ y, w: hw * 2, d: hw * 2, r: rOut - b * (1 - Math.sin(a)) });
  }
  rings.push({ y: capTop - b, w: wOut, d: wOut, r: rOut });
  for (let k = 1; k <= 3; k++) {
    const a = (Math.PI / 2) * (k / 3);
    const hw = wOut / 2 - b + b * Math.cos(a);
    const y = capTop - b + b * Math.sin(a);
    rings.push({ y, w: hw * 2, d: hw * 2, r: rOut - b * (1 - Math.cos(a)) });
  }
  rings.push({ y: capTop, w: wOut - 2 * b, d: wOut - 2 * b, r: rOut - b });
  rings.push({ y: capTop, w: 0, d: 0, r: 0 });
  return buildRingLoftGeometry(rings, 96, false);
}

export function buildPerfumeParts(params: Record<string, unknown>): ModelPartSpec[] {
  const l = perfumeLayout(params);
  const parts: ModelPartSpec[] = [];

  parts.push({
    key: 'glassBody',
    geometry: perfumeGlassGeometry(l),
    materialKey: 'glass',
    castShadow: false,
    receiveShadow: false,
  });
  parts.push({
    key: 'liquid',
    geometry: perfumeLiquidGeometry(l),
    materialKey: 'liquid',
    castShadow: false,
    receiveShadow: false,
    renderOrder: 1,
  });

  // 金属喷头组件（嵌接连接、互不共面；卡扣圈内径 1.60 与玻璃瓶颈外径 1.55 留 0.05cm 装配隙）
  const collarY0 = l.neckTopY - 0.62; // 高于肩顶 neckTopY - 0.70，内壁全程处于直圆瓶颈段
  const collarY1 = l.neckTopY + 0.45;
  const collar = annularRingGeometry(1.6, 1.88, collarY0, collarY1, 0.05, 80);
  parts.push({ key: 'collar', geometry: collar, materialKey: 'metal', castShadow: true, receiveShadow: true });

  // 泵头金属封盖底座：落于玻璃瓶口顶面并嵌入卡扣圈内壁，支撑整个喷头叠层
  const ferrule = beveledDiskGeometry(1.66, l.neckTopY + 0.005, collarY1 + 0.12, 0.035, 72);
  parts.push({ key: 'ferrule', geometry: ferrule, materialKey: 'metal', castShadow: true, receiveShadow: true });
  const stepDisk = beveledDiskGeometry(1.46, collarY1 + 0.02, collarY1 + 0.35, 0.04, 72);
  parts.push({ key: 'stepDisk', geometry: stepDisk, materialKey: 'metal', castShadow: true, receiveShadow: true });

  const actTop = l.height;
  const actBottom = collarY1 + 0.29; // 嵌入台盘顶面（台盘顶 collarY1 + 0.35）
  const actuator = beveledDiskGeometry(1.04, actBottom, actTop, 0.06, 80);
  parts.push({ key: 'actuator', geometry: actuator, materialKey: 'metal', castShadow: true, receiveShadow: true });

  const nozzleY = l.neckTopY + 1.72;
  const nozzleBoss = roundedSlabGeometry(0.86, 0.66, 0.18, 0.82, 0.04);
  nozzleBoss.translate(0, nozzleY, 1.12);
  parts.push({ key: 'nozzleBoss', geometry: nozzleBoss, materialKey: 'metal', castShadow: true, receiveShadow: true });

  const bezel = new THREE.TorusGeometry(0.145, 0.052, 12, 36);
  bezel.translate(0, nozzleY, 1.54);
  parts.push({ key: 'nozzleBezel', geometry: bezel, materialKey: 'metal', castShadow: false });

  const hole = new THREE.CircleGeometry(0.1, 28);
  hole.translate(0, nozzleY, 1.538);
  parts.push({ key: 'nozzleHole', geometry: hole, materialKey: 'dark', castShadow: false });

  if (l.withCap) {
    parts.push({
      key: 'cap',
      geometry: perfumeCapGeometry(l),
      materialKey: 'cap',
      castShadow: true,
      receiveShadow: true,
    });
  }

  // 正标贴图层：沿玻璃外壁法线方向留真实空气隙
  const labelCenterY = l.labelBottomY + PERFUME_LABEL_H * 0.5;
  if (l.sticker) {
    const cardW = PERFUME_LABEL_W + 0.28;
    const cardH = PERFUME_LABEL_H + 0.28;
    const card = roundedSlabGeometry(cardW, cardH, 0.2, 0.07, 0.018);
    card.translate(0, labelCenterY, l.width * 0.5 + 0.03 + 0.035); // 背面距玻璃面 0.03cm
    parts.push({ key: 'labelCard', geometry: card, materialKey: 'labelCard', castShadow: false, receiveShadow: true, renderOrder: 2 });

    const artOffset = 0.1 + 0.02; // 高于底纸正面 0.02cm
    const art = normalOffsetShellGeometry({
      mid: (u, v, t) => t.set((u - 0.5) * PERFUME_LABEL_W, labelCenterY + (v - 0.5) * PERFUME_LABEL_H, l.width * 0.5),
      normal: (_u, _v, t) => t.set(0, 0, 1),
      offset: artOffset,
      thickness: 0.012,
      segX: 4,
      segY: 4,
    });
    parts.push({ key: 'labelArt', geometry: art, materialKey: 'labelArt', castShadow: false, receiveShadow: true, renderOrder: 3 });
  } else {
    const art = normalOffsetShellGeometry({
      mid: (u, v, t) => t.set((u - 0.5) * PERFUME_LABEL_W, labelCenterY + (v - 0.5) * PERFUME_LABEL_H, l.width * 0.5),
      normal: (_u, _v, t) => t.set(0, 0, 1),
      offset: 0.02,
      thickness: 0.012,
      segX: 4,
      segY: 4,
    });
    parts.push({ key: 'labelArt', geometry: art, materialKey: 'labelArt', castShadow: false, receiveShadow: true, renderOrder: 3 });
  }

  return finalizeParts(parts);
}

// ───────────────────────── 子区域映射与离地归一化 ─────────────────────────

function subSurface(
  mid: SurfacePointFn,
  normalFn: ((u: number, v: number, target: THREE.Vector3) => void) | undefined,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
): { mid: SurfacePointFn; normal?: (u: number, v: number, target: THREE.Vector3) => void } {
  return {
    mid: (u, v, t) => mid(u0 + u * (u1 - u0), v0 + v * (v1 - v0), t),
    normal: normalFn ? (u, v, t) => normalFn(u0 + u * (u1 - u0), v0 + v * (v1 - v0), t) : undefined,
  };
}

/** 保证整组部件在模型局部空间的最低顶点精确落在 y = 0（任何参数下底面绝不穿地） */
function normalizeMinYToZero(parts: ModelPartSpec[]): ModelPartSpec[] {
  let minY = Infinity;
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    const b = p.geometry.boundingBox;
    if (b && b.min.y < minY) minY = b.min.y;
  }
  if (Number.isFinite(minY) && Math.abs(minY) > 1e-9) {
    for (const p of parts) {
      p.geometry.translate(0, -minY, 0);
      p.geometry.computeBoundingBox();
      p.geometry.computeBoundingSphere();
    }
  }
  return parts;
}

function finalizeParts(parts: ModelPartSpec[]): ModelPartSpec[] {
  for (const p of parts) {
    const g = p.geometry;
    if (!g.getIndex()) {
      const n = g.getAttribute('position').count;
      const seq = new Uint32Array(n);
      for (let i = 0; i < n; i++) seq[i] = i;
      g.setIndex(new THREE.BufferAttribute(seq, 1));
    }
  }
  return normalizeMinYToZero(parts);
}

// ═════════════════════════ ② pack-shopping-bag 精品纸质购物袋 ═════════════════════════

export const BAG_SLOT_ASPECT = 0.8; // 4:5
const BAG_PAPER_T = 0.14; // 纸张实厚 0.14cm
const BAG_ROPE_R = 0.22;
const BAG_HANDLE_EXIT_RAD = (12 * Math.PI) / 180; // 出孔切向相对气眼外法线上扬 22°，绳/带截面全程留在环孔净径内
const BAG_HANDLE_TAIL_T = 0.04; // 孔内直线穿绳段占曲线参数首尾比例

interface BagLayout {
  width: number;
  height: number;
  bodyH: number;
  halfD: number;
  inset: number;
  bulgeAmp: number;
  handleRise: number;
  handleType: 'rope' | 'ribbon';
  artW: number;
  artH: number;
}

function bagLayout(params: Record<string, unknown>): BagLayout {
  const width = pNum(params, 'width', 32, 26, 40);
  const height = pNum(params, 'height', 51, 42, 62);
  const handleRise = pNum(params, 'handleRise', 11, 7, 15);
  const depth = pNum(params, 'depth', 12, 9, 16);
  const halfD = depth * 0.5;
  const gussetDepth = pNum(params, 'gussetDepth', 3.6, 2.0, 5.0);
  const inset = Math.min(gussetDepth, halfD - 1.1);
  const bodyH = height - handleRise;
  const fullness = pNum(params, 'fullness', 0.35, 0, 1);
  const artH = Math.min(bodyH - 1.0, (width - 1.6) / BAG_SLOT_ASPECT);
  const artW = artH * BAG_SLOT_ASPECT;
  return {
    width,
    height,
    bodyH,
    halfD,
    inset,
    bulgeAmp: fullness * 1.3,
    handleRise,
    handleType: pStr(params, 'handleType', 'rope') === 'ribbon' ? 'ribbon' : 'rope',
    artW,
    artH,
  };
}

/** 袋身前/后片参数曲面（side=+1 正面朝 +Z，side=-1 背面朝 -Z 且 UV 不镜像） */
function bagPanelSurface(l: BagLayout, side: 1 | -1): SurfacePointFn {
  const { width: W, bodyH, halfD, bulgeAmp } = l;
  const uW = (u: number) => (side * (u - 0.5) * W);
  const bulge = (u: number, v: number) =>
    bulgeAmp * Math.pow(Math.max(0, Math.sin(Math.PI * u)), 1.3) * Math.sin(Math.PI * v);
  return (u, v, t) => {
    const x = uW(u);
    const y = v * bodyH;
    const z = side * (halfD + bulge(u, v));
    return t.set(x, y, z);
  };
}

/** 两侧风琴折 V 形内折单翼（实厚倒角纸板，端部嵌接进前/后片纸厚内） */
function bagGussetWingGeometry(
  l: BagLayout,
  sx: 1 | -1,
  wing: 'front' | 'back',
): THREE.BufferGeometry {
  const { width: W, bodyH, halfD, inset } = l;
  const cornerX = W * 0.5 - BAG_PAPER_T * 0.5 - 0.014;
  const creaseX = cornerX - inset;
  const seamZ = halfD - BAG_PAPER_T * 0.45;
  const seam: [number, number] = [sx * cornerX, wing === 'front' ? seamZ : -seamZ];
  const crease: [number, number] = [sx * creaseX, 0];

  const dx = crease[0] - seam[0];
  const dz = crease[1] - seam[1];
  const len = Math.hypot(dx, dz) + 0.18; // 两端各外探 0.09cm 嵌入相邻纸层（嵌接，不共面）
  const geo = roundedSlabGeometry(len, bodyH, 0.04, BAG_PAPER_T, 0.02);

  const eX = new THREE.Vector3(dx, 0, dz).normalize();
  const eY = new THREE.Vector3(0, 1, 0);
  const eZ = new THREE.Vector3().crossVectors(eX, eY).normalize();
  if (eZ.x * sx < 0) {
    eX.negate();
    eZ.negate();
  }
  const m = new THREE.Matrix4().makeBasis(eX, eY, eZ);
  m.setPosition((seam[0] + crease[0]) * 0.5, bodyH * 0.5, (seam[1] + crease[1]) * 0.5);
  geo.applyMatrix4(m);
  geo.computeBoundingBox();
  return geo;
}

/**
 * 解析提手曲线（直接 3D 锚点，不经过袋口 v=1 截断投影）：
 * - 首尾两段为固定孔轴切向的直线穿绳段，严格穿过左右气眼中心 leftHole / rightHole，内端收在纸层内；
 * - 中段为左右镜像的三次 Hermite 拱形，在气眼处与穿绳段 C¹ 相切、拱顶水平相切；
 * - 调整拱顶 yApex 只改变拱顶控制点与切向量，两端锚点恒定不动。
 */
class HandleArchCurve extends THREE.Curve<THREE.Vector3> {
  private readonly leftIn: THREE.Vector3;
  private readonly leftHole: THREE.Vector3;
  private readonly rightHole: THREE.Vector3;
  private readonly rightIn: THREE.Vector3;
  private readonly apex: THREE.Vector3;
  private readonly m0Left: THREE.Vector3;
  private readonly mApex: THREE.Vector3;
  private readonly m0Right: THREE.Vector3;

  constructor(
    leftIn: THREE.Vector3,
    leftHole: THREE.Vector3,
    rightHole: THREE.Vector3,
    rightIn: THREE.Vector3,
    apex: THREE.Vector3,
    m0Left: THREE.Vector3,
    mApex: THREE.Vector3,
    m0Right: THREE.Vector3,
  ) {
    super();
    this.leftIn = leftIn;
    this.leftHole = leftHole;
    this.rightHole = rightHole;
    this.rightIn = rightIn;
    this.apex = apex;
    this.m0Left = m0Left;
    this.mApex = mApex;

    this.m0Right = m0Right;
    const tailSpan = 0.5 - BAG_HANDLE_TAIL_T;
    this.m0Left.copy(leftHole).sub(leftIn).multiplyScalar(tailSpan / BAG_HANDLE_TAIL_T);
    this.m0Right.copy(rightIn).sub(rightHole).multiplyScalar(tailSpan / BAG_HANDLE_TAIL_T);
  }

  private static hermite(
    p0: THREE.Vector3,
    p3: THREE.Vector3,
    m0: THREE.Vector3,
    m1: THREE.Vector3,
    u: number,
    target: THREE.Vector3,
  ): THREE.Vector3 {
    const u2 = u * u;
    const u3 = u2 * u;
    return target
      .set(0, 0, 0)
      .addScaledVector(p0, 2 * u3 - 3 * u2 + 1)
      .addScaledVector(m0, u3 - 2 * u2 + u)
      .addScaledVector(p3, -2 * u3 + 3 * u2)
      .addScaledVector(m1, u3 - u2);
  }

  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const ct = clamp(t, 0, 1);
    const t0 = BAG_HANDLE_TAIL_T;
    const span = 0.5 - t0;
    if (ct <= t0) return target.lerpVectors(this.leftIn, this.leftHole, ct / t0);
    if (ct >= 1 - t0) {
      return target.lerpVectors(this.rightHole, this.rightIn, (ct - (1 - t0)) / t0);
    }
    if (ct <= 0.5) {
      return HandleArchCurve.hermite(this.leftHole, this.apex, this.m0Left, this.mApex, (ct - t0) / span, target);
    }
    return HandleArchCurve.hermite(this.apex, this.rightHole, this.mApex, this.m0Right, (ct - 0.5) / span, target);
  }
}

/** 由解析截面 (b, n) 沿 3D 曲线扫掠缎带（Bishop 平行传输标架，不翻转不扭曲） */
function sweepRibbonGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  strapW: number,
  strapT: number,
  steps = 160,
): THREE.BufferGeometry {
  type ProfPt = { b: number; n: number };
  const prof: ProfPt[] = [];
  const hw = strapW * 0.5;
  const hh = strapT * 0.5;
  const cr = Math.min(hh * 0.7, hw * 0.2);
  const corners: [number, number, number][] = [
    [hw - cr, -hh + cr, -Math.PI / 2],
    [hw - cr, hh - cr, 0],
    [-hw + cr, hh - cr, Math.PI / 2],
    [-hw + cr, -hh + cr, Math.PI],
  ];
  for (const [cx, cy, pStart] of corners) {
    for (let k = 0; k <= 3; k++) {
      const a = pStart + (Math.PI / 2) * (k / 3);
      prof.push({ b: cx + cr * Math.cos(a), n: cy + cr * Math.sin(a) });
    }
  }
  const cleanProf: ProfPt[] = prof.filter((p, i) => {
    const prev = prof[(i - 1 + prof.length) % prof.length];
    return Math.hypot(p.b - prev.b, p.n - prev.n) > 1e-5;
  });
  const mCount = cleanProf.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tanPrev = new THREE.Vector3();
  const bVec = new THREE.Vector3();

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    if (i === 0) {
      bVec.crossVectors(tan, new THREE.Vector3(0, 1, 0));
      if (bVec.lengthSq() < 1e-4) bVec.set(1, 0, 0);
      bVec.normalize();
    } else {
      // 平行传输：将上一帧 B 投影到当前法平面
      bVec.addScaledVector(tan, -bVec.dot(tan)).normalize();
    }
    tanPrev.copy(tan);
    const nVec = new THREE.Vector3().crossVectors(bVec, tanPrev).normalize();
    for (let j = 0; j < mCount; j++) {
      const p = cleanProf[j];
      positions.push(
        pt.x + bVec.x * p.b + nVec.x * p.n,
        pt.y + bVec.y * p.b + nVec.y * p.n,
        pt.z + bVec.z * p.b + nVec.z * p.n,
      );
      uvs.push(j / mCount, t * curve.getLength() * 0.4);
    }
  }

  // 侧面与封口使用统一拓扑绕序（全局判定一次翻转，避免非平面四边形两三角形绕序不一致）
  const quadNormal = (i0: number, i1: number, i2: number) => {
    const p0 = new THREE.Vector3().fromArray(positions, i0 * 3);
    const p1 = new THREE.Vector3().fromArray(positions, i1 * 3);
    const p2 = new THREE.Vector3().fromArray(positions, i2 * 3);
    return new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0));
  };
  const ringCenters: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) ringCenters.push(curve.getPointAt(i / steps));

  const a0 = 0;
  const c0 = mCount;
  const d0 = mCount + 1;
  const hint0 = new THREE.Vector3().fromArray(positions, a0 * 3).add(new THREE.Vector3().fromArray(positions, d0 * 3)).multiplyScalar(0.5).sub(ringCenters[0]);
  const flipSide = quadNormal(a0, c0, d0).dot(hint0) < 0;

  const emitTri = (i0: number, i1: number, i2: number, flip: boolean) => {
    if (flip) indices.push(i0, i2, i1);
    else indices.push(i0, i1, i2);
  };

  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < mCount; j++) {
      const jn = (j + 1) % mCount;
      const a = i * mCount + j;
      const b = i * mCount + jn;
      const c = (i + 1) * mCount + j;
      const d = (i + 1) * mCount + jn;
      emitTri(a, c, d, flipSide);
      emitTri(a, d, b, flipSide);
    }
  }

  for (const end of [0, 1]) {
    const tEnd = end === 0 ? 0 : 1;
    const ring = end === 0 ? 0 : steps;
    const pt = curve.getPointAt(tEnd);
    const tan = curve.getTangentAt(tEnd).normalize();
    const outward = tan.clone().multiplyScalar(end === 0 ? -1 : 1);
    const centerIdx = positions.length / 3;
    positions.push(pt.x, pt.y, pt.z);
    uvs.push(0.5, end);
    const jA = ring * mCount;
    const jB = ring * mCount + 1;
    const flipCap = quadNormal(centerIdx, jA, jB).dot(outward) < 0;
    for (let j = 0; j < mCount; j++) {
      const jn = (j + 1) % mCount;
      emitTri(centerIdx, ring * mCount + j, ring * mCount + jn, flipCap);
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

/** 单面提手总成：气眼环 + 内垫片 + 1 根解析拱形提手（每面 1 根闭环拱、两侧各穿 1 只气眼） */
function bagHandleParts(l: BagLayout, side: 1 | -1, out: ModelPartSpec[], tag: string): void {
  const panelMid = bagPanelSurface(l, side);
  const { width: W, bodyH, height } = l;
  const xG = W * 0.27;
  const yHole = bodyH - 3.5;
  const isRope = l.handleType === 'rope';

  const frameAtXY = (x: number, y: number) => {
    const u = 0.5 + x / (side * W);
    const v = clamp(y / bodyH, 0, 1);
    const m = new THREE.Vector3();
    const n = new THREE.Vector3();
    panelMid(u, v, m);
    numericOutwardNormal(panelMid, u, v, n);
    return { m, n };
  };

  const torusMajor = 0.46;
  const torusTube = 0.135;
  const sGrommetCenter = BAG_PAPER_T * 0.5 + 0.06 + torusTube; // 环底高于纸面 0.06（高于印刷层 0.03）

  // 气眼位置沿法向贴合纸面：计算与气眼中心同法向的支撑点
  const holeFrames: { m: THREE.Vector3; n: THREE.Vector3 }[] = [];
  for (const sx of [-1, 1]) {
    const xHole = sx * xG;
    const { m, n } = frameAtXY(xHole, yHole);
    holeFrames.push({ m, n });
    // 显式局部标架：局部 X 水平（椭圆气眼长轴）、局部 Y 沿袋面向上、局部 Z = n，避免背面近 180° 万向节旋转导致椭圆长轴歪斜
    const eX = new THREE.Vector3(0, 1, 0).cross(n).normalize();
    const eY = new THREE.Vector3().crossVectors(n, eX).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(eX, eY, n));

    const eyelet = new THREE.TorusGeometry(torusMajor, torusTube, 14, 40);
    if (!isRope) eyelet.scale(3.2, 1, 1); // 缎带用横向椭圆气眼（内孔净宽 ≈2.08cm > 缎带宽 1.8cm）
    eyelet.applyQuaternion(q);
    const pEye = m.clone().addScaledVector(n, sGrommetCenter);
    eyelet.translate(pEye.x, pEye.y, pEye.z);
    eyelet.computeBoundingBox();
    out.push({ key: `eyelet-${tag}-${sx}`, geometry: eyelet, materialKey: 'grommet', castShadow: true, receiveShadow: true });

    const washer = annularRingGeometry(0.28, 0.62, -0.035, 0.035, 0.012, 40);
    washer.rotateX(Math.PI / 2);
    washer.applyQuaternion(q);
    const exitLocal = n.clone().multiplyScalar(Math.cos(BAG_HANDLE_EXIT_RAD)).addScaledVector(new THREE.Vector3(0, 1, 0), Math.sin(BAG_HANDLE_EXIT_RAD)).normalize();
    const tWash = (sGrommetCenter - (-0.111)) / Math.cos(BAG_HANDLE_EXIT_RAD);
    const pWash = m.clone().addScaledVector(n, sGrommetCenter).addScaledVector(exitLocal, -tWash);
    washer.translate(pWash.x, pWash.y, pWash.z);
    washer.computeBoundingBox();
    out.push({ key: `washer-${tag}-${sx}`, geometry: washer, materialKey: 'grommet', castShadow: false, receiveShadow: true });
  }

  // 两端固定锚点与对应气眼环中心严格同心（m + n * sGrommetCenter），略低于袋口内壁
  const [leftFrame, rightFrame] = holeFrames;
  const leftHole = leftFrame.m.clone().addScaledVector(leftFrame.n, sGrommetCenter);
  const rightHole = rightFrame.m.clone().addScaledVector(rightFrame.n, sGrommetCenter);
  const exitDir = (n: THREE.Vector3): THREE.Vector3 => {
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize();
    return n
      .clone()
      .multiplyScalar(Math.cos(BAG_HANDLE_EXIT_RAD))
      .addScaledVector(up, Math.sin(BAG_HANDLE_EXIT_RAD))
      .normalize();
  };
  const dL = exitDir(leftFrame.n);
  const dR = exitDir(rightFrame.n);
  // 内端收在纸层厚度与内衬之间（s = -0.04，外侧不可见，也不触碰垫片/内衬）
  const tailIn = (sGrommetCenter + 0.48) / Math.cos(BAG_HANDLE_EXIT_RAD); // 内端深入腔内绳结，不卡在纸层中
  const leftIn = leftHole.clone().addScaledVector(dL, -tailIn);
  const rightIn = rightHole.clone().addScaledVector(dR, -tailIn);
  const zApex = (leftHole.z + rightHole.z) * 0.5 + side * (isRope ? 2.8 : 3.2); // 拱顶外弓平面

  const buildHandleGeometry = (yApex: number): THREE.BufferGeometry => {
    const mOut = Math.hypot(xG, yApex - leftHole.y) * 1.2;
    const curve = new HandleArchCurve(
      leftIn,
      leftHole,
      rightHole,
      rightIn,
      new THREE.Vector3(0, yApex, zApex),
      dL.clone().multiplyScalar(mOut),
      new THREE.Vector3(xG * 2.2, 0, 0),
      dR.clone().multiplyScalar(-mOut),
    );
    return isRope
      ? new THREE.TubeGeometry(curve, 144, BAG_ROPE_R, 20, false)
      : sweepRibbonGeometry(curve, 1.8, 0.12, 170);
  };

  // 仅迭代调整拱顶高度参数使最高点精确等于总高 height，绝不整体平移几何（两端始终留在穿绳孔内）
  let yApex = height - (isRope ? BAG_ROPE_R : 0.06);
  let hGeo = buildHandleGeometry(yApex);
  for (let iter = 0; iter < 4; iter++) {
    hGeo.computeBoundingBox();
    const err = height - (hGeo.boundingBox?.max.y ?? height);
    if (Math.abs(err) < 1e-4) break;
    hGeo.dispose();
    yApex += err;
    hGeo = buildHandleGeometry(yApex);
  }
  hGeo.computeBoundingBox();
  hGeo.computeBoundingSphere();
  out.push({ key: `handle-${tag}`, geometry: hGeo, materialKey: 'handle', castShadow: true, receiveShadow: true });

  // 腔内绳结 / 缎带止滑垫：覆盖提手内端开口并抵在气眼垫圈内侧
  for (const [sx, innerPt, dir] of [[-1, leftIn, dL], [1, rightIn, dR]] as const) {
    let stopGeo: THREE.BufferGeometry;
    if (isRope) {
      stopGeo = new THREE.SphereGeometry(0.25, 20, 14);
    } else {
      stopGeo = roundedSlabGeometry(1.6, 0.42, 0.12, 0.22, 0.03);
      const ex = new THREE.Vector3(1, 0, 0);
      const ey = dir.clone().normalize();
      const ez = new THREE.Vector3().crossVectors(ex, ey).normalize();
      ex.crossVectors(ey, ez).normalize();
      stopGeo.applyMatrix4(new THREE.Matrix4().makeBasis(ex, ey, ez));
    }
    stopGeo.translate(innerPt.x, innerPt.y, innerPt.z);
    stopGeo.computeBoundingBox();
    out.push({ key: `handle-stop-${tag}-${sx}`, geometry: stopGeo, materialKey: 'handle', castShadow: true, receiveShadow: true });
  }
}

export function buildShoppingBagParts(params: Record<string, unknown>): ModelPartSpec[] {
  const l = bagLayout(params);
  const parts: ModelPartSpec[] = [];

  for (const side of [1, -1] as const) {
    const tag = side === 1 ? 'front' : 'back';
    const mid = bagPanelSurface(l, side);
    const paper = normalOffsetShellGeometry({
      mid,
      offset: -BAG_PAPER_T * 0.5,
      thickness: BAG_PAPER_T,
      segX: 32,
      segY: 36,
      groups: true,
    });
    parts.push({
      key: `panel-${tag}`,
      geometry: paper,
      materialKey: 'paper',
      castShadow: true,
      receiveShadow: true,
    });

    // 正反双面贴图层：沿曲面外法线精确外移 PAPER_T/2 + 0.018cm，物理窗口严格 4:5
    const uHalf = l.artW / (2 * l.width);
    const vHalf = l.artH / (2 * l.bodyH);
    const artSurf = subSurface(mid, undefined, 0.5 - uHalf, 0.5 + uHalf, 0.5 - vHalf, 0.5 + vHalf);
    const art = normalOffsetShellGeometry({
      mid: artSurf.mid,
      offset: BAG_PAPER_T * 0.5 + 0.018,
      thickness: 0.012,
      segX: 28,
      segY: 32,
    });
    parts.push({
      key: `art-${tag}`,
      geometry: art,
      materialKey: side === 1 ? 'frontArt' : 'backArt',
      castShadow: false,
      receiveShadow: true,
      renderOrder: 1,
    });

    // 袋口内侧加强衬条（距内纸面 0.04cm 空气隙，非共面）
    const stripSurf = subSurface(mid, undefined, 0.1, 0.9, (l.bodyH - 2.9) / l.bodyH, (l.bodyH - 0.25) / l.bodyH);
    const strip = normalOffsetShellGeometry({
      mid: stripSurf.mid,
      offset: -BAG_PAPER_T * 0.5 - 0.056,
      thickness: 0.05,
      segX: 24,
      segY: 4,
    });
    parts.push({
      key: `innerStrip-${tag}`,
      geometry: strip,
      materialKey: 'paperInner',
      castShadow: false,
      receiveShadow: true,
    });
  }

  // 四片侧风琴折翼（左前/左后/右前/右后）
  for (const sx of [1, -1] as const) {
    for (const wing of ['front', 'back'] as const) {
      parts.push({
        key: `gusset-${sx}-${wing}`,
        geometry: bagGussetWingGeometry(l, sx, wing),
        materialKey: 'gussetPaper',
        castShadow: true,
        receiveShadow: true,
      });
    }
  }

  // 袋底封底板（底面高于袋口下缘 y=0 共 0.04cm，内嵌四壁纸厚内）
  const bottomBoard = roundedSlabGeometry(
    l.width - BAG_PAPER_T * 0.6,
    l.halfD * 2 - BAG_PAPER_T * 0.6,
    0.4,
    BAG_PAPER_T,
    0.02,
  );
  bottomBoard.rotateX(-Math.PI / 2);
  bottomBoard.translate(0, 0.04 + BAG_PAPER_T * 0.5, 0);
  bottomBoard.computeBoundingBox();
  parts.push({ key: 'bottomBoard', geometry: bottomBoard, materialKey: 'paperInner', castShadow: true, receiveShadow: true });

  bagHandleParts(l, 1, parts, 'front');
  bagHandleParts(l, -1, parts, 'back');

  return finalizeParts(parts);
}

// ═════════════════════════ ③ print-magazine-cover 立式杂志封面陈列 ═════════════════════════

export const MAGAZINE_W = 22.5;
export const MAGAZINE_H = 30;
export const MAGAZINE_COVER_ASPECT = MAGAZINE_W / MAGAZINE_H; // 0.75 精确
export const MAGAZINE_SPINE_DEFAULT_W = 1.8;
export const MAGAZINE_SPINE_ART_H = 27;
export const MAGAZINE_SPINE_ASPECT = MAGAZINE_SPINE_DEFAULT_W / MAGAZINE_SPINE_ART_H; // 1/15 精确
const MAG_COVER_T = 0.12;
const MAG_SPINE_T = 0.14;
const MAG_FLY_T = 0.035;

interface MagLayout {
  W: number;
  H: number;
  D: number;
  openDeg: number;
  pageCurl: number;
  leanDeg: number;
}

function magLayout(params: Record<string, unknown>): MagLayout {
  return {
    W: pNum(params, 'width', MAGAZINE_W, 18, 26),
    H: pNum(params, 'height', MAGAZINE_H, 24, 34),
    D: pNum(params, 'spineThickness', 2.0, 1.2, 3.2),
    openDeg: pNum(params, 'openAngle', 8, 0, 24),
    pageCurl: pNum(params, 'pageCurl', 0.32, 0, 1),
    leanDeg: pNum(params, 'leanBack', 5, -4, 16),
  };
}

/** 绕竖直书脊铰链 (hingeX, hingeZ) 向前 +Z 翻开 angleRad 的曲面书页中面与精确外法线 */
function hingedPageSurface(
  hingeX: number,
  hingeZ: number,
  angleRad: number,
  s0: number,
  s1: number,
  y0: number,
  leafH: number,
  curlAmp: number,
): { mid: SurfacePointFn; normal: (u: number, v: number, target: THREE.Vector3) => void } {
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const curlLocal = (s: number, y: number) => {
    const tS = clamp(s / (s1 - s0), 0, 1);
    const v = (y - y0) / leafH;
    const cornerWave = 0.72 + 0.28 * Math.cos(Math.PI * (v - 0.3));
    return curlAmp * Math.pow(tS, 2.3) * cornerWave;
  };

  const mid: SurfacePointFn = (u, v, target) => {
    const s = s0 + u * (s1 - s0);
    const y = y0 + v * leafH;
    const zl = curlLocal(s, y);
    // R_y(-angleRad)：(s, zl) → (s·cosA − zl·sinA, s·sinA + zl·cosA)
    return target.set(
      hingeX + s * cosA - zl * sinA,
      y,
      hingeZ + s * sinA + zl * cosA,
    );
  };

  const normal = (u: number, v: number, target: THREE.Vector3) => {
    const s = s0 + u * (s1 - s0);
    const y = y0 + v * leafH;
    const e = 0.01;
    const ds = (curlLocal(s + e, y) - curlLocal(s - e, y)) / (2 * e);
    const dy = (curlLocal(s, y + e) - curlLocal(s, y - e)) / (2 * e);
    // 局部未旋转法线 (-ds, -dy, 1)，再乘 R_y(-angleRad)
    const nx = -ds;
    const ny = -dy;
    const nz = 1;
    return target.set(nx * cosA - nz * sinA, ny, nx * sinA + nz * cosA).normalize();
  };

  return { mid, normal };
}

export function buildMagazineParts(params: Record<string, unknown>): ModelPartSpec[] {
  const l = magLayout(params);
  const W = l.W;
  const H = l.H;
  const D = l.D;
  const halfIn = D * 0.5 - MAG_COVER_T; // 封面内侧面距中心 Z
  const parts: ModelPartSpec[] = [];

  // 1) 方脊外包（位于封面板左切口外侧 0.015cm，绝不与前后封面共面或穿插）
  const spineZLen = D + 0.12;
  const spineYLen = H - 0.06;
  const spineXCenter = -W * 0.5 - 0.015 - MAG_SPINE_T * 0.5;
  const spineGeo = roundedSlabGeometry(spineZLen, spineYLen, 0.32, MAG_SPINE_T, 0.03);
  spineGeo.rotateY(Math.PI / 2);
  spineGeo.translate(spineXCenter, H * 0.5, 0);
  spineGeo.computeBoundingBox();
  parts.push({ key: 'spineBoard', geometry: spineGeo, materialKey: 'coverOuter', castShadow: true, receiveShadow: true });

  // 书脊贴图层：面对书脊（法线 -X）时 u 沿 +Z 从左向右，UV 正向
  const spineOuterX = spineXCenter - MAG_SPINE_T * 0.5;
  const spineArtW = D - 0.2; // 默认 1.8
  const spineArtH = H - 3; // 默认 27，与宽 1.8 构成 1/15
  const spineArtMid: SurfacePointFn = (u, v, t) =>
    t.set(spineOuterX, H * 0.5 + (v - 0.5) * spineArtH, (u - 0.5) * spineArtW);
  const spineArt = normalOffsetShellGeometry({
    mid: spineArtMid,
    normal: (_u, _v, t) => t.set(-1, 0, 0),
    offset: 0.018,
    thickness: 0.01,
    segX: 4,
    segY: 16,
  });
  parts.push({ key: 'spineArt', geometry: spineArt, materialKey: 'spineArt', castShadow: false, receiveShadow: true, renderOrder: 1 });

  // 2) 封底板 + 封底贴图层
  const backBoard = roundedSlabGeometry(W, H, 0.18, MAG_COVER_T, 0.025);
  backBoard.translate(0, H * 0.5, -D * 0.5 + MAG_COVER_T * 0.5);
  backBoard.computeBoundingBox();
  parts.push({ key: 'backBoard', geometry: backBoard, materialKey: 'coverOuter', castShadow: true, receiveShadow: true });

  const backArtW = Math.min(W - 0.36, (H - 0.5) * MAGAZINE_COVER_ASPECT);
  const backArtH = backArtW / MAGAZINE_COVER_ASPECT;
  const backArtMid: SurfacePointFn = (u, v, t) =>
    t.set(-(u - 0.5) * backArtW, H * 0.5 + (v - 0.5) * backArtH, -D * 0.5);
  const backArt = normalOffsetShellGeometry({
    mid: backArtMid,
    normal: (_u, _v, t) => t.set(0, 0, -1),
    offset: 0.018,
    thickness: 0.012,
    segX: 8,
    segY: 10,
  });
  parts.push({ key: 'backArt', geometry: backArt, materialKey: 'backArt', castShadow: false, receiveShadow: true, renderOrder: 1 });

  // 3) 内页纸叠（12 张实厚薄页合并，页间真实空气隙，所有页共享同一抛物弓形 z_bow 保证处处等距不接触）
  const flyPitch = 0.09;
  const zFly1 = halfIn - 0.09 - MAG_FLY_T * 0.5;
  const zFlys = [zFly1 - 2 * flyPitch, zFly1 - flyPitch, zFly1]; // 从内到外 3 张飘页
  const zBlockTop = zFlys[0] - MAG_FLY_T * 0.5 - 0.07;
  const zBlockBot = -halfIn + 0.06;
  const blockT = zBlockTop - zBlockBot;
  const N_LEAVES = 12;
  const tLeaf = (blockT * 0.62) / N_LEAVES;
  const leafGap = (blockT - N_LEAVES * tLeaf) / (N_LEAVES - 1);

  const leafL = -W * 0.5 + 0.28; // 位于铰链线右侧，翻开页面时远离纸叠
  const leafH = H - 0.24;
  const leafSheets: THREE.BufferGeometry[] = [];
  for (let i = 0; i < N_LEAVES; i++) {
    const stagger = (((i * 7) % 5) - 2) * 0.022;
    const leafR = W * 0.5 - 0.18 + stagger; // 封面飘口 ≥0.13cm
    const leafW = leafR - leafL;
    const zc = zBlockBot + tLeaf * 0.5 + i * (tLeaf + leafGap);
    const mid: SurfacePointFn = (u, v, t) =>
      t.set(leafL + u * leafW, 0.12 + v * leafH, zc + 0.06 * u * u);
    leafSheets.push(
      normalOffsetShellGeometry({
        mid,
        offset: -tLeaf * 0.5,
        thickness: tLeaf,
        segX: 14,
        segY: 10,
      }),
    );
  }
  parts.push({
    key: 'pageBlock',
    geometry: mergeGeometries(leafSheets),
    materialKey: 'pages',
    castShadow: true,
    receiveShadow: true,
  });

  // 4) 微微翻页：3 张内飘页按递增开角扇形展开（开角与卷曲量均严格随层级递增，绝不互穿）
  const hingeX = -W * 0.5 + 0.16;
  const sCoverL = -0.13; // 铰链左侧小折耳，仍与书脊内壁保持 >0.04cm 净隙
  const sCoverR = W - 0.16; // 闭合时封面右缘精确位于 x = +W/2
  const openRad = THREE.MathUtils.degToRad(l.openDeg);
  const baseCurl = l.pageCurl * 2.6;

  const flyFactors = [0.28, 0.52, 0.76]; // 对应 zFlys（内→外）
  for (let k = 0; k < 3; k++) {
    const f = flyFactors[k];
    const page = hingedPageSurface(
      hingeX,
      zFlys[k],
      openRad * f,
      0,
      sCoverR - 0.1 - 0.03 * (2 - k),
      0.12,
      leafH,
      baseCurl * f,
    );
    const g = normalOffsetShellGeometry({
      mid: page.mid,
      normal: page.normal,
      offset: -MAG_FLY_T * 0.5,
      thickness: MAG_FLY_T,
      segX: 24,
      segY: 24,
    });
    parts.push({ key: `flyPage-${k}`, geometry: g, materialKey: 'pages', castShadow: false, receiveShadow: true });
  }

  // 5) 前封面（外 glossy 封面板 group0 + 内白纸 group1）与封面贴图层（同一曲面法向偏置）
  const hingeZCover = halfIn + MAG_COVER_T * 0.5; // 闭合封面中面 Z = D/2 - COVER_T/2
  const coverSurf = hingedPageSurface(hingeX, hingeZCover, openRad, sCoverL, sCoverR, 0, H, baseCurl);
  const coverBoardGeo = normalOffsetShellGeometry({
    mid: coverSurf.mid,
    normal: coverSurf.normal,
    offset: -MAG_COVER_T * 0.5,
    thickness: MAG_COVER_T,
    segX: 32,
    segY: 36,
    groups: true,
  });
  parts.push({
    key: 'frontCover',
    geometry: coverBoardGeo,
    materialKey: 'frontCover',
    castShadow: true,
    receiveShadow: true,
  });

  const sSpan = sCoverR - sCoverL;
  const coverArtW = Math.min(sSpan - 0.36, (H - 0.5) * MAGAZINE_COVER_ASPECT);
  const coverArtH = coverArtW / MAGAZINE_COVER_ASPECT; // 精确 0.75
  const mS = (sSpan - coverArtW) * 0.5;
  const vMargin = (H - coverArtH) * 0.5;
  const artSub = subSurface(
    coverSurf.mid,
    coverSurf.normal,
    mS / sSpan,
    1 - mS / sSpan,
    vMargin / H,
    1 - vMargin / H,
  );
  const coverArtGeo = normalOffsetShellGeometry({
    mid: artSub.mid,
    normal: artSub.normal,
    offset: MAG_COVER_T * 0.5 + 0.018,
    thickness: 0.012,
    segX: 32,
    segY: 36,
  });
  parts.push({
    key: 'coverArt',
    geometry: coverArtGeo,
    materialKey: 'coverArt',
    castShadow: false,
    receiveShadow: true,
    renderOrder: 1,
  });

  // 6) 后仰陈列倾角：绕原点旋转后按全部顶点真实 minY 平移归零，保证任何角度底边精确落地且离地由 transform 控制
  const leanRad = THREE.MathUtils.degToRad(l.leanDeg);
  const mRot = new THREE.Matrix4().makeRotationX(-leanRad);
  for (const p of parts) {
    p.geometry.applyMatrix4(mRot);
    p.geometry.computeBoundingBox();
  }

  return finalizeParts(parts);
}

// ═════════════════════════ ④ print-table-tent 桌面三角立牌 / 桌卡 ═════════════════════════

export const TABLE_TENT_SLOT_ASPECT = 2 / 3;
const TENT_CARD_T = 0.18;
const TENT_CAP_HY = 0.36;
const TENT_S_EXT = 0.08; // 面板上沿伸入顶折圆脊的嵌接长度

interface TentLayout {
  width: number;
  height: number;
  tiltRad: number;
  L: number;
  originY: number;
  creaseGap: number;
  printStyle: 'full' | 'bordered';
}

function tentLayout(params: Record<string, unknown>): TentLayout {
  const width = pNum(params, 'width', 12, 9, 20);
  const height = pNum(params, 'height', 17.2, 12, 28);
  const tiltDeg = pNum(params, 'tiltAngle', 18, 10, 32);
  const tiltRad = THREE.MathUtils.degToRad(tiltDeg);
  const creaseGap = TENT_CARD_T * 0.85;
  const originY = height - TENT_CAP_HY * 0.5;
  const L = (originY - (TENT_CARD_T * 0.5) * Math.sin(tiltRad)) / Math.cos(tiltRad);
  return {
    width,
    height,
    tiltRad,
    L,
    originY,
    creaseGap,
    printStyle: pStr(params, 'printStyle', 'bordered') === 'full' ? 'full' : 'bordered',
  };
}

function tentPanelSurface(l: TentLayout, side: 1 | -1): SurfacePointFn {
  const { width: W, L, originY, creaseGap, tiltRad } = l;
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const nOut = new THREE.Vector3(0, sinT, side * cosT); // 面板外法线（前 +Z 上仰 / 后 -Z 上仰）
  return (u, v, t) => {
    const x = side * (u - 0.5) * W;
    const s = L - v * (L + TENT_S_EXT); // v=0 底切口 s=L，v=1 顶切口 s=-TENT_S_EXT
    const yBase = originY - s * cosT;
    const zBase = side * (creaseGap + s * sinT);
    const bow = 0.06 * Math.sin(Math.PI * clamp(s / L, 0, 1));
    return t.set(x, yBase + nOut.y * bow, zBase + nOut.z * bow);
  };
}

export function buildTableTentParts(params: Record<string, unknown>): ModelPartSpec[] {
  const l = tentLayout(params);
  const { width: W, L, originY, creaseGap, tiltRad } = l;
  const cosT = Math.cos(tiltRad);
  const parts: ModelPartSpec[] = [];

  for (const side of [1, -1] as const) {
    const tag = side === 1 ? 'front' : 'back';
    const mid = tentPanelSurface(l, side);
    const board = normalOffsetShellGeometry({
      mid,
      offset: -TENT_CARD_T * 0.5,
      thickness: TENT_CARD_T,
      segX: 12,
      segY: 20,
      groups: true,
    });
    parts.push({
      key: `panel-${tag}`,
      geometry: board,
      materialKey: 'card',
      castShadow: true,
      receiveShadow: true,
    });

    // 印刷窗口始终保持 2:3 精确物理比例（UV 零拉伸），仅留边宽度随工艺切换
    const mX = l.printStyle === 'full' ? 0.08 : 0.55;
    const mEnd = l.printStyle === 'full' ? 0.14 : 0.5;
    const artW = Math.min(W - 2 * mX, (L - 2 * mEnd) * TABLE_TENT_SLOT_ASPECT);
    const artSlant = artW / TABLE_TENT_SLOT_ASPECT;
    const sMid = L * 0.5;
    const sTop = sMid - artSlant * 0.5; // 距顶较近（s 较小）
    const sBot = sMid + artSlant * 0.5; // 距底较近（s 较大）
    const sToV = (s: number) => (L - s) / (L + TENT_S_EXT);
    const uSpan = artW / W;
    const artMid: SurfacePointFn = (ua, va, t) => {
      const u = 0.5 + (ua - 0.5) * uSpan;
      const s = lerp(sBot, sTop, va); // va=0 → 底端 sBot（y 低）
      return mid(u, sToV(s), t);
    };
    const art = normalOffsetShellGeometry({
      mid: artMid,
      offset: TENT_CARD_T * 0.5 + 0.018,
      thickness: 0.012,
      segX: 8,
      segY: 16,
    });
    parts.push({
      key: `art-${tag}`,
      geometry: art,
      materialKey: side === 1 ? 'frontArt' : 'backArt',
      castShadow: false,
      receiveShadow: true,
      renderOrder: 1,
    });
  }

  // 顶部圆折脊套（实厚圆角截面，包覆两面板顶端切口；面板嵌接其中且不穿出）
  const capDZ = 2 * (creaseGap + (TENT_CARD_T * 0.5) * cosT) + 0.16;
  const rCap = Math.min(capDZ, TENT_CAP_HY) * 0.4;
  const capGeo = roundedSlabGeometry(capDZ, TENT_CAP_HY, rCap, W, 0.03);
  capGeo.rotateY(Math.PI / 2);
  capGeo.translate(0, originY, 0);
  capGeo.computeBoundingBox();
  parts.push({ key: 'creaseCap', geometry: capGeo, materialKey: 'creaseCard', castShadow: true, receiveShadow: true });

  return finalizeParts(parts);
}

// ───────────────────────── 取景尺寸信息导出（与真实几何顶点级一致） ─────────────────────────

export type CommercialModelId =
  | 'pack-perfume-bottle'
  | 'pack-shopping-bag'
  | 'print-magazine-cover'
  | 'print-table-tent';

export const COMMERCIAL_MODEL_IDS: CommercialModelId[] = [
  'pack-perfume-bottle',
  'pack-shopping-bag',
  'print-magazine-cover',
  'print-table-tent',
];

export function buildCommercialParts(modelId: string, params: Record<string, unknown>): ModelPartSpec[] {
  switch (modelId) {
    case 'pack-perfume-bottle':
      return buildPerfumeParts(params);
    case 'pack-shopping-bag':
      return buildShoppingBagParts(params);
    case 'print-magazine-cover':
      return buildMagazineParts(params);
    case 'print-table-tent':
      return buildTableTentParts(params);
    default:
      return [];
  }
}

function round3(v: number): number {
  return Number(v.toFixed(3));
}

/**
 * 供取景使用的精确局部包围盒（遍历所有部件变换后的真实顶点，不含相机/世界变换）：
 * - 返回模型局部坐标下的 min/max/size/center（局部底面 min.y = 0）；
 * - 调用后所有临时几何体立即 dispose，不残留 CPU/GPU 资源。
 */
export function computeCommercialBounds(
  modelId: string,
  params: Record<string, unknown> = {},
): LocalBounds | null {
  const parts = buildCommercialParts(modelId, params);
  if (parts.length === 0) return null;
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
  return {
    min: [round3(box.min.x), round3(box.min.y), round3(box.min.z)],
    max: [round3(box.max.x), round3(box.max.y), round3(box.max.z)],
    size: [round3(size.x), round3(size.y), round3(size.z)],
    center: [round3(center.x), round3(center.y), round3(center.z)],
  };
}
