/**
 * print-lightbox — 超薄方形 LED 广告灯箱（含 U 型金属支架与调角转轴）
 *
 * 真实层叠结构（由后至前，全部实厚且有空气层/嵌接关系）：
 * 阳极铝后盖 + 散热筋 → 白色反光底衬 → LED 导光/匀光板 → 印刷透光画片（自发光槽位）
 * → 空气隔层 → 钢化玻璃覆面（独立渲染序，不遮挡自发光画面）→ 圆角倒角铝框包裹四边。
 * U 型支架侧臂位于灯箱左右外廓之外（0.3cm 侧隙），俯仰转轴绕 X 轴旋转，任意仰角绝不与支架穿插。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { metalMaterial, mixHex, plasticMaterial } from '../packaging/shared/materials';
import { useDisposable, useDisposableRecord } from './hooks';
import { boolParam, clamp, numParam, readSlot, strParam } from '../packaging/shared/params';
import {
  applyWindowPlanarUV,
  horizontalPlateGeometry,
  roundedFrameGeometry,
  roundedSlabGeometry,
} from './geometry';

const WIN = 46; // 净画面窗 46 × 46 cm（aspect 1:1）
const PIVOT_Y = 32.5;
const PIVOT_Z = 0.5;
const ARM_T = 1.4;
const ARM_SIDE_GAP = 0.3; // 支架臂内侧面与灯箱外廓的净隙
const BASE_DEPTH = 22;
const BASE_H = 1.6;

interface FrameFinishSpec {
  color: string;
  roughness: number;
  metalness: number;
  anisotropy?: number;
  clearcoat?: number;
  isMetal: boolean;
}

const FRAME_FINISHES: Record<string, FrameFinishSpec> = {
  silver: { color: '#cfd4da', roughness: 0.3, metalness: 0.92, anisotropy: 0.42, clearcoat: 0.12, isMetal: true },
  black: { color: '#232428', roughness: 0.4, metalness: 0.74, anisotropy: 0.2, clearcoat: 0.18, isMetal: true },
  champagne: { color: '#d3be98', roughness: 0.28, metalness: 0.88, anisotropy: 0.38, clearcoat: 0.2, isMetal: true },
  white: { color: '#ece9e2', roughness: 0.34, metalness: 0, clearcoat: 0.45, isMetal: false },
};

function makeMetalLike(spec: FrameFinishSpec): THREE.MeshPhysicalMaterial {
  if (spec.isMetal) {
    return metalMaterial({
      color: spec.color,
      roughness: spec.roughness,
      metalness: spec.metalness,
      anisotropy: spec.anisotropy,
      clearcoat: spec.clearcoat,
    });
  }
  return plasticMaterial({
    color: spec.color,
    roughness: spec.roughness,
    clearcoat: spec.clearcoat,
  });
}

function createFilmGeometry(): THREE.BufferGeometry {
  const geo = roundedSlabGeometry(WIN + 2.2, WIN + 2.2, 0.4, 0.04, 0);
  applyWindowPlanarUV(geo, WIN, WIN);
  return geo;
}

export function Lightbox({ params, slots }: ModelRenderProps): JSX.Element {
  const finishKey = strParam(params, 'frameFinish', 'silver');
  const finish = FRAME_FINISHES[finishKey] ?? FRAME_FINISHES.silver;
  const bezelWidth = clamp(numParam(params, 'bezelWidth', 2.8), 1.4, 4.8);
  const backlight = clamp(numParam(params, 'backlight', 1.15), 0, 2.6);
  const tilt = clamp(numParam(params, 'tilt', 8), -5, 25);
  const antiGlare = boolParam(params, 'antiGlare', true);

  const outerW = WIN + bezelWidth * 2;
  const outerHalfW = outerW * 0.5;

  // U 型支架尺寸（随灯箱外宽联动，始终包住支臂并保留外缘 1.5cm）
  const armCenterX = outerHalfW + ARM_SIDE_GAP + ARM_T * 0.5;
  const armOuterX = armCenterX + ARM_T * 0.5;
  const baseW = Math.max(58, (armOuterX + 1.5) * 2);
  const armBottomY = BASE_H - 0.15; // 下端嵌入底座 0.15cm
  const armTopY = PIVOT_Y + 1.6;
  const armH = armTopY - armBottomY;
  const armCenterY = (armTopY + armBottomY) * 0.5;

  const geos = useDisposableRecord(
    () => ({
      frame: roundedFrameGeometry(outerW, outerW, 2.6, WIN, WIN, 0.5, 4.0, 0.16),
      back: roundedSlabGeometry(outerW - 0.7, outerW - 0.7, 2.2, 0.9, 0.12),
      fin: roundedSlabGeometry(outerW - 12, 0.28, 0.1, 0.32, 0.03),
      reflector: roundedSlabGeometry(WIN + 0.6, WIN + 0.6, 0.4, 0.44, 0.05),
      diffuser: roundedSlabGeometry(WIN + 1.2, WIN + 1.2, 0.5, 0.32, 0.04),
      film: createFilmGeometry(),
      glass: roundedSlabGeometry(WIN - 0.06, WIN - 0.06, 0.4, 0.24, 0.03),
      base: horizontalPlateGeometry(baseW, BASE_DEPTH, BASE_H, 1.6, 0.14),
      arm: roundedSlabGeometry(ARM_T, armH, 0.45, 3.8, 0.1),
      crossbar: roundedSlabGeometry(armCenterX * 2 + 0.4, 2.1, 0.3, 3.0, 0.08),
      knob: new THREE.CylinderGeometry(1.9, 1.9, 0.7, 48).rotateZ(Math.PI / 2),
      bolt: new THREE.CylinderGeometry(0.7, 0.7, 0.22, 32).rotateZ(Math.PI / 2),
      axle: new THREE.CylinderGeometry(0.95, 0.95, 0.47, 32).rotateZ(Math.PI / 2),
    }),
    [outerW, baseW, armH, armCenterX],
  );

  const frameMat = useDisposable(() => makeMetalLike(finish), [finish]);
  const darkTrimMat = useDisposable(
    () => plasticMaterial({ color: '#1d1e22', roughness: 0.62, clearcoat: 0.05 }),
    [],
  );

  const reflectorMat = useDisposable(
    () => plasticMaterial({ color: '#f5f4ef', roughness: 0.48, clearcoat: 0.05 }),
    [],
  );

  const diffuserMat = useDisposable(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#f7f5ef',
        roughness: 0.52,
        metalness: 0,
        emissive: new THREE.Color('#fff3d8'),
        emissiveIntensity: backlight * 0.24,
      }),
    [backlight],
  );

  const artworkSlot = readSlot(slots, 'artwork');
  const filmMat = useDisposable(() => {
    const tex = artworkSlot.texture;
    const op = artworkSlot.opacity;
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(tex ? '#ffffff' : mixHex('#f6f3ea', '#fff7e2', Math.min(1, backlight * 0.4))),
      map: tex,
      metalness: 0,
      roughness: artworkSlot.roughness,
      clearcoat: 0.08,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: tex,
      emissiveIntensity: tex ? backlight * 0.92 : 0.1 + backlight * 0.46,
      opacity: op,
      transparent: op < 0.999,
      depthWrite: op >= 0.999,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    return mat;
  }, [
    artworkSlot.texture,
    artworkSlot.roughness,
    artworkSlot.opacity,
    backlight,
  ]);

  const glassMat = useDisposable(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: antiGlare ? 0.28 : 0.04,
        metalness: 0,
        transparent: true,
        opacity: 0.16,
        clearcoat: 1,
        clearcoatRoughness: antiGlare ? 0.24 : 0.04,
        envMapIntensity: 2.2,
        depthWrite: false,
      }),
    [antiGlare],
  );

  const heatSinkYs = [-15, -10, -5, 0, 5, 10, 15];

  return (
    <group>
      {/* 重型圆角金属底座：底面位于局部 y = 0 */}
      <mesh geometry={geos.base} material={frameMat} position={[0, BASE_H * 0.5, PIVOT_Z]} castShadow receiveShadow />
      {/* U 型支架底部横撑（嵌入底座与两臂，无外露面共面） */}
      <mesh geometry={geos.crossbar} material={frameMat} position={[0, 2.45, PIVOT_Z]} castShadow receiveShadow />
      {/* 左右立柱支臂与外侧转轴旋钮 */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh
            geometry={geos.arm}
            material={frameMat}
            position={[s * armCenterX, armCenterY, PIVOT_Z]}
            castShadow
            receiveShadow
          />
          <mesh
            geometry={geos.knob}
            material={darkTrimMat}
            position={[s * (armOuterX + 0.3), PIVOT_Y, PIVOT_Z]}
            castShadow
          />
          <mesh
            geometry={geos.bolt}
            material={frameMat}
            position={[s * (armOuterX + 0.68), PIVOT_Y, PIVOT_Z]}
            castShadow
          />
        </group>
      ))}

      {/* 灯箱本体（绕中心转轴俯仰；包络最低 y ≥ 4.5cm，高于底座与横撑） */}
      <group position={[0, PIVOT_Y, PIVOT_Z]} rotation={[THREE.MathUtils.degToRad(-tilt), 0, 0]}>
        {/* 阳极铝主框环（z ∈ [-2, +2]，净内开窗 46 × 46） */}
        <mesh geometry={geos.frame} material={frameMat} castShadow receiveShadow />
        {/* 背部铝后盖（z ∈ [-2.93, -2.03]，与框背留 0.03cm 装配缝） */}
        <mesh geometry={geos.back} material={frameMat} position={[0, 0, -2.48]} castShadow receiveShadow />
        {/* 背部散热筋（前端嵌入后盖 0.04cm） */}
        {heatSinkYs.map((y) => (
          <mesh
            key={y}
            geometry={geos.fin}
            material={frameMat}
            position={[0, y, -3.05]}
            castShadow
            receiveShadow
          />
        ))}
        {/* 两侧转轴轴颈（连接灯箱侧壁与支架臂内孔） */}
        <mesh
          geometry={geos.axle}
          material={darkTrimMat}
          position={[outerHalfW + 0.185, 0, 0]}
        />
        <mesh
          geometry={geos.axle}
          material={darkTrimMat}
          position={[-(outerHalfW + 0.185), 0, 0]}
        />

        {/* 反光底衬（外缘嵌入框内壁，z ∈ [-1.98, -1.54]，与框背 -2.0 和后盖前 -2.03 均错开） */}
        <mesh geometry={geos.reflector} material={reflectorMat} position={[0, 0, -1.76]} receiveShadow />
        {/* 匀光导光板（z ∈ [-1.11, -0.79]，与反光衬间距 0.39cm） */}
        <mesh geometry={geos.diffuser} material={diffuserMat} position={[0, 0, -0.95]} />
        {/* 透光印刷画片（z ∈ [+0.58, +0.62]，外缘 1.1cm 藏入框壁，可见区精确 46×46） */}
        <mesh
          geometry={geos.film}
          material={filmMat}
          position={[0, 0, 0.6]}
          renderOrder={1}
        />
        {/* 前钢化玻璃覆面（z ∈ [+0.98, +1.22]，高于画片 0.36cm、低于框前唇 0.78cm） */}
        <mesh
          geometry={geos.glass}
          material={glassMat}
          position={[0, 0, 1.1]}
          renderOrder={4}
        />
      </group>
    </group>
  );
}

