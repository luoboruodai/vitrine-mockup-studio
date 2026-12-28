/**
 * wear-hoodie-ghost — 幽灵模特连帽卫衣
 *
 * 无头无手的充气感 oversize 廓形：落肩、中空立帽（可见深色内衬）、
 * 袋鼠兜（带真实插袋开口）、竖向罗纹袖口与下摆、低频噪声 + 多频正弦垂坠褶皱。
 * 参考 research/refs/04-apparel_02/03/04.jpg。
 */

import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { cavityMaterial, fleeceMaterial, presetMaterial, printDecalMaterial, ribMaterial } from './materials';
import { ribKnitBumpTexture, washFadeTexture } from './textures';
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
const SHOULDER_V = 0.79;

interface HoodieShape {
  puff: number;
}

/** 躯干参数曲面：theta=0 为正前（+Z），v=0 下摆底，v=1 领口 */
function torsoPoint(u: number, v: number, shape: HoodieShape, out: THREE.Vector3): THREE.Vector3 {
  const theta = u * Math.PI * 2;
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  // 超椭圆截面：箱型但不生硬
  const n = 2.45;
  const px = Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
  const pz = Math.sign(c) * Math.pow(Math.abs(c), 2 / n);

  let y: number;
  let rx: number;
  let rz: number;
  const puff = shape.puff;

  if (v < HEM_V) {
    const t = v / HEM_V;
    y = t * 6.0;
    rx = lerp(26.0, 27.6, smoothstep(0, 1, t));
    rz = lerp(10.8, 12.0, smoothstep(0, 1, t));
  } else if (v < SHOULDER_V) {
    const t = (v - HEM_V) / (SHOULDER_V - HEM_V);
    y = lerp(6.0, 60.5, t);
    const flare = Math.sin(Math.min(1, t * 3.1) * Math.PI * 0.5);
    rx = lerp(27.6, 33.0, flare) + t * 0.7;
    rz = lerp(12.0, 14.0 + puff * 2.8, smoothstep(0, 0.32, t)) + Math.sin(t * Math.PI) * (0.7 + puff * 1.2);
  } else {
    const t = (v - SHOULDER_V) / (1 - SHOULDER_V);
    const k = smoothstep(0, 1, t);
    y = lerp(60.5, TORSO_H, Math.pow(t, 0.8));
    rx = lerp(33.7, 10.6, Math.pow(k, 1.18));
    rz = lerp(14.0 + puff * 2.8, 9.4, k);
    // 前领略低于后领
    y -= Math.max(0, c) * 3.0 * smoothstep(0.55, 1.0, t);
  }

  // 径向位移（褶皱 / 罗纹 / 蓬松）
  let disp = 0;
  if (v < HEM_V) {
    // 下摆竖向细罗纹
    const t = v / HEM_V;
    disp += Math.sin(theta * 132) * 0.15 * (0.55 + 0.45 * Math.sin(t * Math.PI));
  } else {
    const bodyMask = smoothstep(HEM_V, HEM_V + 0.07, v) * (1 - smoothstep(0.74, 0.88, v));
    // 下摆收口勒痕
    const pinch = -0.42 * Math.exp(-Math.pow((v - (HEM_V + 0.012)) / 0.022, 2));
    // 竖向垂坠长褶
    const drape = Math.sin(theta * 7 + 0.6) * 0.52 + Math.sin(theta * 11 - 1.35) * 0.3;
    // 重力在下摆上方堆积的短褶
    const gather = (1 - smoothstep(HEM_V, 0.4, v)) * Math.sin(theta * 15 + 0.4) * 0.78;
    // 腋下斜向褶
    const underarm =
      Math.exp(-Math.pow((Math.abs(s) - 0.93) * 4.2, 2)) * Math.sin(v * 25 + theta * 3.2) * 0.68;
    // 低频有机起伏
    const organic = fbm2(c * 2.1 + 5.3, v * 3.4 + s * 2.1, 3) * 0.85;
    disp += (pinch + drape + gather + underarm + organic) * bodyMask * (1.06 - puff * 0.42);
    // 肩部蓬松圆润
    disp += smoothstep(0.72, 0.88, v) * puff * 0.9;
  }

  out.set(px * (rx + disp), y, pz * (rz + disp));
  return out;
}

