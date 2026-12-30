/**
 * device-phone-duo — 横向内折双屏手机（书本式折叠屏）
 * 展开尺寸：约 14.8 × 15.6 × 0.52 cm，foldAngle 0° 展开平躺 ↔ 175° 接近合拢
 */

import React from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  CameraLens,
  SCREEN_LAYER_GAP,
  ScreenPlane,
  boolParam,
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

const HALF_W = 7.3;
const H = 15.6;
const D = 0.52;
const HINGE_GAP = 0.08;
const WING_OFFSET = HINGE_GAP + HALF_W / 2; // 3.73

const INNER_W = 7.12;
const INNER_H = 15.2;
const OUTER_W = 6.95;
const OUTER_H = (OUTER_W * 19.5) / 9; // 15.058 cm，9:19.5

const BEZEL_D = 0.04;
const BEZEL_FRONT_Z = D / 2 + 0.015;
const SCREEN_Z = BEZEL_FRONT_Z + SCREEN_LAYER_GAP;

const BODY_COLORS: Record<string, string> = {
  obsidian: '#26272c',
  'titanium-gray': '#8b8a86',
  ivory: '#e5dfd4',
  pine: '#3f5e54',
};

function PhoneDuoComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const foldAngle = numParam(params, 'foldAngle', 35, 0, 175);
  const bodyColor = colorParam(params, 'bodyColor', BODY_COLORS, 'obsidian');
  const screenBrightness = numParam(params, 'screenBrightness', 1, 0, 2);
  const showHinge = boolParam(params, 'showHinge', true);

  const outerTex = slotTexture(slots, 'outerScreen');
  const innerTex = slotTexture(slots, 'innerScreen');
  const outerRough = slotRoughness(slots, 'outerScreen', 0.12);
  const innerRough = slotRoughness(slots, 'innerScreen', 0.16);

  const halfRad = deg(foldAngle / 2);

  const frameMat = usePreset('titanium', {
    color: bodyColor,
    roughness: 0.28,
    metalness: 0.9,
  });
  const backGlassMat = usePhysicalMaterial(
    {
      color: bodyColor,
      roughness: 0.34,
      metalness: 0.14,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    },
    [bodyColor],
  );
  const bezelMat = usePhysicalMaterial(
    { color: '#050507', roughness: 0.1, metalness: 0.08, clearcoat: 1 },
    [],
  );
  const hingeMat = usePreset('brushed-metal', {
    color: bodyColor,
    roughness: 0.22,
    metalness: 0.95,
  });
  const darkMat = useStandardMaterial({ color: '#070709', roughness: 0.6, metalness: 0.1 }, []);

  // 单侧机身（直角边靠铰链、圆角边在外侧，用整体圆角薄板即可，铰链处由转轴遮盖）
  const wingFrameGeom = useDisposable(
    () => createSlabGeometry(HALF_W, H, D, 0.88, 0.09, 18, 3),
    [],
  );
  const wingBezelGeom = useDisposable(
    () => createSlabGeometry(HALF_W - 0.16, H - 0.18, BEZEL_D, 0.8, 0.008, 16, 1),
    [],
  );
  const wingBackGeom = useDisposable(
    () => createSlabGeometry(HALF_W - 0.18, H - 0.2, BEZEL_D, 0.8, 0.008, 16, 1),
    [],
  );

  // 铰链与细节
  const detailGeoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(0.24, 0.24, H - 0.6, 24, 1), // 0: 铰链主轴
      new THREE.CylinderGeometry(0.28, 0.28, 0.18, 24, 1), // 1: 铰链端盖
      createPillGeometry(1.35, 4.6, 0.18, 0.03, 12), // 2: 后置三摄胶囊岛
      createPillGeometry(0.22, 1.5, 0.09, 0.02, 8), // 3: 侧边电源键
      createPillGeometry(0.22, 0.95, 0.09, 0.02, 8), // 4: 音量键
      new THREE.CylinderGeometry(0.09, 0.09, 0.012, 14), // 5: 前摄挖孔
    ],
    [],
  );

  return (
    <group position={[0, H / 2, 0]}>
      {/* 中央铰链脊柱 */}
      {showHinge && (
        <group position={[0, 0, -0.16]}>
          <mesh geometry={detailGeoms[0]} material={hingeMat} castShadow receiveShadow />
          <mesh
            geometry={detailGeoms[1]}
            material={frameMat}
            position={[0, (H - 0.5) / 2, 0]}
          />
          <mesh
            geometry={detailGeoms[1]}
            material={frameMat}
            position={[0, -(H - 0.5) / 2, 0]}
          />
        </group>
      )}

      {/* 左翼（绕 Y 轴负向旋转，内屏朝 +Z） */}
      <group rotation={[0, -halfRad, 0]}>
        <group position={[-WING_OFFSET, 0, 0]}>
          <mesh geometry={wingFrameGeom} material={frameMat} castShadow receiveShadow />
          <mesh
            geometry={wingBezelGeom}
            material={bezelMat}
            position={[0, 0, BEZEL_FRONT_Z - BEZEL_D / 2]}
          />
          <mesh
            geometry={wingBackGeom}
            material={backGlassMat}
            position={[0, 0, -(BEZEL_FRONT_Z - BEZEL_D / 2)]}
            castShadow
            receiveShadow
          />
          {/* 展开内屏 · 左半（UV u ∈ [0, 0.5]） */}
          <ScreenPlane
            width={INNER_W}
            height={INNER_H}
            radius={0.55}
            texture={innerTex}
            slot={slots.innerScreen}
            brightness={screenBrightness}
            roughness={innerRough}
            uMin={0}
            uMax={0.5}
            position={[0.02, 0, SCREEN_Z]}
          />
          {/* 背部竖排三摄模组 */}
          <group position={[-1.85, 4.4, -D / 2]}>
            <mesh
              geometry={detailGeoms[2]}
              material={frameMat}
              position={[0, 0, -0.07]}
              castShadow
            />
            <CameraLens
              radius={0.46}
              protrusion={0.12}
              ringMaterial={hingeMat}
              position={[0, 1.42, -0.16]}
            />
            <CameraLens
              radius={0.46}
              protrusion={0.12}
              ringMaterial={hingeMat}
              position={[0, 0, -0.16]}
            />
            <CameraLens
              radius={0.46}
              protrusion={0.12}
              ringMaterial={hingeMat}
              position={[0, -1.42, -0.16]}
            />
          </group>
        </group>
      </group>

      {/* 右翼（绕 Y 轴正向旋转，内屏朝 +Z，背面承载外屏） */}
      <group rotation={[0, halfRad, 0]}>
        <group position={[WING_OFFSET, 0, 0]}>
          <mesh geometry={wingFrameGeom} material={frameMat} castShadow receiveShadow />
          <mesh
            geometry={wingBezelGeom}
            material={bezelMat}
            position={[0, 0, BEZEL_FRONT_Z - BEZEL_D / 2]}
          />
          <mesh
            geometry={wingBackGeom}
            material={bezelMat}
            position={[0, 0, -(BEZEL_FRONT_Z - BEZEL_D / 2)]}
            castShadow
            receiveShadow
          />
          {/* 展开内屏 · 右半（UV u ∈ [0.5, 1]） */}
          <ScreenPlane
            width={INNER_W}
            height={INNER_H}
            radius={0.55}
            texture={innerTex}
            slot={slots.innerScreen}
            brightness={screenBrightness}
            roughness={innerRough}
            uMin={0.5}
            uMax={1}
            position={[-0.02, 0, SCREEN_Z]}
          />
          {/* 内屏右上角前摄挖孔 */}
          <mesh
            geometry={detailGeoms[5]}
            material={darkMat}
            rotation={[Math.PI / 2, 0, 0]}
            position={[2.55, INNER_H / 2 - 0.48, SCREEN_Z + 0.01]}
          />
          {/* 外屏（位于右翼背面，绕 Y 旋转 180° 使从背面正视时左→右为 u: 0→1，无镜像） */}
          <ScreenPlane
            width={OUTER_W}
            height={OUTER_H}
            radius={0.78}
            texture={outerTex}
            slot={slots.outerScreen}
            brightness={screenBrightness}
            roughness={outerRough}
            position={[0, 0, -SCREEN_Z]}
            rotation={[0, Math.PI, 0]}
          />
          {/* 外屏前摄挖孔（沿 -Z 朝外凸出，位于外屏前方） */}
          <mesh
            geometry={detailGeoms[5]}
            material={darkMat}
            rotation={[Math.PI / 2, 0, 0]}
            position={[0, OUTER_H / 2 - 0.52, -(SCREEN_Z + 0.01)]}
          />
          {/* 外侧电源键与音量键 */}
          <mesh
            geometry={detailGeoms[3]}
            material={frameMat}
            rotation={[0, Math.PI / 2, 0]}
            position={[HALF_W / 2 + 0.02, 2.6, 0]}
            castShadow
          />
          <mesh
            geometry={detailGeoms[4]}
            material={frameMat}
            rotation={[0, Math.PI / 2, 0]}
            position={[HALF_W / 2 + 0.02, 4.15, 0]}
            castShadow
          />
        </group>
      </group>
    </group>
  );
}

