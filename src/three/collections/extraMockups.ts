/**
 * 第 4 席 1.5.0 三款原创样机（Pinterest 多品类扩充）：
 *
 * ① pack-ceramic-mug（包装器物）——陶瓷马克杯：
 *    饱满微鼓杯腹 + 圆唇卷边 + 底部素烧圈足 + 椭圆扁带截面杯柄（根部外扩嵌入杯壁，不穿入内腔）+
 *    可选弯月面咖啡液面 + 可选口沿色圈；360° 环绕槽位 `wrap` 的 aspect 由杯壁真实弧长积分得到，
 *    贴图层离釉面 0.026cm 空气隙并覆清漆 clearcoat（高光 / 柔雾 / 铁斑三种釉工艺）。
 *
 * ② print-street-lightbox（平面印刷）——街头立式双面灯箱广告牌：
 *    2:3 竖版双面独立发光画面（`frontArt` / `backArt` 背面 UV 旋转后不镜像）、7.2cm 厚圆角铝框 + 亮银内倒角装饰框、
 *    内腔隔离体 → 导光板 → 空气层 → 画片 → 空气层 → 低反玻璃完整纵深、侧面服务铰链与锁孔、防雨挑檐（胶垫架空）、
 *    拉丝不锈钢方立柱（装饰嵌条 + 铆钉铭牌）与带六角地脚螺栓法兰的钢底座 + 橡胶脚垫。
 *
 * ③ pack-skincare-set（包装器物）——护肤品礼盒套装（外盒 + 内托双瓶多槽位）：
 *    铰接掀开外盒（盒盖始终高于盒墙、后仰避开双瓶）+ 双圆凹槽内托（凹槽底面悬空下沉、瓶底与槽底留 0.015cm 净隙）+
 *    左侧按压瓶（内胆液体 + 玻璃厚壁 + 金属卡圈 + 泵头喷嘴）与右侧滴管瓶（棱纹金属盖 + 硅胶胶头）高低错位 +
 *    缎带提拉袢与金属铭牌；4 个独立槽位 `lidArt`（5:3）、`boxFront`（3:1）、`pumpLabel`、`dropperLabel`。
 *
 * 约定（与 commercialShapes / retroAndFolder 一致）：
 * - 单位 cm，正面朝 +Z，局部最低点精确 y = 0，`defaultTransform.position[1]` 提供 0.04–0.05cm 离地间隙；
 * - 所有几何构建器均为纯 three 函数（零 DOM / Canvas），组件与纯 Node 复算共享同一 build*Parts 入口；
 * - 贴图层与基材之间保留 ≥0.018cm 真实空气隙（或内嵌进基材实体内部，杜绝共面叠片）；
 * - 组件使用 createElement 而非 JSX，使本 `.ts` 文件可被纯 Node 直接加载复算。
 */

import { createElement, type JSX } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ModelDefinition, ModelRenderProps, ParamBag, ResolvedSlot } from '@/types/scene';
import {
  roundedSlabGeometry,
  roundedFrameGeometry,
  horizontalPlateGeometry,
  computeConeBandMetrics,
  bandGeometryFromMetrics,
} from './geometry';
import { planarPrintGeometry } from './commercialShapes';
import type { LocalBounds, ModelPartSpec } from './commercialShapes';
import {
  Profile,
  latheGeometry,
  latheBandGeometry,
  cylinderLabelGeometry,
  parametricSurfaceGeometry,
} from '../packaging/shared/profile';
import {
  ceramicMaterial,
  glassMaterial,
  liquidMaterial,
  metalMaterial,
  mixHex,
  paperMaterial,
  plasticMaterial,
  slotSurfaceMaterial,
} from '../packaging/shared/materials';
import { getSatinNormalTexture } from '../packaging/shared/textures';
import { useDisposableRecord, useModelParts } from './hooks';

export const CERAMIC_MUG_ID = 'pack-ceramic-mug';
export const STREET_LIGHTBOX_ID = 'print-street-lightbox';
export const SKINCARE_SET_ID = 'pack-skincare-set';

export const EXTRA_MODEL_IDS = [CERAMIC_MUG_ID, STREET_LIGHTBOX_ID, SKINCARE_SET_ID] as const;

const DEG = Math.PI / 180;

// ───────────────────────── 纯参数与几何工具（零 DOM） ─────────────────────────

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function pNum(params: Record<string, unknown>, key: string, fallback: number, min: number, max: number): number {
  const raw = params[key];
  const n =
    typeof raw === 'number' && Number.isFinite(raw)
      ? raw
      : typeof raw === 'string'
        ? Number.parseFloat(raw)
        : NaN;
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

function slotTextureOf(slots: Record<string, ResolvedSlot>, id: string): THREE.Texture | null {
  const t = slots[id]?.texture;
  return t && typeof t === 'object' && (t as THREE.Texture).isTexture === true ? (t as THREE.Texture) : null;
}

function slotOpacityOf(slots: Record<string, ResolvedSlot>, id: string): number {
  const o = slots[id]?.placement?.opacity;
  return typeof o === 'number' && Number.isFinite(o) ? clamp(o, 0, 1) : 1;
}

function slotRoughnessOf(slots: Record<string, ResolvedSlot>, id: string, fallback: number): number {
  const r = slots[id]?.spec?.roughness;
  return typeof r === 'number' && Number.isFinite(r) ? r : fallback;
}

/** 在单调递增的 (r, y) 折线上插值半径 */
function radiusOnProfile(pts: THREE.Vector2[], y: number): number {
  if (pts.length === 0) return 0;
  if (y <= pts[0].y) return pts[0].x;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (y >= a.y && y <= b.y) {
      const t = b.y - a.y < 1e-9 ? 0 : (y - a.y) / (b.y - a.y);
      return a.x + (b.x - a.x) * t;
    }
  }
  return pts[pts.length - 1].x;
}

/** 水平圆角方框（X 宽 outerW、Z 深 outerD、Y 厚 h，居中于原点） */
function flatFrameGeometry(
  outerW: number,
  outerD: number,
  rOut: number,
  innerW: number,
  innerD: number,
  rIn: number,
  h: number,
  bevel = 0.04,
): THREE.BufferGeometry {
  return roundedFrameGeometry(outerW, outerD, rOut, innerW, innerD, rIn, h, bevel).rotateX(Math.PI / 2);
}

/** 圆环截面旋转体（带圆角顶边），底部 y0、顶部 y1，内半径 rIn、外半径 rOut */
function collarRingGeometry(rIn: number, rOut: number, y0: number, y1: number, seg = 96): THREE.LatheGeometry {
  const rad = Math.min(0.12, (rOut - rIn) * 0.24, (y1 - y0) * 0.2);
  const prof = new Profile()
    .moveTo(rIn, y0)
    .lineTo(rOut, y0)
    .lineTo(rOut, y1 - rad)
    .quadTo(rOut, y1, rOut - rad, y1, 8)
    .lineTo(rIn + rad, y1)
    .quadTo(rIn, y1, rIn, y1 - rad, 8)
    .lineTo(rIn, y0)
    .points();
  return latheGeometry(prof, seg);
}

/**
 * 在 XY 平面内沿曲线扫掠椭圆截面管（杯柄专用）：
 * - 截面在曲线法向 N（面内）与 Z 向 B 上分别取 halfW(t) / halfD(t)，椭圆解析法线保证高光顺滑无接缝；
 * - 端面封口并校验绕序使三角面外法线与解析外法线一致。
 */
function sweepEllipticalHandleGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  segLen: number,
  segRad: number,
  halfW: (t: number) => number,
  halfD: (t: number) => number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const bAxis = new THREE.Vector3(0, 0, 1);

  // 统一采用等弧长采样点序列 + 相邻点中心差分切线，保证切线与截面位置严格同参、不外斜入内腔
  const ringCenters = curve.getSpacedPoints(segLen);
  for (let i = 0; i <= segLen; i++) {
    const t = i / segLen;
    const c = ringCenters[i];
    const prev = ringCenters[Math.max(0, i - 1)];
    const next = ringCenters[Math.min(segLen, i + 1)];
    const tan = new THREE.Vector3().subVectors(next, prev).normalize();
    const nAxis = new THREE.Vector3().crossVectors(bAxis, tan).normalize();
    const hw = halfW(t);
    const hd = halfD(t);
    for (let j = 0; j < segRad; j++) {
      const a = (j / segRad) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(
        c.x + nAxis.x * ca * hw + bAxis.x * sa * hd,
        c.y + nAxis.y * ca * hw + bAxis.y * sa * hd,
        c.z + nAxis.z * ca * hw + bAxis.z * sa * hd,
      );
      const nx = nAxis.x * (ca / hw) + bAxis.x * (sa / hd);
      const ny = nAxis.y * (ca / hw) + bAxis.y * (sa / hd);
      const nz = nAxis.z * (ca / hw) + bAxis.z * (sa / hd);
      const nl = Math.hypot(nx, ny, nz) || 1;
      normals.push(nx / nl, ny / nl, nz / nl);
      uvs.push(t, j / segRad);
    }
  }

  // 先用第一段截面检验参数绕序与解析法线的点积，保证面朝向严格朝外
  {
    const ring0 = 0;
    const pA = new THREE.Vector3().fromArray(positions, ring0 * 3);
    const pB = new THREE.Vector3().fromArray(positions, (segRad + 1) * 3);
    const pC = new THREE.Vector3().fromArray(positions, (segRad + 2) * 3);
    const pN = new THREE.Vector3().fromArray(normals, ring0 * 3);
    const cross = new THREE.Vector3().subVectors(pB, pA).cross(new THREE.Vector3().subVectors(pC, pA));
    const sign = cross.dot(pN) >= 0 ? 1 : -1;
    for (let i = 0; i < segLen; i++) {
      for (let j = 0; j < segRad; j++) {
        const jn = (j + 1) % segRad;
        const a = i * segRad + j;
        const b = (i + 1) * segRad + j;
        const c = (i + 1) * segRad + jn;
        const d = i * segRad + jn;
        if (sign > 0) indices.push(a, b, c, a, c, d);
        else indices.push(a, c, b, a, d, c);
      }
    }
  }

  // 两端封口扇面（端面深埋在杯壁实体内部，仍保持封闭流形）
  for (const end of [0, 1] as const) {
    const ringStart = end === 0 ? 0 : segLen * segRad;
    const center = ringCenters[end === 0 ? 0 : segLen];
    const tan = new THREE.Vector3()
      .subVectors(end === 0 ? ringCenters[0] : ringCenters[segLen - 1], end === 0 ? ringCenters[1] : ringCenters[segLen])
      .normalize();
    const ci = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    normals.push(tan.x, tan.y, tan.z);
    uvs.push(end, 0.5);
    for (let j = 0; j < segRad; j++) {
      const jn = (j + 1) % segRad;
      if (end === 0) indices.push(ci, ringStart + jn, ringStart + j);
      else indices.push(ci, ringStart + j, ringStart + jn);
    }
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

/** 整体平移使全部部件最低顶点精确落在局部 y = 0（不移动 X/Z，保持杯轴/盒中心在原点便于旋转） */
function normalizePartsMinY(parts: ModelPartSpec[]): ModelPartSpec[] {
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
    for (const p of parts) {
      p.geometry.translate(0, -minY, 0);
      p.geometry.computeBoundingBox();
      p.geometry.computeBoundingSphere();
    }
  }
  return parts;
}