/** 袖子中心线（三次贝塞尔）与局部标架 */
const SLEEVE_P0 = new THREE.Vector3(27.5, 58.0, 0);
const SLEEVE_P1 = new THREE.Vector3(41.5, 47.5, 0.6);
const SLEEVE_P2 = new THREE.Vector3(43.2, 23.5, 2.8);
const SLEEVE_P3 = new THREE.Vector3(35.5, 8.2, 5.2);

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

/** 袖子参数曲面：u 绕袖筒一圈（u=0 朝正前），v=0 袖山，v=1 袖口 */
function sleevePoint(side: 1 | -1, u: number, v: number, shape: HoodieShape, out: THREE.Vector3): THREE.Vector3 {
  sleeveCenter(side, v, _c);
  sleeveTangent(side, v, _t);
  _n.crossVectors(_fwd, _t).normalize();
  _b.crossVectors(_t, _n).normalize();

  const CUFF_V = 0.875;
  let r: number;
  let rib = 0;
  if (v < CUFF_V) {
    const t = v / CUFF_V;
    r = lerp(13.2, 8.5, Math.pow(t, 0.85)) + Math.sin(t * Math.PI) * shape.puff * 1.5;
    // 肘部环向褶 + 前臂纵褶
    const elbow = Math.exp(-Math.pow((t - 0.58) / 0.2, 2));
    const ring = Math.sin(t * 44 + Math.sin(u * Math.PI * 2) * 1.1) * 0.62 * elbow;
    const longFold = Math.sin(u * Math.PI * 2 * 3 + t * 4.5) * 0.34 * smoothstep(0.15, 0.5, t);
    const organic = fbm2(u * 3.4 + side * 7, t * 4.2, 2) * 0.55;
    rib = (ring + longFold + organic) * (1.0 - shape.puff * 0.4) * (1 - smoothstep(0.9, 1.0, t));
  } else {
    const t = (v - CUFF_V) / (1 - CUFF_V);
    r = lerp(8.5, 6.2, smoothstep(0, 1, t));
    rib = Math.sin(u * Math.PI * 2 * 44) * 0.14 * (0.6 + 0.4 * Math.sin(t * Math.PI));
  }

  const phi = u * Math.PI * 2;
  // 略微椭圆（袖筒前后略扁）
  const ca = Math.cos(phi);
  const sa = Math.sin(phi);
  const rr = r + rib;
  out.copy(_c)
    .addScaledVector(_b, ca * rr)
    .addScaledVector(_n, sa * rr * 1.06);
  return out;
}

/** 立起兜帽参数曲面：u 绕帽口一圈（u=0 帽顶，u=0.5 下巴），v=0 帽口沿，v=1 后脑收尖 */
function hoodUpPoint(u: number, v: number, shape: HoodieShape, inset: number, out: THREE.Vector3): THREE.Vector3 {
  const phi = u * Math.PI * 2;
  const sp = Math.sin(phi);
  const cp = Math.cos(phi);
  const puff = shape.puff;

  const tilt = 0.36; // 帽口后仰角（弧度）
  const a = 12.4 + puff * 1.1 - inset;
  const b = 15.4 + puff * 1.0 - inset;

  // 帽口椭圆（上宽下略窄）
  const rx = a * sp * (1 + 0.09 * cp);
  const ry = b * cp;

  // v 从帽口向后脑收拢
  const shrink = Math.pow(Math.cos(v * Math.PI * 0.5), 0.68);
  const sweepZ = -20.5 * Math.sin(v * Math.PI * 0.5);
  const sweepY = -2.2 * v - 3.6 * v * v;
  // 帽口平面在向后扫掠时逐渐转向竖直
  const tiltV = tilt * (1 - smoothstep(0, 0.85, v));

  // 帽口翻边厚度
  const lip = Math.exp(-Math.pow(v / 0.07, 2)) * 0.75;
  // 颈部软褶
  const foldMask = smoothstep(0.08, 0.3, v) * (1 - smoothstep(0.65, 0.95, v));
  const fold =
    (Math.sin(phi * 5 + v * 6) * 0.42 + fbm2(sp * 2.4 + 3, v * 3.1 + cp * 2.4, 2) * 0.75) *
    foldMask *
    (1 - puff * 0.35);

  const scale = shrink + (lip + fold) / 14;
  const lx = rx * scale;
  const ly = ry * scale;

  const y = 83.4 + sweepY + ly * Math.cos(tiltV);
  const z = 4.6 + sweepZ - ly * Math.sin(tiltV) - inset * 0.9 * smoothstep(0, 0.4, v);
  // 下巴处随 v 收进领口
  const chinTuck = smoothstep(0.05, 0.45, v) * Math.max(0, -cp) * 2.2;

  out.set(lx, y + chinTuck * 0.35, z - chinTuck * 0.4);
  return out;
}

