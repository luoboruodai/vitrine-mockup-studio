/**
 * pack-candle-jar — 香薰蜡烛杯 + 木盖（杯径 8.2cm × 高 9.5cm）
 *
 * 厚底玻璃 / 陶土杯身（1.6cm 实心杯底），蜡面低于杯口并带微凹烛芯池，
 * 天然微卷烛芯；杯盖可平放杯口或斜靠杯旁。
 */

import { useMemo, type JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { useDisposable } from './shared/hooks';
import { ceramicMaterial, glassMaterial, metalMaterial, mixHex, plasticMaterial, woodMaterial } from './shared/materials';
import { boolParam, strParam } from './shared/params';
import { Profile, latheGeometry } from './shared/profile';
import { WrapLabel } from './shared/WrapLabel';

const JAR_R = 4.1;
const JAR_H = 9.5;
const LID_R = 4.24;
const LID_H = 1.1;
const LEAN_ANGLE = THREE.MathUtils.degToRad(18);

function buildVesselOuter(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 0.36)
    .lineTo(2.82, 0.36)
    .quadTo(3.05, 0.34, 3.16, 0.0, 8)
    .quadTo(JAR_R, 0.0, JAR_R, 0.46, 12)
    .lineTo(JAR_R, JAR_H - 0.18)
    .quadTo(JAR_R, JAR_H, JAR_R - 0.18, JAR_H, 8)
    .points();
}

/** 厚壁杯身：1.6cm 实心杯底，透过玻璃产生厚重折射 */
function buildVesselFull(): THREE.Vector2[] {
  const outer = buildVesselOuter();
  const p = new Profile().moveTo(outer[0].x, outer[0].y);
  for (let i = 1; i < outer.length; i++) p.lineTo(outer[i].x, outer[i].y);
  return p
    .lineTo(3.74, JAR_H)
    .quadTo(3.74, JAR_H, 3.74, JAR_H - 0.2, 4)
    .lineTo(3.74, 1.95)
    .quadTo(3.74, 1.6, 3.36, 1.6, 10)
    .lineTo(0, 1.6)
    .points();
}

/** 蜡体：顶面低于杯口，中心微凹成烛芯池 */
function buildWax(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 1.62)
    .lineTo(3.72, 1.62)
    .lineTo(3.72, 8.45)
    .cubicTo(2.95, 8.38, 1.65, 8.04, 0, 8.04, 20)
    .points();
}

/** 杯盖剖面（顶部微倒角，底部内收卡口） */
function buildLid(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 0).lineTo(3.58, 0).quadTo(3.66, 0, 3.66, 0.08, 5)
    .lineTo(3.66, 0.45).lineTo(LID_R - 0.08, 0.45)
    .quadTo(LID_R, 0.45, LID_R, 0.53, 6).lineTo(LID_R, 1.28)
    .quadTo(LID_R, 1.42, LID_R - 0.14, 1.42, 6).lineTo(0, 1.42).points();
}

const LID_LEDGE_Y = 0.45;