function computeBoundsFromParts(parts: ModelPartSpec[]): LocalBounds {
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
  const r3 = (n: number): number => Number(n.toFixed(3));
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return {
    min: [r3(box.min.x), r3(box.min.y), r3(box.min.z)],
    max: [r3(box.max.x), r3(box.max.y), r3(box.max.z)],
    size: [r3(size.x), r3(size.y), r3(size.z)],
    center: [r3(center.x), r3(center.y), r3(center.z)],
  };
}

// ═════════════════════════ ① pack-ceramic-mug 陶瓷马克杯 ═════════════════════════

const MUG_RIM_CENTER_R = 4.0;
const MUG_RIM_ARC_R = 0.18;
const MUG_RIM_ARC_Y = 11.02; // 杯唇圆弧最高点 y = 11.20
const MUG_WRAP_Y0 = 1.75;
const MUG_WRAP_Y1 = 9.65;
const MUG_WRAP_OFFSET = 0.026;

/** 外壁直段剖面（单调 y，用于环绕贴图半径插值） */
const MUG_OUTER_WALL_PTS: THREE.Vector2[] = (() => {
  const prof = new Profile()
    .moveTo(3.42, 0.12)
    .lineTo(3.44, 0.52)
    .quadTo(3.68, 0.72, 3.86, 1.25, 8)
    .cubicTo(4.04, 3.2, 4.12, 6.5, 4.16, 9.8, 24)
    .lineTo(4.18, MUG_RIM_ARC_Y)
    .points();
  return prof;
})();

const MUG_WRAP_METRICS = computeConeBandMetrics(
  (y) => radiusOnProfile(MUG_OUTER_WALL_PTS, y),
  MUG_WRAP_Y0,
  MUG_WRAP_Y1,
  MUG_WRAP_OFFSET,
  44,
);

export const MUG_WRAP_ASPECT = MUG_WRAP_METRICS.aspect;

/** 杯内壁单调剖面（供咖啡液面与杯柄内腔净距计算使用） */
const MUG_INNER_WALL_PTS: THREE.Vector2[] = new Profile()
  .moveTo(3.82, MUG_RIM_ARC_Y)
  .lineTo(3.8, 9.8)
  .cubicTo(3.76, 6.5, 3.68, 3.2, 3.52, 1.55, 20)
  .quadTo(3.45, 1.05, 2.95, 1.02, 8)
  .lineTo(0, 1.02)
  .points();

/** 内半径按 y 查询（MUG_INNER_WALL_PTS 的 y 自上而下递减，先翻转为递增） */
const MUG_INNER_ASC = [...MUG_INNER_WALL_PTS].reverse();
function innerRadiusAtY(y: number): number {
  return radiusOnProfile(MUG_INNER_ASC, y);
}

function buildMugBodyGeometry(): THREE.LatheGeometry {
  const p = new Profile()
    .moveTo(0, 0.18) // 圈足底心内凹（真实马克杯底足只有圈足着地）
    .lineTo(2.86, 0.18)
    .quadTo(2.98, 0.0, 3.12, 0.0, 6)
    .lineTo(3.32, 0.0)
    .quadTo(3.4, 0.04, 3.42, 0.12, 6)
    .lineTo(3.44, 0.52)
    .quadTo(3.68, 0.72, 3.86, 1.25, 8)
    .cubicTo(4.04, 3.2, 4.12, 6.5, 4.16, 9.8, 26)
    .lineTo(4.18, MUG_RIM_ARC_Y)
    .arc(MUG_RIM_CENTER_R, MUG_RIM_ARC_Y, MUG_RIM_ARC_R, 0, 180, 14)
    .lineTo(3.8, 9.8)
    .cubicTo(3.76, 6.5, 3.68, 3.2, 3.52, 1.55, 22)
    .quadTo(3.45, 1.05, 2.95, 1.02, 8)
    .lineTo(0, 1.02);
  return latheGeometry(p.points(), 112);
}

function buildMugHandleGeometry(side: 'left' | 'right'): THREE.BufferGeometry {
  // 根部切线严格水平（沿 X 向外出/入内），端面落在杯壁厚度内且距内腔壁 ≥0.12cm：
  // 截面在 t=0 / t=1 处精确处于 (Y, Z) 平面，不会斜插入内腔。
  const yTop = 9.05;
  const yBot = 2.75;
  const xTop = -(innerRadiusAtY(yTop) + 0.14); // 内腔壁外侧 0.14cm 处起步
  const xBot = -(innerRadiusAtY(yBot) + 0.14);
  const join = new THREE.Vector3(-8.05, 6.32, 0);
  const segTop = new THREE.CubicBezierCurve3(
    new THREE.Vector3(xTop, yTop, 0),
    new THREE.Vector3(xTop - 2.05, yTop, 0),
    new THREE.Vector3(join.x, yTop - 0.15, 0),
    join,
  );
  const segBot = new THREE.CubicBezierCurve3(
    join,
    new THREE.Vector3(join.x, yBot + 0.15, 0),
    new THREE.Vector3(xBot - 2.05, yBot, 0),
    new THREE.Vector3(xBot, yBot, 0),
  );
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.add(segTop);
  path.add(segBot);

  // 根部喇叭形贴壁圆角放在杯外壁之外（t ∈ [0.05, 0.2] 渐起），端面本身收窄不外扩
  const rootFlare = (t: number): number => {
    const l = Math.exp(-Math.pow((t - 0.085) / 0.045, 2));
    const r = Math.exp(-Math.pow((t - 0.915) / 0.045, 2));
    return l + r;
  };
  const geo = sweepEllipticalHandleGeometry(
    path,
    96,
    24,
    (t) => 0.7 * (1 + 0.3 * rootFlare(t)),
    (t) => 0.48 * (1 + 0.18 * rootFlare(t)),
  );
  if (side === 'right') geo.rotateY(Math.PI);
  return geo;
}

function buildMugCoffeeGeometry(): THREE.LatheGeometry {
  const fillY = 8.16;
  const rBottom = innerRadiusAtY(1.06) - 0.026;
  const rTop = innerRadiusAtY(fillY + 0.14) - 0.026;
  const p = new Profile()
    .moveTo(0, 1.07) // 高于内底 1.02 留 0.05cm 净隙
    .lineTo(rBottom, 1.07)
    .cubicTo(rBottom + 0.04, 3.2, rTop - 0.05, 6.5, rTop, fillY + 0.14, 20)
    .quadTo(rTop * 0.9, fillY + 0.02, rTop * 0.72, fillY, 8) // 凹液面弯月面
    .lineTo(0, fillY)
    .points();
  return latheGeometry(p, 96);
}

export function buildCeramicMugParts(params: Record<string, unknown> = {}): ModelPartSpec[] {
  const rimAccent = pBool(params, 'rimAccent', true);
  const handleSide = pStr(params, 'handleSide', 'left') === 'right' ? 'right' : 'left';
  const withCoffee = pBool(params, 'withCoffee', true);
  const parts: ModelPartSpec[] = [];

  parts.push({
    key: 'mugBody',
    geometry: buildMugBodyGeometry(),
    materialKey: 'glaze',
    castShadow: true,
    receiveShadow: true,
  });

  // 底部素烧圈足（外表面高于釉面 0.016cm，下缘高于底面 0.02cm，无共面）
  parts.push({
    key: 'footClay',
    geometry: latheBandGeometry(MUG_OUTER_WALL_PTS, 0.02, 0.58, Math.PI * 2, 0.016, 112, 10),
    materialKey: 'foot',
    castShadow: false,
    receiveShadow: true,
  });

  parts.push({
    key: 'handle',
    geometry: buildMugHandleGeometry(handleSide),
    materialKey: 'glaze',
    castShadow: true,
    receiveShadow: true,
  });

  if (rimAccent) {
    // 口沿色圈：沿圆唇圆弧同心偏移 0.012cm 的窄釉圈
    const lipPts: THREE.Vector2[] = [];
    const rr = MUG_RIM_ARC_R + 0.012;
    for (let i = 0; i <= 12; i++) {
      const a = lerp(38, 142, i / 12) * DEG;
      lipPts.push(new THREE.Vector2(MUG_RIM_CENTER_R + Math.cos(a) * rr, MUG_RIM_ARC_Y + Math.sin(a) * rr));
    }
    parts.push({
      key: 'rimBand',
      geometry: latheGeometry(lipPts, 128),
      materialKey: 'rimAccent',
      castShadow: false,
      receiveShadow: true,
    });
  }

  if (withCoffee) {
    parts.push({
      key: 'coffee',
      geometry: buildMugCoffeeGeometry(),
      materialKey: 'coffee',
      castShadow: false,
      receiveShadow: false,
      renderOrder: 1,
    });
  }

  parts.push({
    key: 'mugWrap',
    geometry: bandGeometryFromMetrics(MUG_WRAP_METRICS, 144),
    materialKey: 'wrap',
    castShadow: false,
    receiveShadow: true,
    renderOrder: 2,
  });

  return normalizePartsMinY(parts);
}