/** 放下兜帽：塌在后颈与上背的垂坠帽兜 */
function hoodDownPoint(u: number, v: number, shape: HoodieShape, out: THREE.Vector3): THREE.Vector3 {
  const phi = u * Math.PI * 2;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  // v=0 领口环（贴合躯干领口），v=1 后背收拢的下坠帽尖
  const backMask = smoothstep(0, 0.32, v);
  const tip = smoothstep(0.68, 1.0, v);
  const rx = lerp(10.8, 16.2, Math.sin(v * Math.PI * 0.78)) * (1 - tip * 0.92);
  const rz = lerp(9.0, 6.4, backMask) * (1 - tip * 0.9);
  const cy = lerp(70.6, 57.5, Math.pow(v, 1.15));
  const cz = lerp(-0.6, -14.2, Math.pow(v, 0.72)) + tip * 2.4;

  // 帽口塌折边 + 横向垂褶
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

/** 袋鼠兜贴片：贴附躯干前片并向外蓬起，两侧留出插袋开口 */
function pocketPoint(
  pu: number,
  pv: number,
  shape: HoodieShape,
  liftOverride: number | null,
  out: THREE.Vector3,
): THREE.Vector3 {
  const sx = pu * 2 - 1; // -1 左 → +1 右
  const u = sx * lerp(0.112, 0.084, pv);
  const v = lerp(0.104, 0.352, pv);
  torsoPoint(u < 0 ? u + 1 : u, v, shape, out);

  let lift: number;
  if (liftOverride !== null) {
    lift = liftOverride;
  } else {
    const across = 0.55 + 0.45 * Math.cos(sx * Math.PI * 0.5);
    const vertical = Math.pow(Math.sin(pv * Math.PI), 0.72);
    // 侧边不完全缝合（手插口），中间最蓬
    const sideOpen = Math.pow(Math.abs(sx), 3) * 0.72 * vertical;
    lift = (1.35 + shape.puff * 0.55) * vertical * across + sideOpen;
  }
  // 沿躯干前片外法线方向（近似径向）推出
  const rl = Math.hypot(out.x, out.z) || 1;
  out.x += (out.x / rl) * lift;
  out.z += (out.z / rl) * lift;
  return out;
}

/** 构建下摆规格线（技术稿风格） */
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
    seg([x - tick, y0, z], [x + tick, y0, z]);
    seg([x - tick, y1, z], [x + tick, y1, z]);
  };

  // 胸围（1/2 chest）
  hMeasure(46, 19.5, -34.5, 34.5);
  // 下摆宽
  hMeasure(1.2, 15.5, -27.5, 27.5, 1.4);
  // 衣长
  vMeasure(47.5, 2, 0.5, TORSO_H);
  // 袖长（右侧）
  seg([36.5, 60.5, 7.5], [42.5, 8.0, 10.5]);
  seg([35.0, 61.5, 7.5], [38.0, 59.5, 7.5]);
  seg([41.0, 9.0, 10.5], [44.0, 7.0, 10.5]);
  // 印花裁切角标
  const cx = 12.2;
  const y0 = 31.5;
  const y1 = 52.5;
  const zf = 17.6;
  const arm = 2.6;
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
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
  const puff = clamp(numParam(params, 'puffiness', 0.55), 0, 1);
  const hoodUp = boolParam(params, 'hoodUp', true);
  const showSpec = boolParam(params, 'showSpec', false);

  const shape: HoodieShape = { puff };
  const washLevel = Math.round(wash * 10);

  const chestTex = slotTexture(slots, 'chestPrint');
  const backTex = slotTexture(slots, 'backPrint');
  const sleeveTex = slotTexture(slots, 'sleevePrint');

  // ── 几何体 ──
  const torsoGeo = useDisposable(
    () => buildParametricSurface((u, v, out) => torsoPoint(u, v, shape, out), { slices: 80, stacks: 52, closedU: true }),
    [puff],
  );

  const sleeveGeos = useDisposable(
    () => {
      const left = buildParametricSurface((u, v, out) => sleevePoint(-1, u, v, shape, out), {
        slices: 30,
        stacks: 42,
        closedU: true,
        flipWinding: true,
      });
      const right = buildParametricSurface((u, v, out) => sleevePoint(1, u, v, shape, out), {
        slices: 30,
        stacks: 42,
        closedU: true,
        flipWinding: true,
      });
      return {
        left,
        right,
        dispose: () => {
          left.dispose();
          right.dispose();
        },
      };
    },
    [puff],
  );

  const hoodGeo = useDisposable(
    () => {
      if (hoodUp) {
        const outer = buildParametricSurface((u, v, out) => hoodUpPoint(u, v, shape, 0, out), {
          slices: 52,
          stacks: 32,
          closedU: true,
        });
        const inner = buildParametricSurface((u, v, out) => hoodUpPoint(u, v, shape, 1.35, out), {
          slices: 52,
          stacks: 32,
          closedU: true,
          flipWinding: true,
        });
        // 帽口翻边滚条
        const rimPts: THREE.Vector3[] = [];
        for (let i = 0; i < 48; i++) {
          rimPts.push(hoodUpPoint(i / 48, 0.012, shape, 0.55, new THREE.Vector3()));
        }
        const rimCurve = new THREE.CatmullRomCurve3(rimPts, true);
        const rim = new THREE.TubeGeometry(rimCurve, 56, 0.72, 7, true);
        return {
          outer,
          inner,
          rim,
          dispose: () => {
            outer.dispose();
            inner.dispose();
            rim.dispose();
          },
        };
      }
      const outer = buildParametricSurface((u, v, out) => hoodDownPoint(u, v, shape, out), {
        slices: 44,
        stacks: 26,
        closedU: true,
        flipWinding: true,
      });
      return {
        outer,
        inner: null as THREE.BufferGeometry | null,
        rim: null as THREE.BufferGeometry | null,
        dispose: () => {
          outer.dispose();
        },
      };
    },
    [puff, hoodUp],
  );

  const pocketGeo = useDisposable(
    () => {
      const pouch = buildParametricSurface((u, v, out) => pocketPoint(u, v, shape, null, out), {
        slices: 26,
        stacks: 18,
      });
      // 两侧插袋滚边 + 暗袋底衬
      const tubes: THREE.BufferGeometry[] = [];
      for (const side of [0, 1]) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 16; i++) {
          pts.push(pocketPoint(side, i / 16, shape, null, new THREE.Vector3()));
        }
        tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.36, 6, false));
      }
      const topPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 20; i++) {
        topPts.push(pocketPoint(i / 20, 0.985, shape, null, new THREE.Vector3()));
      }
      tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topPts), 22, 0.26, 5, false));
      // 袋内暗影
      const shadow = buildParametricSurface((u, v, out) => pocketPoint(u, v, shape, 0.12, out), {
        slices: 16,
        stacks: 10,
      });
      // 右下角织唛
      const label = new THREE.PlaneGeometry(1.9, 1.2);
      const lp = pocketPoint(0.87, 0.11, shape, null, new THREE.Vector3());
      label.rotateX(-0.18);
      label.rotateY(0.22);
      label.translate(lp.x + 0.1, lp.y, lp.z + 0.25);
      return {
        pouch,
        tubes,
        shadow,
        label,
        dispose: () => {
          pouch.dispose();
          shadow.dispose();
          label.dispose();
          for (const t of tubes) t.dispose();
        },
      };
    },
    [puff],
  );

  const cordGeo = useDisposable(
    () => {
      const parts: THREE.BufferGeometry[] = [];
      const aglets: THREE.BufferGeometry[] = [];
      for (const side of [-1, 1] as const) {
        const top = hoodUp
          ? new THREE.Vector3(side * 5.6, 71.2, 10.6)
          : new THREE.Vector3(side * 5.2, 69.5, 9.8);
        const curve = new THREE.CatmullRomCurve3([
          top,
          new THREE.Vector3(side * 6.4, 64.5, 13.4),
          new THREE.Vector3(side * 7.1, 55.5, 15.2),
          new THREE.Vector3(side * 6.8, 47.5, 15.6),
        ]);
        parts.push(new THREE.TubeGeometry(curve, 22, 0.32, 6, false));
        const ag = new THREE.CylinderGeometry(0.36, 0.32, 1.9, 8);
        ag.translate(side * 6.8, 46.6, 15.6);
        aglets.push(ag);
      }
      return {
        parts,
        aglets,
        dispose: () => {
          for (const p of parts) p.dispose();
          for (const a of aglets) a.dispose();
        },
      };
    },
    [hoodUp],
  );

  const cavityGeo = useDisposable(
    () => {
      const discs: THREE.BufferGeometry[] = [];
      for (const side of [-1, 1] as const) {
        const c = sleeveCenter(side, 0.965, new THREE.Vector3());
        const t = sleeveTangent(side, 0.965, new THREE.Vector3());
        const disc = new THREE.CircleGeometry(6.4, 20);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), t);
        disc.applyQuaternion(q);
        disc.translate(c.x, c.y, c.z);
        discs.push(disc);
      }
      // 下摆内暗面
      const hem = new THREE.CircleGeometry(1, 32);
      hem.rotateX(Math.PI / 2);
      hem.scale(25.8, 1, 10.6);
      hem.translate(0, 0.6, 0);
      discs.push(hem);
      return { discs, dispose: () => { for (const d of discs) d.dispose(); } };
    },
    [],
  );

  const decalGeo = useDisposable(
    () => {
      const off = 0.16;
      const pushOut = (p: THREE.Vector3) => {
        const rl = Math.hypot(p.x, p.z) || 1;
        p.x += (p.x / rl) * off;
        p.z += (p.z / rl) * off;
      };
      // 前胸 1:1（约 21×21cm）
      const chest = buildParametricSurface(
        (u, v, out) => {
          const tu = lerp(-0.068, 0.068, u);
          const tv = lerp(0.43, 0.695, v);
          torsoPoint(tu < 0 ? tu + 1 : tu, tv, shape, out);
          pushOut(out);
        },
        { slices: 18, stacks: 18 },
      );
      // 后背 3:4（约 28×37cm）
      const back = buildParametricSurface(
        (u, v, out) => {
          const tu = lerp(0.5 - 0.094, 0.5 + 0.094, u);
          const tv = lerp(0.215, 0.685, v);
          torsoPoint(tu, tv, shape, out);
          pushOut(out);
        },
        { slices: 18, stacks: 22 },
      );
      // 袖子 1:3（左右袖外侧各一；u 方向按观察者左→右校正，避免文字镜像）
      const centerTmp = new THREE.Vector3();
      const sleeveDecal = (side: 1 | -1) =>
        buildParametricSurface(
          (u, v, out) => {
            const su = side > 0 ? lerp(0.33, 0.17, u) : lerp(0.83, 0.67, u);
            const sv = lerp(0.8, 0.38, v);
            sleevePoint(side, su, sv, shape, out);
            sleeveCenter(side, sv, centerTmp);
            out.sub(centerTmp).multiplyScalar(1.022).add(centerTmp);
          },
          { slices: 8, stacks: 20, flipWinding: true },
        );
      const sL = sleeveDecal(-1);
      const sR = sleeveDecal(1);
      return { chest, back, sL, sR, dispose: () => { chest.dispose(); back.dispose(); sL.dispose(); sR.dispose(); } };
    },
    [puff],
  );

  const specGeo = useDisposable(() => buildSpecLines(), []);

  // ── 材质 ──
  const mats = useDisposable(
    () => {
      const washed = shadeHex(baseColor, wash * 0.13);
      const washMap = washFadeTexture(wash);
      const body = fleeceMaterial(washed, washMap, lerp(0.88, 0.98, wash));
      const rib = ribMaterial(shadeHex(washed, -0.035), ribKnitBumpTexture(), washMap);
      const lining = cavityMaterial(shadeHex(baseColor, -0.14), THREE.FrontSide);
      const dark = cavityMaterial(shadeHex(baseColor, -0.2), THREE.DoubleSide);
      const cord = presetMaterial('fabric', { color: shadeHex(baseColor, 0.08), roughness: 0.92 });
      const metal = presetMaterial('brushed-metal', { color: '#b8b4ac', roughness: 0.35, metalness: 0.9 });
      const woven = presetMaterial('fabric', { color: '#efeae0', roughness: 0.85 });
      const spec = new THREE.LineBasicMaterial({ color: '#d8ff4a', transparent: true, opacity: 0.9 });
      const chestPrint = printDecalMaterial(chestTex, { roughness: 0.86 });
      const backPrint = printDecalMaterial(backTex, { roughness: 0.86 });
      const sleevePrint = printDecalMaterial(sleeveTex, { roughness: 0.86 });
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
          for (const m of all) m.dispose();
        },
      };
    },
    [baseColor, wash, washLevel, chestTex, backTex, sleeveTex],
  );

  return (
    <group>
      {/* 躯干 + 袖子 */}
      <mesh geometry={torsoGeo} material={mats.body} castShadow receiveShadow />
      <mesh geometry={sleeveGeos.left} material={mats.body} castShadow receiveShadow />
      <mesh geometry={sleeveGeos.right} material={mats.body} castShadow receiveShadow />

      {/* 兜帽（立起时含可见内衬与帽口滚边） */}
      <mesh geometry={hoodGeo.outer} material={mats.body} castShadow receiveShadow />
      {hoodGeo.inner && <mesh geometry={hoodGeo.inner} material={mats.lining} receiveShadow />}
      {hoodGeo.rim && <mesh geometry={hoodGeo.rim} material={mats.rib} castShadow />}

      {/* 袋鼠兜 */}
      <mesh geometry={pocketGeo.shadow} material={mats.dark} />
      <mesh geometry={pocketGeo.pouch} material={mats.body} castShadow receiveShadow />
      {pocketGeo.tubes.map((t, i) => (
        <mesh key={i} geometry={t} material={mats.rib} castShadow />
      ))}
      <mesh geometry={pocketGeo.label} material={mats.woven} />

      {/* 帽绳 + 金属绳头 */}
      {cordGeo.parts.map((p, i) => (
        <mesh key={i} geometry={p} material={mats.cord} castShadow />
      ))}
      {cordGeo.aglets.map((a, i) => (
        <mesh key={i} geometry={a} material={mats.metal} castShadow />
      ))}

      {/* 袖口 / 下摆内腔暗面 */}
      {cavityGeo.discs.map((d, i) => (
        <mesh key={i} geometry={d} material={mats.dark} />
      ))}

      {/* 印花贴片（贴合褶皱曲面） */}
      {chestTex && <mesh geometry={decalGeo.chest} material={mats.chestPrint} />}
      {backTex && <mesh geometry={decalGeo.back} material={mats.backPrint} />}
      {sleeveTex && <mesh geometry={decalGeo.sL} material={mats.sleevePrint} />}
      {sleeveTex && <mesh geometry={decalGeo.sR} material={mats.sleevePrint} />}

      {/* 下摆规格线 */}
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
    { key: 'puffiness', label: '蓬松度', type: 'slider', default: 0.55, min: 0, max: 1, step: 0.01, group: '廓形' },
    { key: 'hoodUp', label: '兜帽立起', type: 'toggle', default: true, group: '廓形' },
    { key: 'showSpec', label: '下摆规格线', type: 'toggle', default: false, group: '标注' },
  ],
  Component: HoodieGhostComponent,
};
