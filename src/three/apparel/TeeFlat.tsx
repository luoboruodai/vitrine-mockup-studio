/**
 * wear-tee-flat — 平铺 / 微悬浮重磅 T 恤（对齐 Cap.tsx 完成度标准）
 *
 * 结构按真实制衣分片构建：
 * - 前后衣身（u 单调横向、v 单调纵向的保拓扑参数化，无领口折叠塌陷），侧缝仅到下腋点，肩部真实缝合；
 * - 左右独立袖筒（从肩尖-腋下弧线袖窿长出，袖口保持开放、含内层暗面与平针折边压线）；
 * - 扁椭圆形罗纹圆领包边（非圆管绳），双针折边与袖窿/肩线虚线压线；
 * - 物理弧长 jersey UV + 印花补丁同相位织纹锁定。
 */

import { useMemo } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  cavityMaterial,
  embroideryMaterial,
  jerseyMaterial,
  printDecalMaterial,
  ribMaterial,
  tuneFabric,
} from './materials';
import { scaleUVs, stitchDashTexture } from './textures';
import {
  applyPlacementOpacity,
  boolParam,
  buildParametricSurface,
  clamp,
  DEG,
  fbm2,
  lerp,
  numParam,
  shadeHex,
  smoothstep,
  slotPlacementOpacity,
  slotTexture,
  strParam,
  useDisposable,
} from './utils';

const TEE_LEN = 70;
const SHOULDER_HALF = 23.6;
const NECK_HALF = 9.4;
const UNDERARM_V = 0.74;
const UNDERARM_Y = 49.5;
const NECK_Y_SIDE = 64.6;
const U_NECK_L = 0.5 - NECK_HALF / (2 * SHOULDER_HALF);
const U_NECK_R = 1 - U_NECK_L;
const JERSEY_TILE_CM = 6.2; // 28 针纵行/贴图 ÷ 6.2cm ≈ 0.22cm 针距，与 Cap 斜纹同物理精度

interface TeeShape {
  floating: boolean;
  wrinkle: number;
  sleeveFold: boolean;
}

function topYAtX(x: number, front: boolean): number {
  const ax = Math.abs(x);
  if (ax <= NECK_HALF) {
    const t = ax / NECK_HALF;
    const yc = front ? 58.8 : 62.6;
    return yc + (NECK_Y_SIDE - yc) * Math.pow(Math.sin(t * Math.PI * 0.5), 1.8);
  }
  const s = clamp((ax - NECK_HALF) / (SHOULDER_HALF - NECK_HALF), 0, 1);
  return lerp(NECK_Y_SIDE, 61.4, s);
}

function bodyBase(u: number, v: number, shape: TeeShape, front: boolean, out: THREE.Vector3): THREE.Vector3 {
  const s = u * 2 - 1;
  const xTop = s * SHOULDER_HALF;
  const yTop = topYAtX(xTop, front);

  let x: number;
  let y: number;
  if (v < UNDERARM_V) {
    const t = v / UNDERARM_V;
    const hw = lerp(27.2, 27.8, smoothstep(0, 1, t));
    x = s * hw;
    y = t * UNDERARM_Y;
  } else {
    const t = (v - UNDERARM_V) / (1 - UNDERARM_V);
    const st = smoothstep(0, 1, t) * 0.8 + t * 0.2;
    const xBase = s * lerp(27.8, 27.6, t);
    x = lerp(xBase, xTop, st);
    y = lerp(UNDERARM_Y, yTop, t);
  }

  // 布料柔软起伏（避免肩领边界扭曲）
  const w = shape.wrinkle;
  const wave = Math.sin(s * 3.8 + v * 4.2) * 0.55 + Math.sin(v * 9.5 - s * 2.1 + 0.6) * 0.3 + Math.sin((s - v) * 13) * 0.14;
  const organic = fbm2(s * 2.2 + 4.1, v * 2.6 - 1.9, 3) * 0.7;
  const mask = Math.sin(clamp(v, 0, 1) * Math.PI) * (1 - Math.pow(Math.abs(s), 4)) * 0.8 + 0.2 * Math.sin(v * Math.PI);
  out.set(x, y, (wave + organic) * w * (shape.floating ? 0.95 : 0.65) * mask);
  return out;
}