function CeramicMugComponent({ params, slots }: ModelRenderProps): JSX.Element {
  const glazeColor = pStr(params, 'glazeColor', '#f3eee4');
  const glazeFinish = pStr(params, 'glazeFinish', 'gloss');
  const rimAccent = pBool(params, 'rimAccent', true);
  const rimColor = pStr(params, 'rimColor', '#33523f');
  const handleSide = pStr(params, 'handleSide', 'left') === 'right' ? 'right' : 'left';
  const withCoffee = pBool(params, 'withCoffee', true);
  const coffeeColor = pStr(params, 'coffeeColor', '#2c160b');

  const parts = useModelParts(() => buildCeramicMugParts(params), [
    rimAccent,
    handleSide,
    withCoffee,
  ]);

  const wrapTex = slotTextureOf(slots, 'wrap');
  const wrapOpacity = slotOpacityOf(slots, 'wrap');
  const isGloss = glazeFinish !== 'satin';
  const isSpeckle = glazeFinish === 'speckle';

  const materials = useDisposableRecord<Record<string, THREE.Material>>(
    () => {
      const glaze = ceramicMaterial({
        color: glazeColor,
        roughness: isGloss ? 0.16 : 0.52,
        speckle: isSpeckle,
        glaze: isGloss ? 1.0 : 0.42,
      });
      glaze.clearcoatRoughness = isGloss ? 0.045 : 0.3;
      glaze.ior = 1.52;
      glaze.specularIntensity = 1;
      glaze.envMapIntensity = isGloss ? 1.3 : 0.95;

      const foot = ceramicMaterial({
        color: mixHex(glazeColor, '#cbbba4', isSpeckle ? 0.72 : 0.5),
        clay: true,
        roughness: 0.88,
      });

      const rim = new THREE.MeshPhysicalMaterial({
        color: rimColor,
        metalness: 0,
        roughness: isGloss ? 0.15 : 0.45,
        clearcoat: isGloss ? 1 : 0.45,
        clearcoatRoughness: isGloss ? 0.05 : 0.3,
        envMapIntensity: 1.25,
      });

      const coffee = new THREE.MeshPhysicalMaterial({
        color: coffeeColor,
        metalness: 0,
        roughness: 0.045,
        ior: 1.33,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.45,
      });

      const wrapRough = isGloss ? 0.2 : 0.52;
      const wrap = slotSurfaceMaterial({
        texture: wrapTex,
        roughness: wrapRough,
        fallbackRoughness: wrapRough,
        clearcoat: isGloss ? 0.9 : 0.3,
        opacity: wrapOpacity,
        fallbackColor: mixHex(glazeColor, '#ffffff', 0.5),
      });
      wrap.clearcoatRoughness = isGloss ? 0.06 : 0.32;
      if (wrapTex && isGloss) {
        wrap.emissive = new THREE.Color('#000000');
      }

      return { glaze, foot, rimAccent: rim, coffee, wrap };
    },
    [glazeColor, isGloss, isSpeckle, rimColor, coffeeColor, wrapTex, wrapOpacity, wrapRoughnessDep(glazeFinish)],
  );

  const renderParts = wrapTex ? parts : parts.filter((p) => p.materialKey !== 'wrap');
  return createElement(
    'group',
    null,
    renderParts.map((part) =>
      createElement('mesh', {
        key: part.key,
        geometry: part.geometry,
        material: materials[part.materialKey] ?? materials.glaze,
        castShadow: part.castShadow ?? false,
        receiveShadow: part.receiveShadow ?? false,
        renderOrder: part.renderOrder ?? 0,
      }),
    ),
  );
}

function wrapRoughnessDep(finish: string): string {
  return finish;
}

