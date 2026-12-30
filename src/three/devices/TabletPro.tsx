/**
 * device-tablet-pro — 13 英寸旗舰平板（含磁吸妙控键盘保护套 + 侧吸手写笔 + 无极支架）
 * 机身尺寸：28.1 × 21.5 × 0.6 cm（横屏），屏幕 4:3
 */

import React, { useMemo } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  CameraLens,
  KeycapDeck,
  SCREEN_LAYER_GAP,
  ScreenPlane,
  boolParam,
  buildKeyboardLayout,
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

const W = 28.1;
const H = 21.5;
const D = 0.6;

const SCREEN_W = 26.4;
const SCREEN_H = 19.8; // 精确 4:3
const SCREEN_R = 0.85;

const BEZEL_D = 0.04;
const BEZEL_FRONT_Z = D / 2 + 0.015;
const SCREEN_Z = BEZEL_FRONT_Z + SCREEN_LAYER_GAP;

const BODY_COLORS: Record<string, string> = {
  'space-black': '#2b2c31',
  silver: '#d4d6da',
  'space-gray': '#6f7278',
  midnight: '#2e3846',
};

const KEYBOARD_ROWS: number[][] = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.4],
  [1.4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1.6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.8],
  [2.1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.3],
  [1, 1, 1, 1.2, 4.8, 1.2, 1, 1, 1, 1.4],
];

function TabletProComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const bodyColor = colorParam(params, 'bodyColor', BODY_COLORS, 'space-black');
  const withKeyboard = boolParam(params, 'withKeyboard', true);
  const withPencil = boolParam(params, 'withPencil', true);
  const standAngle = numParam(params, 'standAngle', 18, 0, 70);
  const screenBrightness = numParam(params, 'screenBrightness', 1, 0, 2);

  const screenTex = slotTexture(slots, 'screen');
  const screenRough = slotRoughness(slots, 'screen', 0.12);

  const bodyMat = usePreset('aluminum', {
    color: bodyColor,
    roughness: 0.26,
    metalness: 0.9,
  });
  const bezelMat = usePhysicalMaterial(
    { color: '#050507', roughness: 0.08, metalness: 0.08, clearcoat: 1 },
    [],
  );
  const folioMat = usePreset('matte-plastic', {
    color: '#1d1d22',
    roughness: 0.72,
    metalness: 0.04,
  });
  const trackpadMat = usePhysicalMaterial(
    { color: '#25262c', roughness: 0.18, metalness: 0.1, clearcoat: 0.9 },
    [],
  );
  const pencilMat = usePreset('ceramic', {
    color: '#f3f0e8',
    roughness: 0.28,
    metalness: 0.02,
  });
  const pencilRingMat = usePreset('titanium', {
    color: '#b8b5ae',
    roughness: 0.25,
    metalness: 0.9,
  });
  const darkMat = useStandardMaterial({ color: '#070709', roughness: 0.6, metalness: 0.1 }, []);

  // 平板机身几何
  const frameGeom = useDisposable(() => createSlabGeometry(W, H, D, 1.05, 0.09, 16, 3), []);
  const bezelGeom = useDisposable(
    () => createSlabGeometry(W - 0.16, H - 0.16, BEZEL_D, 0.98, 0.008, 14, 1),
    [],
  );
  const camPlateauGeom = useDisposable(
    () => createSlabGeometry(1.75, 1.75, 0.18, 0.45, 0.03, 12, 2),
    [],
  );

  // 键盘保护套与手写笔几何
  const kbBaseGeom = useDisposable(
    () => createSlabGeometry(W + 0.3, 21.6, 0.55, 1.1, 0.1, 14, 2),
    [],
  );
  const kbHingeGeom = useDisposable(
    () => new THREE.CylinderGeometry(0.32, 0.32, W - 3.2, 20, 1),
    [],
  );
  const kbBackFlapGeom = useDisposable(
    () => createSlabGeometry(W + 0.2, 15.5, 0.28, 0.8, 0.05, 12, 2),
    [],
  );
  const trackpadGeom = useDisposable(
    () => createSlabGeometry(12.6, 7.2, 0.05, 0.42, 0.01, 12, 1),
    [],
  );
  const kickstandGeom = useDisposable(
    () => createSlabGeometry(16.5, 14.5, 0.32, 0.5, 0.05, 12, 2),
    [],
  );

  const pencilGeoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(0.42, 0.42, 16.6, 24, 1), // 0: 笔身
      new THREE.CylinderGeometry(0.426, 0.426, 0.18, 24, 1), // 1: 金属尾环
      new THREE.ConeGeometry(0.42, 1.15, 24, 1), // 2: 笔尖锥
    ],
    [],
  );

  const miscGeoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(0.11, 0.11, 0.015, 14), // 0: 前摄
      createPillGeometry(0.95, 0.3, 0.06, 0.01, 8), // 1: USB-C
      new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16), // 2: 闪光灯/LiDAR
    ],
    [],
  );

  const keys = useMemo(() => buildKeyboardLayout(25.4, 1.55, 0.16, KEYBOARD_ROWS, 0.58), []);

  // 铰链支点：有键盘时抬升至底座上方并随倾角微微前移，无键盘时落在地面
  const pivotY = withKeyboard ? 1.05 : 0.08;
  const pivotZ = withKeyboard ? -8.6 + standAngle * 0.065 : 1.2;

  return (
    <group>
      {/* 磁吸妙控键盘保护套底座 */}
      {withKeyboard && (
        <group>
          <mesh
            geometry={kbBaseGeom}
            material={folioMat}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.275, 0]}
            castShadow
            receiveShadow
          />
          <KeycapDeck
            keys={keys}
            position={[0, 0.55, -3.6]}
            keyHeight={0.16}
            color="#16161a"
            backlight={0.25}
          />
          <mesh
            geometry={trackpadGeom}
            material={trackpadMat}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.56, 6.3]}
            receiveShadow
          />
          {/* 背部悬浮式转轴与背板支撑 */}
          <mesh
            geometry={kbHingeGeom}
            material={folioMat}
            rotation={[0, 0, Math.PI / 2]}
            position={[0, 0.72, -9.9]}
            castShadow
          />
          <mesh
            geometry={kbBackFlapGeom}
            material={folioMat}
            position={[0, 7.6, -10.2 - Math.sin(deg(standAngle)) * 4.5]}
            rotation={[-deg(standAngle) * 0.85, 0, 0]}
            castShadow
            receiveShadow
          />
        </group>
      )}

      {/* 无键盘时的极简折叠背撑 */}
      {!withKeyboard && standAngle > 2 && (
        <mesh
          geometry={kickstandGeom}
          material={folioMat}
          position={[0, 5.4, pivotZ - 3.8 - Math.sin(deg(standAngle)) * 4.2]}
          rotation={[deg(32), 0, 0]}
          castShadow
          receiveShadow
        />
      )}

      {/* 平板主体（绕底边支点向后仰 standAngle） */}
      <group position={[0, pivotY, pivotZ]} rotation={[-deg(standAngle), 0, 0]}>
        <group position={[0, H / 2, 0]}>
          <mesh geometry={frameGeom} material={bodyMat} castShadow receiveShadow />
          <mesh
            geometry={bezelGeom}
            material={bezelMat}
            position={[0, 0, BEZEL_FRONT_Z - BEZEL_D / 2]}
          />

          {/* 4:3 屏幕（与黑边盖板保持 SCREEN_LAYER_GAP 真实层距） */}
          <ScreenPlane
            width={SCREEN_W}
            height={SCREEN_H}
            radius={SCREEN_R}
            texture={screenTex}
            slot={slots.screen}
            brightness={screenBrightness}
            roughness={screenRough}
            position={[0, 0, SCREEN_Z]}
          />

          {/* 横屏顶边前摄（位于屏幕上方黑边区，贴合盖板正面） */}
          <mesh
            geometry={miscGeoms[0]}
            material={darkMat}
            rotation={[Math.PI / 2, 0, 0]}
            position={[0, H / 2 - 0.42, BEZEL_FRONT_Z + 0.0085]}
          />

          {/* 背部左上角方形单摄 + LiDAR + 闪光灯 */}
          <group position={[-W / 2 + 1.55, H / 2 - 1.55, -D / 2]}>
            <mesh
              geometry={camPlateauGeom}
              material={bodyMat}
              position={[0, 0, -0.08]}
              castShadow
            />
            <CameraLens
              radius={0.48}
              protrusion={0.12}
              ringMaterial={bodyMat}
              position={[-0.32, 0.32, -0.17]}
            />
            <mesh
              geometry={miscGeoms[2]}
              material={darkMat}
              rotation={[Math.PI / 2, 0, 0]}
              position={[0.42, 0.32, -0.18]}
            />
            <mesh
              geometry={miscGeoms[2]}
              material={bezelMat}
              rotation={[Math.PI / 2, 0, 0]}
              position={[0.42, -0.35, -0.18]}
            />
          </group>

          {/* 右侧 USB-C 接口 */}
          <mesh
            geometry={miscGeoms[1]}
            material={darkMat}
            rotation={[0, Math.PI / 2, 0]}
            position={[W / 2 + 0.005, 0, 0]}
          />

          {/* 侧吸手写笔（磁吸于横屏顶部长边） */}
          {withPencil && (
            <group position={[1.2, H / 2 + 0.44, 0]} rotation={[0, 0, Math.PI / 2]}>
              <mesh geometry={pencilGeoms[0]} material={pencilMat} castShadow receiveShadow />
              <mesh
                geometry={pencilGeoms[1]}
                material={pencilRingMat}
                position={[0, 7.6, 0]}
              />
              <mesh
                geometry={pencilGeoms[2]}
                material={pencilMat}
                rotation={[Math.PI, 0, 0]}
                position={[0, -8.875, 0]}
                castShadow
              />
            </group>
          )}
        </group>
      </group>
    </group>
  );
}