function halfThick(u: number, v: number, shape: TeeShape): number {
  const s = u * 2 - 1;
  const edge = Math.pow(Math.max(0, Math.cos(s * Math.PI * 0.5)), 0.6);
  if (!shape.floating) {
    return (0.34 + 0.32 * edge * Math.sin(clamp(v, 0, 1) * Math.PI)) * (0.45 + 0.55 * (1 - Math.pow(Math.abs(s), 8)));
  }
  const chest = Math.pow(Math.max(0, Math.sin(clamp(v * 0.94 + 0.03, 0, 1) * Math.PI)), 0.42);
  const torso = 5.0 * edge * chest;
  const armhole = 2.4 * smoothstep(0.62, 0.78, v) * edge;
  return 0.48 + Math.max(torso, armhole);
}

function teeSheetPoint(u: number, v: number, shape: TeeShape, front: boolean, out: THREE.Vector3): THREE.Vector3 {
  bodyBase(u, v, shape, front, out);
  const hz = halfThick(u, v, shape);
  out.z += front ? hz : -hz;
  return out;
}

/** 衣身物理弧长 UV 场（横向按胸围周长弧长近似、纵向按前中弧长），保证织纹不随廓形拉伸 */
function buildTeeUVField(shape: TeeShape) {
  const nv = 120;
  const merF = new Float64Array(nv + 1);
  const merB = new Float64Array(nv + 1);
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  teeSheetPoint(0.5, 0, shape, true, p0);
  teeSheetPoint(0.5, 0, shape, false, p1);
  for (let j = 1; j <= nv; j++) {
    const v = j / nv;
    const a = teeSheetPoint(0.5, v, shape, true, new THREE.Vector3());
    merF[j] = merF[j - 1]! + a.distanceTo(p0);
    p0.copy(a);
    const b = teeSheetPoint(0.5, v, shape, false, new THREE.Vector3());
    merB[j] = merB[j - 1]! + b.distanceTo(p1);
    p1.copy(b);
  }
  const chestW = 55.5;
  const spanU = chestW / JERSEY_TILE_CM;
  const sample = (arr: Float64Array, v: number) => {
    const x = clamp(v, 0, 1) * nv;
    const i = Math.min(nv - 1, Math.floor(x));
    return lerp(arr[i]!, arr[i + 1]!, x - i);
  };
  return {
    at: (u: number, v: number, front: boolean): [number, number] => [
      u * spanU,
      (front ? sample(merF, v) : sample(merB, v)) / JERSEY_TILE_CM,
    ],
  };
}

/** 沿闭合/开放曲线扫掠扁椭圆截面（罗纹扁带/折边带，避免圆管绳感） */
function sweepBand(
  pts: THREE.Vector3[],
  closed: boolean,
  halfWidth: number,
  halfThickBand: number,
  normalHint: THREE.Vector3,
  uScale: number,
  vScale: number,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
  const slices = Math.max(24, pts.length * 3);
  const stacks = 12;
  const nH = normalHint.clone().normalize();
  const geo = buildParametricSurface(
    (u, v, out) => {
      const t = closed ? u % 1 : clamp(u, 0, 1);
      const p = curve.getPointAt(closed ? (u % 1) : u);
      const tan = curve.getTangentAt(closed ? clamp(u, 0.0001, 0.9999) : clamp(u, 0.0001, 0.9999)).normalize();
      const wDir = new THREE.Vector3().crossVectors(tan, nH).normalize();
      const nDir = new THREE.Vector3().crossVectors(wDir, tan).normalize();
      const phi = v * Math.PI * 2;
      out.copy(p)
        .addScaledVector(wDir, Math.cos(phi) * halfWidth)
        .addScaledVector(nDir, Math.sin(phi) * halfThickBand);
      void t;
    },
    { slices, stacks, closedU: closed, flipWinding: true },
  );
  applyUV(geo, slices, stacks, (u, v) => [u * uScale, v * vScale]);
  return geo;
}

