/**
 * wear-hang-tag — 服装吊牌组（对齐 Cap.tsx 完成度标准）
 *
 * 主牌（1:1.8）+ 副牌（1:1）厚棉卡纸，Lathe 冲压翻边金属鸡眼（平垫圈+卷边+护筒内壁），
 * 棉蜡绳真实穿过两枚鸡眼穿孔筒身、两端收于卡背棉线结，顶端为棉绳挂环与线结；
 * 副牌悬于主牌前下方且不穿插主牌，整组可绕顶端挂点摆动。
 */

import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import type { DebossedPaperSpec } from '@/three/materials';
import { cardstockMaterial, cordMaterial, presetMaterial, printDecalMaterial, tuneFabric } from './materials';
import { scaleUVs } from './textures';
import {
  clamp,
  DEG,
  normalizePlanarUVs,
  numParam,
  roundedRectShape,
  shadeHex,
  slotTexture,
  strParam,
  useDisposable,
} from './utils';

const MAIN_W = 5.5;
const MAIN_H = 9.9;
const MAIN_T = 0.11;
const MAIN_HOLE_Y = 3.85;
const MAIN_HOLE_R = 0.34;

const SUB_W = 4.2;
const SUB_H = 4.2;
const SUB_T = 0.09;
const SUB_HOLE_Y = 1.35;
const SUB_HOLE_R = 0.28;

const MAIN_DEBOSS_INSET = 0.32;
const SUB_DEBOSS_INSET = 0.18;

const MAIN_CARD_DEBOSS: DebossedPaperSpec = {
  faceW: MAIN_W,
  faceH: MAIN_H,
  borderHalfW: MAIN_W / 2 - MAIN_DEBOSS_INSET,
  borderHalfH: MAIN_H / 2 - MAIN_DEBOSS_INSET,
  cornerRadius: 0.22,
  grooveHalfWidth: 0.06,
  pixelWidth: 512,
};
const MAIN_FACE_DEBOSS: DebossedPaperSpec = {
  ...MAIN_CARD_DEBOSS,
  faceW: MAIN_W - 0.24,
  faceH: MAIN_H - 0.24,
};
const SUB_CARD_DEBOSS: DebossedPaperSpec = {
  faceW: SUB_W,
  faceH: SUB_H,
  borderHalfW: SUB_W / 2 - SUB_DEBOSS_INSET,
  borderHalfH: SUB_H / 2 - SUB_DEBOSS_INSET,
  cornerRadius: 0.16,
  grooveHalfWidth: 0.052,
  pixelWidth: 512,
};
const SUB_FACE_DEBOSS: DebossedPaperSpec = {
  ...SUB_CARD_DEBOSS,
  faceW: SUB_W - 0.24,
  faceH: SUB_H - 0.24,
};

function holePath(cx: number, cy: number, r: number): THREE.Path {
  const p = new THREE.Path();
  p.absarc(cx, cy, r, 0, Math.PI * 2, true);
  return p;
}

/** 带打孔厚卡纸（挤出 + 三段细倒角，正反面总厚度 t + 2*0.016 居中于 z=0） */
function buildCard(w: number, h: number, r: number, t: number, holeY: number, holeR: number): THREE.BufferGeometry {
  const shape = roundedRectShape(w, h, r);
  shape.holes.push(holePath(0, holeY, holeR));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: t,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 3,
    curveSegments: 20,
  });
  geo.translate(0, 0, -t / 2);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  }
  uv.needsUpdate = true;
  return geo;
}

/** 印刷面：孔径与护筒外壁精确衔接（鸡眼垫圈盖住孔缘，不留白边缝隙），UV 与压凹物理坐标严格对应 */
function buildPrintFace(w: number, h: number, r: number, holeY: number, holeR: number): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(roundedRectShape(w - 0.24, h - 0.24, Math.max(0.05, r - 0.12)), 20);
  // 重新构造带孔 ShapeGeometry 以保持孔缘拓扑
  geo.dispose();
  const shape = roundedRectShape(w - 0.24, h - 0.24, Math.max(0.05, r - 0.12));
  shape.holes.push(holePath(0, holeY, holeR + 0.018));
  const g = new THREE.ShapeGeometry(shape, 24);
  normalizePlanarUVs(g, -(w - 0.24) / 2, (w - 0.24) / 2, -(h - 0.24) / 2, (h - 0.24) / 2);
  return g;
}

