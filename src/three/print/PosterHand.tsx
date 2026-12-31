import { useMemo } from 'react';
import * as THREE from 'three';
import { trackMaterialTextures } from '@/three/materials';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  DEG,
  createCurvedSheetGeometry,
  pBool,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useTactileMaterial,
} from './shared';

const POSTER_W = 42;
const POSTER_H = 59.4;
const POSTER_BOTTOM_Y = 7.2;
const POSTER_CENTER_Y = POSTER_BOTTOM_Y + POSTER_H * 0.5;
const PAPER_HALF_T = 0.014;

// ───────────────────────── 纸张曲面（几何与手部贴合共用同一真值） ─────────────────────────

function posterOffset(u: number, v: number, curl: number): [number, number, number] {
  const nx = (u - 0.5) * 2;
  const ny = (v - 0.5) * 2;
  const edgeCurl = curl * 2.6 * Math.pow(Math.abs(nx), 2.2);
  const diagTwist = curl * 1.15 * nx * ny;
  const topSag = -0.55 * (1 - nx * nx * 0.6) * Math.max(0, ny) * (0.4 + curl * 0.8);
  const wave = Math.sin(nx * Math.PI * 1.3 + ny * 0.8) * 0.22 * curl;
  return [0, topSag, edgeCurl + diagTwist + wave];
}

function paperPoint(u: number, v: number, curl: number, out = new THREE.Vector3()): THREE.Vector3 {
  const [, dy, dz] = posterOffset(u, v, curl);
  return out.set((u - 0.5) * POSTER_W, POSTER_CENTER_Y + (v - 0.5) * POSTER_H + dy, dz);
}

function paperNormal(u: number, v: number, curl: number, out = new THREE.Vector3()): THREE.Vector3 {
  const du = paperPoint(Math.min(1, u + 0.002), v, curl).sub(paperPoint(Math.max(0, u - 0.002), v, curl));
  const dv = paperPoint(u, Math.min(1, v + 0.002), curl).sub(paperPoint(u, Math.max(0, v - 0.002), curl));
  out.crossVectors(du, dv).normalize();
  if (out.z < 0) out.negate();
  return out;
}

// ───────────────────────── 解剖骨架（局部坐标：+X 拇指侧，+Y 指端方向，+Z 掌侧） ─────────────────────────

interface FingerDef {
  name: string;
  x: number;
  L: readonly [number, number, number];
  r: readonly [number, number, number];
  rz: readonly [number, number, number];
  tip: number;
  spread: number;
}

const FINGER_DEFS: readonly FingerDef[] = [
  { name: 'index', x: 3.05, L: [3.8, 2.42, 1.8], r: [0.97, 0.9, 0.82], rz: [0.87, 0.82, 0.78], tip: 0.7, spread: -4 },
  { name: 'middle', x: 0.85, L: [4.2, 2.78, 2.0], r: [1.0, 0.94, 0.86], rz: [0.9, 0.86, 0.8], tip: 0.72, spread: -0.5 },
  { name: 'ring', x: -1.2, L: [3.92, 2.56, 1.88], r: [0.93, 0.87, 0.8], rz: [0.84, 0.8, 0.75], tip: 0.68, spread: 3.5 },
  { name: 'pinky', x: -3.05, L: [3.1, 1.92, 1.52], r: [0.79, 0.73, 0.67], rz: [0.72, 0.69, 0.65], tip: 0.59, spread: 10 },
];

interface FingerChain {
  joints: THREE.Vector3[];
  dirs: THREE.Vector3[];
  pals: THREE.Vector3[];
  r: readonly number[];
  rz: readonly number[];
  tip: number;
}

interface HandSkeleton {
  fingers: FingerChain[];
  thumb: { C: THREE.Vector3; M: THREE.Vector3; IP: THREE.Vector3; TIP: THREE.Vector3; pal: THREE.Vector3 };
  yEdge: number;
  wristY: number;
  wristZ: number;
}

interface LocalHandSpec {
  yEdge: number;
  mcpYOff: readonly [number, number, number, number];
  mcpZ: readonly [number, number, number, number];
  thumbC: readonly [number, number, number];
  thumbM: readonly [number, number, number];
  thumbIP: readonly [number, number, number];
  thumbTIP: readonly [number, number, number];
}

/** 固定分节微屈姿态（经离线按纸面接触/不穿透解算）：拇指跨边拱起压正面，四指绕边托背面 */
const HAND_SPECS: Record<'topRight' | 'bottomLeft', LocalHandSpec> = {
  topRight: {
    yEdge: 10.2,
    mcpYOff: [-1.5, -1.8, -2.1, -2.4],
    mcpZ: [-0.4, -0.48, -0.56, -0.7],
    thumbC: [2.821, 2.591, -0.146],
    thumbM: [3.6, 6.781, 0.368],
    thumbIP: [3.101, 9.998, 1.111],
    thumbTIP: [3.1, 12.733, 0.885],
  },
  bottomLeft: {
    yEdge: 10.2,
    mcpYOff: [-1.4, -1.7, -2.0, -2.3],
    mcpZ: [-0.42, -0.5, -0.58, -0.72],
    thumbC: [2.873, 2.591, -0.108],
    thumbM: [3.222, 6.668, 1.225],
    thumbIP: [3.561, 9.996, 1.11],
    thumbTIP: [3.366, 12.726, 0.88],
  },
};

const clampNum = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerpNum = (a: number, b: number, t: number) => a + (b - a) * t;

/** 纯标量内环：按指骨长度与指垫贴合背面/避让纸边求解每节方向角 */
function solveFingerChain(def: FingerDef, mcpX: number, mcpY: number, mcpZ: number, yEdge: number, handSign: number): FingerChain {
  const yaw = def.spread * (handSign < 0 ? -1 : 1) * (Math.PI / 180);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const thetas = [0, 0, 0];
  let ay = mcpY;
  let az = mcpZ;
  let prevTh = 0;

  for (let k = 0; k < 3; k++) {
    const L = def.L[k];
    const rzA = def.rz[k];
    const rzB = k === 2 ? def.tip : def.rz[k + 1];
    const rxA = def.r[k];
    const rxB = k === 2 ? def.tip : def.r[k + 1];
    let bestTh = prevTh;
    let bestScore = Infinity;

    for (let deg = -35; deg <= 65; deg += 0.5) {
      const th = deg * (Math.PI / 180);
      const sn = Math.sin(th);
      const cs = Math.cos(th);
      const by = ay + L * cs;
      const bz = az + L * sn;
      let minC = 1e9;
      let maxPadZ = -1e9;
      for (let s = 0; s <= 16; s++) {
        const t = s / 16;
        const py = ay + (by - ay) * t;
        const pz = az + (bz - az) * t;
        const rz = rzA + (rzB - rzA) * t;
        const rx = rxA + (rxB - rxA) * t;
        const ox = yEdge - py;
        const oz = Math.abs(pz) - PAPER_HALF_T;
        const sd = Math.sqrt(((Math.max(ox, 0))*(Math.max(ox, 0)))+((Math.max(oz, 0))*(Math.max(oz, 0)))) + Math.min(Math.max(ox, oz), 0);
        const clear = sd - (rx + rz) * 0.5;
        if (clear < minC) minC = clear;
        const padZ = pz + cs * rz;
        if (py > yEdge - 0.25 && padZ > maxPadZ) maxPadZ = padZ;
      }
      const turnDeg = Math.abs(deg - (prevTh * 180) / Math.PI);
      let score = turnDeg * turnDeg * (k === 0 ? 0.02 : 0.05);
      if (minC < 0.05) {
        const d = 0.05 - minC;
        score += d * d * 8000 + d * 800;
      }
      if (maxPadZ > -0.006) {
        const d = maxPadZ + 0.006;
        score += d * d * 12000 + d * 600;
      }
      score += (maxPadZ + PAPER_HALF_T) * (maxPadZ + PAPER_HALF_T) * 90;
      if (k === 2) {
        const reach = by - yEdge;
        const targetReach = i0Reach(def.name);
        score += (reach - targetReach) * (reach - targetReach) * 0.5;
      }
      if (score < bestScore) {
        bestScore = score;
        bestTh = th;
      }
    }
    thetas[k] = bestTh;
    prevTh = bestTh;
    ay += L * Math.cos(bestTh);
    az += L * Math.sin(bestTh);
  }

  const joints = [new THREE.Vector3(mcpX, mcpY, mcpZ)];
  const dirs: THREE.Vector3[] = [];
  const pals: THREE.Vector3[] = [];
  for (let k = 0; k < 3; k++) {
    const th = thetas[k];
    // 指根坐标未镜像的局部向量乘以 handSign，得到左手/右手正确手性
    const vx = -sy * Math.cos(th) * handSign;
    const vy = cy * Math.cos(th);
    const vz = Math.sin(th);
    const D = new THREE.Vector3(vx, vy, vz).normalize();
    const P = new THREE.Vector3(sy * Math.sin(th) * handSign, -cy * Math.sin(th), Math.cos(th)).normalize();
    dirs.push(D);
    pals.push(P);
    joints.push(joints[k].clone().addScaledVector(D, def.L[k]));
  }
  return { joints, dirs, pals, r: def.r, rz: def.rz, tip: def.tip };
}

