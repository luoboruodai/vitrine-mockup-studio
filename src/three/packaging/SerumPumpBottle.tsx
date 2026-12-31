/**
 * pack-serum-pump — 真空精华按压瓶（直径 4cm × 高 14cm）
 * 参考：research/refs/03-packaging_03.jpg（墨绿瓶身 + 香槟金锁扣肩套 + 奶白按压嘴）
 */

import { useMemo, type JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { useDisposable } from './shared/hooks';
import { ceramicMaterial, glassMaterial, liquidMaterial, metalMaterial, mixHex, plasticMaterial } from './shared/materials';
import { boolParam, clamp, numParam, strParam } from './shared/params';
import { Profile, latheGeometry } from './shared/profile';
import { WrapLabel } from './shared/WrapLabel';

const BODY_R = 2.0;

/** 瓶身外轮廓（用于环绕标签取样，仅含外侧壁） */
function buildOuterProfile(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 0.34)
    // 瓶底内凹 punt：中心微凹，外圈形成稳定立足环
    .splineTo(
      [
        [0.42, 0.32],
        [0.86, 0.2],
        [1.18, 0.05],
        [1.34, 0.0],
      ],
      18,
    )
    // 瓶跟圆润倒角
    .quadTo(1.98, 0.0, BODY_R, 0.46, 12)
    .lineTo(BODY_R, 9.55)
    // 瓶肩三次贝塞尔柔和收窄至瓶口
    .cubicTo(BODY_R, 10.22, 1.42, 10.56, 0.86, 10.64, 22)
    .lineTo(0.86, 11.18)
    .points();
}

/** 完整厚壁玻璃瓶剖面（外壁向上 → 越过瓶口 → 内壁向下 → 厚玻璃底） */
function buildBottleProfile(): THREE.Vector2[] {
  const outer = buildOuterProfile();
  const p = new Profile().moveTo(outer[0].x, outer[0].y);
  for (let i = 1; i < outer.length; i++) p.lineTo(outer[i].x, outer[i].y);
  return p
    .lineTo(0.62, 11.18)
    .lineTo(0.62, 10.56)
    .cubicTo(1.18, 10.44, 1.76, 10.08, 1.76, 9.45, 18)
    .lineTo(1.76, 1.12)
    .quadTo(1.76, 0.78, 1.42, 0.78, 10)
    .lineTo(0, 0.78)
    .points();
}

/** 内液旋转体：顶部带弯液面（贴近瓶壁处略微爬升） */
function buildLiquidProfile(fillLevel: number): THREE.Vector2[] {
  const top = 0.86 + clamp(fillLevel, 0, 1) * 8.2;
  return new Profile()
    .moveTo(0, 0.8)
    .lineTo(1.7, 0.8)
    .lineTo(1.7, top + 0.06)
    .quadTo(1.52, top, 1.15, top, 8)
    .lineTo(0, top)
    .points();
}

/** 金属泵头肩套（中空环状剖面） */
function buildCollarProfile(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0.875, 10.66).lineTo(1.02, 10.66)
    .quadTo(1.06, 10.66, 1.06, 10.72, 5).lineTo(1.06, 11.72)
    .quadTo(1.06, 11.84, 0.96, 11.84, 5).lineTo(0.8, 11.84)
    .lineTo(0.8, 11.66).lineTo(0.875, 11.66).lineTo(0.875, 10.66).points();
}

/** 锁扣环（肩套上方的第二道台阶） */
function buildLockRingProfile(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0.56, 11.84)
    .lineTo(0.78, 11.84)
    .quadTo(0.82, 11.84, 0.82, 11.9, 4)
    .lineTo(0.82, 12.02)
    .lineTo(0.56, 12.02)
    .lineTo(0.56, 11.84)
    .points();
}

/** 透明外盖（带顶盖与倒角的中空罩） */
function buildOvercapProfile(innerR = 1.58): THREE.Vector2[] {
  const outerR = innerR + 0.11, yBot = 10.52, yTop = 14.0, yCeil = 13.84;
  return new Profile()
    .moveTo(innerR, yBot).lineTo(outerR - 0.05, yBot)
    .quadTo(outerR, yBot, outerR, yBot + 0.05, 5).lineTo(outerR, yTop - 0.12)
    .quadTo(outerR, yTop, outerR - 0.12, yTop, 8).lineTo(0, yTop).lineTo(0, yCeil)
    .lineTo(innerR - 0.05, yCeil).quadTo(innerR, yCeil, innerR, yCeil - 0.06, 5)
    .lineTo(innerR, yBot).points();
}