/** 冲压黄铜鸡眼：扁圆垫圈 + 卷边唇口 + 贯穿护筒（Lathe 回转截面，非圆环面包圈） */
function buildEyelet(holeY: number, holeR: number, t: number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const zFace = t / 2 + 0.014;
  // Lathe 截面在 (半径, 轴向高度 yLathe) 平面，旋转后绕 Y 轴；再 rotateX(π/2) 使轴向沿 +Z
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(holeR + 0.006, -zFace - 0.005),
    new THREE.Vector2(holeR + 0.006, zFace - 0.008),
    new THREE.Vector2(holeR + 0.012, zFace + 0.012),
    new THREE.Vector2(holeR + 0.035, zFace + 0.024),
    new THREE.Vector2(holeR + 0.07, zFace + 0.022),
    new THREE.Vector2(holeR + 0.2, zFace + 0.019),
    new THREE.Vector2(holeR + 0.225, zFace + 0.012),
    new THREE.Vector2(holeR + 0.228, zFace + 0.003),
    new THREE.Vector2(holeR + 0.215, zFace - 0.004),
  ];
  // 护筒外径略大于卡纸孔径 holeR，嵌入纸孔壁避免金属与纸缝漏光
  profile[0]!.x = holeR + 0.004;
  profile[1]!.x = holeR + 0.004;

  const makeOne = (front: boolean) => {
    const pts = profile.map((p) => new THREE.Vector2(p.x, front ? p.y : -p.y));
    if (!front) pts.reverse();
    const lathe = new THREE.LatheGeometry(pts, 40);
    // lathe 轴为 +Y，绕 X 转 +90°：+Y -> +Z（front），背面件对称镜像后亦沿 Z 对称
    lathe.rotateX(Math.PI / 2);
    // 检查并修正背面法线朝外：Lathe 轮廓自下而上时外表面朝外；镜像轮廓后反转索引保证朝外
    if (!front) flipWindingInPlace(lathe);
    lathe.translate(0, holeY, 0);
    // 用明确坐标核对正反垫圈 z 位置：直接以轴向 z 重建更稳妥（见下方自定义回转体）
    lathe.dispose();
    return buildEyeletZ(front, holeY, holeR, t);
  };
  parts.push(makeOne(true));
  parts.push(makeOne(false));
  return parts;
}