export const CERAMIC_MUG_MODEL: ModelDefinition = {
  id: CERAMIC_MUG_ID,
  name: 'Ceramic Glazed Mug',
  nameZh: '陶瓷马克杯',
  category: 'packaging',
  tags: ['马克杯', '陶瓷杯', '咖啡杯', '环绕贴图', '釉面', '水杯', '文创周边', '杯具'],
  blurb: '圆润卷边与高透釉面托起环绕画面，素烧圈足与弯月面咖啡注入手作温度。',
  defaultTransform: {
    position: [0, 0.04, 0],
    rotation: [0, 16, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 31,
  slots: [
    { id: 'wrap', label: '杯身环绕画面', accept: 'image', aspect: MUG_WRAP_ASPECT, roughness: 0.2 },
  ],
  params: [
    { key: 'glazeColor', label: '釉色', type: 'color', default: '#f3eee4', group: '釉面' },
    {
      key: 'glazeFinish',
      label: '釉面工艺',
      type: 'select',
      default: 'gloss',
      group: '釉面',
      options: [
        { value: 'gloss', label: '高光透明釉' },
        { value: 'satin', label: '柔雾缎面釉' },
        { value: 'speckle', label: '手作铁斑釉' },
      ],
    },
    { key: 'rimAccent', label: '口沿色圈', type: 'toggle', default: true, group: '细节' },
    { key: 'rimColor', label: '口沿釉色', type: 'color', default: '#33523f', group: '细节' },
    {
      key: 'handleSide',
      label: '杯柄位置',
      type: 'select',
      default: 'left',
      group: '造型',
      options: [
        { value: 'left', label: '左侧杯柄' },
        { value: 'right', label: '右侧杯柄' },
      ],
    },
    { key: 'withCoffee', label: '盛有咖啡', type: 'toggle', default: true, group: '内容物' },
    { key: 'coffeeColor', label: '咖啡色泽', type: 'color', default: '#2c160b', group: '内容物' },
  ],
  Component: CeramicMugComponent,
};

// ═════════════════════════ ② print-street-lightbox 街头立式双面灯箱 ═════════════════════════

export const LIGHTBOX_ART_ASPECT = 2 / 3;

interface StreetLayout {
  width: number;
  height: number;
  outerW: number;
  outerH: number;
  winW: number;
  winH: number;
  bezel: number;
  frameDepth: number;
  cabBottomY: number;
  cabCenterY: number;
  showHood: boolean;
  baseW: number;
  baseD: number;
  baseTopY: number;
}

const STREET_BASE_W = 38;
const STREET_BASE_D = 30;
const STREET_BASE_H = 1.8;
const STREET_FEET_H = 0.5;

function streetLayout(params: Record<string, unknown>): StreetLayout {
  const width = pNum(params, 'width', 58, 50, 66);
  const height = pNum(params, 'height', 136, 122, 160);
  const bezel = 3.4;
  const outerW = width - 1.2; // 两侧铰链桶外缘恰为 ±width/2
  const winW = outerW - bezel * 2;
  const winH = winW * 1.5; // 净窗严格 2:3
  const outerH = winH + bezel * 2;
  const frameDepth = 7.2;
  const showHood = pBool(params, 'showHood', true);
  const hoodExtra = showHood ? 0.08 + 1.0 : 0; // 胶垫厚 0.08 + 挑檐厚 1.0
  const cabBottomY = height - outerH - hoodExtra;
  const cabCenterY = cabBottomY + outerH * 0.5;
  const baseBottomY = STREET_FEET_H - 0.08; // 底脚顶端嵌入底板 0.08cm
  const baseTopY = baseBottomY + STREET_BASE_H;
  return {
    width,
    height,
    outerW,
    outerH,
    winW,
    winH,
    bezel,
    frameDepth,
    cabBottomY,
    cabCenterY,
    showHood,
    baseW: STREET_BASE_W,
    baseD: STREET_BASE_D,
    baseTopY,
  };
}

export function buildStreetLightboxParts(params: Record<string, unknown> = {}): ModelPartSpec[] {
  const l = streetLayout(params);
  const parts: ModelPartSpec[] = [];
  const box = (
    key: string,
    geo: THREE.BufferGeometry,
    materialKey: string,
    x: number,
    y: number,
    z: number,
    cast = true,
  ): ModelPartSpec => {
    geo.translate(x, y, z);
    const spec: ModelPartSpec = { key, geometry: geo, materialKey, castShadow: cast, receiveShadow: true };
    parts.push(spec);
    return spec;
  };

  // ── 地面层：橡胶脚垫 + 重型钢底板 + 法兰盘 + 六角地脚螺栓 ──
  const footPositions: Array<[number, number]> = [
    [-l.baseW / 2 + 4.4, -l.baseD / 2 + 4.4],
    [l.baseW / 2 - 4.4, -l.baseD / 2 + 4.4],
    [-l.baseW / 2 + 4.4, l.baseD / 2 - 4.4],
    [l.baseW / 2 - 4.4, l.baseD / 2 - 4.4],
  ];
  footPositions.forEach(([fx, fz], i) => {
    box(`foot_${i}`, new THREE.CylinderGeometry(1.55, 1.7, STREET_FEET_H, 28), 'dark', fx, STREET_FEET_H / 2, fz, false);
  });
  const baseBottomY = STREET_FEET_H - 0.08;
  box(
    'basePlate',
    new RoundedBoxGeometry(l.baseW, STREET_BASE_H, l.baseD, 3, 0.28),
    'frame',
    0,
    baseBottomY + STREET_BASE_H / 2,
    0,
  );

  const flangeY0 = l.baseTopY - 0.05; // 嵌入底板顶面 0.05cm
  const flangeH = 0.9;
  box(
    'flange',
    new RoundedBoxGeometry(10.4, flangeH, 10.4, 3, 0.16),
    'frame',
    0,
    flangeY0 + flangeH / 2,
    0,
  );
  const flangeTopY = flangeY0 + flangeH;
  const boltOffsets: Array<[number, number]> = [
    [-3.85, -3.85],
    [3.85, -3.85],
    [-3.85, 3.85],
    [3.85, 3.85],
  ];
  boltOffsets.forEach(([bx, bz], i) => {
    // 螺杆嵌入法兰，六角螺母顶面露出
    box(`boltStud_${i}`, new THREE.CylinderGeometry(0.26, 0.26, 1.2, 16), 'postMetal', bx, flangeTopY - 0.2, bz);
    box(
      `boltNut_${i}`,
      new THREE.CylinderGeometry(0.52, 0.52, 0.46, 6),
      'postMetal',
      bx,
      flangeTopY + 0.18, // 底面 0.05 嵌入法兰顶（非共面重叠于法兰内部）
      bz,
    );
  });

  // ── 金属立柱与装饰嵌条、铭牌 ──
  const postBottomY = flangeTopY - 0.3; // 下端嵌入法兰内
  const crossbarH = 3.0;
  const crossbarCenterY = l.cabBottomY - 1.2;
  const crossbarTopY = crossbarCenterY + crossbarH / 2; // cabBottomY + 0.3（嵌入灯箱底框 0.3cm）
  const postTopY = crossbarCenterY; // 立柱顶端伸入横担实体中心
  const postLen = postTopY - postBottomY;
  box(
    'post',
    horizontalPlateGeometry(5.4, 5.4, postLen, 0.85, 0.12),
    'postMetal',
    0,
    (postBottomY + postTopY) / 2,
    0,
  );

  // 立柱前后两条细金属嵌条（外凸 0.018cm，非共面）
  const inlayBottom = 5.2;
  const inlayTop = l.cabBottomY - 6.5;
  const inlayLen = Math.max(6, inlayTop - inlayBottom);
  const inlayMidY = (inlayBottom + inlayTop) / 2;
  // 嵌条厚 0.06，中心置于 2.7 - 0.012：背面嵌入立柱 0.042cm，正面高出立柱 0.018cm（不共面）
  for (const s of [1, -1] as const) {
    box(
      `postInlay_${s}`,
      roundedSlabGeometry(0.86, inlayLen, 0.3, 0.06, 0.012),
      'trim',
      0,
      inlayMidY,
      s * (2.7 - 0.012),
      false,
    );
  }
  // 铭牌与四颗铆钉（贴在立柱下半部正面，背面离立柱面 0.01cm 空气隙，铆钉嵌入铭牌正面）
  const plateY = Math.min(inlayBottom + 4.5, inlayMidY);
  box('specPlate', roundedSlabGeometry(3.1, 4.5, 0.3, 0.05, 0.01), 'dark', 0, plateY, 2.7 + 0.035, false);
  for (const [rx, ry] of [
    [-1.2, plateY - 1.85],
    [1.2, plateY - 1.85],
    [-1.2, plateY + 1.85],
    [1.2, plateY + 1.85],
  ]) {
    const rivet = new THREE.CylinderGeometry(0.11, 0.11, 0.05, 12).rotateX(Math.PI / 2);
    box(`rivet_${rx}_${ry}`, rivet, 'trim', rx, ry, 2.775, false);
  }

  // ── 底部安装横担与灯箱连接块 ──
  box(
    'crossbar',
    new RoundedBoxGeometry(l.outerW * 0.62, crossbarH, l.frameDepth + 1.2, 3, 0.24),
    'frame',
    0,
    crossbarCenterY,
    0,
  );
  for (const bx of [-l.outerW * 0.2, l.outerW * 0.2]) {
    for (const s of [1, -1] as const) {
      const zFace = (l.frameDepth + 1.2) / 2;
      box(
        `crossBolt_${bx}_${s}`,
        new THREE.CylinderGeometry(0.38, 0.38, 0.24, 6).rotateX(Math.PI / 2),
        'trim',
        bx,
        crossbarCenterY,
        s * (zFace + 0.08),
      );
    }
  }

  // ── 灯箱柜体（局部原点 (0, cabCenterY, 0)） ──
  const cy = l.cabCenterY;
  const hd = l.frameDepth / 2; // 3.6
  box(
    'cabFrame',
    roundedFrameGeometry(l.outerW, l.outerH, 1.9, l.winW, l.winH, 0.65, l.frameDepth, 0.16),
    'frame',
    0,
    cy,
    0,
  );

  // 内腔隔离体（嵌进框内壁，隔开前后两个发光腔）
  box(
    'innerChassis',
    roundedSlabGeometry(l.winW + 2.4, l.winH + 2.4, 0.6, 2.6, 0.06),
    'dark',
    0,
    cy,
    0,
    false,
  );

  for (const s of [1, -1] as const) {
    const tag = s > 0 ? 'front' : 'back';
    // 导光匀光板：z ∈ [1.79, 2.11]（距内腔隔离体表面 0.49cm）
    box(
      `${tag}Diffuser`,
      roundedSlabGeometry(l.winW + 1.2, l.winH + 1.2, 0.5, 0.32, 0.03),
      'diffuser',
      0,
      cy,
      s * 1.95,
      false,
    );
    // 印刷画片：厚度 0.028，中心 |z| = 2.56 → 背面距导光板 0.436cm 空气隙
    const film = roundedSlabGeometry(l.winW + 1.3, l.winH + 1.3, 0.5, 0.028, 0.004);
    // 手写精确窗口 UV（藏边 0.65cm 进入框内壁）
    const pos = film.getAttribute('position') as THREE.BufferAttribute;
    const uv = film.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / l.winW + 0.5, pos.getY(i) / l.winH + 0.5);
    }
    uv.needsUpdate = true;
    if (s < 0) film.rotateY(Math.PI); // 背面旋转 180° 后 UV 对后方观者仍从左到右、不镜像
    const filmPart = box(`${tag}Film`, film, s > 0 ? 'frontArt' : 'backArt', 0, cy, s * 2.56, false);
    filmPart.renderOrder = 1;

    // 低反玻璃覆面：z ∈ [3.0, 3.16]，距画片正面 0.426cm 空气层，低于框前唇 0.44cm
    const glass = roundedSlabGeometry(l.winW + 0.8, l.winH + 0.8, 0.45, 0.16, 0.02);
    const glassPart = box(`${tag}Glass`, glass, 'glass', 0, cy, s * 3.08, false);
    glassPart.renderOrder = 4;

    // 亮银内倒角装饰框（z 前端微凸 0.03cm 形成精致双线框）
    box(
      `${tag}TrimRing`,
      roundedFrameGeometry(l.winW + 1.0, l.winH + 1.0, 0.62, l.winW - 0.1, l.winH - 0.1, 0.5, 0.14, 0.025),
      'trim',
      0,
      cy,
      s * 3.56,
      false,
    );
  }

  // 左侧服务门铰链桶（外缘恰好 -width/2）与销帽；右侧检修锁与钥匙孔
  const hingeX = -(l.outerW / 2 + 0.19);
  const hingeYs = [-l.outerH * 0.31, 0, l.outerH * 0.31];
  hingeYs.forEach((hy, i) => {
    box(`hinge_${i}`, new THREE.CylinderGeometry(0.41, 0.41, 3.4, 24), 'trim', hingeX, cy + hy, 0);
    box(
      `hingePin_${i}`,
      new THREE.CylinderGeometry(0.2, 0.2, 0.28, 16),
      'dark',
      hingeX,
      cy + hy + 1.68,
      0,
    );
  });
  const lockX = l.outerW / 2;
  box(
    'camLock',
    new THREE.CylinderGeometry(0.64, 0.64, 0.5, 32).rotateZ(Math.PI / 2),
    'trim',
    lockX + 0.12,
    cy + l.outerH * 0.12,
    0,
  );
  box(
    'keySlot',
    new THREE.BoxGeometry(0.05, 0.56, 0.12),
    'dark',
    lockX + 0.12 + 0.25 + 0.012,
    cy + l.outerH * 0.12,
    0,
    false,
  );

  // 顶部防雨挑檐（由两块橡胶密封胶垫架空，与柜顶留 0.08cm 胶垫层不共面）
  if (l.showHood) {
    const topY = l.cabBottomY + l.outerH; // 柜体顶面
    for (const gx of [-l.outerW * 0.3, l.outerW * 0.3]) {
      // 胶垫 y ∈ [topY - 0.04, topY + 0.12]，下端嵌入柜顶、上端嵌入挑檐底（挑檐底 topY + 0.08）
      box(
        `hoodGasket_${gx}`,
        new RoundedBoxGeometry(9.6, 0.16, 4.8, 2, 0.04),
        'dark',
        gx,
        topY + 0.04,
        0,
        false,
      );
    }
    box(
      'rainHood',
      new RoundedBoxGeometry(l.outerW + 1.2, 1.0, l.frameDepth + 3.2, 3, 0.3),
      'frame',
      0,
      topY + 0.08 + 0.5,
      0,
    );
  }

  return normalizePartsMinY(parts);
}

const LIGHTBOX_FRAME_FINISHES: Record<string, { color: string; roughness: number; metalness: number; clearcoat: number; anisotropy?: number }> = {
  anthracite: { color: '#34373e', roughness: 0.38, metalness: 0.78, clearcoat: 0.25 },
  silver: { color: '#d2d7de', roughness: 0.27, metalness: 0.94, clearcoat: 0.16, anisotropy: 0.42 },
  black: { color: '#1b1c21', roughness: 0.42, metalness: 0.66, clearcoat: 0.2 },
  champagne: { color: '#d3be96', roughness: 0.28, metalness: 0.92, clearcoat: 0.2, anisotropy: 0.36 },
};