/** 按压嘴侧影（Z-Y 平面），挤出后旋转使鸭嘴朝向 +Z */
function buildActuatorGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.72, 0.0);
  shape.lineTo(0.72, 0.0);
  shape.lineTo(0.72, 0.34);
  shape.quadraticCurveTo(0.88, 0.52, 1.24, 0.6);
  shape.quadraticCurveTo(1.33, 0.63, 1.33, 0.75);
  shape.lineTo(1.31, 0.9);
  shape.quadraticCurveTo(1.29, 1.0, 1.12, 1.02);
  shape.quadraticCurveTo(0.8, 1.06, 0.56, 1.16);
  shape.quadraticCurveTo(0.0, 1.22, -0.44, 1.18);
  shape.quadraticCurveTo(-0.72, 1.14, -0.72, 0.88);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.28,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 4,
    curveSegments: 18,
  });
  geo.translate(0, 0, -0.64);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function SerumPumpBottle({ params, slots }: ModelRenderProps): JSX.Element {
  const bodyColor = strParam(params, 'bodyColor', '#12453a');
  const bodyMaterial = strParam(params, 'bodyMaterial', 'frosted-glass');
  const pumpFinish = strParam(params, 'pumpFinish', 'champagne-gold');
  const withCap = boolParam(params, 'withCap', false);
  const labelWrap = clamp(numParam(params, 'labelWrap', 300), 180, 360);
  const fillLevel = clamp(numParam(params, 'fillLevel', 0.75), 0, 1);

  const isGlass = bodyMaterial === 'frosted-glass' || bodyMaterial === 'gloss-glass';
  const outerProfile = useMemo(() => buildOuterProfile(), []);

  const bottleGeo = useDisposable(() => latheGeometry(buildBottleProfile(), 64), []);
  const liquidGeo = useDisposable(() => latheGeometry(buildLiquidProfile(fillLevel), 48), [fillLevel]);
  const collarGeo = useDisposable(() => latheGeometry(buildCollarProfile(), 64), []);
  const lockGeo = useDisposable(() => latheGeometry(buildLockRingProfile(), 48), []);

  const actuatorGeo = useDisposable(() => buildActuatorGeometry(), []);
  const beadGeo = useDisposable(() => new THREE.TorusGeometry(0.9, 0.045, 10, 48), []);
  const orificeGeo = useDisposable(() => new THREE.CylinderGeometry(0.075, 0.075, 0.06, 20), []);
  const stemGeo = useDisposable(() => new THREE.CylinderGeometry(0.58, 0.58, 0.3, 32), []);
  const capGeo = useDisposable(() => {
    const p = actuatorGeo.getAttribute('position');
    let maxR = 0;
    for (let i = 0; i < p.count; i++) maxR = Math.max(maxR, Math.hypot(p.getX(i), p.getZ(i)));
    return latheGeometry(buildOvercapProfile(Math.max(1.58, maxR + 0.13)), 64);
  }, [actuatorGeo]);
  const labelArc = 2.0 * THREE.MathUtils.degToRad(labelWrap);
  const labelH = Math.min(4.2, labelArc / 3);

  const bodyMat = useDisposable(() => {
    switch (bodyMaterial) {
      case 'gloss-glass':
        return glassMaterial({
          color: mixHex(bodyColor, '#ffffff', 0.45),
          attenuationColor: bodyColor,
          attenuationDistance: 2.6,
          thickness: 0.75,
          roughness: 0.04,
          dispersion: 0.22,
        });
      case 'ceramic':
        return ceramicMaterial({ color: bodyColor, roughness: 0.44, glaze: 0.5, speckle: true });
      case 'matte-plastic':
        return plasticMaterial({ color: bodyColor, roughness: 0.52, clearcoat: 0.08, sheen: 0.2 });
      case 'frosted-glass':
      default:
        return glassMaterial({
          color: mixHex(bodyColor, '#ffffff', 0.6),
          attenuationColor: bodyColor,
          attenuationDistance: 3.2,
          thickness: 0.6,
          frosted: true,
          transmission: 0.86,
        });
    }
  }, [bodyMaterial, bodyColor]);

  const liquidMat = useDisposable(
    () => liquidMaterial({ color: mixHex(bodyColor, '#e8c98a', 0.55), attenuationDistance: 2.6 }),
    [bodyColor],
  );

  const pumpMat = useDisposable(() => {
    switch (pumpFinish) {
      case 'silver':
        return metalMaterial({ color: '#dfe3e8', roughness: 0.14, anisotropy: 0.35 });
      case 'matte-black':
        return metalMaterial({ color: '#1d1d21', roughness: 0.5, metalness: 0.6, clearcoat: 0.12 });
      case 'champagne-gold':
      default:
        return metalMaterial({ color: '#e3c28d', roughness: 0.16, anisotropy: 0.4 });
    }
  }, [pumpFinish]);

  const actuatorMat = useDisposable(
    () =>
      pumpFinish === 'matte-black'
        ? plasticMaterial({ color: '#1c1c20', roughness: 0.58, clearcoat: 0.08 })
        : plasticMaterial({ color: '#f3efe7', roughness: 0.3, clearcoat: 0.3 }),
    [pumpFinish],
  );

  const capMat = useDisposable(
    () =>
      glassMaterial({
        color: '#ffffff',
        roughness: 0.09,
        transmission: 0.94,
        ior: 1.49,
        thickness: 0.16,
      }),
    [],
  );

  const orificeMat = useDisposable(
    () => plasticMaterial({ color: '#18181b', roughness: 0.7 }),
    [],
  );

  return (
    <group>
      {/* 瓶身（厚壁玻璃/陶瓷/塑料） */}
      <mesh geometry={bottleGeo} material={bodyMat} castShadow={!isGlass} receiveShadow />
      {/* 瓶口压口环 */}
      <mesh
        geometry={beadGeo}
        material={bodyMat}
        position={[0, 10.5, 0]}
        rotation={[Math.PI / 2, 0, 0]}
      />

      {/* 玻璃瓶可见内液 */}
      {isGlass && fillLevel > 0.01 && (
        <mesh geometry={liquidGeo} material={liquidMat} renderOrder={1} />
      )}

      {/* 环绕标签（aspect 3:1，接缝朝后） */}
      <WrapLabel
        slot={slots.label}
        profile={outerProfile}
        yMin={5.5 - labelH * 0.5}
        yMax={5.5 + labelH * 0.5}
        wrapDeg={labelWrap}
        fallbackColor="#f4f1ea"
        roughness={0.48}
      />

      {/* 金属泵头：肩套 + 锁扣 + 按压嘴 */}
      <mesh geometry={collarGeo} material={pumpMat} castShadow receiveShadow />
      <mesh geometry={lockGeo} material={pumpMat} castShadow receiveShadow />
      <mesh geometry={stemGeo} material={pumpMat} position={[0, 11.9, 0]} />
      <mesh geometry={actuatorGeo} material={actuatorMat} position={[0, 12.02, 0]} castShadow receiveShadow />
      <mesh geometry={orificeGeo} material={orificeMat} position={[0, 12.78, 1.41]}
        rotation={[Math.PI / 2, 0, 0]}
      />

      {/* 可选透明外盖（总高 14cm） */}
      {withCap && <mesh geometry={capGeo} material={capMat} />}
    </group>
  );
}