function applyUV(geo: THREE.BufferGeometry, slices: number, stacks: number, fn: (u: number, v: number) => [number, number]): void {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let j = 0; j <= stacks; j++) {
    for (let i = 0; i <= slices; i++) {
      const [a, b] = fn(i / slices, j / stacks);
      uv.setXY(j * (slices + 1) + i, a, b);
    }
  }
  uv.needsUpdate = true;
}

// ── 袖子参数曲面（显式肩尖-袖口外缘与腋下-袖口内缘弧线，u 绕袖筒、v 从袖窿根到袖口开放端） ──

function sleeveCurves(side: -1 | 1, shape: TeeShape) {
  const fold = shape.sleeveFold;
  // 左/右对称局部正侧坐标，最后乘 side
  const pTop0 = new THREE.Vector3(23.4, 61.2, 0);
  const pTop1 = new THREE.Vector3(fold ? 34.8 : 39.0, fold ? 58.6 : 56.8, 0);
  const pTop2 = new THREE.Vector3(fold ? 38.2 : 43.4, fold ? 52.4 : 50.4, 0);

  const pBot0 = new THREE.Vector3(27.6, 49.6, 0);
  const pBot1 = new THREE.Vector3(fold ? 31.8 : 33.8, fold ? 47.2 : 44.8, 0);
  const pBot2 = new THREE.Vector3(fold ? 35.2 : 38.0, fold ? 44.2 : 40.8, 0);

  const bez = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number) => {
    const it = 1 - t;
    return new THREE.Vector3(
      side * (it * it * a.x + 2 * it * t * b.x + t * t * c.x),
      it * it * a.y + 2 * it * t * b.y + t * t * c.y,
      0,
    );
  };
  return {
    top: (t: number) => bez(pTop0, pTop1, pTop2, t),
    bot: (t: number) => bez(pBot0, pBot1, pBot2, t),
  };
}

function sleevePointSide(side: -1 | 1, u: number, v: number, shape: TeeShape, out: THREE.Vector3): THREE.Vector3 {
  const { top, bot } = sleeveCurves(side, shape);
  const pt = top(v);
  const pb = bot(v);
  const mid = pt.clone().lerp(pb, 0.5);
  const across = pt.clone().sub(pb).multiplyScalar(0.5);
  const hw = across.length();
  across.normalize();

  // 袖筒前后厚度：袖窿处匹配衣身半厚，袖口略收但仍保持饱满空心
  const rootD = halfThick(side > 0 ? 0.94 : 0.06, 0.82, shape) * 0.78;
  const cuffD = shape.floating ? 3.05 : 0.52;
  const depth = lerp(rootD, cuffD, smoothstep(0, 0.85, v));

  // 袖口段折边微厚（双针折边）
  const hemRidge = Math.exp(-Math.pow((v - 0.955) / 0.028, 2)) * (shape.floating ? 0.2 : 0.09);
  // 袖身柔和垂褶
  const w = shape.wrinkle;
  const wave = (Math.sin(u * Math.PI * 4 + v * 5) * 0.22 + Math.sin(v * 14 + u * 6) * 0.12) * w * Math.sin(v * Math.PI);
  const phi = u * Math.PI * 2;
  const rrD = depth + hemRidge + wave;

  out.copy(mid)
    .addScaledVector(across, Math.cos(phi) * (hw + hemRidge * 0.5 + wave * 0.4))
    .addScaledVector(new THREE.Vector3(0, 0, 1), Math.sin(phi) * rrD);
  return out;
}

/** 领口曲线（绕前后领窝一圈，闭合 CatmullRom 输入点） */
function necklinePts(shape: TeeShape): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const n = 64;
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2;
    const x = NECK_HALF * Math.sin(th);
    const u = clamp((x / SHOULDER_HALF + 1) * 0.5, U_NECK_L, U_NECK_R);
    const pf = teeSheetPoint(u, 1, shape, true, new THREE.Vector3());
    const pb = teeSheetPoint(u, 1, shape, false, new THREE.Vector3());
    const w = 0.5 + 0.5 * Math.cos(th);
    pts.push(pb.lerp(pf, w));
  }
  return pts;
}

