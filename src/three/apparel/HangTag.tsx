/**
 * wear-hang-tag — 服装吊牌组
 *
 * 主牌（1:1.8）+ 副牌（1:1）厚卡纸，带真实打孔与金属鸡眼扣，
 * 棉蜡绳以 TubeGeometry 走自然垂弧，整组可绕顶端挂点摆动。
 */

import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { cardstockMaterial, presetMaterial, printDecalMaterial } from './materials';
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
const MAIN_H = 9.9; // 1 : 1.8
const MAIN_T = 0.11;
const MAIN_HOLE_Y = 3.85;
const MAIN_HOLE_R = 0.34;

const SUB_W = 4.2;
const SUB_H = 4.2;
const SUB_T = 0.09;
const SUB_HOLE_Y = 1.35;
const SUB_HOLE_R = 0.28;

function holePath(cx: number, cy: number, r: number): THREE.Path {
  const p = new THREE.Path();
  p.absarc(cx, cy, r, 0, Math.PI * 2, true);
  return p;
}

/** 带打孔的厚卡纸（挤出 + 微倒角，居中于 z=0） */
function buildCard(w: number, h: number, r: number, t: number, holeY: number, holeR: number): THREE.BufferGeometry {
  const shape = roundedRectShape(w, h, r);
  shape.holes.push(holePath(0, holeY, holeR));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: t,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.016,
    bevelSegments: 1,
    curveSegments: 14,
  });
  geo.translate(0, 0, -t / 2);
  scaleUVs(geo, 0.55, 0.55);
  return geo;
}

/** 印刷面（略内缩、同样打孔，UV 归一化到 0..1） */
function buildPrintFace(w: number, h: number, r: number, holeY: number, holeR: number): THREE.BufferGeometry {
  const shape = roundedRectShape(w - 0.24, h - 0.24, Math.max(0.05, r - 0.12));
  shape.holes.push(holePath(0, holeY, holeR + 0.1));
  const geo = new THREE.ShapeGeometry(shape, 14);
  normalizePlanarUVs(geo, -(w - 0.24) / 2, (w - 0.24) / 2, -(h - 0.24) / 2, (h - 0.24) / 2);
  return geo;
}

/** 金属鸡眼扣（前后翻边 + 穿孔筒身） */
function buildEyelet(holeY: number, holeR: number, t: number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const flange = new THREE.TorusGeometry(holeR + 0.11, 0.1, 8, 20);
    flange.scale(1, 1, 0.55);
    flange.translate(0, holeY, side * (t / 2 + 0.03));
    parts.push(flange);
  }
  const barrel = new THREE.CylinderGeometry(holeR + 0.03, holeR + 0.03, t + 0.06, 20, 1, true);
  barrel.rotateX(Math.PI / 2);
  barrel.translate(0, holeY, 0);
  parts.push(barrel);
  return parts;
}