export const LIGHTBOX_MODEL: ModelDefinition = {
  id: 'print-lightbox',
  name: 'Slim LED Lightbox',
  nameZh: '超薄 LED 灯箱',
  category: 'print',
  tags: ['灯箱', 'LED', '发光广告', '海报灯箱', '展厅', '金属边框', '背光'],
  blurb: '匀光背光穿透透光画片与低反玻璃，阳极铝框与 U 型支架让画面像展厅里一样亮起来。',
  defaultTransform: {
    position: [0, 0.04, 0],
    rotation: [0, -14, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 156,
  slots: [
    { id: 'artwork', label: '灯箱画面', accept: 'both', aspect: 1, emissive: true, roughness: 0.32 },
  ],
  params: [
    {
      key: 'frameFinish',
      label: '边框工艺',
      type: 'select',
      default: 'black',
      group: '边框',
      options: [
        { value: 'silver', label: '阳极氧化银' },
        { value: 'black', label: '哑黑铝' },
        { value: 'champagne', label: '香槟金' },
        { value: 'white', label: '哑光白烤漆' },
      ],
    },
    {
      key: 'bezelWidth',
      label: '边框面宽',
      type: 'slider',
      default: 2.8,
      min: 1.4,
      max: 4.8,
      step: 0.1,
      unit: 'cm',
      group: '边框',
    },
    {
      key: 'backlight',
      label: '背光亮度',
      type: 'slider',
      default: 1.15,
      min: 0,
      max: 2.6,
      step: 0.05,
      group: '灯光',
    },
    {
      key: 'tilt',
      label: '面板仰角',
      type: 'slider',
      default: 8,
      min: -5,
      max: 25,
      step: 1,
      unit: '°',
      group: '支架',
    },
    {
      key: 'antiGlare',
      label: '防眩光覆面',
      type: 'toggle',
      default: true,
      group: '面板',
    },
  ],
  Component: Lightbox,
};