export const TABLET_PRO_MODEL: ModelDefinition = {
  id: 'device-tablet-pro',
  name: 'Tablet Pro 13',
  nameZh: '13 英寸平板',
  category: 'device',
  tags: ['平板', 'iPad', '键盘', '手写笔', '4:3'],
  blurb: '摊开一张会发光的速写纸，键盘与笔尖都在等灵感落座。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -15, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 68,
  slots: [
    {
      id: 'screen',
      label: '平板屏幕',
      accept: 'both',
      aspect: 4 / 3,
      emissive: true,
      roughness: 0.12,
    },
  ],
  params: [
    {
      key: 'bodyColor',
      label: '机身配色',
      type: 'select',
      default: 'space-black',
      group: '外观',
      options: [
        { value: 'space-black', label: '深空黑' },
        { value: 'silver', label: '银色' },
        { value: 'space-gray', label: '深空灰' },
        { value: 'midnight', label: '午夜蓝' },
      ],
    },
    {
      key: 'withKeyboard',
      label: '妙控键盘套',
      type: 'toggle',
      default: true,
      group: '配件',
    },
    {
      key: 'withPencil',
      label: '侧吸手写笔',
      type: 'toggle',
      default: true,
      group: '配件',
    },
    {
      key: 'standAngle',
      label: '支架倾角',
      type: 'slider',
      default: 18,
      min: 0,
      max: 70,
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
  Component: TabletProComponent,
};