function StreetLightboxComponent({ params, slots }: ModelRenderProps): JSX.Element {
  const width = pNum(params, 'width', 58, 50, 66);
  const height = pNum(params, 'height', 136, 122, 160);
  const frameFinish = pStr(params, 'frameFinish', 'anthracite');
  const backlight = pNum(params, 'backlight', 1.25, 0, 2.5);
  const antiGlare = pBool(params, 'antiGlare', true);
  const showHood = pBool(params, 'showHood', true);

  const parts = useModelParts(() => buildStreetLightboxParts(params), [width, height, showHood]);

  const frontTex = slotTextureOf(slots, 'frontArt');
  const backTex = slotTextureOf(slots, 'backArt');
  const frontOp = slotOpacityOf(slots, 'frontArt');
  const backOp = slotOpacityOf(slots, 'backArt');
  const frontRough = slotRoughnessOf(slots, 'frontArt', 0.3);
  const backRough = slotRoughnessOf(slots, 'backArt', 0.3);

  const materials = useDisposableRecord<Record<string, THREE.Material>>(
    () => {
      const fin = LIGHTBOX_FRAME_FINISHES[frameFinish] ?? LIGHTBOX_FRAME_FINISHES.anthracite;
      const frame = metalMaterial({
        color: fin.color,
        roughness: fin.roughness,
        metalness: fin.metalness,
        clearcoat: fin.clearcoat,
        anisotropy: fin.anisotropy,
      });

      const postMetal = metalMaterial({
        color: '#c5cad2',
        roughness: 0.29,
        metalness: 0.96,
        anisotropy: 0.52,
        clearcoat: 0.15,
      });

      const trim = metalMaterial({
        color: '#e4e8ee',
        roughness: 0.2,
        metalness: 0.96,
        clearcoat: 0.2,
      });

      const dark = plasticMaterial({ color: '#1d1e23', roughness: 0.62, clearcoat: 0.06 });

      const diffuser = new THREE.MeshPhysicalMaterial({
        color: '#fbf8f0',
        roughness: 0.46,
        metalness: 0,
        emissive: new THREE.Color('#fff3d8'),
        emissiveIntensity: 0.22 + backlight * 0.52,
      });

      const makeFilm = (tex: THREE.Texture | null, rough: number, op: number): THREE.MeshPhysicalMaterial =>
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(tex ? '#ffffff' : mixHex('#f5f2e9', '#fff6df', Math.min(1, backlight * 0.4))),
          map: tex,
          roughness: tex ? rough : 0.4,
          metalness: 0,
          clearcoat: 0.1,
          clearcoatRoughness: 0.2,
          emissive: new THREE.Color('#ffffff'),
          emissiveMap: tex,
          emissiveIntensity: tex ? backlight * 0.95 : 0.08 + backlight * 0.36,
          opacity: op,
          transparent: op < 0.999,
          depthWrite: op >= 0.999,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });

      const glass = new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: antiGlare ? 0.27 : 0.05,
        metalness: 0,
        transparent: true,
        opacity: antiGlare ? 0.14 : 0.1,
        clearcoat: 1,
        clearcoatRoughness: antiGlare ? 0.22 : 0.04,
        envMapIntensity: 2.1,
        depthWrite: false,
      });

      return {
        frame,
        postMetal,
        trim,
        dark,
        diffuser,
        frontArt: makeFilm(frontTex, frontRough, frontOp),
        backArt: makeFilm(backTex, backRough, backOp),
        glass,
      };
    },
    [frameFinish, backlight, antiGlare, frontTex, backTex, frontOp, backOp, frontRough, backRough],
  );

  return createElement(
    'group',
    null,
    parts.map((part) =>
      createElement('mesh', {
        key: part.key,
        geometry: part.geometry,
        material: materials[part.materialKey] ?? materials.frame,
        castShadow: part.materialKey === 'glass' ? false : (part.castShadow ?? false),
        receiveShadow: part.receiveShadow ?? false,
        renderOrder: part.renderOrder ?? 0,
      }),
    ),
  );
}

