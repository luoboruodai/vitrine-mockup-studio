/**
 * device-phone-pro — 旗舰直板手机（全应用默认初始样机）
 * 尺寸：7.6 × 16.0 × 0.85 cm，钛金属直角中框 + 前后玻璃 + 超窄边框 OLED + 三摄模组
 */

import React from 'react';
import * as THREE from 'three';
import type { MaterialPresetId } from '@/three/materials';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  CameraLens,
  SCREEN_LAYER_GAP,
  ScreenPlane,
  boolParam,
  colorParam,
  createPillGeometry,
  createSlabGeometry,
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

const W = 7.6;
const H = 16.0;
const D = 0.85;

const SCREEN_W = 7.22;
const SCREEN_H = (SCREEN_W * 19.5) / 9; // 15.643 cm，精确 9:19.5
const SCREEN_R = 0.8;

const GLASS_D = 0.07;
const GLASS_FRONT_Z = D / 2 + 0.02;
const ISLAND_D = 0.018;

const BODY_COLORS: Record<string, string> = {
  'titanium-natural': '#9d968b',
  'space-black': '#2a2b30',
  'desert-gold': '#c5a585',
  'mist-blue': '#7d90a4',
  burgundy: '#5c232c',
};

const BACK_TINTS: Record<string, string> = {
  'titanium-natural': '#8e887e',
  'space-black': '#1e1f24',
  'desert-gold': '#b59476',
  'mist-blue': '#6e8094',
  burgundy: '#4a1b23',
};

const FINISH_PRESET: Record<string, MaterialPresetId> = {
  titanium: 'titanium',
  aluminum: 'aluminum',
  glass: 'glass',
};

const FINISH_PROPS: Record<string, { roughness: number; metalness: number; clearcoat?: number }> = {
  titanium: { roughness: 0.32, metalness: 0.92 },
  aluminum: { roughness: 0.24, metalness: 0.88 },
  glass: { roughness: 0.1, metalness: 0.06, clearcoat: 1 },
};

function PhoneProComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const colorKey = strParam(params, 'bodyColor', 'titanium-natural');
  const finish = strParam(params, 'finish', 'titanium');
  const bodyColor = colorParam(params, 'bodyColor', BODY_COLORS, 'titanium-natural');
  const backTint = BACK_TINTS[colorKey] ?? bodyColor;
  const screenBrightness = numParam(params, 'screenBrightness', 1, 0, 2);
  const cameraBump = numParam(params, 'cameraBump', 0.75, 0, 1);
  const showButtons = boolParam(params, 'showButtons', true);

  const screenTex = slotTexture(slots, 'screen');
  const screenRough = slotRoughness(slots, 'screen', 0.12);

  const finishCfg = FINISH_PROPS[finish] ?? FINISH_PROPS.titanium;
  const frameMat = usePreset(FINISH_PRESET[finish] ?? 'titanium', {
    color: bodyColor,
    roughness: finishCfg.roughness,
    metalness: finishCfg.metalness,
    clearcoat: finishCfg.clearcoat,
  });

  const frontGlassMat = usePhysicalMaterial(
    {
      color: '#050507',
      roughness: 0.06,
      metalness: 0.06,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      ior: 1.52,
      envMapIntensity: 1.25,
    },
    [],
  );

  const backGlassMat = usePhysicalMaterial(
    {
      color: backTint,
      roughness: 0.34,
      metalness: 0.1,
      clearcoat: 0.75,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.15,
    },
    [backTint],
  );

  const darkDetailMat = useStandardMaterial(
    { color: '#070709', roughness: 0.6, metalness: 0.15 },
    [],
  );
  const islandMat = usePhysicalMaterial(
    { color: '#020203', roughness: 0.12, metalness: 0.05, clearcoat: 1 },
    [],
  );
  const flashMat = useStandardMaterial(
    {
      color: '#f7eed8',
      roughness: 0.3,
      metalness: 0,
      emissive: new THREE.Color('#fff3d1'),
      emissiveIntensity: 0.22,
    },
    [],
  );
  const antennaMat = useStandardMaterial(
    { color: finish === 'glass' ? '#3a3b40' : '#6f6a63', roughness: 0.65, metalness: 0.1 },
    [finish],
  );

  // 核心机身与玻璃几何
  const frameGeom = useDisposable(() => createSlabGeometry(W, H, D, 0.98, 0.14, 20, 4), []);
  const frontGlassGeom = useDisposable(
    () => createSlabGeometry(W - 0.22, H - 0.22, GLASS_D, 0.88, 0.015, 18, 2),
    [],
  );
  const backGlassGeom = useDisposable(
    () => createSlabGeometry(W - 0.24, H - 0.24, 0.07, 0.88, 0.015, 18, 2),
    [],
  );
  const islandGeom = useDisposable(() => createPillGeometry(1.88, 0.52, ISLAND_D, 0.004, 12), []);
  const earpieceGeom = useDisposable(() => createPillGeometry(1.15, 0.05, 0.01, 0, 6), []);
  const frontCamGeom = useDisposable(
    () => new THREE.CylinderGeometry(0.11, 0.11, 0.012, 16),
    [],
  );

  // 摄像头台阶随 cameraBump 变化
  const plateauDepth = 0.05 + 0.21 * cameraBump;
  const lensProtrusion = 0.04 + 0.27 * cameraBump;
  const plateauGeom = useDisposable(
    () => createSlabGeometry(3.36, 3.52, plateauDepth, 0.76, 0.04, 18, 3),
    [plateauDepth],
  );

  const flashGeom = useDisposable(() => new THREE.CylinderGeometry(0.25, 0.25, 0.05, 20), []);
  const lidarGeom = useDisposable(() => new THREE.CylinderGeometry(0.2, 0.2, 0.05, 18), []);
  const micGeom = useDisposable(() => new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), []);

  // 侧边按键与底部开孔
  const buttonGeoms = useDisposableList(
    () => [
      createPillGeometry(0.22, 0.62, 0.1, 0.02, 8), // 0: 操作按钮
      createPillGeometry(0.24, 1.08, 0.1, 0.02, 8), // 1: 音量+
      createPillGeometry(0.24, 1.08, 0.1, 0.02, 8), // 2: 音量-
      createPillGeometry(0.24, 1.68, 0.1, 0.02, 8), // 3: 电源键
      createPillGeometry(0.2, 1.18, 0.04, 0.008, 8), // 4: 相机控制键
      createPillGeometry(0.92, 0.28, 0.014, 0.003, 8), // 5: USB-C 接口（微凸 0.09mm，避免共面且不插地）
      new THREE.CylinderGeometry(0.052, 0.052, 0.014, 12), // 6: 扬声器孔
      createPillGeometry(0.16, 1.32, 0.025, 0.004, 8), // 7: SIM 卡槽
      createSlabGeometry(0.08, 0.06, D * 0.86, 0.01, 0, 4, 0), // 8: 天线注塑条
    ],
    [],
  );

  const screenZ = GLASS_FRONT_Z + SCREEN_LAYER_GAP;
  const plateauZ = -D / 2 - plateauDepth / 2 + 0.01;
  const lensBaseZ = -D / 2 - plateauDepth + 0.01;
  const camCX = 1.82;
  const camCY = 5.8;

  return (
    <group position={[0, H / 2 + 0.012, 0]}>
      {/* 钛金属直角中框 */}
      <mesh geometry={frameGeom} material={frameMat} castShadow receiveShadow />

      {/* 前后玻璃盖板 */}
      <mesh
        geometry={frontGlassGeom}
        material={frontGlassMat}
        position={[0, 0, GLASS_FRONT_Z - GLASS_D / 2]}
        receiveShadow
      />
      <mesh
        geometry={backGlassGeom}
        material={backGlassMat}
        position={[0, 0, -(D / 2 - 0.015)]}
        castShadow
        receiveShadow
      />

      {/* 超窄边框 OLED 屏幕（独立 mesh，+Z 法线，0..1 UV） */}
      <ScreenPlane
        width={SCREEN_W}
        height={SCREEN_H}
        radius={SCREEN_R}
        texture={screenTex}
        slot={slots.screen}
        brightness={screenBrightness}
        roughness={screenRough}
        position={[0, 0, screenZ]}
      />

      {/* 灵动岛 + 前摄 + 顶部微缝听筒（均位于屏幕前方真实高度，不共面穿插） */}
      <mesh
        geometry={islandGeom}
        material={islandMat}
        position={[0, SCREEN_H / 2 - 0.62, screenZ + ISLAND_D / 2 + 0.004]}
      />
      <mesh
        geometry={frontCamGeom}
        material={darkDetailMat}
        rotation={[Math.PI / 2, 0, 0]}
        position={[0.52, SCREEN_H / 2 - 0.62, screenZ + ISLAND_D + 0.011]}
      />
      <mesh
        geometry={earpieceGeom}
        material={darkDetailMat}
        position={[0, H / 2 - 0.09, GLASS_FRONT_Z + 0.006]}
      />

      {/* 背部三摄模组（凸起台阶 + 三枚蓝宝石镜片 + 闪光灯 + LiDAR） */}
      <group position={[camCX, camCY, 0]}>
        <mesh
          geometry={plateauGeom}
          material={backGlassMat}
          position={[0, 0, plateauZ]}
          castShadow
          receiveShadow
        />
        {/* 外列上下双摄 + 内列中长焦 */}
        <CameraLens
          radius={0.68}
          protrusion={lensProtrusion}
          ringMaterial={frameMat}
          position={[-0.74, 0.8, lensBaseZ]}
        />
        <CameraLens
          radius={0.68}
          protrusion={lensProtrusion}
          ringMaterial={frameMat}
          position={[-0.74, -0.8, lensBaseZ]}
        />
        <CameraLens
          radius={0.68}
          protrusion={lensProtrusion}
          ringMaterial={frameMat}
          position={[0.78, 0, lensBaseZ]}
        />
        {/* 闪光灯 / LiDAR 置于右列上下角，与前述三枚镜圈保留真实净距 */}
        <mesh
          geometry={flashGeom}
          material={flashMat}
          rotation={[Math.PI / 2, 0, 0]}
          position={[0.92, 1.12, lensBaseZ - 0.015]}
        />
        <mesh
          geometry={lidarGeom}
          material={darkDetailMat}
          rotation={[Math.PI / 2, 0, 0]}
          position={[0.92, -1.12, lensBaseZ - 0.015]}
        />
        <mesh
          geometry={micGeom}
          material={darkDetailMat}
          rotation={[Math.PI / 2, 0, 0]}
          position={[0, 1.34, lensBaseZ - 0.01]}
        />
      </group>

      {/* 侧边按键、天线与底部接口细节 */}
      {showButtons && (
        <group>
          {/* 左侧：操作按钮 + 音量加减 + SIM 卡槽 */}
          <mesh
            geometry={buttonGeoms[0]}
            material={frameMat}
            rotation={[0, Math.PI / 2, 0]}
            position={[-W / 2 - 0.02, 4.55, 0]}
            castShadow
          />
          <mesh
            geometry={buttonGeoms[1]}
            material={frameMat}
            rotation={[0, Math.PI / 2, 0]}
            position={[-W / 2 - 0.02, 3.15, 0]}
            castShadow
          />
          <mesh
            geometry={buttonGeoms[2]}
            material={frameMat}
            rotation={[0, Math.PI / 2, 0]}
            position={[-W / 2 - 0.02, 1.65, 0]}
            castShadow
          />
          <mesh
            geometry={buttonGeoms[7]}
            material={antennaMat}
            rotation={[0, Math.PI / 2, 0]}
            position={[-W / 2 - 0.005, -4.6, 0]}
          />

          {/* 右侧：电源键 + 相机控制电容条 */}
          <mesh
            geometry={buttonGeoms[3]}
            material={frameMat}
            rotation={[0, Math.PI / 2, 0]}
            position={[W / 2 + 0.02, 2.55, 0]}
            castShadow
          />
          <mesh
            geometry={buttonGeoms[4]}
            material={islandMat}
            rotation={[0, Math.PI / 2, 0]}
            position={[W / 2 + 0.008, -3.1, 0]}
          />

          {/* 底部：USB-C + 左右扬声器阵列 */}
          <mesh
            geometry={buttonGeoms[5]}
            material={darkDetailMat}
            rotation={[Math.PI / 2, 0, 0]}
            position={[0, -H / 2 - 0.002, 0]}
          />
          {[-2.35, -2.08, -1.81, -1.54, -1.27, 1.27, 1.54, 1.81, 2.08, 2.35].map((x) => (
            <mesh
              key={x}
              geometry={buttonGeoms[6]}
              material={darkDetailMat}
              position={[x, -H / 2 - 0.002, 0]}
            />
          ))}

          {/* 上下天线注塑条 */}
          {[-2.15, 2.15].map((x) => (
            <React.Fragment key={x}>
              <mesh
                geometry={buttonGeoms[8]}
                material={antennaMat}
                position={[x, H / 2 - 0.022, 0]}
              />
              <mesh
                geometry={buttonGeoms[8]}
                material={antennaMat}
                position={[x, -H / 2 + 0.022, 0]}
              />
            </React.Fragment>
          ))}
        </group>
      )}
    </group>
  );
}