/** 直接绕 Z 轴回转生成鸡眼（z 为轴向，半径为到孔轴距离），保证法兰贴合卡面、内壁光滑 */
function buildEyeletZ(front: boolean, holeY: number, holeR: number, t: number): THREE.BufferGeometry {
  const s = front ? 1 : -1;
  const z0 = s * (t / 2 + 0.014); // 卡纸外表面
  const pts: Array<[number, number]> = [
    [holeR + 0.005, s * (-t / 2 - 0.012)], // 护筒内壁贯穿整孔（内半径略小于纸孔，覆盖切纸边）
    [holeR + 0.005, z0 + s * 0.004],
    [holeR + 0.018, z0 + s * 0.018],
    [holeR + 0.042, z0 + s * 0.026],
    [holeR + 0.075, z0 + s * 0.022],
    [holeR + 0.2, z0 + s * 0.019],
    [holeR + 0.222, z0 + s * 0.011],
    [holeR + 0.224, z0 + s * 0.002],
    [holeR + 0.21, z0 - s * 0.004],
  ];
  const radialSeg = 44;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j < pts.length; j++) {
    const [r, z] = pts[j]!;
    for (let i = 0; i <= radialSeg; i++) {
      const a = (i / radialSeg) * Math.PI * 2;
      positions.push(Math.cos(a) * r, holeY + Math.sin(a) * r, z);
    }
  }
  const cols = radialSeg + 1;
  for (let j = 0; j < pts.length - 1; j++) {
    for (let i = 0; i < radialSeg; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // 统一修正外法线朝外（比较面法线与径向/轴向期望方向）
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i), dy = pos.getY(i) - holeY, dz = pos.getZ(i);
    const r = Math.hypot(dx, dy) || 1;
    const radOut = (dx * nrm.getX(i) + dy * nrm.getY(i)) / r;
    const zOut = (dz * nrm.getZ(i)) * s;
    if (radOut + zOut < 0) {
      nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
    }
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!, b = indices[i + 1]!, c = indices[i + 2]!;
    const ax = pos.getX(a), ay = pos.getY(a) - holeY, az = pos.getZ(a);
    const ux = pos.getX(b) - ax, uy = pos.getY(b) - holeY - ay, uz = pos.getZ(b) - az;
    const vx = pos.getX(c) - ax, vy = pos.getY(c) - holeY - ay, vz = pos.getZ(c) - az;
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const rx = ax / (Math.hypot(ax, ay) || 1), ry = ay / (Math.hypot(ax, ay) || 1);
    if (fx * rx + fy * ry + fz * s * 0.5 < 0 && Math.abs(fz) > 1e-6 && Math.abs(fz) >= Math.hypot(fx, fy) * 0.4) {
      indices[i + 1] = c; indices[i + 2] = b;
    }
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  for (let i = 0; i < nrm.count; i++) {
    const x = nrm.getX(i), y = nrm.getY(i), z = nrm.getZ(i), l = Math.hypot(x, y, z);
    if (Number.isFinite(l) && l > 1e-4) nrm.setXYZ(i, x / l, y / l, z / l); else nrm.setXYZ(i, 0, 0, front ? 1 : -1);
  }
  scaleUVs(geo, 1, 1);
  return geo;
}

function flipWindingInPlace(geo: THREE.BufferGeometry): void {
  const idx = geo.getIndex();
  if (!idx) return;
  for (let i = 0; i < idx.count; i += 3) {
    const t = idx.getX(i + 1);
    idx.setX(i + 1, idx.getX(i + 2));
    idx.setX(i + 2, t);
  }
  idx.needsUpdate = true;
}

/** 棉绳线结（绳材质小球簇 + 缠绕圈，替代塑料胶囊） */
function buildCordKnot(center: THREE.Vector3, quat: THREE.Quaternion, scale = 1): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const core = new THREE.SphereGeometry(0.19 * scale, 14, 10);
  core.scale(1.25, 1.0, 1.05);
  parts.push(core);
  for (let i = 0; i < 3; i++) {
    const wrap = new THREE.TorusGeometry(0.16 * scale, 0.095 * scale, 8, 18);
    wrap.rotateY(DEG(58 + i * 26));
    wrap.rotateX(DEG(30 - i * 22));
    wrap.translate((i - 1) * 0.055 * scale, 0, 0);
    parts.push(wrap);
  }
  const merged = mergeSimple(parts);
  for (const p of parts) p.dispose();
  merged.applyQuaternion(quat);
  merged.translate(center.x, center.y, center.z);
  scaleUVs(merged, 3, 1);
  return merged;
}

function mergeSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const g of geos) {
    const nonIdx = g.index ? g : g;
    const p = nonIdx.getAttribute('position') as THREE.BufferAttribute;
    const n = nonIdx.getAttribute('normal') as THREE.BufferAttribute;
    const u = nonIdx.getAttribute('uv') as THREE.BufferAttribute;
    const base = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nrm.push(n ? n.getX(i) : 0, n ? n.getY(i) : 0, n ? n.getZ(i) : 1);
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
    if (nonIdx.index) {
      for (let i = 0; i < nonIdx.index.count; i++) idx.push(base + nonIdx.index.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) idx.push(base + i);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  out.computeVertexNormals();
  const nn = out.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < nn.count; i++) { const l = Math.hypot(nn.getX(i), nn.getY(i), nn.getZ(i)); if (!Number.isFinite(l) || l < 1e-4) nn.setXYZ(i, 0, 0, 1); else nn.setXYZ(i, nn.getX(i)/l, nn.getY(i)/l, nn.getZ(i)/l); }
  return out;
}

