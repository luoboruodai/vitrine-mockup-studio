/**
 * device-laptop-pro — 14 英寸专业笔记本
 * 机身尺寸：31.3 × 22.1 × 1.6 cm（合盖），一体成型铝合金 + 下沉式转轴 + 背光键盘 + 屏幕刘海
 */

import React, { useMemo } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  KeycapDeck,
  SCREEN_LAYER_GAP,
  ScreenPlane,
  buildKeyboardLayout,
  colorParam,
  createPillGeometry,
  createSlabGeometry,
  deg,
  numParam,
  slotRoughness,
  slotTexture,
  strParam,
  useDisposable,
  useDisposableList,
  usePhysicalMaterial,
  usePreset,
  useStandardMaterial,
} from './shared';

const W = 31.3;
const BASE_D = 22.1;
const FOOT_H = 0.06;
const BASE_H = 1.04;
const BASE_TOP = FOOT_H + BASE_H; // 1.10
const LID_H = 21.0;
const LID_D = 0.38;
const HINGE_Y = 1.2;
const HINGE_Z = -10.2;

const SCREEN_W = 30.2;
const SCREEN_H = (SCREEN_W * 10) / 16; // 18.875 cm，精确 16:10
const SCREEN_Y = 10.82;

const LID_BEZEL_D = 0.04;
const LID_BEZEL_FRONT_Z = 0.035;
const SCREEN_Z = LID_BEZEL_FRONT_Z + SCREEN_LAYER_GAP;
const NOTCH_D = 0.016;

const BODY_COLORS: Record<string, string> = {
  'space-black': '#2c2d32',
  silver: '#d6d8dc',
  starlight: '#e3dacb',
};

const TRACKPAD_COLORS: Record<string, string> = {
  'space-black': '#242529',
  silver: '#cfd1d5',
  starlight: '#dbd2c3',
};

const LAPTOP_ROWS: number[][] = [
  [1.2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.4],
  [1.4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1.65, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.75],
  [2.2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.2],
  [1, 1, 1, 1.25, 4.9, 1.25, 1, 1, 1, 1.5],
];

function LaptopProComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const lidAngle = numParam(params, 'lidAngle', 105, 0, 125);
  const colorKey = strParam(params, 'bodyColor', 'space-black');
  const bodyColor = colorParam(params, 'bodyColor', BODY_COLORS, 'space-black');
  const trackpadColor = TRACKPAD_COLORS[colorKey] ?? bodyColor;
  const keyboardBacklight = numParam(params, 'keyboardBacklight', 0.35, 0, 1);
  const screenBrightness = numParam(params, 'screenBrightness', 1, 0, 2);

  const screenTex = slotTexture(slots, 'screen');
  const screenRough = slotRoughness(slots, 'screen', 0.14);

  const bodyMat = usePreset('aluminum', {
    color: bodyColor,
    roughness: 0.27,
    metalness: 0.9,
  });
  const trackpadMat = usePhysicalMaterial(
    {
      color: trackpadColor,
      roughness: 0.16,
      metalness: 0.35,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    },
    [trackpadColor],
  );
  const bezelMat = usePhysicalMaterial(
    { color: '#050507', roughness: 0.08, metalness: 0.08, clearcoat: 1 },
    [],
  );
  const darkMat = useStandardMaterial({ color: '#0a0a0d', roughness: 0.7, metalness: 0.1 }, []);
  const rubberMat = useStandardMaterial({ color: '#121215', roughness: 0.9, metalness: 0 }, []);
  const notchMat = usePhysicalMaterial(
    { color: '#020203', roughness: 0.1, metalness: 0.05, clearcoat: 1 },
    [],
  );

  // 底座与顶盖几何
  const baseGeom = useDisposable(
    () => createSlabGeometry(W, BASE_D, BASE_H, 1.05, 0.14, 18, 3),
    [],
  );
  const wellGeom = useDisposable(
    () => createSlabGeometry(28.8, 11.4, 0.05, 0.4, 0.01, 10, 1),
    [],
  );
  const speakerGeom = useDisposable(
    () => createSlabGeometry(1.05, 10.8, 0.03, 0.25, 0.005, 8, 1),
    [],
  );
  const trackpadGeom = useDisposable(
    () => createSlabGeometry(15.0, 9.0, 0.04, 0.45, 0.008, 14, 1),
    [],
  );
  const scoopGeom = useDisposable(() => createPillGeometry(4.2, 0.22, 0.08, 0.015, 10), []);

  const lidShellGeom = useDisposable(
    () => createSlabGeometry(W, LID_H, LID_D, 0.95, 0.07, 18, 3),
    [],
  );
  const lidBezelGeom = useDisposable(
    () => createSlabGeometry(W - 0.35, LID_H - 0.35, LID_BEZEL_D, 0.78, 0.006, 18, 1),
    [],
  );
  const notchGeom = useDisposable(
    () => createSlabGeometry(3.1, 0.68, NOTCH_D, 0.18, 0.003, 10, 1),
    [],
  );

  const detailGeoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(0.62, 0.62, FOOT_H, 18, 1), // 0: 防滑脚垫
      new THREE.CylinderGeometry(0.22, 0.22, 24.5, 20, 1), // 1: 下沉式转轴
      new THREE.CylinderGeometry(0.085, 0.085, 0.012, 14), // 2: 刘海摄像头
      createPillGeometry(0.85, 0.26, 0.05, 0.008, 8), // 3: USB-C 雷雳口
      createPillGeometry(1.35, 0.28, 0.05, 0.008, 8), // 4: HDMI / SD 槽
      new THREE.CylinderGeometry(0.18, 0.18, 0.05, 14), // 5: 3.5mm 耳机孔
    ],
    [],
  );

  const keys = useMemo(() => buildKeyboardLayout(25.8, 1.62, 0.16, LAPTOP_ROWS, 0.52), []);

  // lidAngle=0 → 合盖平躺（+90°），lidAngle=90 → 垂直（0°），lidAngle=125 → 后仰（-35°）
  const lidRotX = deg(90 - lidAngle);

  return (
    <group>
      {/* 一体成型铝合金底座 */}
      <mesh
        geometry={baseGeom}
        material={bodyMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, FOOT_H + BASE_H / 2, 0]}
        castShadow
        receiveShadow
      />

      {/* 四枚防滑脚垫（底部 y = 0） */}
      {[
        [-12.2, -7.8],
        [12.2, -7.8],
        [-12.2, 7.8],
        [12.2, 7.8],
      ].map(([x, z]) => (
        <mesh
          key={`${x}:${z}`}
          geometry={detailGeoms[0]}
          material={rubberMat}
          position={[x, FOOT_H / 2, z]}
          receiveShadow
        />
      ))}

      {/* 键盘凹槽与左右扬声器网孔带 */}
      <mesh
        geometry={wellGeom}
        material={darkMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, BASE_TOP - 0.01, -3.2]}
        receiveShadow
      />
      <mesh
        geometry={speakerGeom}
        material={darkMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[-14.15, BASE_TOP + 0.005, -3.2]}
      />
      <mesh
        geometry={speakerGeom}
        material={darkMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[14.15, BASE_TOP + 0.005, -3.2]}
      />

      {/* 程序化暗色键帽阵列 + 可调背光 */}
      <KeycapDeck
        keys={keys}
        position={[0, BASE_TOP - 0.04, -3.2]}
        keyHeight={0.12}
        color="#141418"
        backlight={keyboardBacklight}
      />

      {/* 大面积力度触控板 */}
      <mesh
        geometry={trackpadGeom}
        material={trackpadMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, BASE_TOP + 0.008, 5.85]}
        receiveShadow
      />

      {/* 前缘开合凹槽 */}
      <mesh
        geometry={scoopGeom}
        material={darkMat}
        rotation={[Math.PI / 2, 0, 0]}
        position={[0, BASE_TOP - 0.08, BASE_D / 2 + 0.005]}
      />

      {/* 下沉式转轴 */}
      <mesh
        geometry={detailGeoms[1]}
        material={darkMat}
        rotation={[0, 0, Math.PI / 2]}
        position={[0, BASE_TOP - 0.02, HINGE_Z - 0.15]}
        castShadow
      />

      {/* 左右侧接口细节 */}
      <group>
        <mesh
          geometry={detailGeoms[3]}
          material={darkMat}
          rotation={[0, 0, Math.PI / 2]}
          position={[-W / 2 - 0.004, 0.62, -5.8]}
        />
        <mesh
          geometry={detailGeoms[3]}
          material={darkMat}
          rotation={[0, 0, Math.PI / 2]}
          position={[-W / 2 - 0.004, 0.62, -4.3]}
        />
        <mesh
          geometry={detailGeoms[5]}
          material={darkMat}
          rotation={[0, 0, Math.PI / 2]}
          position={[-W / 2 - 0.004, 0.62, -2.4]}
        />
        <mesh
          geometry={detailGeoms[4]}
          material={darkMat}
          rotation={[0, 0, Math.PI / 2]}
          position={[W / 2 + 0.004, 0.62, -5.6]}
        />
        <mesh
          geometry={detailGeoms[4]}
          material={darkMat}
          rotation={[0, 0, Math.PI / 2]}
          position={[W / 2 + 0.004, 0.62, -3.2]}
        />
      </group>

      {/* 屏幕顶盖总成（绕后部下沉转轴开合） */}
      <group position={[0, HINGE_Y, HINGE_Z]} rotation={[lidRotX, 0, 0]}>
        <mesh
          geometry={lidShellGeom}
          material={bodyMat}
          position={[0, LID_H / 2, -LID_D / 2]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={lidBezelGeom}
          material={bezelMat}
          position={[0, LID_H / 2, LID_BEZEL_FRONT_Z - LID_BEZEL_D / 2]}
          receiveShadow
        />

        {/* 16:10 Liquid Retina 屏幕（独立 mesh，+Z 法线，0..1 UV，高于黑边 SCREEN_LAYER_GAP） */}
        <ScreenPlane
          width={SCREEN_W}
          height={SCREEN_H}
          radius={0.42}
          texture={screenTex}
          slot={slots.screen}
          brightness={screenBrightness}
          roughness={screenRough}
          position={[0, SCREEN_Y, SCREEN_Z]}
        />

        {/* 顶部屏幕刘海与摄像头（真实厚度位于屏幕前方，靠深度测试自然遮挡） */}
        <mesh
          geometry={notchGeom}
          material={notchMat}
          position={[0, SCREEN_Y + SCREEN_H / 2 - 0.34, SCREEN_Z + NOTCH_D / 2 + 0.004]}
        />
        <mesh
          geometry={detailGeoms[2]}
          material={darkMat}
          rotation={[Math.PI / 2, 0, 0]}
          position={[0, SCREEN_Y + SCREEN_H / 2 - 0.34, SCREEN_Z + NOTCH_D + 0.012]}
        />
      </group>
    </group>
  );
}