export function CandleJar({ params, slots }: ModelRenderProps): JSX.Element {
  const vesselMaterial = strParam(params, 'vesselMaterial', 'amber-glass');
  const vesselColor = strParam(params, 'vesselColor', '#b8732e');
  const waxColor = strParam(params, 'waxColor', '#f2e9d8');
  const lidStyle = strParam(params, 'lidStyle', 'walnut');
  const lidLean = boolParam(params, 'lidLean', true);

  const isGlass = vesselMaterial !== 'clay';
  const outerProfile = useMemo(() => buildVesselOuter(), []);

  const vesselGeo = useDisposable(() => latheGeometry(buildVesselFull(), 64), []);
  const waxGeo = useDisposable(() => latheGeometry(buildWax(), 48), []);
  const lidGeo = useDisposable(() => latheGeometry(buildLid(), 64), []);
  const lidPlacement = useMemo(() => {
    const rotZ = -(Math.PI / 2 - LEAN_ANGLE);
    const m = new THREE.Matrix4().makeRotationZ(rotZ);
    const p = lidGeo.getAttribute('position') as THREE.BufferAttribute;
    let minY = Infinity;
    const local: THREE.Vector3[] = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); local.push(v.clone()); minY = Math.min(minY, v.y); }
    const posY = -minY, clearR = JAR_R + 0.03;
    let posX = 0;
    for (const q of local) {
      const wy = q.y + posY;
      if (wy > JAR_H + 0.02 || Math.abs(q.z) >= clearR) continue;
      posX = Math.max(posX, Math.sqrt(clearR * clearR - q.z * q.z) - q.x);
    }
    return { flat: [0, JAR_H - LID_LEDGE_Y + 0.008, 0] as [number, number, number], leanPos: [posX, posY, 0] as [number, number, number], rotZ };
  }, [lidGeo]);

  const wickGeo = useDisposable(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 7.94, 0),
      new THREE.Vector3(0.01, 8.5, 0.01),
      new THREE.Vector3(0.05, 8.6, 0.015),
      new THREE.Vector3(0.1, 8.78, 0.03),
    ]);
    return new THREE.TubeGeometry(curve, 20, 0.055, 8, false);
  }, []);
  const wickTipGeo = useDisposable(() => new THREE.SphereGeometry(0.075, 12, 10), []);

  const vesselMat = useDisposable(() => {
    switch (vesselMaterial) {
      case 'clay':
        return ceramicMaterial({ color: vesselColor, roughness: 0.8, glaze: 0.05, speckle: true, clay: true });
      case 'frosted-glass':
        return glassMaterial({
          color: mixHex(vesselColor, '#ffffff', 0.58),
          attenuationColor: vesselColor,
          attenuationDistance: 3.4,
          thickness: 0.95,
          frosted: true,
          transmission: 0.86,
        });
      case 'amber-glass':
      default:
        return glassMaterial({
          color: mixHex(vesselColor, '#ffffff', 0.52),
          attenuationColor: vesselColor,
          attenuationDistance: 2.1,
          thickness: 0.9,
          roughness: 0.06,
          dispersion: 0.2,
        });
    }
  }, [vesselMaterial, vesselColor]);

  const waxMat = useDisposable(() => {
    const mat = plasticMaterial({ color: waxColor, roughness: 0.34, clearcoat: 0.2, sheen: 0.6 });
    mat.sheenRoughness = 0.55;
    mat.sheenColor = new THREE.Color(mixHex(waxColor, '#ffffff', 0.4));
    return mat;
  }, [waxColor]);

  const wickMat = useDisposable(() => plasticMaterial({ color: '#3a322b', roughness: 0.92 }), []);
  const tipMat = useDisposable(() => plasticMaterial({ color: '#15110f', roughness: 0.98 }), []);

  const lidMat = useDisposable(() => {
    switch (lidStyle) {
      case 'oak':
        return woodMaterial('#d8b78c', '#a4814f', 0.52);
      case 'iron':
        return metalMaterial({ color: '#232326', roughness: 0.46, metalness: 0.88, clearcoat: 0.14 });
      case 'walnut':
      default:
        return woodMaterial('#6b4a30', '#3a2415', 0.44);
    }
  }, [lidStyle]);

  // 斜靠时让杯盖最低点恰落在地面 y=0，上沿轻靠杯壁

  return (
    <group>
      {/* 杯身 */}
      <mesh geometry={vesselGeo} material={vesselMat} castShadow={!isGlass} receiveShadow />
      {/* 蜡体与微凹烛芯池 */}
      <mesh geometry={waxGeo} material={waxMat} castShadow={!isGlass} receiveShadow renderOrder={isGlass ? 1 : 0} />
      {/* 烛芯与焦化顶端 */}
      <mesh geometry={wickGeo} material={wickMat} castShadow />
      <mesh geometry={wickTipGeo} material={tipMat} position={[0.1, 8.8, 0.03]} />

      {/* 杯身正面弧形标签 */}
      <WrapLabel
        slot={slots.label}
        profile={outerProfile}
        yMin={2.8}
        yMax={6.8}
        wrapDeg={160}
        fallbackColor="#f4efe6"
        roughness={0.55}
      />

      {/* 木盖 / 黑铁盖：斜靠杯旁或平放杯口 */}
      {lidStyle !== 'none' && (
        <mesh geometry={lidGeo} material={lidMat} position={lidLean ? lidPlacement.leanPos : lidPlacement.flat} rotation={[0, 0, lidLean ? lidPlacement.rotZ : 0]} castShadow receiveShadow />
      )}
    </group>
  );
}

export const candleJarModel: ModelDefinition = {
  id: 'pack-candle-jar',
  name: 'Scented Candle Jar',
  nameZh: '香薰蜡烛杯',
  category: 'packaging',
  tags: ['香薰', '蜡烛', '木盖', '玻璃', '陶土', '家居香氛'],
  blurb: '厚底琥珀杯盛着一勺豆蜡，胡桃木盖斜靠在一旁等夜色降临。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 30,
  slots: [{ id: 'label', label: '杯身标签', accept: 'image', aspect: 2.86, roughness: 0.55 }],
  params: [
    {
      key: 'vesselMaterial',
      label: '杯身材质',
      type: 'select',
      default: 'amber-glass',
      group: '杯身',
      options: [
        { value: 'amber-glass', label: '琥珀玻璃' },
        { value: 'frosted-glass', label: '磨砂玻璃' },
        { value: 'clay', label: '陶土' },
      ],
    },
    { key: 'vesselColor', label: '杯身颜色', type: 'color', default: '#b8732e', group: '杯身' },
    { key: 'waxColor', label: '蜡体颜色', type: 'color', default: '#f2e9d8', group: '蜡烛' },
    {
      key: 'lidStyle',
      label: '杯盖',
      type: 'select',
      default: 'walnut',
      group: '杯盖',
      options: [
        { value: 'none', label: '无' },
        { value: 'oak', label: '原木' },
        { value: 'walnut', label: '胡桃' },
        { value: 'iron', label: '黑铁' },
      ],
    },
    { key: 'lidLean', label: '斜靠杯旁', type: 'toggle', default: true, group: '杯盖' },
  ],
  Component: CandleJar,
};
