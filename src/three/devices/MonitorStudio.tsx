/**
 * device-monitor-studio — 27 英寸 5K 显示器
 * 超薄铝合金机身 + 一体 L 型铝支架 + 圆角底座，屏幕 16:9，支持升降与俯仰
 */

import React from 'react';
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  SCREEN_LAYER_GAP,
  ScreenPlane,
  colorParam,
  createPillGeometry,
  createSlabGeometry,
  deg,
  numParam,
  slotRoughness,
  slotTexture,
  useDisposable,
  useDisposableList,
  usePhysicalMaterial,
  usePreset,
  useStandardMaterial,
} from './shared';

const SCREEN_W = 59.73;
const SCREEN_H = (SCREEN_W * 9) / 16; // 33.598 cm，精确 16:9
const PANEL_W = 62.0;
const PANEL_H = 35.8;
const PANEL_D = 1.8;

const GLASS_D = 0.05;
const GLASS_FRONT_Z = PANEL_D / 2 + 0.015;
const SCREEN_Z = GLASS_FRONT_Z + SCREEN_LAYER_GAP;

const BASE_W = 22.0;
const BASE_D = 18.0;
const PAD_H = 0.08;
const BASE_H = 0.72;
const BASE_TOP = PAD_H + BASE_H; // 0.80

const BODY_COLORS: Record<string, string> = {
  silver: '#d5d7db',
  'space-gray': '#6d7076',
  'space-black': '#2b2c31',
};

/** 构建一体成型 L 型铝支架（YZ 侧轮廓沿 X 挤出，宽 5.6 cm） */
function createLStandGeometry(riserTopY: number): THREE.BufferGeometry {
  const armW = 5.6;
  const footY0 = BASE_TOP - 0.08;
  const footY1 = BASE_TOP + 0.72;
  const heelZ = -2.4;
  const frontZ = 6.4;
  const riserB = -0.58;
  const riserF = 0.48;
  const topY = Math.max(footY1 + 4, riserTopY - 0.12);
  const s = new THREE.Shape();
  s.moveTo(heelZ, footY0);
  s.lineTo(frontZ - 0.4, footY0);
  s.quadraticCurveTo(frontZ, footY0, frontZ, footY0 + 0.4);
  s.lineTo(frontZ, footY1 - 0.15);
  s.quadraticCurveTo(frontZ, footY1, frontZ - 0.15, footY1);
  s.lineTo(riserF + 0.45, footY1);
  s.quadraticCurveTo(riserF, footY1, riserF, footY1 + 0.45);
  s.lineTo(riserF, topY - 0.2);
  s.quadraticCurveTo(riserF, topY, riserF - 0.2, topY);
  s.lineTo(riserB + 0.2, topY);
  s.quadraticCurveTo(riserB, topY, riserB, topY - 0.2);
  s.lineTo(riserB, footY1 + 0.45);
  s.quadraticCurveTo(riserB, footY1, riserB - 0.45, footY1);
  s.lineTo(heelZ + 0.2, footY1);
  s.quadraticCurveTo(heelZ, footY1, heelZ, footY1 - 0.2);
  s.closePath();
  const b = 0.12;
  const raw = new THREE.ExtrudeGeometry(s, {
    depth: armW - 2 * b,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: 0,
    bevelSegments: 3,
    curveSegments: 12,
    steps: 1,
  });
  raw.rotateY(-Math.PI / 2); // shape X 直接对应局部 Z（相对铰链轴的前后偏移）
  raw.computeBoundingBox();
  const cx = (raw.boundingBox!.min.x + raw.boundingBox!.max.x) * 0.5;
  raw.translate(-cx, 0, 0);
  const smoothed = toCreasedNormals(raw, Math.PI / 3);
  if (smoothed !== raw) raw.dispose();
  const n = smoothed.getAttribute('position').count;
  const seq = new Uint32Array(n);
  for (let i = 0; i < n; i++) seq[i] = i;
  smoothed.setIndex(new THREE.BufferAttribute(seq, 1));
  smoothed.computeBoundingBox();
  smoothed.computeBoundingSphere();
  return smoothed;
}

function MonitorStudioComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const bodyColor = colorParam(params, 'bodyColor', BODY_COLORS, 'silver');
  const height = numParam(params, 'height', 14, 8, 25);
  const tiltAngle = numParam(params, 'tiltAngle', 5, -10, 20);
  const screenBrightness = numParam(params, 'screenBrightness', 1, 0, 2);

  const screenTex = slotTexture(slots, 'screen');
  const screenRough = slotRoughness(slots, 'screen', 0.1);

  const bodyMat = usePreset('aluminum', {
    color: bodyColor,
    roughness: 0.26,
    metalness: 0.92,
  });
  const bezelMat = usePhysicalMaterial(
    { color: '#050507', roughness: 0.07, metalness: 0.08, clearcoat: 1 },
    [],
  );
  const darkMat = useStandardMaterial({ color: '#0a0a0d', roughness: 0.72, metalness: 0.12 }, []);

  // 显示器几何
  const panelGeom = useDisposable(
    () => createSlabGeometry(PANEL_W, PANEL_H, PANEL_D, 1.1, 0.22, 22, 4),
    [],
  );
  const frontGlassGeom = useDisposable(
    () => createSlabGeometry(PANEL_W - 0.24, PANEL_H - 0.24, GLASS_D, 0.98, 0.01, 20, 1),
    [],
  );
  const baseGeom = useDisposable(
    () => createSlabGeometry(BASE_W, BASE_D, BASE_H, 1.6, 0.14, 18, 3),
    [],
  );
  const padGeom = useDisposable(
    () => createSlabGeometry(BASE_W - 0.8, BASE_D - 0.8, PAD_H, 1.4, 0.01, 14, 1),
    [],
  );

  const detailGeoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(0.55, 0.55, 6.2, 24, 1), // 0: 俯仰铰链轴
      createSlabGeometry(5.2, 6.8, 0.9, 0.25, 0.05, 12, 2), // 1: 背部支架连接座（桥接铰链筒与面板背）
      new THREE.CylinderGeometry(0.14, 0.14, 0.016, 16), // 2: 顶边前摄
      createPillGeometry(0.95, 0.34, 0.08, 0.01, 8), // 3: 雷雳/USB-C 接口
    ],
    [],
  );

  // 面板中心高度与铰链位置
  const panelCenterY = BASE_TOP + height + PANEL_H / 2;
  const hingeY = panelCenterY - 1.6;
  const hingeZ = -PANEL_D / 2 - 0.95;

  const standGeom = useDisposable(() => createLStandGeometry(hingeY), [hingeY]);

  return (
    <group>
      {/* 底部防滑垫 + 圆角铝合金底座（底部 y = 0） */}
      <mesh
        geometry={padGeom}
        material={darkMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, PAD_H / 2, 0]}
        receiveShadow
      />
      <mesh
        geometry={baseGeom}
        material={bodyMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, PAD_H + BASE_H / 2, 0]}
        castShadow
        receiveShadow
      />

      {/* L 型一体铝支架 */}
      <mesh geometry={standGeom} material={bodyMat} castShadow receiveShadow />

      {/* 俯仰铰链轴 */}
      <mesh
        geometry={detailGeoms[0]}
        material={bodyMat}
        rotation={[0, 0, Math.PI / 2]}
        position={[0, hingeY, hingeZ]}
        castShadow
      />

      {/* 显示器面板总成（绕铰链轴俯仰 tiltAngle） */}
      <group position={[0, hingeY, hingeZ]} rotation={[-deg(tiltAngle), 0, 0]}>
        {/* 面板中心相对铰链的偏移 */}
        <group position={[0, 1.6, -hingeZ]}>
          <mesh geometry={panelGeom} material={bodyMat} castShadow receiveShadow />
          <mesh
            geometry={frontGlassGeom}
            material={bezelMat}
            position={[0, 0, GLASS_FRONT_Z - GLASS_D / 2]}
            receiveShadow
          />

          {/* 27 英寸 5K 屏幕（16:9，独立 mesh，+Z 法线，0..1 UV） */}
          <ScreenPlane
            width={SCREEN_W}
            height={SCREEN_H}
            radius={0.45}
            texture={screenTex}
            slot={slots.screen}
            brightness={screenBrightness}
            roughness={screenRough}
            position={[0, 0, SCREEN_Z]}
            curveSegments={12}
          />

          {/* 顶边居中摄像头（位于屏幕上方边框区，贴合玻璃正面） */}
          <mesh
            geometry={detailGeoms[2]}
            material={darkMat}
            rotation={[Math.PI / 2, 0, 0]}
            position={[0, PANEL_H / 2 - 0.54, GLASS_FRONT_Z + 0.009]}
          />

          {/* 背部支架连接座 */}
          <mesh
            geometry={detailGeoms[1]}
            material={bodyMat}
            position={[0, -1.6, -1.215]}
            castShadow
          />

          {/* 背部右下雷雳 / USB-C 接口组 */}
          {[-1.8, -0.6, 0.6, 1.8].map((dx) => (
            <mesh
              key={dx}
              geometry={detailGeoms[3]}
              material={darkMat}
              position={[PANEL_W / 2 - 5.5 + dx, -PANEL_H / 2 + 3.4, -PANEL_D / 2 - 0.01]}
            />
          ))}
        </group>
      </group>
    </group>
  );
}

export const MONITOR_STUDIO_MODEL: ModelDefinition = {
  id: 'device-monitor-studio',
  name: 'Studio Monitor 27',
  nameZh: '27 英寸 5K 显示器',
  category: 'device',
  tags: ['显示器', '5K', 'Studio Display', '桌面', '16:9'],
  blurb: '一整块悬浮的 5K 光窗，用 L 型铝脚稳稳托住整张数字画布。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -18, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 150,
  slots: [
    {
      id: 'screen',
      label: '显示器屏幕',
      accept: 'both',
      aspect: 16 / 9,
      emissive: true,
      roughness: 0.1,
    },
  ],
  params: [
    {
      key: 'bodyColor',
      label: '机身配色',
      type: 'select',
      default: 'silver',
      group: '外观',
      options: [
        { value: 'silver', label: '银色' },
        { value: 'space-gray', label: '深空灰' },
        { value: 'space-black', label: '深空黑' },
      ],
    },
    {
      key: 'height',
      label: '支架高度',
      type: 'slider',
      default: 14,
      min: 8,
      max: 25,
      step: 0.5,
      unit: 'cm',
      group: '结构',
    },
    {
      key: 'tiltAngle',
      label: '俯仰角度',
      type: 'slider',
      default: 5,
      min: -10,
      max: 20,
      step: 1,
      unit: '°',
      group: '结构',
    },
    {
      key: 'screenBrightness',
      label: '屏幕亮度',
      type: 'slider',
      default: 1,
      min: 0,
      max: 2,
      step: 0.05,
      group: '屏幕',
    },
  ],
  Component: MonitorStudioComponent,
};