export const LAPTOP_PRO_MODEL: ModelDefinition = {
  id: 'device-laptop-pro',
  name: 'Laptop Pro 14',
  nameZh: '14 英寸笔记本',
  category: 'device',
  tags: ['笔记本', 'MacBook', '电脑', '键盘背光', '16:10'],
  blurb: '一体切削的铝合金工作台，背光亮起时像深夜还开着门的画廊。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -20, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 76,
  slots: [
    {
      id: 'screen',
      label: '笔记本屏幕',
      accept: 'both',
      aspect: 16 / 10,
      emissive: true,
      roughness: 0.14,
    },
  ],
  params: [
    {
      key: 'lidAngle',
      label: '开合角度',
      type: 'slider',
      default: 105,
      min: 0,
      max: 125,
      step: 1,
      unit: '°',
      group: '结构',
    },
    {
      key: 'bodyColor',
      label: '机身配色',
      type: 'select',
      default: 'space-black',
      group: '外观',
      options: [
        { value: 'space-black', label: '深空黑' },
        { value: 'silver', label: '银色' },
        { value: 'starlight', label: '星光色' },
      ],
    },
    {
      key: 'keyboardBacklight',
      label: '键盘背光',
      type: 'slider',
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.05,
      group: '屏幕',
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
  Component: LaptopProComponent,
};