function i0Reach(name: string): number {
  return name === 'index' ? 5.4 : name === 'middle' ? 6.2 : name === 'ring' ? 5.2 : 3.4;
}

function buildHandSkeleton(variant: 'topRight' | 'bottomLeft', handSign: 1 | -1): HandSkeleton {
  const spec = HAND_SPECS[variant];
  const yEdge = spec.yEdge;
  const fingers = FINGER_DEFS.map((d, i) =>
    solveFingerChain(d, d.x * handSign, yEdge + spec.mcpYOff[i], spec.mcpZ[i], yEdge, handSign),
  );
  const tv = (a: readonly [number, number, number]) => new THREE.Vector3(a[0] * handSign, a[1], a[2]);
  const C = tv(spec.thumbC);
  const M = tv(spec.thumbM);
  const IP = tv(spec.thumbIP);
  const TIP = tv(spec.thumbTIP);
  const dD = TIP.clone().sub(IP).normalize();
  // 拇指指腹朝向纸面（-Z），背侧朝 +Z
  const pal = new THREE.Vector3(0, 0, -1).addScaledVector(dD, dD.z).normalize();
  const wristY = fingers.reduce((s, f) => s + f.joints[0].y, 0) / 4 - 8.8;
  const wristZ = fingers.reduce((s, f) => s + f.joints[0].z, 0) / 4 - 0.35;
  return { fingers, thumb: { C, M, IP, TIP, pal }, yEdge, wristY, wristZ };
}

// ───────────────────────── 平滑 SDF 皮肤体（掌部鱼际/小鱼际、掌弓、腕部过渡、指节软组织） ─────────────────────────

const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

class EllCap {
  ax: number; ay: number; az: number;
  ux: number; uy: number; uz: number; L: number;
  e1x: number; e1y: number; e1z: number;
  e2x: number; e2y: number; e2z: number;
  constructor(A: THREE.Vector3, B: THREE.Vector3, public rxA: number, public rzA: number, public rxB: number, public rzB: number, ref1: THREE.Vector3, ref2: THREE.Vector3) {
    this.ax = A.x; this.ay = A.y; this.az = A.z;
    const bx = B.x - A.x, by = B.y - A.y, bz = B.z - A.z;
    this.L = Math.sqrt(((bx)*(bx))+((by)*(by))+((bz)*(bz))) || 1e-4;
    this.ux = bx / this.L; this.uy = by / this.L; this.uz = bz / this.L;
    let e1x = ref1.x - this.ux * (ref1.x * this.ux + ref1.y * this.uy + ref1.z * this.uz);
    let e1y = ref1.y - this.uy * (ref1.x * this.ux + ref1.y * this.uy + ref1.z * this.uz);
    let e1z = ref1.z - this.uz * (ref1.x * this.ux + ref1.y * this.uy + ref1.z * this.uz);
    const l1 = Math.sqrt(((e1x)*(e1x))+((e1y)*(e1y))+((e1z)*(e1z))) || 1;
    e1x /= l1; e1y /= l1; e1z /= l1;
    this.e1x = e1x; this.e1y = e1y; this.e1z = e1z;
    this.e2x = this.uy * e1z - this.uz * e1y;
    this.e2y = this.uz * e1x - this.ux * e1z;
    this.e2z = this.ux * e1y - this.uy * e1x;
    const dot2 = this.e2x * ref2.x + this.e2y * ref2.y + this.e2z * ref2.z;
    if (dot2 < 0) { this.e2x = -this.e2x; this.e2y = -this.e2y; this.e2z = -this.e2z; }
  }
  eval(px: number, py: number, pz: number): number {
    const apx = px - this.ax, apy = py - this.ay, apz = pz - this.az;
    const h = apx * this.ux + apy * this.uy + apz * this.uz;
    const hc = clampNum(h, 0, this.L);
    const t = hc / this.L;
    const qx = apx - this.ux * hc, qy = apy - this.uy * hc, qz = apz - this.uz * hc;
    const u = qx * this.e1x + qy * this.e1y + qz * this.e1z;
    const v = qx * this.e2x + qy * this.e2y + qz * this.e2z;
    const rx = lerpNum(this.rxA, this.rxB, t);
    const rz = lerpNum(this.rzA, this.rzB, t);
    const k0 = Math.sqrt(((u / rx)*(u / rx))+((v / rz)*(v / rz)));
    const dr = (k0 - 1) * Math.min(rx, rz);
    const dy = h < 0 ? -h : h > this.L ? h - this.L : 0;
    if (dy > 0) return Math.sqrt(((Math.max(dr, 0))*(Math.max(dr, 0)))+((dy)*(dy))) + Math.min(dr, 0);
    return dr;
  }
}

class EllBall {
  m00: number; m10: number; m20: number; m01: number; m11: number; m21: number; m02: number; m12: number; m22: number;
  private irx: number; private iry: number; private irz: number;
  constructor(public cx: number, public cy: number, public cz: number, public rx: number, public ry: number, public rz: number, q?: THREE.Quaternion) {
    this.irx = 1 / rx; this.iry = 1 / ry; this.irz = 1 / rz;
    const m = new THREE.Matrix4();
    if (q) m.makeRotationFromQuaternion(q);
    const e = m.elements;
    this.m00 = e[0]; this.m10 = e[1]; this.m20 = e[2];
    this.m01 = e[4]; this.m11 = e[5]; this.m21 = e[6];
    this.m02 = e[8]; this.m12 = e[9]; this.m22 = e[10];
  }
  eval(px: number, py: number, pz: number): number {
    const dx = px - this.cx, dy = py - this.cy, dz = pz - this.cz;
    const x = dx * this.m00 + dy * this.m10 + dz * this.m20;
    const y = dx * this.m01 + dy * this.m11 + dz * this.m21;
    const z = dx * this.m02 + dy * this.m12 + dz * this.m22;
    const ax = x * this.irx, ay = y * this.iry, az = z * this.irz;
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    if (k0 < 1e-5) return -Math.min(this.rx, this.ry, this.rz);
    const k1 = Math.sqrt(((x / (this.rx * this.rx))*(x / (this.rx * this.rx)))+((y / (this.ry * this.ry))*(y / (this.ry * this.ry)))+((z / (this.rz * this.rz))*(z / (this.rz * this.rz))));
    return (k0 * (k0 - 1)) / k1;
  }
}

interface PrimItem {
  kind: 0 | 1;
  c: EllCap | EllBall;
  k: number;
  sub?: boolean;
}