export const STREET_LIGHTBOX_MODEL: ModelDefinition = {
  id: STREET_LIGHTBOX_ID,
  name: 'Street Double-Sided Lightbox',
  nameZh: '街头立式灯箱',
  category: 'print',
  tags: ['街头灯箱', '立式广告牌', '双面发光', 'LED灯箱', '户外招牌', '海报灯箱', '金属立柱', '街角广告'],
  blurb: '拉丝金属立柱配双面背光画面与防雨挑檐，把街角广告牌的纵深和光晕搬进橱窗。',
  defaultTransform: {
    position: [0, 0.05, 0],
    rotation: [0, -16, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 378,
  slots: [
    { id: 'frontArt', label: '正面发光画面', accept: 'image', aspect: LIGHTBOX_ART_ASPECT, emissive: true, roughness: 0.3 },
    { id: 'backArt', label: '背面发光画面', accept: 'image', aspect: LIGHTBOX_ART_ASPECT, emissive: true, roughness: 0.3 },
  ],
  params: [
    { key: 'width', label: '整体宽度', type: 'slider', default: 58, min: 50, max: 66, step: 0.5, unit: 'cm', group: '尺寸' },
    { key: 'height', label: '整体总高', type: 'slider', default: 136, min: 122, max: 160, step: 1, unit: 'cm', group: '尺寸' },
    {
      key: 'frameFinish',
      label: '边框与底板工艺',
      type: 'select',
      default: 'anthracite',
      group: '金属工艺',
      options: [
        { value: 'anthracite', label: '深灰氟碳喷涂' },
        { value: 'silver', label: '阳极氧化银' },
        { value: 'black', label: '哑光黑铝' },
        { value: 'champagne', label: '香槟金铝' },
      ],
    },
    { key: 'backlight', label: '背光亮度', type: 'slider', default: 1.25, min: 0, max: 2.5, step: 0.05, group: '灯光' },
    { key: 'antiGlare', label: '低反防眩玻璃', type: 'toggle', default: true, group: '面板' },
    { key: 'showHood', label: '顶部防雨挑檐', type: 'toggle', default: true, group: '造型' },
  ],
  Component: StreetLightboxComponent,
};

// ═════════════════════════ ③ pack-skincare-set 护肤礼盒双瓶套装 ═════════════════════════

export const SKINCARE_LID_ASPECT = 5 / 3; // 盒盖内面 18 × 10.8 cm
export const SKINCARE_FRONT_ASPECT = 3; // 外盒正面 12 × 4 cm

const SKIN_PUMP_R = 2.22;
const SKIN_PUMP_LABEL_H = 4.6;
const SKIN_PUMP_LABEL_OFFSET = 0.026;
const SKIN_DROP_R = 1.68;
const SKIN_DROP_LABEL_H = 3.9;
const SKIN_DROP_LABEL_OFFSET = 0.026;

export const SKINCARE_PUMP_LABEL_ASPECT =
  (2 * Math.PI * (SKIN_PUMP_R + SKIN_PUMP_LABEL_OFFSET)) / SKIN_PUMP_LABEL_H;
export const SKINCARE_DROPPER_LABEL_ASPECT =
  (2 * Math.PI * (SKIN_DROP_R + SKIN_DROP_LABEL_OFFSET)) / SKIN_DROP_LABEL_H;

const SKIN_BOX_D = 15.2;
const SKIN_BOX_H = 5.6;
const SKIN_WALL_T = 0.3;
const SKIN_LID_TOP_T = 0.36;
const SKIN_LIP_H = 2.4;
const SKIN_LIP_Y_MIN = -SKIN_LIP_H + 0.06;
const SKIN_LID_ART_W = 18;
const SKIN_LID_ART_H = 10.8;
const SKIN_FRONT_ART_W = 12;
const SKIN_FRONT_ART_H = 4;

interface SkincareLayout {
  W: number;
  D: number;
  boxH: number;
  height: number;
  lidAngleRad: number;
  hingeY: number;
  hingeZ: number;
  lidL: number;
  lidQuat: THREE.Quaternion;
  pumpPos: [number, number]; // [x, z] 左前按压瓶
  dropPos: [number, number]; // [x, z] 右后滴管瓶
  pumpWellRIn: number;
  dropWellRIn: number;
  trayTopY: number;
  wellFloorY: number;
  trayW: number;
  trayD: number;
  trayBaseY0: number;
  trayBaseY1: number;
}

function skincareLayout(params: Record<string, unknown>): SkincareLayout {
  const W = pNum(params, 'width', 23.6, 22, 26);
  const height = pNum(params, 'height', 20.4, 19.2, 22.6);
  const lidAngleDeg = pNum(params, 'lidAngle', 104, 96, 116);
  const th = lidAngleDeg * DEG;
  const hingeY = SKIN_BOX_H + 0.18;
  const hingeZ = -SKIN_BOX_D / 2 - 0.12;
  // 盒盖最高点为内盖唇边前下角 (yLipMin, s = lidL - 0.06)，令 maxY 精确等于 height
  const lidL = 0.06 + (height - hingeY - SKIN_LIP_Y_MIN * Math.cos(th)) / Math.sin(th);
  const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -th);

  const trayW = W - SKIN_WALL_T * 2 - 0.28; // 距盒内壁单侧 0.14cm 净隙
  const trayD = SKIN_BOX_D - SKIN_WALL_T * 2 - 0.28;
  const trayBaseY0 = 0.58; // 高于盒底板内面 0.52 留 0.06cm 装配气垫
  const trayBaseY1 = trayBaseY0 + 0.3;

  const pumpPos: [number, number] = [-W * 0.225, 0.7];
  const dropPos: [number, number] = [W * 0.22, -0.5];

  return {
    W,
    D: SKIN_BOX_D,
    boxH: SKIN_BOX_H,
    height,
    lidAngleRad: th,
    hingeY,
    hingeZ,
    lidL,
    lidQuat: quat,
    pumpPos,
    dropPos,
    pumpWellRIn: 2.5,
    dropWellRIn: 1.96,
    trayTopY: 4.5,
    wellFloorY: 1.6,
    trayW,
    trayD,
    trayBaseY0,
    trayBaseY1,
  };
}

/** 将盒盖局部几何（铰链原点、+Z 沿盖面向前、+Y 朝盖外顶面）变换到模型局部坐标 */
function bakeLidTransform(geo: THREE.BufferGeometry, l: SkincareLayout): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(0, l.hingeY, l.hingeZ),
    l.lidQuat,
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(m);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** 按压瓶身（含厚底、圆肩与瓶颈的完整厚壁玻璃腔） */
function buildPumpBottleGlass(): THREE.LatheGeometry {
  const R = SKIN_PUMP_R;
  const p = new Profile()
    .moveTo(0, 0)
    .lineTo(R - 0.32, 0)
    .quadTo(R - 0.06, 0, R, 0.28, 10)
    .lineTo(R, 8.0)
    .cubicTo(R, 8.85, 1.38, 9.05, 1.02, 9.12, 20)
    .lineTo(1.0, 9.72)
    .lineTo(0.83, 9.72)
    .lineTo(0.83, 9.08)
    .cubicTo(1.22, 9.02, R - 0.18, 8.8, R - 0.18, 7.95, 18)
    .lineTo(R - 0.18, 0.78)
    .quadTo(R - 0.18, 0.62, R - 0.36, 0.62, 8)
    .lineTo(0, 0.62);
  return latheGeometry(p.points(), 88);
}

function buildPumpLiquidGeometry(): THREE.LatheGeometry {
  const r = SKIN_PUMP_R - 0.24;
  const p = new Profile()
    .moveTo(0, 0.67)
    .lineTo(r - 0.12, 0.67)
    .quadTo(r, 0.67, r, 0.8, 6)
    .lineTo(r, 6.75)
    .quadTo(r, 6.82, r - 0.16, 6.8, 6)
    .lineTo(0, 6.8)
    .points();
  return latheGeometry(p, 72);
}

function buildDropperBottleGlass(): THREE.LatheGeometry {
  const R = SKIN_DROP_R;
  const p = new Profile()
    .moveTo(0, 0)
    .lineTo(R - 0.28, 0)
    .quadTo(R - 0.05, 0, R, 0.24, 10)
    .lineTo(R, 6.6)
    .cubicTo(R, 7.35, 1.24, 7.62, 0.88, 7.72, 20)
    .lineTo(0.86, 8.4)
    .lineTo(0.7, 8.4)
    .lineTo(0.7, 7.68)
    .cubicTo(1.06, 7.58, R - 0.16, 7.32, R - 0.16, 6.58, 18)
    .lineTo(R - 0.16, 0.68)
    .quadTo(R - 0.16, 0.52, R - 0.34, 0.52, 8)
    .lineTo(0, 0.52);
  return latheGeometry(p.points(), 80);
}

function buildDropperLiquidGeometry(): THREE.LatheGeometry {
  const r = SKIN_DROP_R - 0.21;
  const p = new Profile()
    .moveTo(0, 0.57)
    .lineTo(r - 0.1, 0.57)
    .quadTo(r, 0.57, r, 0.68, 6)
    .lineTo(r, 5.32)
    .quadTo(r, 5.38, r - 0.12, 5.36, 6)
    .lineTo(0, 5.36)
    .points();
  return latheGeometry(p, 64);
}

/** 竖棱防滑滴管盖几何（真实几何棱纹，剪影可见） */
function buildRibbedDropperCapGeometry(): THREE.BufferGeometry {
  const radius = 1.1;
  const height = 1.96;
  const ribs = 44;
  const geo = new THREE.CylinderGeometry(radius, radius, height, 220, 4, false);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const half = height / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.2) continue;
    const theta = Math.atan2(x, z);
    const wave = Math.pow(0.5 + 0.5 * Math.cos(theta * ribs), 0.65);
    const taper = 1 - clamp((y / half - 0.78) / 0.22, 0, 1);
    const nr = r + 0.05 * wave * taper;
    pos.setXYZ(i, (x / r) * nr, y, (z / r) * nr);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** 硅胶水滴胶头（底部嵌入滴管盖顶面 0.1cm） */
function buildDropperBulbGeometry(): THREE.LatheGeometry {
  const p = new Profile()
    .moveTo(0, 9.65)
    .lineTo(0.6, 9.65)
    .lineTo(0.62, 9.88)
    .cubicTo(0.62, 10.55, 0.5, 11.85, 0, 12.06, 22)
    .points();
  return latheGeometry(p, 64);
}

export function buildSkincareSetParts(params: Record<string, unknown> = {}): ModelPartSpec[] {
  const l = skincareLayout(params);
  const parts: ModelPartSpec[] = [];
  const push = (
    key: string,
    geo: THREE.BufferGeometry,
    materialKey: string,
    cast = true,
    receive = true,
    renderOrder = 0,
  ): void => {
    parts.push({ key, geometry: geo, materialKey, castShadow: cast, receiveShadow: receive, renderOrder });
  };

  // ── 1) 外盒底座（内收深色衬脚 + 盒底内藏嵌接 + 四面圆角围框） ──
  // 内收衬脚低于原盒底 0.28cm，经 normalizePartsMinY 统一抬升后落在局部 y=0：
  // 形成真实「阴影缝」底座层次并物理收暗底沿，同时收窄贴地轮廓让接触阴影更集中；不改动任何既有部件相对坐标。
  const plinthH = 0.34;
  const basePlinth = horizontalPlateGeometry(l.W - 1.7, l.D - 1.7, plinthH, 0.45, 0.025);
  basePlinth.translate(0, -0.28 + plinthH / 2, 0); // y ∈ [-0.28, 0.06]，顶端嵌入盒底板 0.06cm 不共面
  push('boxBasePlinth', basePlinth, 'baseFoot', true, true);

  const floorBoard = horizontalPlateGeometry(l.W - 0.12, l.D - 0.12, 0.52, 0.7, 0.03);
  floorBoard.translate(0, 0.26, 0);
  push('boxFloor', floorBoard, 'boxPaper');

  const wallH = l.boxH - 0.46;
  const boxWalls = flatFrameGeometry(
    l.W,
    l.D,
    0.75,
    l.W - SKIN_WALL_T * 2,
    l.D - SKIN_WALL_T * 2,
    0.48,
    wallH,
    0.045,
  );
  boxWalls.translate(0, 0.46 + wallH / 2, 0);
  push('boxWalls', boxWalls, 'boxPaper');

  // ── 2) 外盒正面标贴（底纸卡 + 印刷面层双层空气隙，绝不与外盒共面） ──
  const frontCardW = SKIN_FRONT_ART_W + 0.6;
  const frontCardH = SKIN_FRONT_ART_H + 0.6;
  const frontCard = roundedSlabGeometry(frontCardW, frontCardH, 0.22, 0.04, 0.008);
  frontCard.translate(0, 2.85, l.D / 2 + 0.022 + 0.02); // 背面距盒前壁 0.022cm 空气隙
  push('boxFrontCard', frontCard, 'cardStock', false, true, 1);

  const frontArt = planarPrintGeometry(
    SKIN_FRONT_ART_W + 0.24,
    SKIN_FRONT_ART_H + 0.24,
    SKIN_FRONT_ART_W,
    SKIN_FRONT_ART_H,
    0.012,
  );
  frontArt.translate(0, 2.85, l.D / 2 + 0.062 + 0.018 + 0.006); // 底面距底纸正面 0.018cm
  push('boxFrontArt', frontArt, 'boxFront', false, true, 2);

  // ── 3) 内托：底片 + 两个深圆凹槽（带内凹悬空槽底） + 槽间金属铭牌 + 缎带提拉袢 ──
  const trayBase = horizontalPlateGeometry(l.trayW, l.trayD, 0.3, 0.4, 0.03);
  trayBase.translate(0, (l.trayBaseY0 + l.trayBaseY1) / 2, 0);
  push('trayBase', trayBase, 'tray');

  const wells: Array<{ pos: [number, number]; rIn: number; tag: string }> = [
    { pos: l.pumpPos, rIn: l.pumpWellRIn, tag: 'pump' },
    { pos: l.dropPos, rIn: l.dropWellRIn, tag: 'drop' },
  ];
  for (const w of wells) {
    const collar = collarRingGeometry(w.rIn, w.rIn + 0.78, l.trayBaseY1 - 0.06, l.trayTopY, 96);
    collar.translate(w.pos[0], 0, w.pos[1]);
    push(`wellCollar_${w.tag}`, collar, 'tray');

    // 槽底板顶面精确位于 wellFloorY，外缘嵌入槽壁实体 0.14cm，底面悬空于内托底片上方
    const wellFloor = new THREE.CylinderGeometry(w.rIn + 0.14, w.rIn + 0.14, 0.24, 64);
    wellFloor.translate(w.pos[0], l.wellFloorY - 0.12, w.pos[1]);
    push(`wellFloor_${w.tag}`, wellFloor, 'tray');
  }

  // 两槽之间的金属小铭牌（宽度自适应槽间净宽，两侧留 ≥0.25cm 净隙）
  {
    const leftEdge = l.pumpPos[0] + (l.pumpWellRIn + 0.78);
    const rightEdge = l.dropPos[0] - (l.dropWellRIn + 0.78);
    const gapW = rightEdge - leftEdge;
    const plaqueW = Math.max(1.4, gapW - 0.5);
    const plaqueX = (leftEdge + rightEdge) / 2;
    const plaque = new RoundedBoxGeometry(plaqueW, 0.1, 2.2, 2, 0.04);
    plaque.translate(plaqueX, l.trayBaseY1 + 0.03, 0.12); // 底面嵌入内托底片顶 0.02cm
    push('insertPlaque', plaque, 'metal', false, true);
  }

  // 左槽前侧缎带提拉袢（沿圆槽外壁曲率垂落，与槽外壁全程保持 ≥0.035cm 径向净隙，不共面）
  {
    const cx = l.pumpPos[0];
    const cz = l.pumpPos[1];
    const rOut = l.pumpWellRIn + 0.78;
    const ribbonGeo = parametricSurfaceGeometry(
      (u, v, out) => {
        const across = (u - 0.5) * 1.7;
        const rr = rOut + 0.035 + 0.32 * v * v + 0.18 * Math.sin(v * Math.PI);
        const yTop = l.trayTopY - 0.06;
        const y = lerp(yTop, l.trayBaseY1 + 0.24, v);
        const dz = Math.sqrt(Math.max(0.01, rr * rr - across * across));
        out.set(cx + across, y, cz + dz);
      },
      10,
      24,
    );
    push('ribbonPull', ribbonGeo, 'ribbon', false, true, 1);
  }

  // ── 4) 铰接盒盖（盒盖所有顶点恒高于盒墙顶 boxH，后仰不触瓶） ──
  // 盖顶主板：y_local ∈ [0, SKIN_LID_TOP_T]，z_local ∈ [0, lidL]
  const lidTop = new RoundedBoxGeometry(l.W, SKIN_LID_TOP_T, l.lidL, 3, 0.07);
  lidTop.translate(0, SKIN_LID_TOP_T / 2, l.lidL / 2);
  push('lidTopBoard', bakeLidTransform(lidTop, l), 'boxPaper');

  // 盖唇围框：外宽略内收 0.08cm 形成包纸台阶缝，顶端嵌入主板 0.06cm（不与主板底面共面）
  const lipW = l.W - 0.08;
  const lipD = l.lidL - 0.12;
  const lidLip = flatFrameGeometry(
    lipW,
    lipD,
    0.68,
    lipW - 0.64,
    lipD - 0.64,
    0.44,
    SKIN_LIP_H,
    0.04,
  );
  lidLip.translate(0, SKIN_LIP_Y_MIN + SKIN_LIP_H / 2, l.lidL / 2);
  push('lidLipFrame', bakeLidTransform(lidLip, l), 'boxPaper');

  // 铰链布脊圆轴（连接盒后壁顶与盒盖，嵌入盒后壁实体但不与任何外表面共面）
  const hingeBarrel = new THREE.CylinderGeometry(0.54, 0.54, l.W - 1.4, 36).rotateZ(Math.PI / 2);
  hingeBarrel.translate(0, SKIN_BOX_H - 0.1, -l.D / 2 - 0.18);
  push('hingeSpine', hingeBarrel, 'liner', false, true);

  // 内盖面纸内衬：距主板内面 0.025cm 空气隙，外缘嵌入唇框内壁 0.08cm
  const linerW = l.W - 0.56;
  const linerL = l.lidL - 0.56;
  const liner = horizontalPlateGeometry(linerW, linerL, 0.04, 0.35, 0.006);
  liner.translate(0, -0.045, l.lidL / 2); // y ∈ [-0.065, -0.025]
  push('lidLiner', bakeLidTransform(liner, l), 'liner', false, true);

  // lidArt 底纸卡 + 印刷画层（全部旋转 Rx(+90°) 使 +Z 厚度朝向盖内 -Y，UV v 沿 +Z=s 向上）
  const artCenterS = l.lidL / 2;
  const lidCardW = SKIN_LID_ART_W + 0.7;
  const lidCardH = SKIN_LID_ART_H + 0.7;
  const lidCard = roundedSlabGeometry(lidCardW, lidCardH, 0.3, 0.03, 0.006).rotateX(Math.PI / 2);
  lidCard.translate(0, -0.065 - 0.02 - 0.015, artCenterS); // y ∈ [-0.115, -0.085]
  push('lidArtCard', bakeLidTransform(lidCard, l), 'cardStock', false, true, 1);

  const lidArt = planarPrintGeometry(
    SKIN_LID_ART_W + 0.24,
    SKIN_LID_ART_H + 0.24,
    SKIN_LID_ART_W,
    SKIN_LID_ART_H,
    0.012,
  )
    .rotateX(Math.PI / 2)
    .translate(0, -0.115 - 0.018 - 0.006, artCenterS); // y ∈ [-0.145, -0.133]，正面朝 -Y
  push('lidArtLayer', bakeLidTransform(lidArt, l), 'lidArt', false, true, 2);

  // ── 5) 双瓶组合（底面距槽底 0.015cm 净隙，绝不共面） ──
  const bottleBaseY = l.wellFloorY + 0.015;

  // 左：按压乳液瓶
  {
    const [bx, bz] = l.pumpPos;
    const place = (geo: THREE.BufferGeometry): THREE.BufferGeometry => geo.translate(bx, bottleBaseY, bz);

    push('pumpGlass', place(buildPumpBottleGlass()), 'glass', true, true, 0);
    push('pumpLiquid', place(buildPumpLiquidGeometry()), 'liquid', false, false, 0);

    // 按压泵金属卡圈（内半径 1.035 > 瓶颈 1.0，留装配隙不共面）
    const ferrule = new Profile()
      .moveTo(1.035, 9.38)
      .lineTo(1.4, 9.38)
      .quadTo(1.44, 9.42, 1.44, 9.5, 4)
      .lineTo(1.44, 10.78)
      .quadTo(1.44, 10.86, 1.36, 10.86, 4)
      .lineTo(1.035, 10.86)
      .lineTo(1.035, 9.38)
      .points();
    push('pumpFerrule', place(latheGeometry(ferrule, 80)), 'metal');

    // 装饰亮环（与卡圈留 0.015cm 外凸差，非共面）
    const ring = new THREE.TorusGeometry(1.45, 0.035, 10, 80).rotateX(Math.PI / 2);
    push('pumpCollarRing', place(ring.translate(0, 10.32, 0)), 'trim');

    // 泵杆（下端嵌入卡圈顶面）与按压头
    push(
      'pumpStem',
      place(new THREE.CylinderGeometry(0.46, 0.46, 1.78, 40).translate(0, 11.62, 0)),
      'metal',
    );
    const actCenterY = 12.95;
    push(
      'pumpActuator',
      place(new RoundedBoxGeometry(1.88, 1.14, 2.15, 3, 0.34).translate(0, actCenterY, 0.22)),
      'capPlastic',
    );
    // 喷嘴嘴头（后端深埋入按压头实体）
    const spoutY = actCenterY - 0.06;
    push(
      'pumpNozzle',
      place(new RoundedBoxGeometry(0.66, 0.56, 1.95, 3, 0.16).translate(0, spoutY, 1.28)),
      'capPlastic',
    );
    // 喷孔细圈与内凹喷孔（离喷嘴前表面 0.012–0.024cm 不共面）
    const spoutFrontZ = 1.28 + 1.95 / 2;
    push(
      'nozzleBezel',
      place(new THREE.TorusGeometry(0.125, 0.03, 10, 28).translate(0, spoutY, spoutFrontZ + 0.014)),
      'metal',
      false,
    );
    push(
      'nozzleHole',
      place(new THREE.CircleGeometry(0.09, 20).translate(0, spoutY, spoutFrontZ + 0.018)),
      'dark',
      false,
    );

    // 按压瓶环绕标（圆柱面离瓶身 0.026cm 净隙，全周 360°）
    const pLabel = cylinderLabelGeometry(SKIN_PUMP_R + SKIN_PUMP_LABEL_OFFSET, SKIN_PUMP_LABEL_H, 360, 112);
    pLabel.translate(bx, bottleBaseY + 4.3, bz);
    push('pumpLabel', pLabel, 'pumpLabel', false, true, 2);
  }

  // 右：滴管精华瓶
  {
    const [bx, bz] = l.dropPos;
    const place = (geo: THREE.BufferGeometry): THREE.BufferGeometry => geo.translate(bx, bottleBaseY, bz);

    push('dropGlass', place(buildDropperBottleGlass()), 'glass', true, true, 0);
    push('dropLiquid', place(buildDropperLiquidGeometry()), 'liquid', false, false, 0);

    // 金属底环圈（内半径 0.89 > 瓶颈 0.86）+ 竖棱金属滴管盖
    const baseRing = collarRingGeometry(0.89, 1.13, 7.74, 8.08, 80);
    push('dropBaseRing', place(baseRing), 'metal');
    const ribCap = buildRibbedDropperCapGeometry();
    ribCap.translate(0, 8.98, 0); // y ∈ [8.0, 9.96]，底面嵌入金属底环圈上方区间，内腔半径 > 瓶颈
    push('dropRibCap', place(ribCap), 'metal');

    // 滴管盖顶内衬芯（防止胶头插入处露空，内嵌于盖顶）与胶头
    push('dropBulb', place(buildDropperBulbGeometry()), 'capPlastic');

    // 滴管瓶环绕标
    const dLabel = cylinderLabelGeometry(
      SKIN_DROP_R + SKIN_DROP_LABEL_OFFSET,
      SKIN_DROP_LABEL_H,
      360,
      96,
    );
    dLabel.translate(bx, bottleBaseY + 3.3, bz);
    push('dropperLabel', dLabel, 'dropperLabel', false, true, 2);
  }

  return normalizePartsMinY(parts);
}

const SKIN_METAL_FINISHES: Record<string, { color: string; roughness: number; metalness: number; anisotropy?: number }> = {
  gold: { color: '#e3c28d', roughness: 0.18, metalness: 1, anisotropy: 0.36 },
  silver: { color: '#dfe3e8', roughness: 0.17, metalness: 1, anisotropy: 0.4 },
  rose: { color: '#e2b098', roughness: 0.19, metalness: 1, anisotropy: 0.32 },
  gunmetal: { color: '#43464f', roughness: 0.32, metalness: 0.88 },
};

function SkincareSetComponent({ params, slots }: ModelRenderProps): JSX.Element {
  const width = pNum(params, 'width', 23.6, 22, 26);
  const height = pNum(params, 'height', 20.4, 19.2, 22.6);
  const lidAngle = pNum(params, 'lidAngle', 104, 96, 116);
  const boxColor = pStr(params, 'boxColor', '#2c4036');
  const trayColor = pStr(params, 'trayColor', '#2c4036');
  const glassFinish = pStr(params, 'glassFinish', 'amber');
  const metalFinish = pStr(params, 'metalFinish', 'gold');
  const capColor = pStr(params, 'capColor', '#202126');
  const liquidColor = pStr(params, 'liquidColor', '#d9a75e');

  const parts = useModelParts(() => buildSkincareSetParts(params), [width, height, lidAngle]);

  const lidTex = slotTextureOf(slots, 'lidArt');
  const frontTex = slotTextureOf(slots, 'boxFront');
  const pumpTex = slotTextureOf(slots, 'pumpLabel');
  const dropTex = slotTextureOf(slots, 'dropperLabel');
  const lidOp = slotOpacityOf(slots, 'lidArt');
  const frontOp = slotOpacityOf(slots, 'boxFront');
  const pumpOp = slotOpacityOf(slots, 'pumpLabel');
  const dropOp = slotOpacityOf(slots, 'dropperLabel');

  const materials = useDisposableRecord<Record<string, THREE.Material>>(
    () => {
      const boxPaper = paperMaterial({
        color: boxColor,
        roughness: 0.84,
        bumpScale: 0.012,
      });
      // 压低白纸 sheen 与 IBL 泛白，并在盒底 1.8cm 内做柔和接地 AO 衰减，强化贴地落影观感
      boxPaper.sheen = 0.05;
      boxPaper.sheenColor = new THREE.Color(mixHex(boxColor, '#ffffff', 0.3));
      boxPaper.envMapIntensity = 0.5;
      boxPaper.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vBoxLocalY;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoxLocalY = position.y;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vBoxLocalY;')
          .replace(
            '#include <color_fragment>',
            '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.24, 1.85, vBoxLocalY));',
          );
      };
      boxPaper.customProgramCacheKey = () => 'skincare-box-paper-base-ao-v1';

      // 深色内收衬脚：近哑光深色系，作为盒体与地面之间的天然暗部接触带
      const baseFoot = new THREE.MeshStandardMaterial({
        color: new THREE.Color(mixHex(boxColor, '#0f1713', 0.62)),
        roughness: 0.88,
        metalness: 0,
        envMapIntensity: 0.45,
      });

      const liner = paperMaterial({
        color: mixHex(boxColor, '#f2e8d5', 0.16),
        roughness: 0.86,
        bumpScale: 0.01,
      });
      liner.sheen = 0.06;
      liner.envMapIntensity = 0.55;

      const cardStock = paperMaterial({
        color: mixHex(boxColor, '#ffffff', 0.22),
        roughness: 0.8,
        bumpScale: 0.008,
      });
      cardStock.envMapIntensity = 0.55;

      const tray = plasticMaterial({
        color: trayColor,
        roughness: 0.78,
        clearcoat: 0.04,
        sheen: 0.32,
      });

      const satinMap = getSatinNormalTexture();
      const ribbon = new THREE.MeshPhysicalMaterial({
        color: mixHex(metalFinish === 'gold' || metalFinish === 'rose' ? '#cbb286' : trayColor, trayColor, 0.35),
        roughness: 0.42,
        metalness: 0.05,
        sheen: 0.85,
        sheenRoughness: 0.35,
        sheenColor: new THREE.Color('#ffffff'),
        normalMap: satinMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        side: THREE.DoubleSide,
      });

      const mf = SKIN_METAL_FINISHES[metalFinish] ?? SKIN_METAL_FINISHES.gold;
      const metal = metalMaterial({
        color: mf.color,
        roughness: mf.roughness,
        metalness: mf.metalness,
        anisotropy: mf.anisotropy,
        clearcoat: 0.2,
      });

      const trim = metalMaterial({
        color: '#eef1f5',
        roughness: 0.18,
        metalness: 0.96,
      });

      const capPlastic = plasticMaterial({
        color: capColor,
        roughness: 0.58,
        clearcoat: 0.08,
        sheen: 0.12,
      });

      const dark = plasticMaterial({ color: '#101014', roughness: 0.7, clearcoat: 0.05 });

      let glass: THREE.MeshPhysicalMaterial;
      if (glassFinish === 'frosted') {
        glass = glassMaterial({
          color: '#f2f4f0',
          attenuationColor: '#e6ece4',
          attenuationDistance: 6,
          thickness: 1.2,
          frosted: true,
          transmission: 0.9,
          roughness: 0.34,
        });
      } else if (glassFinish === 'sage') {
        glass = glassMaterial({
          color: '#e4efe6',
          attenuationColor: '#6f9a7c',
          attenuationDistance: 3.8,
          thickness: 1.3,
          transmission: 0.95,
          roughness: 0.06,
          ior: 1.51,
        });
      } else {
        glass = glassMaterial({
          color: '#fff3e2',
          attenuationColor: '#b35c1c',
          attenuationDistance: 2.6,
          thickness: 1.4,
          transmission: 0.95,
          roughness: 0.045,
          ior: 1.51,
        });
      }

      const liquid = liquidMaterial({ color: liquidColor, attenuationDistance: 2.4 });
      liquid.ior = 1.36;

      const labelFallback = '#f5f1e8';
      const lidArt = slotSurfaceMaterial({
        texture: lidTex,
        roughness: 0.62,
        fallbackRoughness: 0.76,
        opacity: lidOp,
        fallbackColor: lidTex ? labelFallback : mixHex(boxColor, '#efe3cc', 0.14),
        polygonOffset: true,
      });
      if (!lidTex) lidArt.envMapIntensity = 0.6;
      const boxFront = slotSurfaceMaterial({
        texture: frontTex,
        roughness: 0.55,
        fallbackRoughness: 0.65,
        opacity: frontOp,
        fallbackColor: labelFallback,
        polygonOffset: true,
      });
      const pumpLabel = slotSurfaceMaterial({
        texture: pumpTex,
        roughness: 0.45,
        fallbackRoughness: 0.55,
        clearcoat: 0.12,
        opacity: pumpOp,
        fallbackColor: '#f3eee2',
        polygonOffset: true,
      });
      const dropperLabel = slotSurfaceMaterial({
        texture: dropTex,
        roughness: 0.45,
        fallbackRoughness: 0.55,
        clearcoat: 0.12,
        opacity: dropOp,
        fallbackColor: '#f3eee2',
        polygonOffset: true,
      });

      return {
        boxPaper,
        baseFoot,
        liner,
        cardStock,
        tray,
        ribbon,
        metal,
        trim,
        capPlastic,
        dark,
        glass,
        liquid,
        lidArt,
        boxFront,
        pumpLabel,
        dropperLabel,
      };
    },
    [
      boxColor,
      trayColor,
      glassFinish,
      metalFinish,
      capColor,
      liquidColor,
      lidTex,
      frontTex,
      pumpTex,
      dropTex,
      lidOp,
      frontOp,
      pumpOp,
      dropOp,
    ],
  );

  return createElement(
    'group',
    null,
    parts.map((part) =>
      createElement('mesh', {
        key: part.key,
        geometry: part.geometry,
        material: materials[part.materialKey] ?? materials.boxPaper,
        castShadow: part.castShadow ?? false,
        receiveShadow: part.receiveShadow ?? false,
        renderOrder: part.renderOrder ?? 0,
      }),
    ),
  );
}

