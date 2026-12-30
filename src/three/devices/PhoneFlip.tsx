/**
 * device-phone-flip — 竖向翻盖手机（上下两段铰链）
 * 展开尺寸：7.2 × 16.6 × 0.68 cm，foldAngle 0° 展开 ↔ 180° 完全合拢
 */

import React from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  CameraLens,
  SCREEN_LAYER_GAP,
  ScreenPlane,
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

const W = 7.2;
const HH = 8.3; // 单段高度
const D = 0.68;
const BEZEL_D = 0.04;
const BEZEL_FRONT_Z = D / 2 + 0.015;
const MAIN_SCREEN_Z = BEZEL_FRONT_Z + SCREEN_LAYER_GAP;
// 铰链轴较内屏面前置 0.02 cm：0° 展开时上下内屏共面平整，180° 合拢时上下内屏净距 0.04 cm 不穿插
const HINGE_Z = MAIN_SCREEN_Z + 0.02;
const COVER_BEZEL_D = 0.03;
const COVER_BEZEL_FACE_Z = 0.008;
const COVER_SCREEN_LOCAL_Z = COVER_BEZEL_FACE_Z + SCREEN_LAYER_GAP;

const MAIN_W = 6.9;
const MAIN_HALF_H = 8.05; // 展开后 6.9 × 16.1 = 9:21
const COVER_W = 5.6;
const COVER_H = 3.4;

const BODY_COLORS: Record<string, string> = {
  cream: '#efe6d8',
  graphite: '#35373d',
  mint: '#a9d6c3',
  sakura: '#e8b4bd',
};

function PhoneFlipComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const foldAngle = numParam(params, 'foldAngle', 45, 0, 180);
  const bodyColor = colorParam(params, 'bodyColor', BODY_COLORS, 'cream');
  const finish = strParam(params, 'finish', 'glass');
  const screenBrightness = numParam(params, 'screenBrightness', 1, 0, 2);

  const coverTex = slotTexture(slots, 'coverScreen');
  const mainTex = slotTexture(slots, 'mainScreen');
  const coverRough = slotRoughness(slots, 'coverScreen', 0.12);
  const mainRough = slotRoughness(slots, 'mainScreen', 0.14);

  const frameMat = usePreset('aluminum', {
    color: bodyColor,
    roughness: 0.22,
    metalness: 0.88,
  });
  const shellMat = usePhysicalMaterial(
    finish === 'glass'
      ? {
          color: bodyColor,
          roughness: 0.14,
          metalness: 0.05,
          clearcoat: 1,
          clearcoatRoughness: 0.06,
        }
      : {
          color: bodyColor,
          roughness: 0.32,
          metalness: 0.78,
          clearcoat: 0.2,
        },
    [bodyColor, finish],
  );
  const bezelMat = usePhysicalMaterial(
    { color: '#050507', roughness: 0.09, metalness: 0.08, clearcoat: 1 },
    [],
  );
  const darkMat = useStandardMaterial({ color: '#070709', roughness: 0.6, metalness: 0.1 }, []);
  const flashMat = useStandardMaterial(
    {
      color: '#f7eed8',
      roughness: 0.3,
      emissive: new THREE.Color('#fff3d1'),
      emissiveIntensity: 0.2,
    },
    [],
  );

  // 下段圆角（四角圆润，铰链侧由转轴遮盖）
  const lowerFrameGeom = useDisposable(() => createSlabGeometry(W, HH, D, 0.92, 0.1, 18, 3), []);
  const upperFrameGeom = useDisposable(() => createSlabGeometry(W, HH, D, 0.92, 0.1, 18, 3), []);
  const halfBezelGeom = useDisposable(
    () => createSlabGeometry(W - 0.16, HH - 0.12, BEZEL_D, 0.84, 0.008, 16, 1),
    [],
  );
  const halfBackGeom = useDisposable(
    () => createSlabGeometry(W - 0.18, HH - 0.16, 0.04, 0.84, 0.008, 16, 1),
    [],
  );
  const coverBezelGeom = useDisposable(
    () => createSlabGeometry(COVER_W + 0.24, COVER_H + 0.24, COVER_BEZEL_D, 0.62, 0.006, 14, 1),
    [],
  );

  const detailGeoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(0.2, 0.2, 4.4, 22, 1), // 0: 铰链轴
      createPillGeometry(0.22, 1.5, 0.09, 0.02, 8), // 1: 电源键
      createPillGeometry(0.22, 1.0, 0.09, 0.02, 8), // 2: 音量键
      new THREE.CylinderGeometry(0.09, 0.09, 0.012, 14), // 3: 前摄挖孔
      new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16), // 4: 闪光灯
    ],
    [],
  );

  const rad = deg(foldAngle);

  return (
    <group>
      {/* 下段机身（静止，底部落在 y = 0） */}
      <group position={[0, HH / 2, 0]}>
        <mesh geometry={lowerFrameGeom} material={frameMat} castShadow receiveShadow />
        <mesh
          geometry={halfBezelGeom}
          material={bezelMat}
          position={[0, -0.04, BEZEL_FRONT_Z - BEZEL_D / 2]}
        />
        <mesh
          geometry={halfBackGeom}
          material={shellMat}
          position={[0, -0.04, -(D / 2 - 0.005)]}
          castShadow
          receiveShadow
        />
        {/* 内大屏 · 下半（UV v ∈ [0, 0.5]） */}
        <ScreenPlane
          width={MAIN_W}
          height={MAIN_HALF_H}
          radius={0.45}
          texture={mainTex}
          brightness={screenBrightness}
          roughness={mainRough}
          slot={slots.mainScreen}
          vMin={0}
          vMax={0.5}
          position={[0, -0.04, MAIN_SCREEN_Z]}
        />
        {/* 侧键 */}
        <mesh
          geometry={detailGeoms[1]}
          material={frameMat}
          rotation={[0, Math.PI / 2, 0]}
          position={[W / 2 + 0.02, 1.4, 0]}
          castShadow
        />
        <mesh
          geometry={detailGeoms[2]}
          material={frameMat}
          rotation={[0, Math.PI / 2, 0]}
          position={[W / 2 + 0.02, 2.85, 0]}
          castShadow
        />
      </group>

      {/* 中央铰链 */}
      <mesh
        geometry={detailGeoms[0]}
        material={frameMat}
        rotation={[0, 0, Math.PI / 2]}
        position={[0, HH, 0.16]}
        castShadow
      />

      {/* 上段机身（绕铰链轴 X 正向旋转：0° 展开直立 → 180° 向前翻折合拢） */}
      <group position={[0, HH, HINGE_Z]} rotation={[rad, 0, 0]}>
        <group position={[0, HH / 2, -HINGE_Z]}>
          <mesh geometry={upperFrameGeom} material={frameMat} castShadow receiveShadow />
          <mesh
            geometry={halfBezelGeom}
            material={bezelMat}
            position={[0, 0.04, BEZEL_FRONT_Z - BEZEL_D / 2]}
          />
          <mesh
            geometry={halfBackGeom}
            material={shellMat}
            position={[0, 0.04, -(D / 2 - 0.005)]}
            castShadow
            receiveShadow
          />

          {/* 内大屏 · 上半（UV v ∈ [0.5, 1]） */}
          <ScreenPlane
            width={MAIN_W}
            height={MAIN_HALF_H}
            radius={0.45}
            texture={mainTex}
            brightness={screenBrightness}
            roughness={mainRough}
            slot={slots.mainScreen}
            vMin={0.5}
            vMax={1}
            position={[0, 0.04, MAIN_SCREEN_Z]}
          />
          {/* 内屏顶部前摄挖孔 */}
          <mesh
            geometry={detailGeoms[3]}
            material={darkMat}
            rotation={[Math.PI / 2, 0, 0]}
            position={[0, HH / 2 - 0.42, MAIN_SCREEN_Z + 0.01]}
          />

          {/*
            外小屏（coverScreen）：位于上段背面靠铰链处。
            使用 rotation=[π, 0, 0]：展开时朝 -Z，合拢（父组再转 π）后严格正立朝 +Z、无上下颠倒与镜像。
          */}
          <group position={[0, -HH / 2 + 2.4, -(D / 2 + 0.012)]} rotation={[Math.PI, 0, 0]}>
            <mesh
              geometry={coverBezelGeom}
              material={bezelMat}
              position={[0, 0, COVER_BEZEL_FACE_Z - COVER_BEZEL_D / 2]}
            />
            <ScreenPlane
              width={COVER_W}
              height={COVER_H}
              radius={0.5}
              texture={coverTex}
              slot={slots.coverScreen}
              brightness={screenBrightness}
              roughness={coverRough}
              position={[0, 0, COVER_SCREEN_LOCAL_Z]}
            />
          </group>

          {/* 外屏旁双摄与闪光灯（同样按合拢态正立排布） */}
          <group position={[0, -HH / 2 + 5.1, -D / 2]} rotation={[Math.PI, 0, 0]}>
            <CameraLens
              radius={0.52}
              protrusion={0.14}
              ringMaterial={frameMat}
              facing="front"
              position={[-0.85, 0, 0.01]}
            />
            <CameraLens
              radius={0.52}
              protrusion={0.14}
              ringMaterial={frameMat}
              facing="front"
              position={[0.85, 0, 0.01]}
            />
            <mesh
              geometry={detailGeoms[4]}
              material={flashMat}
              rotation={[Math.PI / 2, 0, 0]}
              position={[1.75, 0, 0.02]}
            />
          </group>
        </group>
      </group>
    </group>
  );
}