function buildSkinSDF(skel: HandSkeleton): (x: number, y: number, z: number) => number {
  const items: PrimItem[] = [];
  const X = new THREE.Vector3(1, 0, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const addCap = (A: THREE.Vector3, B: THREE.Vector3, rxa: number, rza: number, rxb: number, rzb: number, k: number, r1 = X, r2 = Z) =>
    items.push({ kind: 0, c: new EllCap(A, B, rxa, rza, rxb, rzb, r1, r2), k });
  const addBall = (p: THREE.Vector3, rx: number, ry: number, rz: number, k: number, q?: THREE.Quaternion, sub = false) =>
    items.push({ kind: 1, c: new EllBall(p.x, p.y, p.z, rx, ry, rz, q), k, sub });

  const orientQ = (yDir: THREE.Vector3, zHint: THREE.Vector3): THREE.Quaternion => {
    const y = yDir.clone().normalize();
    const z = zHint.clone().addScaledVector(y, -zHint.dot(y)).normalize();
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  };

  const wy = skel.wristY;
  const wz = skel.wristZ;
  // 前臂 → 腕部（腕围收窄）→ 掌根 连续平滑过渡；末端以椭球圆头平滑收束，避免平切硬截面
  addCap(new THREE.Vector3(0, -5.3, wz - 1.02), new THREE.Vector3(0, wy - 3.2, wz - 0.4), 3.16, 2.36, 2.95, 2.2, 1.35);
  addBall(new THREE.Vector3(0, -5.4, wz - 1.0), 3.1, 2.75, 2.3, 1.65);
  addCap(new THREE.Vector3(0, wy - 3.2, wz - 0.4), new THREE.Vector3(0, wy + 0.6, wz), 2.95, 2.2, 2.72, 1.98, 1.55);
  addCap(new THREE.Vector3(0, wy + 0.6, wz), new THREE.Vector3(0, wy + 6.0, wz + 0.35), 2.76, 2.0, 3.72, 1.4, 1.55);
  // 掌背板与掌心微凹（掌弓）
  addBall(new THREE.Vector3(0.05, wy + 4.6, wz - 0.1), 3.55, 4.15, 1.26, 1.25);
  addBall(new THREE.Vector3(0.1, wy + 4.6, wz + 2.65), 2.05, 2.65, 1.0, 0.95, undefined, true);

  // 大鱼际（拇指球）与小鱼际（掌根尺侧垫）
  const t = skel.thumb;
  const thDir = t.M.clone().sub(t.C).normalize();
  const thQ = new THREE.Quaternion().setFromUnitVectors(up, thDir);
  addBall(t.C.clone().lerp(t.M, 0.35).add(new THREE.Vector3(0, 0, 0.12)), 1.78, 3.0, 1.36, 1.3, thQ);
  addCap(t.C, t.M, 1.48, 1.38, 1.2, 1.1, 1.25);
  // 拇指腕掌根部基底垫：自腕桡侧平滑汇入掌骨底，消除鱼际与腕部交界台阶
  addCap(new THREE.Vector3(t.C.x * 0.72, wy + 1.2, wz + 0.38), t.C.clone().lerp(t.M, 0.32), 1.38, 1.2, 1.5, 1.26, 1.4);
  addBall(new THREE.Vector3(-2.4 * Math.sign(skel.fingers[0].joints[0].x), wy + 4.2, wz + 0.9), 1.24, 3.2, 1.06, 1.15);

  // 掌骨扇与四指三节指骨（保留指腹半径真值以维持纸面贴合）
  skel.fingers.forEach((f) => {
    const J = f.joints;
    const bis = (k: number) => f.dirs[Math.max(0, k - 1)].clone().add(f.dirs[Math.min(2, k)]).normalize();
    const metaA = new THREE.Vector3(J[0].x * 0.56, wy + 2.5, wz + 0.05);
    addCap(metaA, J[0], 1.12, 1.04, f.r[0] * 1.03, f.rz[0] * 1.03, 0.95);
    addCap(J[0], J[1], f.r[0], f.rz[0], f.r[1] * 1.02, f.rz[1], 0.62);
    addCap(J[1], J[2], f.r[1] * 1.03, f.rz[1], f.r[2], f.rz[2], 0.34);
    addCap(J[2], J[3], f.r[2] * 1.02, f.rz[2], f.tip, f.tip * 1.06, 0.3);
    // 沿关节屈曲角平分线定向的背侧指节软组织隆起（MCP/PIP/DIP，偏背侧偏移不侵入指腹）
    addBall(J[0].clone().addScaledVector(f.pals[0], -0.2).addScaledVector(f.dirs[0], 0.05), f.r[0] * 0.96, f.r[0] * 0.94, f.rz[0] * 0.88, 0.46, orientQ(bis(0), f.pals[0]));
    addBall(J[1].clone().addScaledVector(f.pals[1], -0.13), f.r[1] * 0.93, f.r[1] * 1.0, f.rz[1] * 0.88, 0.34, orientQ(bis(1), f.pals[1]));
    addBall(J[2].clone().addScaledVector(f.pals[2], -0.09), f.r[2] * 0.9, f.r[2] * 1.05, f.rz[2] * 0.9, 0.3, orientQ(bis(2), f.pals[2]));
  });

  // 拇指近节、远节指骨与定向指节垫（偏背侧偏移保持指腹压纸面）
  const thBisM = t.M.clone().sub(t.C).normalize().add(t.IP.clone().sub(t.M).normalize()).normalize();
  const thBisIP = t.IP.clone().sub(t.M).normalize().add(t.TIP.clone().sub(t.IP).normalize()).normalize();
  addCap(t.M, t.IP, 1.18, 1.1, 1.0, 0.95, 0.88);
  addCap(t.IP, t.TIP, 1.02, 0.96, 0.84, 0.86, 0.4);
  addBall(t.M.clone().addScaledVector(t.pal, -0.16), 1.06, 1.12, 0.98, 0.42, orientQ(thBisM, t.pal));
  addBall(t.IP.clone().addScaledVector(t.pal, -0.11), 0.97, 1.04, 0.92, 0.34, orientQ(thBisIP, t.pal));

  // 打包为连续标量数组并预计算包围球：非 sub 项按精确 smin 裁剪条件跳过远处基元（数学上严格等价）
  const n = items.length;
  const STR = 24;
  const P = new Float64Array(n * STR);
  const kind = new Uint8Array(n);
  const isSub = new Uint8Array(n);
  const kArr = new Float64Array(n);
  const bxA = new Float64Array(n), byA = new Float64Array(n), bzA = new Float64Array(n), slpA = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const it = items[i];
    const o = i * STR;
    kind[i] = it.kind;
    isSub[i] = it.sub ? 1 : 0;
    kArr[i] = it.k;
    if (it.kind === 0) {
      const c = it.c as EllCap;
      P[o] = c.ax; P[o + 1] = c.ay; P[o + 2] = c.az;
      P[o + 3] = c.ux; P[o + 4] = c.uy; P[o + 5] = c.uz; P[o + 6] = c.L;
      P[o + 7] = c.e1x; P[o + 8] = c.e1y; P[o + 9] = c.e1z;
      P[o + 10] = c.e2x; P[o + 11] = c.e2y; P[o + 12] = c.e2z;
      P[o + 13] = c.rxA; P[o + 14] = c.rzA; P[o + 15] = c.rxB - c.rxA; P[o + 16] = c.rzB - c.rzA;
      const maxR = Math.max(c.rxA, c.rxB, c.rzA, c.rzB);
      bxA[i] = c.ax + c.ux * c.L * 0.5; byA[i] = c.ay + c.uy * c.L * 0.5; bzA[i] = c.az + c.uz * c.L * 0.5;
      const r0 = Math.hypot(c.L * 0.5 + maxR, maxR) + 0.02;
      slpA[i] = 1.4;
      P[o + 23] = r0; // 空位存包围球半径 r0，供 needR = r0 + slp * lim 精确裁剪比较
    } else {
      const c = it.c as EllBall;
      P[o] = c.cx; P[o + 1] = c.cy; P[o + 2] = c.cz;
      P[o + 3] = c.m00; P[o + 4] = c.m10; P[o + 5] = c.m20;
      P[o + 6] = c.m01; P[o + 7] = c.m11; P[o + 8] = c.m21;
      P[o + 9] = c.m02; P[o + 10] = c.m12; P[o + 11] = c.m22;
      P[o + 12] = c.rx; P[o + 13] = c.ry; P[o + 14] = c.rz;
      P[o + 15] = 1 / c.rx; P[o + 16] = 1 / c.ry; P[o + 17] = 1 / c.rz;
      P[o + 18] = 1 / (c.rx * c.rx); P[o + 19] = 1 / (c.ry * c.ry); P[o + 20] = 1 / (c.rz * c.rz);
      P[o + 21] = -Math.min(c.rx, c.ry, c.rz);
      const maxR = Math.max(c.rx, c.ry, c.rz), minR = Math.min(c.rx, c.ry, c.rz);
      bxA[i] = c.cx; byA[i] = c.cy; bzA[i] = c.cz;
      const r0 = maxR + 0.02;
      slpA[i] = maxR / minR + 0.15;
      P[o + 23] = r0;
    }
  }

  return (x, y, z) => {
    let d = 0;
    for (let i = 0; i < n; i++) {
      const k = kArr[i];
      const sub = isSub[i] === 1;
      if (i > 0 && !sub) {
        const lim = d + k;
        if (lim < 8) {
          const r0 = P[i * STR + 23];
          // lim <= 0 时用 r0 球外 eval > 0 >= d+k 保证 |eval-d| >= k；lim > 0 时按斜率下界外推
          const need = lim > 0 ? r0 + slpA[i] * (lim + 0.08) : r0;
          const dx = x - bxA[i], dy = y - byA[i], dz = z - bzA[i];
          if (dx * dx + dy * dy + dz * dz > need * need) continue;
        }
      }
      const o = i * STR;
      let di: number;
      if (kind[i] === 0) {
        const apx = x - P[o], apy = y - P[o + 1], apz = z - P[o + 2];
        const h = apx * P[o + 3] + apy * P[o + 4] + apz * P[o + 5];
        const L = P[o + 6];
        const hc = clampNum(h, 0, L);
        const t = hc / L;
        const qx = apx - P[o + 3] * hc, qy = apy - P[o + 4] * hc, qz = apz - P[o + 5] * hc;
        const u = qx * P[o + 7] + qy * P[o + 8] + qz * P[o + 9];
        const v = qx * P[o + 10] + qy * P[o + 11] + qz * P[o + 12];
        const rx = P[o + 13] + P[o + 15] * t, rz = P[o + 14] + P[o + 16] * t;
        const irx = 1 / rx, irz = 1 / rz;
        const k0 = Math.sqrt(u * irx * (u * irx) + v * irz * (v * irz));
        const dr = (k0 - 1) * (rx < rz ? rx : rz);
        const dy = h < 0 ? -h : h > L ? h - L : 0;
        if (dy > 0) {
          const d0 = dr > 0 ? dr : 0;
          di = Math.sqrt(d0 * d0 + dy * dy) + (dr < 0 ? dr : 0);
        } else di = dr;
      } else {
        const dx = x - P[o], dy = y - P[o + 1], dz = z - P[o + 2];
        const px = dx * P[o + 3] + dy * P[o + 4] + dz * P[o + 5];
        const py = dx * P[o + 6] + dy * P[o + 7] + dz * P[o + 8];
        const pz = dx * P[o + 9] + dy * P[o + 10] + dz * P[o + 11];
        const ax = px * P[o + 15], ay = py * P[o + 16], az = pz * P[o + 17];
        const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
        if (k0 < 1e-5) di = P[o + 21];
        else {
          const xr = px * P[o + 18], yr = py * P[o + 19], zr = pz * P[o + 20];
          const k1 = Math.sqrt(xr * xr + yr * yr + zr * zr);
          di = (k0 * (k0 - 1)) / k1;
        }
      }
      if (i === 0) d = di;
      else if (sub) d = smax(d, -di, k);
      else d = smin(d, di, k);
    }
    return d;
  };
}