function HangTagComponent({ params, slots }: ModelRenderProps) {
  const tagColor = strParam(params, 'tagColor', '#efe8db');
  const cordColor = strParam(params, 'cordColor', '#2a2724');
  const cordLength = clamp(numParam(params, 'cordLength', 9), 4, 18);
  const sway = clamp(numParam(params, 'sway', 0), -35, 35);
  const paperRelief = clamp(numParam(params, 'paperRelief', 0.55), 0, 1.5);
  const paperSheen = clamp(numParam(params, 'paperSheen', 0.2), 0, 0.6);

  const mainTex = slotTexture(slots, 'mainTag');
  const subTex = slotTexture(slots, 'subTag');

  const geo = useDisposable(() => {
    const mainCard = buildCard(MAIN_W, MAIN_H, 0.36, MAIN_T, MAIN_HOLE_Y, MAIN_HOLE_R);
    const mainFace = buildPrintFace(MAIN_W, MAIN_H, 0.36, MAIN_HOLE_Y, MAIN_HOLE_R);
    mainFace.translate(0, 0, MAIN_T / 2 + 0.016);
    const mainEyelets = buildEyelet(MAIN_HOLE_Y, MAIN_HOLE_R, MAIN_T);

    const subCard = buildCard(SUB_W, SUB_H, 0.3, SUB_T, SUB_HOLE_Y, SUB_HOLE_R);
    const subFace = buildPrintFace(SUB_W, SUB_H, 0.3, SUB_HOLE_Y, SUB_HOLE_R);
    subFace.translate(0, 0, SUB_T / 2 + 0.014);
    const subEyelets = buildEyelet(SUB_HOLE_Y, SUB_HOLE_R, SUB_T);

    // 副牌悬于主牌右下前方（z 前移避免旋转后角部刺入主牌）
    const subOffset = new THREE.Vector3(3.3, -1.5, 1.12);
    const subRotZ = DEG(-11);
    const subRotY = DEG(-13);
    const subQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, subRotY, subRotZ));
    const subLocalToWorld = (x: number, y: number, z: number) =>
      new THREE.Vector3(x, y, z).applyQuaternion(subQuat).add(subOffset);

    // 主牌孔道（沿局部 Z 直线穿过护筒，两端点延伸进背面线结与上方弧线）
    const mBoreZ0 = -(MAIN_T / 2 + 0.014) - 0.26;
    const mBoreZ1 = MAIN_T / 2 + 0.014 + 0.24;
    const apexY = MAIN_HOLE_Y + cordLength;
    const apex = new THREE.Vector3(0.12, apexY, 0.36);

    const subFrontZ = SUB_T / 2 + 0.014 + 0.22;
    const subBackZ = -(SUB_T / 2 + 0.014) - 0.26;

    // 棉蜡绳完整路径：主牌背结 → 直线穿主牌孔筒 → 正面出绳上行 → 顶端挂环结 → 下行 → 直线穿副牌孔筒 → 副牌背结
    const pts: THREE.Vector3[] = [
      new THREE.Vector3(0, MAIN_HOLE_Y - 0.04, mBoreZ0 - 0.12),
      new THREE.Vector3(0, MAIN_HOLE_Y, mBoreZ0 + 0.08),
      new THREE.Vector3(0, MAIN_HOLE_Y, -0.05),
      new THREE.Vector3(0, MAIN_HOLE_Y, mBoreZ1 - 0.06),
      new THREE.Vector3(-0.08, MAIN_HOLE_Y + 0.36, mBoreZ1 + 0.24),
      new THREE.Vector3(-0.72, MAIN_HOLE_Y + cordLength * 0.26, 0.78),
      new THREE.Vector3(-1.05, MAIN_HOLE_Y + cordLength * 0.56, 0.58),
      new THREE.Vector3(-0.58, MAIN_HOLE_Y + cordLength * 0.84, 0.42),
      new THREE.Vector3(-0.08, apexY - 0.08, apex.z - 0.06),
      // 绕过顶端线结形成小环并下行右侧
      new THREE.Vector3(0.55, apexY + 0.34, apex.z + 0.1),
      new THREE.Vector3(1.05, apexY + 0.12, apex.z + 0.06),
      new THREE.Vector3(1.32, MAIN_HOLE_Y + cordLength * 0.72, 0.58),
      new THREE.Vector3(subOffset.x * 0.55 + 0.9, subOffset.y + MAIN_HOLE_Y + cordLength * 0.42, 0.85),
    ];
    // 副牌孔道上方引导点与直线穿筒点（在副牌局部坐标中严格共线，避免绳在金属护筒内弯曲穿帮）
    const sEntryGuide = subLocalToWorld(0, SUB_HOLE_Y + 0.75, subFrontZ + 0.45);
    const sBore1 = subLocalToWorld(0, SUB_HOLE_Y, subFrontZ);
    const sBore2 = subLocalToWorld(0, SUB_HOLE_Y, subBackZ);
    const sExit = subLocalToWorld(0, SUB_HOLE_Y, subBackZ - 0.14);
    pts.push(sEntryGuide, sBore1, subLocalToWorld(0, SUB_HOLE_Y, 0), sBore2, sExit);

    const cordCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.35);
    const cord = new THREE.TubeGeometry(cordCurve, 180, 0.095, 10, false);
    scaleUVs(cord, 18, 1);

    // 顶端挂环（闭合小挂环，供挂钩悬挂）与线结
    const loopPts: THREE.Vector3[] = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      loopPts.push(new THREE.Vector3(apex.x + Math.sin(a) * 0.52, apex.y + 0.62 + Math.cos(a) * 0.72, apex.z + Math.sin(a * 2) * 0.05));
    }
    const loopCurve = new THREE.CatmullRomCurve3(loopPts, true);
    const topLoop = new THREE.TubeGeometry(loopCurve, 48, 0.09, 8, true);
    scaleUVs(topLoop, 6, 1);

    const knotBackMain = buildCordKnot(new THREE.Vector3(0, MAIN_HOLE_Y - 0.02, -(MAIN_T / 2 + 0.014) - 0.14), new THREE.Quaternion(), 1.05);
    const knotApex = buildCordKnot(new THREE.Vector3(apex.x + 0.16, apexY + 0.12, apex.z + 0.02), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, DEG(35))), 1.1);
    const knotBackSub = buildCordKnot(subLocalToWorld(0, SUB_HOLE_Y, subBackZ - 0.06), subQuat, 0.92);
    const knots = mergeSimple([knotBackMain, knotApex, knotBackSub, topLoop]);
    for (const g of [knotBackMain, knotApex, knotBackSub, topLoop]) g.dispose();

    const liftY = MAIN_H / 2 + 0.02;
    const shift = (g: THREE.BufferGeometry) => g.translate(0, liftY, 0);
    const mainGroup = [mainCard, mainFace, ...mainEyelets];
    for (const g of mainGroup) shift(g);
    const subGroup = [subCard, subFace, ...subEyelets];
    for (const g of subGroup) {
      g.applyQuaternion(subQuat);
      g.translate(subOffset.x, subOffset.y + liftY, subOffset.z);
    }
    shift(cord);
    shift(knots);

    const pivotY = apexY + 0.62 + liftY;
    const all = [...mainGroup, ...subGroup, cord, knots];
    return {
      mainCard,
      mainFace,
      mainEyelets,
      subCard,
      subFace,
      subEyelets,
      cord,
      knots,
      pivotY,
      dispose: () => { for (const g of all) g.dispose(); },
    };
  }, [cordLength]);

  const mats = useDisposable(() => {
    const card = cardstockMaterial(tagColor, { deboss: MAIN_CARD_DEBOSS, normalScale: 0.6, sheen: 0.2 });
    const subCard = cardstockMaterial(shadeHex(tagColor, -0.06), {
      deboss: SUB_CARD_DEBOSS,
      normalScale: 0.6,
      sheen: 0.2,
    });
    const eyelet = presetMaterial('gold', { color: '#c8a55e', roughness: 0.28, metalness: 0.95 });
    const cord = cordMaterial(cordColor);
    const mainPrint = printDecalMaterial(mainTex, {
      roughness: 0.82,
      sheen: 0.1,
      deboss: MAIN_FACE_DEBOSS,
      normalScale: 0.46,
    });
    const subPrint = printDecalMaterial(subTex, {
      roughness: 0.82,
      sheen: 0.1,
      deboss: SUB_FACE_DEBOSS,
      normalScale: 0.46,
    });
    const all = [card, subCard, eyelet, cord, mainPrint, subPrint];
    return {
      card,
      subCard,
      eyelet,
      cord,
      mainPrint,
      subPrint,
      dispose: () => { for (const m of all) m.dispose(); },
    };
  }, [tagColor, cordColor, mainTex, subTex]);

  tuneFabric(mats.card, paperRelief, paperSheen);
  tuneFabric(mats.subCard, paperRelief, paperSheen);
  tuneFabric(mats.mainPrint, paperRelief, undefined, 0.8);
  tuneFabric(mats.subPrint, paperRelief, undefined, 0.8);

  return (
    <group position={[0, geo.pivotY, 0]} rotation={[0, 0, DEG(sway)]}>
      <group position={[0, -geo.pivotY, 0]}>
        <mesh geometry={geo.mainCard} material={mats.card} castShadow receiveShadow />
        {mainTex && <mesh geometry={geo.mainFace} material={mats.mainPrint} />}
        {geo.mainEyelets.map((e, i) => (
          <mesh key={i} geometry={e} material={mats.eyelet} castShadow receiveShadow />
        ))}

        <mesh geometry={geo.subCard} material={mats.subCard} castShadow receiveShadow />
        {subTex && <mesh geometry={geo.subFace} material={mats.subPrint} />}
        {geo.subEyelets.map((e, i) => (
          <mesh key={i} geometry={e} material={mats.eyelet} castShadow receiveShadow />
        ))}

        <mesh geometry={geo.cord} material={mats.cord} castShadow receiveShadow />
        <mesh geometry={geo.knots} material={mats.cord} castShadow receiveShadow />
      </group>
    </group>
  );
}