function TeeFlatComponent({ params, slots }: ModelRenderProps) {
  const teeColor = strParam(params, 'teeColor', '#ece6da');
  const layout = strParam(params, 'layout', 'float');
  const wrinkle = clamp(numParam(params, 'wrinkle', 0.45), 0, 1);
  const fabricRelief = clamp(numParam(params, 'fabricRelief', 0.6), 0, 1.4);
  const fabricSheen = clamp(numParam(params, 'fabricSheen', 0.8), 0, 1);
  const sleeveFold = boolParam(params, 'sleeveFold', false);

  const floating = layout === 'float';
  const shape: TeeShape = { floating, wrinkle, sleeveFold };

  const frontTex = slotTexture(slots, 'frontPrint');
  const backTex = slotTexture(slots, 'backPrint');
  const frontOpacity = slotPlacementOpacity(slots, 'frontPrint');
  const backOpacity = slotPlacementOpacity(slots, 'backPrint');

  const uvField = useMemo(() => buildTeeUVField(shape), [floating, wrinkle]);

  const geo = useDisposable(() => {
    const slices = 60;
    const stacks = 64;
    const front = buildParametricSurface((u, v, out) => teeSheetPoint(u, v, shape, true, out), { slices, stacks });
    const back = buildParametricSurface((u, v, out) => teeSheetPoint(u, v, shape, false, out), {
      slices,
      stacks,
      flipWinding: true,
    });
    applyUV(front, slices, stacks, (u, v) => uvField.at(u, v, true));
    applyUV(back, slices, stacks, (u, v) => uvField.at(u, v, false));

    // 内部遮光层
    const inner = buildParametricSurface(
      (u, v, out) => {
        bodyBase(u, v, shape, true, out);
        out.z *= 0.3;
      },
      { slices: 24, stacks: 24 },
    );

    // 侧缝（仅下腋以下 u=0 / u=1, v∈[0, UNDERARM_V]）与下摆缝合、肩缝（避开领窝）
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    const lerpFB = (u: number, v: number, k: number, out: THREE.Vector3) => {
      teeSheetPoint(u, v, shape, true, tmpA);
      teeSheetPoint(u, v, shape, false, tmpB);
      out.copy(tmpA).lerp(tmpB, k);
    };
    const mkSeam = (fn: (a: number, b: number, out: THREE.Vector3) => void, s: number, flip: boolean) =>
      buildParametricSurface(fn, { slices: s, stacks: 2, flipWinding: flip });
    const bottom = mkSeam((a, b, out) => lerpFB(a, 0, b, out), 56, true);
    const left = mkSeam((a, b, out) => lerpFB(0, a * UNDERARM_V, b, out), 40, false);
    const right = mkSeam((a, b, out) => lerpFB(1, a * UNDERARM_V, b, out), 40, true);
    const topL = mkSeam((a, b, out) => lerpFB(a * U_NECK_L, 1, b, out), 14, false);
    const topR = mkSeam((a, b, out) => lerpFB(lerp(U_NECK_R, 1, a), 1, b, out), 14, true);
    const seams = [bottom, left, right, topL, topR];

    // 左右独立开放袖筒
    const mkSleeve = (side: -1 | 1) =>
      buildParametricSurface((u, v, out) => sleevePointSide(side, u, v, shape, out), {
        slices: 44,
        stacks: 30,
        closedU: true,
        flipWinding: side < 0,
      });
    const sleeveL = mkSleeve(-1);
    const sleeveR = mkSleeve(1);
    const sleeveSpanV = (shape.sleeveFold ? 17 : 25) / JERSEY_TILE_CM;
    const sleeveSpanU = (2 * Math.PI * 8) / JERSEY_TILE_CM;
    applyUV(sleeveL, 44, 30, (u, v) => [u * sleeveSpanU, v * sleeveSpanV]);
    applyUV(sleeveR, 44, 30, (u, v) => [u * sleeveSpanU, v * sleeveSpanV]);

    // 扁椭圆罗纹圆领包边（半宽 1.05cm，半厚 0.34cm）
    const collarPts = necklinePts(shape);
    const collarCurve = new THREE.CatmullRomCurve3(collarPts, true, 'centripetal');
    const cSlices = 96;
    const cStacks = 12;
    const collar = buildParametricSurface(
      (u, v, out) => {
        const p = collarCurve.getPointAt(u % 1);
        const tan = collarCurve.getTangentAt(clamp(u, 0.0001, 0.9999)).normalize();
        // 截面宽方向：领口径向朝外（远离领心 (0, 62)）
        const radial = new THREE.Vector3(p.x, p.y - 62.2, 0).normalize();
        const wDir = radial.clone().addScaledVector(tan, -radial.dot(tan)).normalize();
        const nDir = new THREE.Vector3().crossVectors(tan, wDir).normalize();
        const phi = v * Math.PI * 2;
        out.copy(p).addScaledVector(wDir, Math.cos(phi) * 1.02).addScaledVector(nDir, Math.sin(phi) * 0.34);
      },
      { slices: cSlices, stacks: cStacks, closedU: true, flipWinding: true },
    );
    // 罗纹条沿 U 周向排列：纹理 U 映射横向宽度，纹理 V 映射沿领口长度（整数 2 保证闭合无缝）
    applyUV(collar, cSlices, cStacks, (u, v) => [v * 0.26, u * 2]);

    // 袖口折边带（开放袖口一圈扁带，保持袖口中心开放）与可选卷袖加厚滚边
    const cuffBands: THREE.BufferGeometry[] = [];
    const cuffRolls: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1] as const) {
      const ringPts: THREE.Vector3[] = [];
      for (let i = 0; i < 40; i++) {
        const p = sleevePointSide(side, i / 40, 0.97, shape, new THREE.Vector3());
        ringPts.push(p);
      }
      cuffBands.push(sweepBand(ringPts, true, 0.85, floating ? 0.3 : 0.2, new THREE.Vector3(0, 0, 1), 5.2, 0.2));
      if (sleeveFold) {
        const rollPts: THREE.Vector3[] = [];
        for (let i = 0; i < 40; i++) {
          const p = sleevePointSide(side, i / 40, 0.88, shape, new THREE.Vector3());
          rollPts.push(p);
        }
        cuffRolls.push(sweepBand(rollPts, true, 1.15, floating ? 0.62 : 0.35, new THREE.Vector3(0, 0, 1), 4.5, 0.25));
      }
    }

    // 下摆折边带（沿下摆一圈扁带，增强折边体积）
    const hemRing: THREE.Vector3[] = [];
    for (let i = 0; i <= 48; i++) {
      const u = lerp(0.005, 0.995, i / 48);
      hemRing.push(teeSheetPoint(u, 0.012, shape, true, new THREE.Vector3()).add(new THREE.Vector3(0, 0, 0)));
    }
    // 下摆前缘压线车线（双针虚线，贴附前片）
    const stitchTubes: THREE.BufferGeometry[] = [];
    const addStitchPath = (pts: THREE.Vector3[], closed: boolean, uRep: number) => {
      const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
      const t = new THREE.TubeGeometry(curve, closed ? 96 : 48, 0.055, 5, closed);
      scaleUVs(t, uRep, 1);
      stitchTubes.push(t);
    };
    for (const front of [true, false]) {
      const dz = front ? 0.1 : -0.1;
      for (const vv of [0.024, 0.036]) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 48; i++) {
          const p = teeSheetPoint(lerp(0.01, 0.99, i / 48), vv, shape, front, new THREE.Vector3());
          p.z += dz;
          pts.push(p);
        }
        addStitchPath(pts, false, 34);
      }
      // 后领内包条压线（领口下 0.5cm）
      const neckPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const u = lerp(U_NECK_L + 0.01, U_NECK_R - 0.01, i / 24);
        const p = teeSheetPoint(u, 0.975, shape, front, new THREE.Vector3());
        p.z += dz * 1.2;
        neckPts.push(p);
      }
      if (!front) addStitchPath(neckPts, false, 16);
    }
    // 袖口双针车线与袖窿车线
    for (const side of [-1, 1] as const) {
      for (const vv of [0.925, 0.952]) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < 40; i++) {
          const p = sleevePointSide(side, i / 40, vv, shape, new THREE.Vector3());
          const { top, bot } = sleeveCurves(side, shape);
          const mid = top(vv).lerp(bot(vv), 0.5);
          p.sub(mid).multiplyScalar(1.018).add(mid);
          pts.push(p);
        }
        addStitchPath(pts, true, 22);
      }
      // 袖窿弧线接缝压线（沿 u 绕袖筒 v=0.08 处）
      const armPts: THREE.Vector3[] = [];
      for (let i = 0; i < 40; i++) {
        const p = sleevePointSide(side, i / 40, 0.08, shape, new THREE.Vector3());
        const { top, bot } = sleeveCurves(side, shape);
        const mid = top(0.08).lerp(bot(0.08), 0.5);
        p.sub(mid).multiplyScalar(1.022).add(mid);
        armPts.push(p);
      }
      addStitchPath(armPts, true, 24);
    }

    // 印花贴片（3:4 约 24×32cm，贴附前/后胸曲面，织纹 UV 与衣身同相位）
    const frontDecal = buildParametricSurface(
      (u, v, out) => {
        teeSheetPoint(lerp(0.28, 0.72, u), lerp(0.36, 0.81, v), shape, true, out);
        out.z += 0.12;
      },
      { slices: 20, stacks: 24 },
    );
    const backDecal = buildParametricSurface(
      (u, v, out) => {
        teeSheetPoint(lerp(0.72, 0.28, u), lerp(0.36, 0.81, v), shape, false, out);
        out.z -= 0.12;
      },
      { slices: 20, stacks: 24 },
    );
    applyUV(frontDecal, 20, 24, (u, v) => uvField.at(lerp(0.28, 0.72, u), lerp(0.36, 0.81, v), true));
    applyUV(backDecal, 20, 24, (u, v) => uvField.at(lerp(0.72, 0.28, u), lerp(0.36, 0.81, v), false));

    front.computeBoundingBox();
    const box = front.boundingBox ?? new THREE.Box3();
    back.computeBoundingBox();
    if (back.boundingBox) box.union(back.boundingBox);
    for (const g of [sleeveL, sleeveR]) {
      g.computeBoundingBox();
      if (g.boundingBox) box.union(g.boundingBox);
    }

    const all = [front, back, inner, ...seams, sleeveL, sleeveR, collar, ...cuffBands, ...cuffRolls, ...stitchTubes, frontDecal, backDecal];
    void hemRing;
    return {
      front,
      back,
      inner,
      seams,
      sleeveL,
      sleeveR,
      collar,
      cuffBands,
      cuffRolls,
      stitchTubes,
      frontDecal,
      backDecal,
      minZ: box.min.z,
      minY: box.min.y,
      dispose: () => { for (const g of all) g.dispose(); },
    };
  }, [floating, wrinkle, sleeveFold, uvField]);

  const mats = useDisposable(() => {
    const jersey = jerseyMaterial(teeColor, { repeat: [1, 1] });
    const rib = ribMaterial(shadeHex(teeColor, -0.04), null, null, { repeat: [1, 1], normalScale: 0.85 });
    const dark = cavityMaterial(shadeHex(teeColor, -0.18), THREE.DoubleSide);
    const sleeveInner = cavityMaterial(shadeHex(teeColor, -0.12), THREE.BackSide);
    const stitchThread = embroideryMaterial(shadeHex(teeColor, -0.08), 'thread', {
      repeat: [1, 1],
      alphaMap: stitchDashTexture(),
      normalScale: 0.45,
    });
    const frontPrint = printDecalMaterial(frontTex, {
      roughness: 0.88,
      fabricKind: 'jersey',
      fabricRepeat: [1, 1],
      fabricOffset: [0, 0],
      normalScale: 0.2,
    });
    const backPrint = printDecalMaterial(backTex, {
      roughness: 0.88,
      fabricKind: 'jersey',
      fabricRepeat: [1, 1],
      fabricOffset: [0, 0],
      normalScale: 0.2,
    });
    applyPlacementOpacity(frontPrint, frontOpacity);
    applyPlacementOpacity(backPrint, backOpacity);
    const all = [jersey, rib, dark, sleeveInner, stitchThread, frontPrint, backPrint];
    return {
      jersey,
      rib,
      dark,
      sleeveInner,
      stitchThread,
      frontPrint,
      backPrint,
      dispose: () => { for (const m of all) m.dispose(); },
    };
  }, [teeColor, frontTex, backTex, frontOpacity, backOpacity]);

  tuneFabric(mats.jersey, fabricRelief, fabricSheen);
  tuneFabric(mats.rib, fabricRelief, fabricSheen, 1.1);
  tuneFabric(mats.frontPrint, fabricRelief, undefined, 0.3);
  tuneFabric(mats.backPrint, fabricRelief, undefined, 0.3);

  const groupProps = floating
    ? {
        position: [0, 9 - geo.minY, 0] as [number, number, number],
        rotation: [DEG(-8), 0, 0] as [number, number, number],
      }
    : {
        position: [0, 0.15 - geo.minZ, TEE_LEN / 2 - 4] as [number, number, number],
        rotation: [DEG(-90), 0, 0] as [number, number, number],
      };

  return (
    <group position={groupProps.position} rotation={groupProps.rotation}>
      <mesh geometry={geo.inner} material={mats.dark} />
      <mesh geometry={geo.front} material={mats.jersey} castShadow receiveShadow />
      <mesh geometry={geo.back} material={mats.jersey} castShadow receiveShadow />
      {geo.seams.map((s, i) => (
        <mesh key={i} geometry={s} material={mats.jersey} castShadow receiveShadow />
      ))}
      <mesh geometry={geo.sleeveL} material={mats.jersey} castShadow receiveShadow />
      <mesh geometry={geo.sleeveR} material={mats.jersey} castShadow receiveShadow />
      <mesh geometry={geo.sleeveL} material={mats.sleeveInner} />
      <mesh geometry={geo.sleeveR} material={mats.sleeveInner} />
      <mesh geometry={geo.collar} material={mats.rib} castShadow receiveShadow />
      {geo.cuffBands.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.rib} castShadow receiveShadow />
      ))}
      {geo.cuffRolls.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.jersey} castShadow receiveShadow />
      ))}
      {geo.stitchTubes.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.stitchThread} />
      ))}
      {frontTex && <mesh geometry={geo.frontDecal} material={mats.frontPrint} />}
      {backTex && <mesh geometry={geo.backDecal} material={mats.backPrint} />}
    </group>
  );
}

