/**
 * pack-rigid-box — 天地盖礼盒（16 × 12 × 6.5cm，上盖 16.5 × 12.5 × 4.4cm）
 * 参考：research/refs/03-packaging_05.jpg（米色面纸 + 墨绿内衬 + 产品凹槽）
 *
 * 细节：灰板厚度、面纸转角包边折线、内衬卡口、带手指扣手的产品凹槽、
 * 可选烫金边框与缎带蝴蝶结；上盖随 lidLift 悬浮微错开。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { useDisposable, useDisposableGroup } from './shared/hooks';
import { mixHex, paperMaterial, plasticMaterial, slotSurfaceMaterial } from './shared/materials';
import { boolParam, clamp, numParam, readSlot, strParam } from './shared/params';
import { normalizePlanarUVs } from './shared/profile';
import { SlotPlane } from './shared/SlotPlane';
import { getFoilStampMask, getSatinNormalTexture } from './shared/textures';

const W = 16;
const D = 12;
const BASE_H = 6.5;
const T = 0.28;
const LID_W = 16.5;
const LID_D = 12.5;
const LID_H = 4.4;
const LID_T = 0.26;
const TRAY_W = 14.9;
const TRAY_D = 10.9;
const TRAY_Y = 4.5;
const WELL_W = 7.4;
const WELL_D = 3.8;

function roundedRectPath(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/** 内衬卡纸轮廓：圆角矩形 + 产品凹槽开孔（前侧带半圆扣手） */
function buildTrayShape(): THREE.Shape {
  const s = roundedRectPath(TRAY_W, TRAY_D, 0.25);
  const hole = new THREE.Path();
  const hw = WELL_W / 2;
  const hh = WELL_D / 2;
  const r = 0.5;
  // 顺时针（与外轮廓相反）形成开孔
  hole.moveTo(-hw + r, -hh);
  hole.quadraticCurveTo(-hw, -hh, -hw, -hh + r);
  hole.lineTo(-hw, hh - r);
  hole.quadraticCurveTo(-hw, hh, -hw + r, hh);
  hole.lineTo(-0.6, hh);
  // 手指扣手半圆
  hole.absarc(0, hh, 0.6, Math.PI, 0, true);
  hole.lineTo(hw - r, hh);
  hole.quadraticCurveTo(hw, hh, hw, hh - r);
  hole.lineTo(hw, -hh + r);
  hole.quadraticCurveTo(hw, -hh, hw - r, -hh);
  hole.closePath();
  s.holes.push(hole);
  return s;
}

/** 蝴蝶结单个环（压扁的管状闭合曲线，呈现缎带蓬松感） */
function buildBowLoopGeometry(dir: 1 | -1): THREE.TubeGeometry {
  const pts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(dir * 0.9, 0.42, 0.42),
    new THREE.Vector3(dir * 2.05, 0.34, 0.16),
    new THREE.Vector3(dir * 2.1, 0.1, -0.28),
    new THREE.Vector3(dir * 1.0, 0.06, -0.38),
    new THREE.Vector3(0, 0, 0),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
  return new THREE.TubeGeometry(curve, 56, 0.2, 8, true);
}