export const SKINCARE_SET_MODEL: ModelDefinition = {
  id: SKINCARE_SET_ID,
  name: 'Skincare Gift Box Duo',
  nameZh: '护肤礼盒双瓶套装',
  category: 'packaging',
  tags: ['护肤礼盒', '护肤品套装', '礼盒包装', '双瓶', '按压瓶', '滴管瓶', '美妆包装', '内托', '品牌礼盒'],
  blurb: '掀开式外盒与凹槽内托托出按压、滴管双瓶，四处独立贴图讲完整套品牌故事。',
  defaultTransform: {
    position: [0, 0.05, 0],
    rotation: [0, -8, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 57,
  slots: [
    { id: 'lidArt', label: '盒盖内面主视觉', accept: 'image', aspect: SKINCARE_LID_ASPECT, roughness: 0.62 },
    { id: 'boxFront', label: '外盒正面标贴', accept: 'image', aspect: SKINCARE_FRONT_ASPECT, roughness: 0.55 },
    {
      id: 'pumpLabel',
      label: '按压瓶环绕标',
      accept: 'image',
      aspect: SKINCARE_PUMP_LABEL_ASPECT,
      roughness: 0.45,
    },
    {
      id: 'dropperLabel',
      label: '滴管瓶环绕标',
      accept: 'image',
      aspect: SKINCARE_DROPPER_LABEL_ASPECT,
      roughness: 0.45,
    },
  ],
  params: [
    { key: 'width', label: '外盒宽度', type: 'slider', default: 23.6, min: 22, max: 26, step: 0.2, unit: 'cm', group: '尺寸' },
    { key: 'height', label: '展开总高', type: 'slider', default: 20.4, min: 19.2, max: 22.6, step: 0.2, unit: 'cm', group: '尺寸' },
    { key: 'lidAngle', label: '盒盖开合角', type: 'slider', default: 104, min: 96, max: 116, step: 1, unit: '°', group: '尺寸' },
    { key: 'boxColor', label: '外盒特种纸色', type: 'color', default: '#2c4036', group: '盒体' },
    { key: 'trayColor', label: '内托颜色', type: 'color', default: '#2c4036', group: '盒体' },
    {
      key: 'glassFinish',
      label: '瓶身玻璃工艺',
      type: 'select',
      default: 'amber',
      group: '瓶器',
      options: [
        { value: 'amber', label: '琥珀色玻璃' },
        { value: 'frosted', label: '柔雾磨砂玻璃' },
        { value: 'sage', label: '鼠尾草绿玻璃' },
      ],
    },
    {
      key: 'metalFinish',
      label: '金属配件工艺',
      type: 'select',
      default: 'gold',
      group: '瓶器',
      options: [
        { value: 'gold', label: '香槟金' },
        { value: 'silver', label: '亮银' },
        { value: 'rose', label: '玫瑰金' },
        { value: 'gunmetal', label: '枪黑金属' },
      ],
    },
    { key: 'capColor', label: '泵头与胶头色', type: 'color', default: '#202126', group: '瓶器' },
    { key: 'liquidColor', label: '精华液色', type: 'color', default: '#d9a75e', group: '瓶器' },
  ],
  Component: SkincareSetComponent,
};

export const EXTRA_MODELS: ModelDefinition[] = [
  CERAMIC_MUG_MODEL,
  STREET_LIGHTBOX_MODEL,
  SKINCARE_SET_MODEL,
];

export function buildExtraMockupParts(
  modelId: string,
  params: Record<string, unknown> = {},
): ModelPartSpec[] {
  switch (modelId) {
    case CERAMIC_MUG_ID:
      return buildCeramicMugParts(params);
    case STREET_LIGHTBOX_ID:
      return buildStreetLightboxParts(params);
    case SKINCARE_SET_ID:
      return buildSkincareSetParts(params);
    default:
      return [];
  }
}

/** 纯函数真实顶点级局部包围盒（局部 min.y = 0），临时几何体全部立即 dispose */
export function computeExtraMockupBounds(
  modelId: string,
  params: Record<string, unknown> = {},
): LocalBounds | null {
  const parts = buildExtraMockupParts(modelId, params);
  if (parts.length === 0) return null;
  return computeBoundsFromParts(parts);
}