function gradAt(sdf: (x: number, y: number, z: number) => number, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const e = 0.03;
  out.set(
    sdf(x + e, y, z) - sdf(x - e, y, z),
    sdf(x, y + e, z) - sdf(x, y - e, z),
    sdf(x, y, z + e) - sdf(x, y, z - e),
  );
  const l = out.length();
  if (Number.isFinite(l) && l > 1e-9) return out.multiplyScalar(1 / l);
  return out.set(0, 1, 0);
}

/** 前向差分共享 f 的牛顿投影（4 次 SDF 采样/步而非 7 次），消除法向偏差且不收缩体积 */
function projectToSkin(sdf: (x: number, y: number, z: number) => number, arr: Float32Array, o: number, steps = 2): void {
  const e = 0.012;
  for (let k = 0; k < steps; k++) {
    const x = arr[o], y = arr[o + 1], z = arr[o + 2];
    const f = sdf(x, y, z);
    if (!Number.isFinite(f) || Math.abs(f) < 1e-5) break;
    const gx = (sdf(x + e, y, z) - f) / e;
    const gy = (sdf(x, y + e, z) - f) / e;
    const gz = (sdf(x, y, z + e) - f) / e;
    const g2 = gx * gx + gy * gy + gz * gz;
    if (g2 < 1e-10) break;
    const step = clampNum(f / g2, -0.2, 0.2);
    arr[o] = x - gx * step;
    arr[o + 1] = y - gy * step;
    arr[o + 2] = z - gz * step;
  }
}