function HangTagComponent({ params, slots }: ModelRenderProps) {
  const tagColor = strParam(params, 'tagColor', '#efe8db');
  const cordColor = strParam(params, 'cordColor', '#2a2724');
  const cordLength = clamp(numParam(params, 'cordLength', 9), 4, 18);
  const sway = clamp(numParam(params, 'sway', 0), -35, 35);

  const mainTex = slotTexture(slots, 'mainTag');
  const subTex = slotTexture(slots, 'subTag');

  const geo = useDisposable(
    () => {
      const mainCard = buildCard(MAIN_W, MAIN_H, 0.36, MAIN_T, MAIN_HOLE_Y, MAIN_HOLE_R);
      const mainFace = buildPrintFace(MAIN_W, MAIN_H, 0.36, MAIN_HOLE_Y, MAIN_HOLE_R);
      mainFace.translate(0, 0, MAIN_T / 2 + 0.018);
      const mainEyelets = buildEyelet(MAIN_HOLE_Y, MAIN_HOLE_R, MAIN_T);

      // 主牌背面压凹边框（细节）
      const backFrameShape = roundedRectShape(MAIN_W - 0.9, MAIN_H - 0.9, 0.22);
      backFrameShape.holes.push(
        (() => {
          const inner = roundedRectShape(MAIN_W - 1.02, MAIN_H - 1.02, 0.18);
          return new THREE.Path(inner.getPoints(12));
        })(),
      );
      const backFrame = new THREE.ShapeGeometry(backFrameShape, 8);
      backFrame.rotateY(Math.PI);
      backFrame.translate(0, 0, -MAIN_T / 2 - 0.012);

      const subCard = buildCard(SUB_W, SUB_H, 0.3, SUB_T, SUB_HOLE_Y, SUB_HOLE_R);
      const subFace = buildPrintFace(SUB_W, SUB_H, 0.3, SUB_HOLE_Y, SUB_HOLE_R);
      subFace.translate(0, 0, SUB_T / 2 + 0.016);
      const subEyelets = buildEyelet(SUB_HOLE_Y, SUB_HOLE_R, SUB_T);

      // 局部摆放：主牌中心在 (0, 0, 0)，副牌错落于右下前方
      const subOffset = new THREE.Vector3(3.35, -1.55, 0.52);
      const subRotZ = DEG(-11);
      const subRotY = DEG(-15);
      const subQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, subRotY, subRotZ));
      const subHoleWorld = new THREE.Vector3(0, SUB_HOLE_Y, 0).applyQuaternion(subQuat).add(subOffset);
      const mainHoleWorld = new THREE.Vector3(0, MAIN_HOLE_Y, 0);

      // 棉蜡绳：主牌孔 → 上方挂点 → 副牌孔
      const apexY = MAIN_HOLE_Y + cordLength;
      const cordCurve = new THREE.CatmullRomCurve3([
        mainHoleWorld.clone().add(new THREE.Vector3(0, 0, 0.06)),
        new THREE.Vector3(-1.5, MAIN_HOLE_Y + cordLength * 0.48, 0.24),
        new THREE.Vector3(0.15, apexY, 0.36),
        new THREE.Vector3(subHoleWorld.x * 0.72 + 0.9, subHoleWorld.y + cordLength * 0.46, 0.66),
        subHoleWorld.clone().add(new THREE.Vector3(0, 0, 0.06)),
      ]);
      const cord = new THREE.TubeGeometry(cordCurve, 60, 0.11, 7, false);
      scaleUVs(cord, 8, 1);

      // 顶端绳结 / 胶粒
      const knot = new THREE.CapsuleGeometry(0.26, 0.62, 4, 10);
      knot.rotateZ(DEG(18));
      knot.translate(0.15, apexY, 0.36);

      // 让主牌底边（含倒角外扩）落在 y=0
      const liftY = MAIN_H / 2 + 0.02;
      const shift = (g: THREE.BufferGeometry) => g.translate(0, liftY, 0);
      const mainGroup = [mainCard, mainFace, backFrame, ...mainEyelets];
      for (const g of mainGroup) shift(g);
      const subGroup = [subCard, subFace, ...subEyelets];
      for (const g of subGroup) {
        g.applyQuaternion(subQuat);
        g.translate(subOffset.x, subOffset.y + liftY, subOffset.z);
      }
      shift(cord);
      shift(knot);

      const pivotY = apexY + liftY;
      const all = [...mainGroup, ...subGroup, cord, knot];
      return {
        mainCard,
        mainFace,
        backFrame,
        mainEyelets,
        subCard,
        subFace,
        subEyelets,
        cord,
        knot,
        pivotY,
        dispose: () => {
          for (const g of all) g.dispose();
        },
      };
    },
    [cordLength],
  );

  const mats = useDisposable(
    () => {
      const card = cardstockMaterial(tagColor);
      const subCard = cardstockMaterial(shadeHex(tagColor, -0.06));
      const deboss = cardstockMaterial(shadeHex(tagColor, -0.12));
      const eyelet = presetMaterial('gold', { color: '#c8a55e', roughness: 0.32, metalness: 0.95 });
      const cord = presetMaterial('fabric', { color: cordColor, roughness: 0.78, sheen: 0.25 });
      const knot = presetMaterial('matte-plastic', { color: shadeHex(cordColor, 0.04), roughness: 0.42 });
      const mainPrint = printDecalMaterial(mainTex, { roughness: 0.82 });
      const subPrint = printDecalMaterial(subTex, { roughness: 0.82 });
      const all = [card, subCard, deboss, eyelet, cord, knot, mainPrint, subPrint];
      return {
        card,
        subCard,
        deboss,
        eyelet,
        cord,
        knot,
        mainPrint,
        subPrint,
        dispose: () => {
          for (const m of all) m.dispose();
        },
      };
    },
    [tagColor, cordColor, mainTex, subTex],
  );

  return (
    <group position={[0, geo.pivotY, 0]} rotation={[0, 0, DEG(sway)]}>
      <group position={[0, -geo.pivotY, 0]}>
        <mesh geometry={geo.mainCard} material={mats.card} castShadow receiveShadow />
        <mesh geometry={geo.backFrame} material={mats.deboss} />
        {mainTex && <mesh geometry={geo.mainFace} material={mats.mainPrint} />}
        {geo.mainEyelets.map((e, i) => (
          <mesh key={i} geometry={e} material={mats.eyelet} castShadow />
        ))}

        <mesh geometry={geo.subCard} material={mats.subCard} castShadow receiveShadow />
        {subTex && <mesh geometry={geo.subFace} material={mats.subPrint} />}
        {geo.subEyelets.map((e, i) => (
          <mesh key={i} geometry={e} material={mats.eyelet} castShadow />
        ))}

        <mesh geometry={geo.cord} material={mats.cord} castShadow />
        <mesh geometry={geo.knot} material={mats.knot} castShadow />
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
    { key: 'cordLength', label: '绳长', type: 'slider', default: 9, min: 4, max: 18, step: 0.5, unit: 'cm', group: '造型' },
    { key: 'sway', label: '摆动角度', type: 'slider', default: 0, min: -35, max: 35, step: 1, unit: '°', group: '造型' },
  ],
  Component: HangTagComponent,
};