export const HANG_TAG_MODEL: ModelDefinition = {
  id: 'wear-hang-tag',
  name: 'Hang Tag Set',
  nameZh: '服装吊牌组',
  category: 'apparel',
  tags: ['吊牌', '标签', '卡纸', '品牌', '辅料'],
  blurb: '剪掉之前，它是整件衣服唯一会说话的纸。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 34,
  slots: [
    { id: 'mainTag', label: '主牌正面', accept: 'image', aspect: 1 / 1.8, roughness: 0.82 },
    { id: 'subTag', label: '副牌正面', accept: 'image', aspect: 1, roughness: 0.82 },
  ],
  params: [
    { key: 'tagColor', label: '卡纸颜色', type: 'color', default: '#efe8db', group: '材质' },
    { key: 'cordColor', label: '蜡绳颜色', type: 'color', default: '#2a2724', group: '材质' },
    { key: 'paperRelief', label: '纸纤维凹凸', type: 'slider', default: 0.55, min: 0, max: 1.5, step: 0.05, group: '材质' },
    { key: 'paperSheen', label: '纸面绒光', type: 'slider', default: 0.2, min: 0, max: 0.6, step: 0.02, group: '材质' },
    { key: 'cordLength', label: '绳长', type: 'slider', default: 9, min: 4, max: 18, step: 0.5, unit: 'cm', group: '造型' },
    { key: 'sway', label: '摆动角度', type: 'slider', default: 0, min: -35, max: 35, step: 1, unit: '°', group: '造型' },
  ],
  Component: HangTagComponent,
};