/** Surface Nets 生成连续无缝水密网格 + 切向松弛投影 + SDF 梯度法线 + 解剖血色顶点色 + UV */
function buildSkinGeometry(skel: HandSkeleton, sdf: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const h = 0.14;
  const ptsAll: THREE.Vector3[] = [
    new THREE.Vector3(0, -6.0, skel.wristZ - 1.1),
    new THREE.Vector3(0, skel.wristY, skel.wristZ),
    skel.thumb.C, skel.thumb.M, skel.thumb.IP, skel.thumb.TIP,
    ...skel.fingers.flatMap((f) => f.joints),
  ];
  const minB = [Infinity, Infinity, Infinity];
  const maxB = [-Infinity, -Infinity, -Infinity];
  for (const p of ptsAll) {
    minB[0] = Math.min(minB[0], p.x - 3.2); minB[1] = Math.min(minB[1], p.y - 3.2); minB[2] = Math.min(minB[2], p.z - 3.0);
    maxB[0] = Math.max(maxB[0], p.x + 3.2); maxB[1] = Math.max(maxB[1], p.y + 3.2); maxB[2] = Math.max(maxB[2], p.z + 3.0);
  }
  const nx = Math.ceil((maxB[0] - minB[0]) / h);
  const ny = Math.ceil((maxB[1] - minB[1]) / h);
  const nz = Math.ceil((maxB[2] - minB[2]) / h);
  const gx = nx + 1, gy = ny + 1, gz = nz + 1;
  // 窄带分块场采样：3×3×3 块中心 |sdf| ≤ bandR 的块逐点精确采样；跳过块统一填块中心有符号值 dc（内外符号一致），不产生伪穿越面
  const field = new Float32Array(gx * gy * gz);
  const B = 3;
  const bandR = 1.5;
  for (let bk = 0; bk < nz; bk += B) {
    const k0 = bk, k1 = Math.min(nz, bk + B);
    for (let bj = 0; bj < ny; bj += B) {
      const j0 = bj, j1 = Math.min(ny, bj + B);
      for (let bi = 0; bi < nx; bi += B) {
        const i0 = bi, i1 = Math.min(nx, bi + B);
        const cx = minB[0] + (i0 + i1) * 0.5 * h;
        const cy = minB[1] + (j0 + j1) * 0.5 * h;
        const cz = minB[2] + (k0 + k1) * 0.5 * h;
        const dc = sdf(cx, cy, cz);
        if (Math.abs(dc) > bandR) {
          for (let k = k0; k <= k1; k++) {
            for (let j = j0; j <= j1; j++) {
              const base = (k * gy + j) * gx;
              for (let i = i0; i <= i1; i++) field[base + i] = dc;
            }
          }
          continue;
        }
        for (let k = k0; k <= k1; k++) {
          const z = minB[2] + k * h;
          for (let j = j0; j <= j1; j++) {
            const y = minB[1] + j * h;
            let idx = (k * gy + j) * gx + i0;
            for (let i = i0; i <= i1; i++, idx++) field[idx] = sdf(minB[0] + i * h, y, z);
          }
        }
      }
    }
  }

  const cellVert = new Int32Array(nx * ny * nz).fill(-1);
  const posArr: number[] = [];
  const cidx = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const corners = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const edges = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const cv = new Float32Array(8);

  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const o = corners[c];
          const v = field[(k + o[2]) * gy * gx + (j + o[1]) * gx + (i + o[0])];
          cv[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (let e = 0; e < 12; e++) {
          const a = edges[e][0], b = edges[e][1];
          if ((cv[a] < 0) === (cv[b] < 0)) continue;
          const t = cv[a] / (cv[a] - cv[b]);
          const oa = corners[a], ob = corners[b];
          sx += oa[0] + (ob[0] - oa[0]) * t;
          sy += oa[1] + (ob[1] - oa[1]) * t;
          sz += oa[2] + (ob[2] - oa[2]) * t;
          cnt++;
        }
        cellVert[cidx(i, j, k)] = posArr.length / 3;
        posArr.push(minB[0] + (i + sx / cnt) * h, minB[1] + (j + sy / cnt) * h, minB[2] + (k + sz / cnt) * h);
      }
    }
  }

  const indices: number[] = [];
  const quad = (a: number, b: number, c: number, d: number) => {
    if (a >= 0 && b >= 0 && c >= 0 && d >= 0) indices.push(a, b, c, b, d, c);
  };
  for (let k = 0; k < gz; k++) {
    for (let j = 0; j < gy; j++) {
      for (let i = 0; i < gx; i++) {
        const f0 = field[(k * gy + j) * gx + i];
        if (i < nx && j > 0 && k > 0 && (f0 < 0) !== (field[(k * gy + j) * gx + i + 1] < 0)) {
          quad(cellVert[cidx(i, j - 1, k - 1)], cellVert[cidx(i, j, k - 1)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j - 1, k)]);
        }
        if (j < ny && i > 0 && k > 0 && (f0 < 0) !== (field[(k * gy + j + 1) * gx + i] < 0)) {
          quad(cellVert[cidx(i - 1, j, k - 1)], cellVert[cidx(i, j, k - 1)], cellVert[cidx(i, j, k)], cellVert[cidx(i - 1, j, k)]);
        }
        if (k < nz && i > 0 && j > 0 && (f0 < 0) !== (field[((k + 1) * gy + j) * gx + i] < 0)) {
          quad(cellVert[cidx(i - 1, j - 1, k)], cellVert[cidx(i, j - 1, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i - 1, j, k)]);
        }
      }
    }
  }

  const pos = new Float32Array(posArr);
  const vCount = pos.length / 3;
  // CSR 邻接表（由三角边构建）
  const deg = new Uint32Array(vCount);
  const linkPairs: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const tri = [indices[t], indices[t + 1], indices[t + 2]];
    for (let e = 0; e < 3; e++) {
      const a = tri[e], b = tri[(e + 1) % 3];
      if (a !== b && a >= 0 && b >= 0 && a < vCount && b < vCount) { linkPairs.push(a, b); deg[a]++; }
    }
  }
  const adjStart = new Uint32Array(vCount + 1);
  for (let v = 0; v < vCount; v++) adjStart[v + 1] = adjStart[v] + deg[v];
  const adjList = new Uint32Array(adjStart[vCount]);
  const cursor = adjStart.slice(0, vCount);
  for (let t = 0; t < linkPairs.length; t += 2) adjList[cursor[linkPairs[t]]++] = linkPairs[t + 1];

  const gn = new Float32Array(pos.length);
  const computeGeoNormals = (arr: Float32Array): void => {
    gn.fill(0);
    for (let t = 0; t < indices.length; t += 3) {
      const a = indices[t], b = indices[t + 1], c = indices[t + 2];
      if (a < 0 || b < 0 || c < 0 || a >= vCount || b >= vCount || c >= vCount) continue;
      const ux = arr[b * 3] - arr[a * 3], uy = arr[b * 3 + 1] - arr[a * 3 + 1], uz = arr[b * 3 + 2] - arr[a * 3 + 2];
      const vx = arr[c * 3] - arr[a * 3], vy = arr[c * 3 + 1] - arr[a * 3 + 1], vz = arr[c * 3 + 2] - arr[a * 3 + 2];
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      gn[a * 3] += fx; gn[a * 3 + 1] += fy; gn[a * 3 + 2] += fz;
      gn[b * 3] += fx; gn[b * 3 + 1] += fy; gn[b * 3 + 2] += fz;
      gn[c * 3] += fx; gn[c * 3 + 1] += fy; gn[c * 3 + 2] += fz;
    }
    for (let v = 0; v < vCount; v++) {
      const l = Math.sqrt(gn[v * 3] * gn[v * 3] + gn[v * 3 + 1] * gn[v * 3 + 1] + gn[v * 3 + 2] * gn[v * 3 + 2]);
      if (l > 1e-12) { gn[v * 3] /= l; gn[v * 3 + 1] /= l; gn[v * 3 + 2] /= l; }
      else { gn[v * 3] = 0; gn[v * 3 + 1] = 1; gn[v * 3 + 2] = 0; }
    }
  };

  // 切向拉普拉斯松弛（仅沿切平面平滑、随即投影回 SDF 等值面）消除体素阶梯且不缩小指节体积
  const lam = 0.58;
  for (let it = 0; it < 6; it++) {
    computeGeoNormals(pos);
    const prev = new Float32Array(pos);
    for (let v = 0; v < vCount; v++) {
      let ax = 0, ay = 0, az = 0, cnt = 0;
      for (let e = adjStart[v]; e < adjStart[v + 1]; e++) {
        const u = adjList[e];
        ax += prev[u * 3]; ay += prev[u * 3 + 1]; az += prev[u * 3 + 2]; cnt++;
      }
      if (cnt > 0) {
        const lx = ax / cnt - prev[v * 3], ly = ay / cnt - prev[v * 3 + 1], lz = az / cnt - prev[v * 3 + 2];
        const dn = lx * gn[v * 3] + ly * gn[v * 3 + 1] + lz * gn[v * 3 + 2];
        pos[v * 3] = prev[v * 3] + lam * (lx - dn * gn[v * 3]);
        pos[v * 3 + 1] = prev[v * 3 + 1] + lam * (ly - dn * gn[v * 3 + 1]);
        pos[v * 3 + 2] = prev[v * 3 + 2] + lam * (lz - dn * gn[v * 3 + 2]);
      }
      projectToSkin(sdf, pos, v * 3, it === 0 ? 2 : 1);
    }
  }

  const nrm = new Float32Array(pos.length);
  const g = new THREE.Vector3();
  for (let v = 0; v < vCount; v++) {
    gradAt(sdf, pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], g);
    nrm[v * 3] = g.x; nrm[v * 3 + 1] = g.y; nrm[v * 3 + 2] = g.z;
  }

  // 清理重复顶点/零面积面片，并按外法线（顶点 SDF 梯度均值）统一朝外
  const cleanIndices: number[] = [];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    if (a === b || b === c || a === c) continue;
    if (a < 0 || b < 0 || c < 0 || a >= vCount || b >= vCount || c >= vCount) continue;
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-12) continue;
    const gx = nrm[a * 3] + nrm[b * 3] + nrm[c * 3];
    const gy = nrm[a * 3 + 1] + nrm[b * 3 + 1] + nrm[c * 3 + 1];
    const gz = nrm[a * 3 + 2] + nrm[b * 3 + 2] + nrm[c * 3 + 2];
    if (fx * gx + fy * gy + fz * gz >= 0) cleanIndices.push(a, b, c);
    else cleanIndices.push(a, c, b);
  }

  // 解剖血色分布：指节/指尖微红、掌心偏暖粉、手背偏中性、极细随机色差
  const col = new Float32Array(pos.length);
  const uv = new Float32Array(vCount * 2);
  const knuckles: THREE.Vector3[] = [];
  const tips: THREE.Vector3[] = [];
  for (const f of skel.fingers) {
    knuckles.push(f.joints[0], f.joints[1], f.joints[2]);
    tips.push(f.joints[3]);
  }
  knuckles.push(skel.thumb.IP, skel.thumb.M);
  tips.push(skel.thumb.TIP);
  const vTmp = new THREE.Vector3();

  for (let v = 0; v < vCount; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    vTmp.set(x, y, z);
    let dK = 1e9, dT = 1e9;
    for (const kp of knuckles) dK = Math.min(dK, vTmp.distanceTo(kp));
    for (const tp of tips) dT = Math.min(dT, vTmp.distanceTo(tp));
    const kn = Math.exp(-(dK * dK) / 1.6) * 0.9;
    const tipB = Math.exp(-(dT * dT) / 1.4) * 0.85;
    const palmSide = smoothstepJs(-0.5, 1.8, z) * smoothstepJs(10, 3, y) * 0.6;
    const n = (Math.sin(x * 19.3 + y * 7.7) * Math.sin(z * 23.1 - y * 5.3)) * 0.012;
    const red = Math.min(1, kn * 0.65 + tipB * 0.7 + palmSide * 0.3);
    col[v * 3] = 1.015 + red * 0.045 + n;
    col[v * 3 + 1] = 0.985 - red * 0.075 + n * 0.7;
    col[v * 3 + 2] = 0.965 - red * 0.085 + n * 0.7;
    uv[v * 2] = (x + 12) * 0.55;
    uv[v * 2 + 1] = (y + 12) * 0.55;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(cleanIndices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function smoothstepJs(e0: number, e1: number, x: number): number {
  const t = clampNum((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ───────────────────────── 指甲壳（沿 SDF 背侧表面精确共形，含甲半月/甲床/游离缘色） ─────────────────────────

function buildNailsGeometry(skel: HandSkeleton, sdf: (x: number, y: number, z: number) => number, handTone: string): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const skinBase = new THREE.Color(handTone);
  const nailBedBase = skinBase.clone().lerp(new THREE.Color('#e59f97'), 0.52);
  const lunulaCol = new THREE.Color('#f4e3dc');
  const freeEdgeCol = new THREE.Color('#f1e3d8');
  const cuticleCol = new THREE.Color('#b87a70');

  interface NailSpec {
    A: THREE.Vector3;
    B: THREE.Vector3;
    dorsal: THREE.Vector3;
    halfW: number;
    halfL: number;
    tCenter: number;
  }
  const specs: NailSpec[] = skel.fingers.map((f, i) => {
    const A = f.joints[2];
    const B = f.joints[3];
    const D = B.clone().sub(A).normalize();
    const dorsal = f.pals[2].clone().negate().addScaledVector(D, f.pals[2].dot(D)).normalize();
    const halfW = [0.64, 0.68, 0.62, 0.5][i];
    const halfL = [0.86, 0.92, 0.84, 0.68][i];
    return { A, B, dorsal, halfW, halfL, tCenter: 0.52 };
  });
  {
    const t = skel.thumb;
    const D = t.TIP.clone().sub(t.IP).normalize();
    const dorsal = new THREE.Vector3(0, 0, 1).addScaledVector(D, -D.z).normalize();
    specs.push({ A: t.IP, B: t.TIP, dorsal, halfW: 0.82, halfL: 1.02, tCenter: 0.5 });
  }

  const rings = 6;
  const nAng = 32;
  const g = new THREE.Vector3();

  for (const ns of specs) {
    const Y = ns.B.clone().sub(ns.A).normalize();
    const Z = ns.dorsal.clone().addScaledVector(Y, -ns.dorsal.dot(Y)).normalize();
    const X = new THREE.Vector3().crossVectors(Y, Z).normalize();
    const center = ns.A.clone().lerp(ns.B, ns.tCenter);

    // 顶面（超椭圆圆角梯形轮廓：甲根略宽、前缘略窄圆）
    const ringStart: number[] = [];
    const topPos: number[] = [];
    const topCol: THREE.Color[] = [];
    const addVertex = (x: number, y: number, isTop: boolean, rho: number, nyRel: number) => {
      const base = center.clone().addScaledVector(X, x).addScaledVector(Y, y);
      // 沿背法线由内向外射线求 SDF 表面
      const start = base.clone().addScaledVector(Z, -2.2);
      let tHit = 2.2;
      let prevT = 0;
      let prevF = sdf(start.x, start.y, start.z);
      for (let s = 1; s <= 44; s++) {
        const t = (s / 44) * 4.4;
        const px = start.x + Z.x * t, py = start.y + Z.y * t, pz = start.z + Z.z * t;
        const f = sdf(px, py, pz);
        if (prevF < 0 && f >= 0) {
          tHit = prevT + (t - prevT) * (prevF / (prevF - f));
          break;
        }
        prevT = t; prevF = f;
      }
      const surf = start.addScaledVector(Z, tHit);
      const dome = isTop ? 0.052 * (1 - 0.72 * Math.pow(rho, 3)) : -0.075;
      const p = surf.addScaledVector(Z, dome);
      positions.push(p.x, p.y, p.z);
      if (isTop) {
        gradAt(sdf, p.x, p.y, p.z, g);
        const n = g.multiplyScalar(0.35).addScaledVector(Z, 0.65).normalize();
        normals.push(n.x, n.y, n.z);
      } else {
        normals.push(-Z.x, -Z.y, -Z.z);
      }
      const c = nailBedBase.clone();
      // 甲半月（靠近甲根中央）
      const lun = smoothstepJs(-0.35, -0.85, nyRel) * (1 - smoothstepJs(0.25, 0.95, Math.abs(nxNorm(x, ns.halfW))));
      c.lerp(lunulaCol, lun * 0.55);
      // 游离缘乳白
      const free = smoothstepJs(0.62, 0.98, nyRel);
      c.lerp(freeEdgeCol, free * 0.8);
      // 甲根皮缘略深
      const cut = smoothstepJs(-0.84, -1.0, nyRel);
      c.lerp(cuticleCol, cut * 0.35);
      colors.push(c.r, c.g, c.b);
      return positions.length / 3 - 1;
    };
    const nxNorm = (x: number, w: number) => clampNum(x / (w || 1), -1, 1);

    // 每环一个中心/环顶点（顶面与底面各一组）
    const topCenterIdx = addVertex(0, 0, true, 0, 0);
    for (let r = 1; r <= rings; r++) {
      const rho = r / rings;
      for (let a = 0; a < nAng; a++) {
        const phi = (a / nAng) * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        // 超椭圆 p=3.4，并给前缘(u>0)轻微收窄
        const pExp = 3.4;
        const den = Math.pow(Math.pow(Math.abs(cp), pExp) + Math.pow(Math.abs(sp), pExp), 1 / pExp) || 1;
        const ux = cp / den, uy = sp / den;
        const taper = 1 - 0.08 * Math.max(0, uy);
        const x = ux * ns.halfW * rho * taper;
        const y = uy * ns.halfL * rho;
        addVertex(x, y, true, rho, uy * rho);
      }
    }
    const negZ = new THREE.Vector3(-Z.x, -Z.y, -Z.z);
    const addTri = (a: number, b: number, c: number, hint: THREE.Vector3) => {
      const ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
      const ux = positions[b * 3] - ax, uy = positions[b * 3 + 1] - ay, uz = positions[b * 3 + 2] - az;
      const vx = positions[c * 3] - ax, vy = positions[c * 3 + 1] - ay, vz = positions[c * 3 + 2] - az;
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      if (fx * fx + fy * fy + fz * fz < 1e-14) return;
      if (fx * hint.x + fy * hint.y + fz * hint.z >= 0) indices.push(a, b, c);
      else indices.push(a, c, b);
    };

    // 顶面三角
    for (let a = 0; a < nAng; a++) {
      const b = (a + 1) % nAng;
      addTri(topCenterIdx, topCenterIdx + 1 + a, topCenterIdx + 1 + b, Z);
    }
    for (let r = 1; r < rings; r++) {
      const s0 = topCenterIdx + 1 + (r - 1) * nAng;
      const s1 = s0 + nAng;
      for (let a = 0; a < nAng; a++) {
        const b = (a + 1) % nAng;
        addTri(s0 + a, s1 + a, s1 + b, Z);
        addTri(s0 + a, s1 + b, s0 + b, Z);
      }
    }

    // 底面（与顶面同一套布局逐顶点调用 addVertex，保证 position/normal/color 一一对应，埋入皮肤内）
    const botCenterIdx = addVertex(0, 0, false, 0, 0);
    for (let r = 1; r <= rings; r++) {
      const rho = r / rings;
      for (let a = 0; a < nAng; a++) {
        const phi = (a / nAng) * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        const pExp = 3.4;
        const den = Math.pow(Math.pow(Math.abs(cp), pExp) + Math.pow(Math.abs(sp), pExp), 1 / pExp) || 1;
        const ux = cp / den, uy = sp / den;
        const taper = 1 - 0.08 * Math.max(0, uy);
        addVertex(ux * ns.halfW * rho * taper, uy * ns.halfL * rho, false, rho, uy * rho);
      }
    }
    for (let a = 0; a < nAng; a++) {
      const b = (a + 1) % nAng;
      addTri(botCenterIdx, botCenterIdx + 1 + a, botCenterIdx + 1 + b, negZ);
    }
    for (let r = 1; r < rings; r++) {
      const s0 = botCenterIdx + 1 + (r - 1) * nAng;
      const s1 = s0 + nAng;
      for (let a = 0; a < nAng; a++) {
        const b = (a + 1) % nAng;
        addTri(s0 + a, s1 + a, s1 + b, negZ);
        addTri(s0 + a, s1 + b, s0 + b, negZ);
      }
    }

    // 外缘裙边连接最外圈顶底（复用顶底环顶点，法线沿半径朝外）
    const outerTop = topCenterIdx + 1 + (rings - 1) * nAng;
    const outerBot = botCenterIdx + 1 + (rings - 1) * nAng;
    for (let a = 0; a < nAng; a++) {
      const b = (a + 1) % nAng;
      const t0 = outerTop + a, t1 = outerTop + b, b0 = outerBot + a, b1 = outerBot + b;
      const mx = (positions[t0 * 3] + positions[b1 * 3]) * 0.5 - center.x;
      const my = (positions[t0 * 3 + 1] + positions[b1 * 3 + 1]) * 0.5 - center.y;
      const mz = (positions[t0 * 3 + 2] + positions[b1 * 3 + 2]) * 0.5 - center.z;
      const hint = new THREE.Vector3(mx, my, mz).addScaledVector(Z, -(mx * Z.x + my * Z.y + mz * Z.z));
      if (hint.lengthSq() < 1e-8) hint.copy(X);
      hint.normalize();
      addTri(t0, b0, b1, hint);
      addTri(t0, b1, t1, hint);
    }
    void ringStart; void topPos; void topCol;
  }

  // 兜底防线：索引不越界、法线有限且非零，保证 GL drawElements 属性缓冲充足
  const vertCount = positions.length / 3;
  for (let i = 0; i < vertCount; i++) {
    const nx = normals[i * 3], ny = normals[i * 3 + 1], nz = normals[i * 3 + 2];
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) || nx * nx + ny * ny + nz * nz < 1e-10) {
      normals[i * 3] = 0; normals[i * 3 + 1] = 0; normals[i * 3 + 2] = 1;
    }
  }
  const safeIndices: number[] = [];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    if (a < 0 || b < 0 || c < 0 || a >= vertCount || b >= vertCount || c >= vertCount) continue;
    if (a === b || b === c || a === c) continue;
    safeIndices.push(a, b, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(safeIndices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ───────────────────────── 皮肤微表面贴图与次表面 wrap lighting 材质 ─────────────────────────

function hash2i(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function vnoiseP(x: number, y: number, period: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const m = (a: number, b: number) => hash2i(((a % period) + period) % period, ((b % period) + period) % period);
  return lerpNum(lerpNum(m(xi, yi), m(xi + 1, yi), u), lerpNum(m(xi, yi + 1), m(xi + 1, yi + 1), u), v);
}

function buildSkinMaps(): { normal: THREE.DataTexture; rough: THREE.DataTexture } {
  const S = 256;
  const h = new Float32Array(S * S);
  const roughArr = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      // 细密皮纹、皮沟交叉网与毛孔（周期连续）+ 多尺度粗糙度起伏
      const warp = vnoiseP(u * 16, v * 16, 16);
      const fine = vnoiseP(u * 96, v * 96, 96) * 0.5 + vnoiseP(u * 192, v * 192, 192) * 0.22;
      const ridgeA = Math.sin((u * 112 + warp * 5) * Math.PI * 2) * 0.075;
      const ridgeB = Math.sin((v * 88 - warp * 4) * Math.PI * 2) * 0.05;
      const poreN = vnoiseP(u * 64, v * 64, 64);
      const pore = poreN > 0.82 ? -(poreN - 0.82) * 2.4 : 0;
      h[y * S + x] = fine * 0.5 + ridgeA + ridgeB + pore * 0.4;
      const patch = vnoiseP(u * 6, v * 6, 6) - 0.5;
      const mid = vnoiseP(u * 24, v * 24, 24) - 0.5;
      const r = 0.5 + (fine - 0.36) * 0.22 + patch * 0.13 + mid * 0.09 - pore * 0.08;
      const b = Math.round(clampNum(r, 0.32, 0.76) * 255);
      const idx = (y * S + x) * 4;
      roughArr[idx] = b; roughArr[idx + 1] = b; roughArr[idx + 2] = b; roughArr[idx + 3] = 255;
    }
  }
  const nData = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const l = h[y * S + ((x - 1 + S) % S)], r = h[y * S + ((x + 1) % S)];
      const d = h[((y - 1 + S) % S) * S + x], u = h[((y + 1) % S) * S + x];
      const nx = (l - r) * 2.6, ny = (d - u) * 2.6, nz = 1;
      const inv = 1 / Math.sqrt(((nx)*(nx))+((ny)*(ny))+((nz)*(nz)));
      const idx = (y * S + x) * 4;
      nData[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;
    }
  }
  const normal = new THREE.DataTexture(nData, S, S, THREE.RGBAFormat);
  const rough = new THREE.DataTexture(roughArr, S, S, THREE.RGBAFormat);
  for (const t of [normal, rough]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
  }
  return { normal, rough };
}

function createSkinMaterial(color: string, maps: { normal: THREE.DataTexture; rough: THREE.DataTexture }): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    vertexColors: true,
    roughness: 1.0,
    roughnessMap: maps.rough,
    normalMap: maps.normal,
    normalScale: new THREE.Vector2(0.27, 0.27),
    metalness: 0,
    ior: 1.42,
    specularIntensity: 0.52,
    sheen: 0.42,
    sheenRoughness: 0.64,
    sheenColor: new THREE.Color('#ffc2a6'),
    clearcoat: 0.07,
    clearcoatRoughness: 0.52,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkinLocalPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkinLocalPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vSkinLocalPos;
float skinHash3(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float skinNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(skinHash3(i + vec3(0,0,0)), skinHash3(i + vec3(1,0,0)), f.x), mix(skinHash3(i + vec3(0,1,0)), skinHash3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(skinHash3(i + vec3(0,0,1)), skinHash3(i + vec3(1,0,1)), f.x), mix(skinHash3(i + vec3(0,1,1)), skinHash3(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  float rn = skinNoise3(vSkinLocalPos * 3.1) * 0.55 + skinNoise3(vSkinLocalPos * 13.7) * 0.45;
  roughnessFactor = clamp(roughnessFactor + (rn - 0.5) * 0.14, 0.3, 0.88);
}`,
      );
    const src = THREE.ShaderChunk.lights_physical_pars_fragment;
    if (src.includes('void RE_Direct_Physical(') && src.includes('#define RE_Direct')) {
      const renamed = src.replace('void RE_Direct_Physical(', 'void RE_Direct_Physical_Base(');
      const wrapper = /* glsl */ `
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_Physical_Base( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float rawNL = dot( geometryNormal, directLight.direction );
  float wrapK = 0.48;
  float wN = saturate( ( rawNL + wrapK ) / ( 1.0 + wrapK ) );
  float baseN = saturate( rawNL );
  float wrapExtra = max( 0.0, wN * wN - baseN * baseN );
  vec3 hemoglobin = vec3( 1.0, 0.4, 0.27 );
  vec3 sssBase = material.diffuseColor * hemoglobin;
  reflectedLight.directDiffuse += directLight.color * sssBase * wrapExtra * 1.05 * RECIPROCAL_PI;
  float backScatter = pow( saturate( ( 0.4 - rawNL ) / 1.4 ), 2.0 );
  reflectedLight.directDiffuse += directLight.color * sssBase * backScatter * 0.38 * RECIPROCAL_PI;
}
`;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_pars_fragment>',
        renamed.replace('#define RE_Direct', `${wrapper}\n#define RE_Direct`),
      );
    }
  };
  mat.customProgramCacheKey = () => 'vitrine-skin-wrap-sss-v2';
  trackMaterialTextures(mat, [maps.normal, maps.rough]);
  return mat;
}

// ───────────────────────── 海报角部放置（精确贴合弯曲纸面，手部刚性随动） ─────────────────────────

interface HandPlacementSpec {
  variant: 'topRight' | 'bottomLeft';
  handSign: 1 | -1;
  edge: 'right' | 'bottom';
  anchorU: number;
  anchorV: number;
  yawDeg: number;
}

const PLACEMENTS: readonly HandPlacementSpec[] = [
  // 右手捏右上角（从右侧绕边：四指在背面、拇指在正面）
  { variant: 'topRight', handSign: 1, edge: 'right', anchorU: 1.0, anchorV: 0.93, yawDeg: 48 },
  // 左手捏左下角（镜像手性但有自然角度/指屈差异）
  { variant: 'bottomLeft', handSign: -1, edge: 'bottom', anchorU: 0.25, anchorV: 0.0, yawDeg: -38 },
];

function computeHandTransform(ps: HandPlacementSpec, yEdge: number, curl: number): { position: [number, number, number]; quaternion: [number, number, number, number] } {
  const P = paperPoint(ps.anchorU, ps.anchorV, curl);
  const N = paperNormal(ps.anchorU, ps.anchorV, curl);
  const du = paperPoint(Math.min(1, ps.anchorU + 0.002), ps.anchorV, curl).sub(paperPoint(Math.max(0, ps.anchorU - 0.002), ps.anchorV, curl));
  const dv = paperPoint(ps.anchorU, Math.min(1, ps.anchorV + 0.002), curl).sub(paperPoint(ps.anchorU, Math.max(0, ps.anchorV - 0.002), curl));
  const baseY = ps.edge === 'right' ? du.negate() : dv;
  baseY.normalize().addScaledVector(N, -baseY.dot(N)).normalize();
  const Y_h = baseY.applyAxisAngle(N, DEG(ps.yawDeg)).normalize();
  const Z_h = N.clone();
  const X_h = new THREE.Vector3().crossVectors(Y_h, Z_h).normalize();
  Z_h.crossVectors(X_h, Y_h).normalize();
  const R = new THREE.Matrix4().makeBasis(X_h, Y_h, Z_h);
  // 局部 (0, yEdge, 0) 是纸边中面点，映射到海报边缘点 P
  const anchorLocal = new THREE.Vector3(0, yEdge, 0).applyMatrix4(R);
  const pos = P.clone().sub(anchorLocal);
  const q = new THREE.Quaternion().setFromRotationMatrix(R);
  return { position: [pos.x, pos.y, pos.z], quaternion: [q.x, q.y, q.z, q.w] };
}

function RealisticHand({
  variant,
  handSign,
  material,
  nailMaterial,
  handTone,
}: {
  variant: 'topRight' | 'bottomLeft';
  handSign: 1 | -1;
  material: THREE.Material;
  nailMaterial: THREE.Material;
  handTone: string;
}) {
  const skel = useMemo(() => buildHandSkeleton(variant, handSign), [variant, handSign]);
  const sdf = useMemo(() => buildSkinSDF(skel), [skel]);
  const skinGeo = useMemo(() => buildSkinGeometry(skel, sdf), [skel, sdf]);
  const nailGeo = useMemo(() => buildNailsGeometry(skel, sdf, handTone), [skel, sdf, handTone]);

  useDisposable(() => skinGeo, [skinGeo]);
  useDisposable(() => nailGeo, [nailGeo]);

  return (
    <group>
      <mesh geometry={skinGeo} material={material} castShadow receiveShadow />
      <mesh geometry={nailGeo} material={nailMaterial} castShadow receiveShadow />
    </group>
  );
}

function PosterHandComponent({ params, slots }: ModelRenderProps) {
  const curl = pNum(params, 'curl', 0.35);
  const showHands = pBool(params, 'showHands', true);
  const paperTint = pStr(params, 'paperTint', '#f6f3eb');
  const handTone = pStr(params, 'handTone', '#c78d72');
  const posterMap = slotTex(slots, 'poster');

  const posterGeo = useDisposable(
    () =>
      createCurvedSheetGeometry({
        width: POSTER_W,
        height: POSTER_H,
        thickness: 0.028,
        segX: 32,
        segY: 42,
        deform: (u, v) => posterOffset(u, v, curl),
      }),
    [curl],
  );

  const posterMat = useTactileMaterial({
    preset: 'paper',
    color: paperTint,
    map: posterMap,
    roughness: 0.58,
    bumpKind: 'paper',
    bumpScale: 0.014,
    bumpRepeat: 5,
  });

  const skinMaps = useMemo(() => buildSkinMaps(), []);
  const handMat = useDisposable(() => createSkinMaterial(handTone, skinMaps), [handTone]);
  // 更新 handTone 时同步皮肤贴图追踪释放（handMat.dispose 自动释放克隆/共享 DataTexture 仅在卸载时）
  const nailMat = useDisposable(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.3,
        metalness: 0,
        ior: 1.52,
        clearcoat: 0.72,
        clearcoatRoughness: 0.2,
        sheen: 0.12,
        specularIntensity: 0.6,
      }),
    [],
  );

  const transforms = useMemo(
    () => PLACEMENTS.map((ps) => computeHandTransform(ps, HAND_SPECS[ps.variant].yEdge, curl)),
    [curl],
  );

  return (
    <group>
      <mesh
        geometry={posterGeo}
        material={posterMat}
        position={[0, POSTER_CENTER_Y, 0]}
        castShadow
        receiveShadow
      />
      {showHands && (
        <>
          <group position={transforms[0].position} quaternion={transforms[0].quaternion}>
            <RealisticHand
              variant="topRight"
              handSign={1}
              material={handMat}
              nailMaterial={nailMat}
              handTone={handTone}
            />
          </group>
          <group position={transforms[1].position} quaternion={transforms[1].quaternion}>
            <RealisticHand
              variant="bottomLeft"
              handSign={-1}
              material={handMat}
              nailMaterial={nailMat}
              handTone={handTone}
            />
          </group>
        </>
      )}
    </group>
  );
}

export const POSTER_HAND_MODEL: ModelDefinition = {
  id: 'print-poster-hand',
  name: 'Hand-Held A2 Poster',
  nameZh: '双手持握海报',
  category: 'print',
  tags: ['海报', '手持', 'A2', '铜版纸', '独立出版', '写实手部'],
  blurb: '微卷厚铜版纸与写实捏持双手，定格画廊布展时的专注一瞬。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -6, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 160,
  slots: [
    {
      id: 'poster',
      label: '海报正面',
      accept: 'both',
      aspect: POSTER_W / POSTER_H,
      roughness: 0.58,
    },
  ],
  params: [
    {
      key: 'curl',
      label: '纸张卷曲度',
      type: 'slider',
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.05,
      group: '纸张',
    },
    {
      key: 'paperTint',
      label: '纸张底色',
      type: 'color',
      default: '#f6f3eb',
      group: '纸张',
    },
    {
      key: 'showHands',
      label: '显示手部',
      type: 'toggle',
      default: true,
      group: '手部',
    },
    {
      key: 'handTone',
      label: '手部肤色',
      type: 'color',
      default: '#c78d72',
      group: '手部',
    },
  ],
  Component: PosterHandComponent,
};