export const PHONE_PRO_MODEL: ModelDefinition = {
  id: 'device-phone-pro',
  name: 'Phone Pro',
  nameZh: '旗舰直板手机',
  category: 'device',
  tags: ['手机', '旗舰', 'iPhone', '钛金属', 'OLED', '默认'],
  blurb: '钛金属冷冽切边与三摄蓝宝石，留给界面一块午夜画廊。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -18, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 38,
  slots: [
    {
      id: 'screen',
      label: '主屏幕',
      accept: 'both',
      aspect: 9 / 19.5,
      emissive: true,
      roughness: 0.12,
    },
  ],
  params: [
    {
      key: 'bodyColor',
      label: '机身配色',
      type: 'select',
      default: 'titanium-natural',
      group: '外观',
      options: [
        { value: 'titanium-natural', label: '钛原色' },
        { value: 'space-black', label: '深空黑' },
        { value: 'desert-gold', label: '沙漠金' },
        { value: 'mist-blue', label: '雾蓝' },
        { value: 'burgundy', label: '勃艮第红' },
      ],
    },
    {
      key: 'finish',
      label: '中框材质',
      type: 'select',
      default: 'titanium',
      group: '外观',
      options: [
        { value: 'titanium', label: '钛金属' },
        { value: 'aluminum', label: '铝合金' },
        { value: 'glass', label: '玻璃' },
      ],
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
    {
      key: 'cameraBump',
      label: '镜头凸起',
      type: 'slider',
      default: 0.75,
      min: 0,
      max: 1,
      step: 0.05,
      group: '结构',
    },
    {
      key: 'showButtons',
      label: '侧键与开孔',
      type: 'toggle',
      default: true,
      group: '结构',
    },
  ],
  Component: PhoneProComponent,
};
