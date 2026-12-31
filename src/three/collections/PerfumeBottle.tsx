/**
 * pack-perfume-bottle — 方形厚底玻璃香水瓶（金属按压喷头 + 正标贴图）
 *
 * 结构（几何与取景包围盒共享 commercialShapes.ts 的 buildPerfumeParts）：
 * - 一体厚壁方形玻璃容器：外圆角方身 → 圆弧肩过渡 → 圆颈瓶口，含内壁与内腔底面，
 *   底部保留 1.4–2.4cm 实心厚玻璃底（Beer-Lambert 吸收折射）；
 * - 内腔香水液体独立旋转体（凹液面弯月面，与内腔壁/底保持同心净隙不共面）；
 * - 金属卡扣圈（与瓶颈留 0.05cm 装配隙）、台盘、按压头、喷嘴凸台与内凹喷孔；
 * - 正标支持「厚纸不干胶（带底纸层与空气隙）」与「玻璃直印」两种工艺，绝不与玻璃面共面。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  glassMaterial,
  liquidMaterial,
  metalMaterial,
  mixHex,
  paperMaterial,
  plasticMaterial,
  slotSurfaceMaterial,
} from '../packaging/shared/materials';
import { getRoundedRectAlpha } from '../packaging/shared/textures';
import { boolParam, numParam, readSlot, strParam } from '../packaging/shared/params';
import { PERFUME_SLOT_ASPECT, buildPerfumeParts } from './commercialShapes';
import { useDisposable, useDisposableRecord, useModelParts } from './hooks';

interface MetalSpec {
  color: string;
  roughness: number;
  metalness: number;
  anisotropy?: number;
}

const METAL_FINISHES: Record<string, MetalSpec> = {
  gold: { color: '#e3c28d', roughness: 0.17, metalness: 1, anisotropy: 0.38 },
  silver: { color: '#dfe3e8', roughness: 0.14, metalness: 1, anisotropy: 0.4 },
  rose: { color: '#e2b098', roughness: 0.19, metalness: 1, anisotropy: 0.3 },
  gunmetal: { color: '#3b3d44', roughness: 0.32, metalness: 0.86 },
};

export function PerfumeBottle({ params, slots }: ModelRenderProps): JSX.Element {
  const glassFinish = strParam(params, 'glassFinish', 'clear');
  const glassTint = strParam(params, 'glassTint', '#eef4f2');
  const liquidColor = strParam(params, 'liquidColor', '#e8b45c');
  const metalFinish = strParam(params, 'metalFinish', 'gold');
  const labelStyle = strParam(params, 'labelStyle', 'sticker');
  const isSticker = labelStyle === 'sticker';

  const metalSpec = METAL_FINISHES[metalFinish] ?? METAL_FINISHES.gold;
  const labelRadius = Math.max(0, Math.min(0.3, numParam(params, 'labelRadius', 0.05)));
  const labelView = readSlot(slots, 'label');

  // 几何部件依赖全部造型/尺寸参数
  const parts = useModelParts(
    () => buildPerfumeParts(params),
    [
      numParam(params, 'width', 8),
      numParam(params, 'height', 14),
      numParam(params, 'baseThickness', 2),
      numParam(params, 'fillLevel', 0.72),
      boolParam(params, 'withCap', false),
      labelStyle,
    ],
  );

  const materials = useDisposableRecord<Record<string, THREE.Material>>(
    () => {
      const glassMat =
        glassFinish === 'frosted'
          ? glassMaterial({
              color: mixHex(glassTint, '#ffffff', 0.42),
              attenuationColor: glassTint,
              attenuationDistance: 7,
              thickness: 1.6,
              frosted: true,
              transmission: 0.88,
              roughness: 0.32,
              ior: 1.5,
            })
          : glassMaterial({
              color: '#ffffff',
              attenuationColor: glassTint,
              attenuationDistance: 9,
              thickness: 2.1,
              transmission: 0.98,
              roughness: 0.035,
              ior: 1.52,
              dispersion: 0.16,
            });

      const liquidMat = liquidMaterial({
        color: liquidColor,
        attenuationDistance: 3.2,
      });
      liquidMat.ior = 1.36;

      const makeMetal = (extraRough = 0) =>
        metalMaterial({
          color: metalSpec.color,
          roughness: Math.min(0.8, metalSpec.roughness + extraRough),
          metalness: metalSpec.metalness,
          anisotropy: metalSpec.anisotropy,
          clearcoat: 0.22,
        });

      const capMat = makeMetal(0.05);
      capMat.clearcoat = 0.3;

      const artRadius = Math.max(labelRadius, labelView.cornerRadius);
      const artMat = slotSurfaceMaterial({
        texture: labelView.texture,
        roughness: isSticker ? Math.min(0.85, labelView.roughness + 0.12) : labelView.roughness,
        fallbackRoughness: isSticker ? 0.74 : 0.4,
        metalness: 0,
        clearcoat: !isSticker && glassFinish !== 'frosted' ? 0.3 : 0.06,
        opacity: labelView.opacity,
        alphaMap: artRadius > 0.001 ? getRoundedRectAlpha(artRadius, PERFUME_SLOT_ASPECT) : null,
        fallbackColor: isSticker ? '#f6f2e8' : mixHex(glassTint, '#ffffff', 0.72),
        polygonOffset: true,
      });

      return {
        glass: glassMat,
        liquid: liquidMat,
        metal: makeMetal(),
        dark: plasticMaterial({ color: '#161619', roughness: 0.66, clearcoat: 0.04 }),
        cap: capMat,
        labelCard: paperMaterial({ color: '#f6f2e8', roughness: 0.78, bumpScale: 0.01 }),
        labelArt: artMat,
      };
    },
    [
      glassFinish,
      glassTint,
      liquidColor,
      metalSpec,
      isSticker,
      glassFinish === 'frosted',
      labelRadius,
      labelView.texture,
      labelView.roughness,
      labelView.opacity,
      labelView.cornerRadius,
    ],
  );

  return (
    <group>
      {parts.map((part) => (
        <mesh
          key={part.key}
          geometry={part.geometry}
          material={materials[part.materialKey]}
          castShadow={part.castShadow ?? false}
          receiveShadow={part.receiveShadow ?? false}
          renderOrder={part.renderOrder ?? 0}
        />
      ))}
    </group>
  );
}

export const PERFUME_BOTTLE_MODEL: ModelDefinition = {
  id: 'pack-perfume-bottle',
  name: 'Square Glass Perfume Flacon',
  nameZh: '方形厚底香水瓶',
  category: 'packaging',
  tags: ['香水', '香水瓶', '方形瓶', '厚底玻璃', '金属喷头', '香氛', '香精', '正标', '个护包装'],
  blurb: '厚底玻璃折射香液色泽，金属按压喷头配独立正标，适合香氛品牌提案。',
  defaultTransform: {
    position: [0, 0.03, 0],
    rotation: [0, -18, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 46,
  slots: [
    {
      id: 'label',
      label: '正面标签',
      accept: 'image',
      aspect: PERFUME_SLOT_ASPECT,
      roughness: 0.48,
    },
  ],
  params: [
    {
      key: 'width',
      label: '瓶身宽度',
      type: 'slider',
      default: 8,
      min: 6.6,
      max: 10,
      step: 0.1,
      unit: 'cm',
      group: '瓶身',
    },
    {
      key: 'height',
      label: '整体高度',
      type: 'slider',
      default: 14,
      min: 13.4,
      max: 17,
      step: 0.1,
      unit: 'cm',
      group: '瓶身',
    },
    {
      key: 'baseThickness',
      label: '厚底玻璃',
      type: 'slider',
      default: 2,
      min: 1.4,
      max: 2.4,
      step: 0.05,
      unit: 'cm',
      group: '瓶身',
    },
    {
      key: 'glassFinish',
      label: '玻璃工艺',
      type: 'select',
      default: 'clear',
      group: '材质',
      options: [
        { value: 'clear', label: '高透水晶玻璃' },
        { value: 'frosted', label: '柔雾磨砂玻璃' },
      ],
    },
    { key: 'glassTint', label: '玻璃色泽', type: 'color', default: '#eef4f2', group: '材质' },
    { key: 'liquidColor', label: '香水液色', type: 'color', default: '#e8b45c', group: '液体' },
    {
      key: 'fillLevel',
      label: '液位高度',
      type: 'slider',
      default: 0.72,
      min: 0.2,
      max: 0.92,
      step: 0.02,
      group: '液体',
    },
    {
      key: 'metalFinish',
      label: '金属喷头',
      type: 'select',
      default: 'gold',
      group: '喷头',
      options: [
        { value: 'gold', label: '香槟金' },
        { value: 'silver', label: '亮银' },
        { value: 'rose', label: '玫瑰金' },
        { value: 'gunmetal', label: '哑光枪黑' },
      ],
    },
    { key: 'withCap', label: '方形金属外盖', type: 'toggle', default: false, group: '喷头' },
    {
      key: 'labelStyle',
      label: '标签工艺',
      type: 'select',
      default: 'sticker',
      group: '标签',
      options: [
        { value: 'sticker', label: '不干胶厚纸标（带纸边）' },
        { value: 'direct', label: '瓶身直印（无白边）' },
      ],
    },
    {
      key: 'labelRadius',
      label: '标签圆角',
      type: 'slider',
      default: 0.05,
      min: 0,
      max: 0.15,
      step: 0.01,
      group: '标签',
    },
  ],
  Component: PerfumeBottle,
};