export const PHONE_DUO_MODEL: ModelDefinition = {
  id: 'device-phone-duo',
  name: 'Phone Duo',
  nameZh: '横向折叠双屏手机',
  category: 'device',
  tags: ['折叠屏', '双屏', '手机', '铰链', '平板手机'],
  blurb: '像翻开一本口袋画册，内外两块屏幕随铰链呼吸开合。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -15, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 38,
  slots: [
    {
      id: 'outerScreen',
      label: '外屏',
      accept: 'both',
      aspect: 9 / 19.5,
      emissive: true,
      roughness: 0.12,
    },
    {
      id: 'innerScreen',
      label: '展开内屏',
      accept: 'both',
      aspect: 14.24 / 15.2,
      emissive: true,
      roughness: 0.16,
    },
  ],
  params: [
    {
      key: 'foldAngle',
      label: '折叠角度',
      type: 'slider',
      default: 35,
      min: 0,
      max: 175,
      step: 1,
      unit: '°',
      group: '结构',
    },
    {
      key: 'bodyColor',
      label: '机身配色',
      type: 'select',
      default: 'obsidian',
      group: '外观',
      options: [
        { value: 'obsidian', label: '曜石黑' },
        { value: 'titanium-gray', label: '钛灰' },
        { value: 'ivory', label: '象牙白' },
        { value: 'pine', label: '松石绿' },
      ],
    },
    {
      key: 'showHinge',
      label: '显示铰链',
      type: 'toggle',
      default: true,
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
  Component: PhoneDuoComponent,
};