export const serumPumpModel: ModelDefinition = {
  id: 'pack-serum-pump',
  name: 'Serum Pump Bottle',
  nameZh: '真空精华按压瓶',
  category: 'packaging',
  tags: ['精华', '按压瓶', '化妆品', '护肤', '玻璃', '金泵'],
  blurb: '真空按压锁住最后一滴活性，晨间护肤台上的一抹沉静墨绿。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 36,
  slots: [{ id: 'label', label: '环绕标签', accept: 'image', aspect: 3, roughness: 0.48 }],
  params: [
    { key: 'bodyColor', label: '瓶身颜色', type: 'color', default: '#12453a', group: '瓶身' },
    {
      key: 'bodyMaterial',
      label: '瓶身材质',
      type: 'select',
      default: 'frosted-glass',
      group: '瓶身',
      options: [
        { value: 'frosted-glass', label: '磨砂玻璃' },
        { value: 'gloss-glass', label: '亮面玻璃' },
        { value: 'ceramic', label: '陶瓷' },
        { value: 'matte-plastic', label: '哑光塑料' },
      ],
    },
    {
      key: 'pumpFinish',
      label: '泵头工艺',
      type: 'select',
      default: 'champagne-gold',
      group: '泵头',
      options: [
        { value: 'champagne-gold', label: '香槟金' },
        { value: 'silver', label: '银' },
        { value: 'matte-black', label: '哑黑' },
      ],
    },
    { key: 'withCap', label: '透明外盖', type: 'toggle', default: false, group: '泵头' },
    {
      key: 'labelWrap',
      label: '标签环绕',
      type: 'slider',
      default: 300,
      min: 180,
      max: 360,
      step: 5,
      unit: '°',
      group: '标签',
    },
    {
      key: 'fillLevel',
      label: '液位',
      type: 'slider',
      default: 0.75,
      min: 0,
      max: 1,
      step: 0.05,
      group: '瓶身',
    },
  ],
  Component: SerumPumpBottle,
};