export const TEE_FLAT_MODEL: ModelDefinition = {
  id: 'wear-tee-flat',
  name: 'Heavyweight Tee',
  nameZh: '重磅平铺 T 恤',
  category: 'apparel',
  tags: ['T恤', '短袖', '平铺', '悬浮', '重磅', '街头'],
  blurb: '240g 的骨架撑得住任何一句标语，摊平是静物，浮起是态度。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 120,
  slots: [
    { id: 'frontPrint', label: '正面印花', accept: 'both', aspect: 3 / 4, roughness: 0.88 },
    { id: 'backPrint', label: '背面印花', accept: 'both', aspect: 3 / 4, roughness: 0.88 },
  ],
  params: [
    { key: 'teeColor', label: 'T 恤颜色', type: 'color', default: '#ece6da', group: '面料' },
    { key: 'fabricRelief', label: '织纹凹凸', type: 'slider', default: 0.6, min: 0, max: 1.4, step: 0.05, group: '面料' },
    { key: 'fabricSheen', label: '绒毛边缘光', type: 'slider', default: 0.8, min: 0, max: 1, step: 0.05, group: '面料' },
    {
      key: 'layout',
      label: '摆放方式',
      type: 'select',
      default: 'float',
      group: '造型',
      options: [
        { value: 'float', label: '立体悬浮' },
        { value: 'flat', label: '平铺俯视' },
      ],
    },
    { key: 'wrinkle', label: '褶皱强度', type: 'slider', default: 0.45, min: 0, max: 1, step: 0.01, group: '造型' },
    { key: 'sleeveFold', label: '卷袖', type: 'toggle', default: false, group: '造型' },
  ],
  Component: TeeFlatComponent,
};
