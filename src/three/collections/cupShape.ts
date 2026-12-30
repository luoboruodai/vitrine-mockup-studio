/**
 * pack-paper-cup — 16oz（500ml）外带咖啡纸杯纯几何与剖面方程
 *
 * 双层中空纸杯壁厚 0.18cm：外底内凹承托环 + 外锥壁 + 卷口圆唇 + 内锥壁 + 内杯底一体旋转成型。
 * 杯盖内裙半径按杯口卷唇实测最大外径动态外放 0.07cm，保证套合间隙真实存在、绝不与杯口共面或穿插。
 */

import * as THREE from 'three';
import { LatheProfile, latheFromPoints } from './geometry';

export const CUP_SLOPE = 0.104; // 外壁半径随 y 线性斜率（微锥形）
export const CUP_WALL_Y0 = 0.45;
export const CUP_WALL_R0 = 3.0;
export const CUP_RIM_TOP_Y = 13.38;
export const CUP_WALL_T = 0.18; // 杯壁径向厚度
export const LID_SKIRT_Y0 = 12.42;

export function cupWallRadius(y: number): number {
  return CUP_WALL_R0 + CUP_SLOPE * (y - CUP_WALL_Y0);
}

export function cupInnerRadius(y: number): number {
  return cupWallRadius(y) - CUP_WALL_T;
}

/** 杯身一体剖面（CCW：内凹外底 → 立足环 → 外壁 → 卷口 → 内壁 → 内底） */
export function cupBodyProfile(): THREE.Vector2[] {
  const topR = cupWallRadius(12.85);
  const innerTopR = cupInnerRadius(12.85);
  const innerBotR = cupInnerRadius(0.72);
  return new LatheProfile()
    .moveTo(0, 0.28)
    .lineTo(2.62, 0.28)
    .quadTo(2.84, 0.28, 2.88, 0, 8)
    .lineTo(3.04, 0)
    .quadTo(3.07, 0.26, cupWallRadius(CUP_WALL_Y0), CUP_WALL_Y0, 8)
    .lineTo(topR, 12.85)
    .cubicTo(topR + 0.08, 13.02, 4.465, 13.06, 4.46, 13.2, 10)
    .quadTo(4.455, 13.37, 4.26, CUP_RIM_TOP_Y, 8)
    .quadTo(innerTopR - 0.01, 13.37, innerTopR - 0.005, 13.18, 8)
    .lineTo(innerTopR, 12.85)
    .lineTo(innerBotR, 0.72)
    .quadTo(innerBotR - 0.04, 0.52, 2.6, 0.52, 8)
    .lineTo(0, 0.52)
    .points();
}

export function cupBodyGeometry(segments = 112): THREE.LatheGeometry {
  return latheFromPoints(cupBodyProfile(), segments);
}

/** 杯口卷唇在 y >= 12.6 区间的精确最大外半径（供杯盖内裙放隙） */
export function cupRimMaxRadius(profile = cupBodyProfile()): number {
  let maxR = 0;
  for (const p of profile) {
    if (p.y >= 12.6) maxR = Math.max(maxR, p.x);
  }
  return maxR;
}

export const LID_CLEARANCE = 0.07; // 杯盖内裙与杯口卷唇的径向净隙

export function lidInnerSkirtRadius(rimMaxR = cupRimMaxRadius()): number {
  return rimMaxR + LID_CLEARANCE;
}

export const STRAW_LID_TOP_Y = 13.96;
export const SIP_LID_TOP_Y = 14.48;
export const SIP_LID_DECK_Y = 14.1;

/**
 * 防漏外带杯盖一体厚壁剖面（含真实裙边厚度与顶盖厚度，CCW 闭环）：
 * - 'straw'：带 0.96cm 吸管孔的平顶盖（deck y ≈ 13.96，内顶面 13.69）；
 * - 'sip'：外圈高起护栏 + 内凹饮用平台（deck y = 14.1，前沿留直饮导流坡）。
 */