export function RigidGiftBox({ params, slots }: ModelRenderProps): JSX.Element {
  const boxColor = strParam(params, 'boxColor', '#f1ebe0');
  const innerColor = strParam(params, 'innerColor', '#1f3d2b');
  const lidLift = clamp(numParam(params, 'lidLift', 2.4), 0, 6);
  const foilStamp = boolParam(params, 'foilStamp', true);
  const ribbon = boolParam(params, 'ribbon', false);
  const ribbonColor = strParam(params, 'ribbonColor', '#b8352c');

  const innerCard = readSlot(slots.innerCard ? { s: slots.innerCard } : {}, 's');

  const baseParts = useDisposableGroup(
    () => ({
      bottom: new THREE.BoxGeometry(W, 0.3, D),
      frontBack: new THREE.BoxGeometry(W, BASE_H - 0.3, T),
      sides: new THREE.BoxGeometry(T, BASE_H - 0.3, D - T * 2),
      collarFB: new THREE.BoxGeometry(15.1, 2.0, 0.2),
      collarLR: new THREE.BoxGeometry(0.2, 2.0, 10.7),
      crease: new THREE.BoxGeometry(0.06, BASE_H - 0.06, 0.06),
      wellFB: new THREE.BoxGeometry(WELL_W, 0.8, 0.16),
      wellLR: new THREE.BoxGeometry(0.16, 0.8, WELL_D),
      wellFloor: new THREE.BoxGeometry(WELL_W + 0.16, 0.14, WELL_D + 0.16),
      pullTab: new THREE.BoxGeometry(1.1, 0.04, 0.7),
    }),
    [],
  );

  const lidParts = useDisposableGroup(
    () => ({
      top: new RoundedBoxGeometry(LID_W, 0.32, LID_D, 3, 0.07),
      frontBack: new THREE.BoxGeometry(LID_W, LID_H - 0.32, LID_T),
      sides: new THREE.BoxGeometry(LID_T, LID_H - 0.32, LID_D - LID_T * 2),
      crease: new THREE.BoxGeometry(0.06, LID_H - 0.06, 0.06),
      liner: new THREE.PlaneGeometry(LID_W - LID_T * 2, LID_D - LID_T * 2),
    }),
    [],
  );

  const trayGeo = useDisposable(() => {
    const geo = new THREE.ExtrudeGeometry(buildTrayShape(), {
      depth: 0.22,
      bevelEnabled: false,
      curveSegments: 16,
    });
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }, []);

  const innerCardGeo = useDisposable(() => {
    const geo = new THREE.ShapeGeometry(buildTrayShape(), 16);
    normalizePlanarUVs(geo, -TRAY_W / 2, -TRAY_D / 2, TRAY_W, TRAY_D);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }, []);

  const foilGeo = useDisposable(() => new THREE.PlaneGeometry(15.6, 11.6), []);

  const ribbonParts = useDisposableGroup(
    () => ({
      bandZTop: new THREE.BoxGeometry(1.7, 0.05, LID_D + 0.08),
      bandZSide: new THREE.BoxGeometry(1.7, LID_H + 0.06, 0.05),
      bandXTop: new THREE.BoxGeometry(LID_W + 0.08, 0.05, 1.7),
      bandXSide: new THREE.BoxGeometry(0.05, LID_H + 0.06, 1.7),
      knot: new RoundedBoxGeometry(0.82, 0.5, 0.66, 2, 0.16),
      tailL: new THREE.BoxGeometry(2.6, 0.04, 0.9),
      tailR: new THREE.BoxGeometry(2.6, 0.04, 0.9),
    }),
    [],
  );
  const bowLoopL = useDisposable(() => buildBowLoopGeometry(-1), []);
  const bowLoopR = useDisposable(() => buildBowLoopGeometry(1), []);

  const boxMat = useDisposable(
    () => paperMaterial({ color: boxColor, roughness: 0.82, bumpScale: 0.016 }),
    [boxColor],
  );
  const creaseMat = useDisposable(
    () => paperMaterial({ color: mixHex(boxColor, '#000000', 0.22), roughness: 0.9, grain: false }),
    [boxColor],
  );
  const innerMat = useDisposable(
    () => paperMaterial({ color: innerColor, roughness: 0.88, bumpScale: 0.014 }),
    [innerColor],
  );
  const wellMat = useDisposable(
    () => paperMaterial({ color: mixHex(innerColor, '#000000', 0.3), roughness: 0.92, grain: false }),
    [innerColor],
  );
  const innerCardMat = useDisposable(
    () =>
      slotSurfaceMaterial({
        texture: innerCard.texture,
        roughness: innerCard.roughness,
        emissive: innerCard.emissive,
        opacity: innerCard.opacity,
        fallbackColor: innerColor,
        fallbackRoughness: 0.86,
      }),
    [innerCard.texture, innerCard.roughness, innerCard.emissive, innerCard.opacity, innerColor],
  );
  const foilMat = useDisposable(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#e7c579'),
        metalness: 1,
        roughness: 0.17,
        alphaMap: getFoilStampMask(),
        transparent: true,
        depthWrite: false,
        envMapIntensity: 1.6,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    [],
  );
  const ribbonMat = useDisposable(() => {
    const mat = plasticMaterial({ color: ribbonColor, roughness: 0.36, sheen: 0.95, clearcoat: 0.12 });
    mat.sheenRoughness = 0.32;
    mat.normalMap = getSatinNormalTexture();
    mat.normalScale = new THREE.Vector2(0.28, 0.28);
    return mat;
  }, [ribbonColor]);
  const pullMat = useDisposable(
    () => plasticMaterial({ color: mixHex(innerColor, '#ffffff', 0.55), roughness: 0.42, sheen: 0.8 }),
    [innerColor],
  );

  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

  return (
    <group>
      {/* ── 下盒 ── */}
      <mesh geometry={baseParts.bottom} material={boxMat} position={[0, 0.15, 0]} castShadow receiveShadow />
      <mesh
        geometry={baseParts.frontBack}
        material={boxMat}
        position={[0, 0.3 + (BASE_H - 0.3) / 2, D / 2 - T / 2]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={baseParts.frontBack}
        material={boxMat}
        position={[0, 0.3 + (BASE_H - 0.3) / 2, -(D / 2 - T / 2)]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={baseParts.sides}
        material={boxMat}
        position={[W / 2 - T / 2, 0.3 + (BASE_H - 0.3) / 2, 0]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={baseParts.sides}
        material={boxMat}
        position={[-(W / 2 - T / 2), 0.3 + (BASE_H - 0.3) / 2, 0]}
        castShadow
        receiveShadow
      />
      {/* 下盒四角面纸包边折线 */}
      {corners.map(([sx, sz]) => (
        <mesh
          key={`b-${sx}-${sz}`}
          geometry={baseParts.crease}
          material={creaseMat}
          position={[sx * (W / 2 - 0.02), BASE_H / 2, sz * (D / 2 - 0.02)]}
          rotation={[0, Math.PI / 4, 0]}
        />
      ))}

      {/* 内衬卡口（上盖套合处） */}
      <mesh geometry={baseParts.collarFB} material={innerMat} position={[0, 7.3, 5.45]} castShadow receiveShadow />
      <mesh geometry={baseParts.collarFB} material={innerMat} position={[0, 7.3, -5.45]} castShadow receiveShadow />
      <mesh geometry={baseParts.collarLR} material={innerMat} position={[7.45, 7.3, 0]} castShadow receiveShadow />
      <mesh geometry={baseParts.collarLR} material={innerMat} position={[-7.45, 7.3, 0]} castShadow receiveShadow />

      {/* 内衬卡纸与产品凹槽 */}
      <mesh geometry={trayGeo} material={innerMat} position={[0, TRAY_Y, 0]} receiveShadow />
      <mesh geometry={innerCardGeo} material={innerCardMat} position={[0, TRAY_Y + 0.228, 0]} receiveShadow />
      <mesh geometry={baseParts.wellFB} material={wellMat} position={[0, TRAY_Y - 0.4, WELL_D / 2]} />
      <mesh geometry={baseParts.wellFB} material={wellMat} position={[0, TRAY_Y - 0.4, -WELL_D / 2]} />
      <mesh geometry={baseParts.wellLR} material={wellMat} position={[WELL_W / 2, TRAY_Y - 0.4, 0]} />
      <mesh geometry={baseParts.wellLR} material={wellMat} position={[-WELL_W / 2, TRAY_Y - 0.4, 0]} />
      <mesh geometry={baseParts.wellFloor} material={wellMat} position={[0, TRAY_Y - 0.82, 0]} receiveShadow />
      {/* 凹槽提手缎带 */}
      <mesh
        geometry={baseParts.pullTab}
        material={pullMat}
        position={[0, TRAY_Y - 0.32, -WELL_D / 2 + 0.28]}
        rotation={[0.25, 0, 0]}
      />

      {/* ── 上盖（随 lidLift 悬浮并微错开） ── */}
      <group
        position={[lidLift * 0.24, 5.0 + lidLift, -lidLift * 0.14]}
        rotation={[
          THREE.MathUtils.degToRad(lidLift * 0.55),
          0,
          THREE.MathUtils.degToRad(-lidLift * 0.85),
        ]}
      >
        <mesh geometry={lidParts.top} material={boxMat} position={[0, LID_H - 0.16, 0]} castShadow receiveShadow />
        <mesh
          geometry={lidParts.frontBack}
          material={boxMat}
          position={[0, (LID_H - 0.32) / 2, LID_D / 2 - LID_T / 2]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={lidParts.frontBack}
          material={boxMat}
          position={[0, (LID_H - 0.32) / 2, -(LID_D / 2 - LID_T / 2)]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={lidParts.sides}
          material={boxMat}
          position={[LID_W / 2 - LID_T / 2, (LID_H - 0.32) / 2, 0]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={lidParts.sides}
          material={boxMat}
          position={[-(LID_W / 2 - LID_T / 2), (LID_H - 0.32) / 2, 0]}
          castShadow
          receiveShadow
        />
        {/* 上盖四角包边折线 */}
        {corners.map(([sx, sz]) => (
          <mesh
            key={`l-${sx}-${sz}`}
            geometry={lidParts.crease}
            material={creaseMat}
            position={[sx * (LID_W / 2 - 0.02), LID_H / 2, sz * (LID_D / 2 - 0.02)]}
            rotation={[0, Math.PI / 4, 0]}
          />
        ))}
        {/* 上盖内衬（抬起后可见） */}
        <mesh
          geometry={lidParts.liner}
          material={innerMat}
          position={[0, LID_H - 0.33, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        />

        <SlotPlane
          slot={slots.lidTop}
          width={LID_W - 0.2}
          height={LID_D - 0.2}
          position={[0, LID_H + 0.014, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          fallbackColor={boxColor}
          roughness={0.7}
        />
        <SlotPlane
          slot={slots.lidSide}
          width={LID_W - 0.2}
          height={LID_H - 0.5}
          position={[0, (LID_H - 0.32) / 2, LID_D / 2 + 0.014]}
          fallbackColor={boxColor}
          roughness={0.7}
        />

        {/* 烫金工艺 */}
        {foilStamp && (
          <mesh
            geometry={foilGeo}
            material={foilMat}
            position={[0, LID_H + 0.026, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          />
        )}

        {/* 缎带与蝴蝶结 */}
        {ribbon && (
          <group>
            <mesh geometry={ribbonParts.bandZTop} material={ribbonMat} position={[0, LID_H + 0.04, 0]} castShadow />
            <mesh geometry={ribbonParts.bandZSide} material={ribbonMat} position={[0, LID_H / 2, LID_D / 2 + 0.04]} castShadow />
            <mesh geometry={ribbonParts.bandZSide} material={ribbonMat} position={[0, LID_H / 2, -(LID_D / 2 + 0.04)]} castShadow />
            <mesh geometry={ribbonParts.bandXTop} material={ribbonMat} position={[0, LID_H + 0.075, 0]} castShadow />
            <mesh geometry={ribbonParts.bandXSide} material={ribbonMat} position={[LID_W / 2 + 0.04, LID_H / 2, 0]} castShadow />
            <mesh geometry={ribbonParts.bandXSide} material={ribbonMat} position={[-(LID_W / 2 + 0.04), LID_H / 2, 0]} castShadow />
            <group position={[0, LID_H + 0.1, 0]}>
              <mesh geometry={bowLoopL} material={ribbonMat} scale={[1, 0.52, 1]} castShadow />
              <mesh geometry={bowLoopR} material={ribbonMat} scale={[1, 0.52, 1]} castShadow />
              <mesh geometry={ribbonParts.knot} material={ribbonMat} position={[0, 0.24, 0]} castShadow />
              <mesh
                geometry={ribbonParts.tailL}
                material={ribbonMat}
                position={[-1.35, 0.04, 0.95]}
                rotation={[0, 0.55, 0.04]}
                castShadow
              />
              <mesh
                geometry={ribbonParts.tailR}
                material={ribbonMat}
                position={[1.35, 0.04, 0.95]}
                rotation={[0, -0.55, -0.04]}
                castShadow
              />
            </group>
          </group>
        )}
      </group>
    </group>
  );
}

export const rigidGiftBoxModel: ModelDefinition = {
  id: 'pack-rigid-box',
  name: 'Rigid Lid & Base Gift Box',
  nameZh: '天地盖礼盒',
  category: 'packaging',
  tags: ['礼盒', '天地盖', '硬盒', '烫金', '丝带', '精品包装'],
  blurb: '灰板裹着米色面纸，掀开时露出墨绿内衬与恰好卡住的凹槽。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 46,
  slots: [
    { id: 'lidTop', label: '盒盖顶面', accept: 'image', aspect: 1.32, roughness: 0.7 },
    { id: 'lidSide', label: '盒盖侧面', accept: 'image', aspect: 4.18, roughness: 0.7 },
    { id: 'innerCard', label: '内衬卡纸', accept: 'image', aspect: 1.37, roughness: 0.8 },
  ],
  params: [
    { key: 'boxColor', label: '面纸颜色', type: 'color', default: '#f1ebe0', group: '外观' },
    { key: 'innerColor', label: '内衬颜色', type: 'color', default: '#1f3d2b', group: '内衬' },
    {
      key: 'lidLift',
      label: '开盖高度',
      type: 'slider',
      default: 2.4,
      min: 0,
      max: 6,
      step: 0.1,
      unit: 'cm',
      group: '结构',
    },
    { key: 'foilStamp', label: '烫金工艺', type: 'toggle', default: true, group: '外观' },
    { key: 'ribbon', label: '缎带蝴蝶结', type: 'toggle', default: false, group: '外观' },
    { key: 'ribbonColor', label: '缎带颜色', type: 'color', default: '#b8352c', group: '外观' },
  ],
  Component: RigidGiftBox,
};