export const PHONE_FLIP_MODEL: ModelDefinition = {
  id: 'device-phone-flip',
  name: 'Phone Flip',
  nameZh: '竖向翻盖手机',
  category: 'device',
  tags: ['翻盖', '折叠屏', '手机', '复古未来', '外屏'],
  blurb: '咔哒一声合上半块粉饼盒，外屏留下一句未发送的独白。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -15, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 40,
  slots: [
    {
      id: 'coverScreen',
      label: '外屏小窗',
      accept: 'both',
      aspect: COVER_W / COVER_H,
      emissive: true,
      roughness: 0.12,
    },
    {
      id: 'mainScreen',
      label: '内大屏',
      accept: 'both',
      aspect: 9 / 21,
      emissive: true,
      roughness: 0.14,
    },
  ],
  params: [
    {
      key: 'foldAngle',
      label: '翻折角度',
      type: 'slider',
      default: 45,
      min: 0,
      max: 180,
      step: 1,
      unit: '°',
      group: '结构',
    },
    {
      key: 'bodyColor',
      label: '机身配色',
      type: 'select',
      default: 'cream',
      group: '外观',
      options: [
        { value: 'cream', label: '奶油' },
        { value: 'graphite', label: '石墨' },
        { value: 'mint', label: '薄荷' },
        { value: 'sakura', label: '樱粉' },
      ],
    },
    {
      key: 'finish',
      label: '背板质感',
      type: 'select',
      default: 'glass',
      group: '外观',
      options: [
        { value: 'glass', label: '玻璃' },
        { value: 'aluminum', label: '铝合金' },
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
  ],
  Component: PhoneFlipComponent,
};