export function cupLidProfile(kind: 'straw' | 'sip', rimMaxR = cupRimMaxRadius()): THREE.Vector2[] {
  const rIn = lidInnerSkirtRadius(rimMaxR); // 内裙半径
  const rOut = rIn + 0.16; // 外裙半径（裙厚 0.16cm）

  if (kind === 'straw') {
    const yTop = STRAW_LID_TOP_Y;
    const yUnder = yTop - 0.27;
    const yShoulder = yTop - 0.34;
    const rHole = 0.48;
    return new LatheProfile()
      .moveTo(rIn, LID_SKIRT_Y0)
      .lineTo(rOut, LID_SKIRT_Y0)
      .lineTo(rOut, yShoulder)
      .quadTo(rOut, yTop, rOut - 0.18, yTop, 6)
      .lineTo(rIn + 0.22, yTop)
      .quadTo(rIn + 0.08, yTop, rIn + 0.06, yTop - 0.09, 4)
      .lineTo(3.92, yTop - 0.09)
      .lineTo(3.86, yTop)
      .lineTo(0.56, yTop)
      .quadTo(rHole, yTop, rHole, yTop - 0.08, 4)
      .lineTo(rHole, yUnder)
      .lineTo(rIn + 0.18, yUnder)
      .lineTo(rIn, yUnder + 0.05)
      .lineTo(rIn, LID_SKIRT_Y0)
      .points();
  }

  // sip 直饮盖：外圈高护栏 + 微沉饮用平台
  const yTop = SIP_LID_TOP_Y;
  const yDeck = SIP_LID_DECK_Y;
  const rGuardIn = 3.56;
  return new LatheProfile()
    .moveTo(rIn, LID_SKIRT_Y0)
    .lineTo(rOut, LID_SKIRT_Y0)
    .lineTo(rOut, yTop - 0.34)
    .quadTo(rOut, yTop, rOut - 0.18, yTop, 6)
    .lineTo(rGuardIn + 0.08, yTop)
    .quadTo(rGuardIn, yTop, rGuardIn - 0.02, yTop - 0.12, 5)
    .lineTo(rGuardIn - 0.16, yDeck)
    .quadTo(rGuardIn - 0.2, yDeck, rGuardIn - 0.32, yDeck, 3)
    .lineTo(0, yDeck)
    .lineTo(0, yDeck - 0.27)
    .lineTo(rGuardIn - 0.34, yDeck - 0.27)
    .lineTo(rIn + 0.24, yTop - 0.61)
    .lineTo(rIn + 0.18, LID_SKIRT_Y0 + 0.2)
    .lineTo(rIn, LID_SKIRT_Y0)
    .points();
}

export function cupLidGeometry(kind: 'straw' | 'sip', rimMaxR = cupRimMaxRadius()): THREE.LatheGeometry {
  return latheFromPoints(cupLidProfile(kind, rimMaxR), 112);
}

/** 杯内咖啡液面高度与半径（无盖时可见） */
export const COFFEE_LIQUID_Y = 11.55;
export function coffeeLiquidGeometry(): THREE.BufferGeometry {
  const r = cupInnerRadius(COFFEE_LIQUID_Y) - 0.025;
  const geo = new THREE.CircleGeometry(r, 96);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, COFFEE_LIQUID_Y, 0);
  return geo;
}

// ───────────────────────── 隔热杯套（带真实纸板厚度） ─────────────────────────

export const SLEEVE_Y0 = 2.6;
export const SLEEVE_Y1 = 8.8;
export const SLEEVE_INNER_GAP = 0.045; // 杯套内壁与杯身（含印刷层）之间的净空
export const SLEEVE_T = 0.16; // 杯套纸板径向厚度

export function sleeveInnerRadius(y: number): number {
  return cupWallRadius(y) + SLEEVE_INNER_GAP;
}

export function sleeveOuterRadius(y: number): number {
  return cupWallRadius(y) + SLEEVE_INNER_GAP + SLEEVE_T;
}

export function sleeveProfile(): THREE.Vector2[] {
  const c = 0.045; // 上下边缘小圆角
  return new LatheProfile()
    .moveTo(sleeveInnerRadius(SLEEVE_Y0) + c, SLEEVE_Y0)
    .lineTo(sleeveOuterRadius(SLEEVE_Y0) - c, SLEEVE_Y0)
    .quadTo(sleeveOuterRadius(SLEEVE_Y0), SLEEVE_Y0, sleeveOuterRadius(SLEEVE_Y0 + c), SLEEVE_Y0 + c, 4)
    .lineTo(sleeveOuterRadius(SLEEVE_Y1 - c), SLEEVE_Y1 - c)
    .quadTo(sleeveOuterRadius(SLEEVE_Y1), SLEEVE_Y1, sleeveOuterRadius(SLEEVE_Y1) - c, SLEEVE_Y1, 4)
    .lineTo(sleeveInnerRadius(SLEEVE_Y1) + c, SLEEVE_Y1)
    .quadTo(sleeveInnerRadius(SLEEVE_Y1), SLEEVE_Y1, sleeveInnerRadius(SLEEVE_Y1 - c), SLEEVE_Y1 - c, 4)
    .lineTo(sleeveInnerRadius(SLEEVE_Y0 + c), SLEEVE_Y0 + c)
    .quadTo(sleeveInnerRadius(SLEEVE_Y0), SLEEVE_Y0, sleeveInnerRadius(SLEEVE_Y0) + c, SLEEVE_Y0, 4)
    .points();
}

export function sleeveGeometry(segments = 112): THREE.LatheGeometry {
  return latheFromPoints(sleeveProfile(), segments);
}
