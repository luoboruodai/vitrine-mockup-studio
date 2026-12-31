/**
 * print-magazine-cover — 立式杂志封面陈列（封面 + 书脊 + 封底 + 微微翻页）
 *
 * 区别于既有 print-magazine-open（平铺摊开跨页）与 print-book-hardcover（圆背精装厚书）：
 * - 立式方脊胶装期刊：独立方脊包、封面板、封底板与 12 页实厚空气隙内页纸叠（带封面飘口与裁切错落）；
 * - 封面与 3 张内飘页绕各自铰链按递增开角微启并带页角卷曲，形成自然「微微翻页」扇面；
 * - 封面/书脊/封底 3 个独立贴图槽位，均沿基材真实法线外移留隙（封面窗严格 3:4，书脊默认 1:15）；
 * - 后仰陈列角对旋转后的全部真实顶点最低点归一化到局部 y=0，任意角度底边不插地。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  paperMaterial,
  plasticMaterial,
  slotSurfaceMaterial,
} from '../packaging/shared/materials';
import { numParam, readSlot, strParam } from '../packaging/shared/params';
import {
  MAGAZINE_COVER_ASPECT,
  MAGAZINE_SPINE_ASPECT,
  buildMagazineParts,
} from './commercialShapes';
import { useDisposableRecord, useModelParts } from './hooks';

const PAGE_HEX: Record<string, string> = {
  coated: '#f8f7f3',
  cream: '#f1eadb',
  recycled: '#e3ded2',
};

function makeCoverBoardMaterial(finish: string, color: string): THREE.MeshPhysicalMaterial {
  switch (finish) {
    case 'matte':
      return paperMaterial({ color, roughness: 0.68, bumpScale: 0.01 });
    case 'soft':
      return plasticMaterial({ color, roughness: 0.6, clearcoat: 0.06, sheen: 0.3 });
    case 'uncoated':
      return paperMaterial({ color, roughness: 0.9, bumpScale: 0.018 });
    case 'gloss':
    default:
      return plasticMaterial({ color, roughness: 0.24, clearcoat: 0.5 });
  }
}

export function MagazineCover({ params, slots }: ModelRenderProps): JSX.Element {
  const coverFinish = strParam(params, 'coverFinish', 'gloss');
  const coverColor = strParam(params, 'coverColor', '#efece5');
  const paperTone = strParam(params, 'paperTone', 'coated');
  const pageHex = PAGE_HEX[paperTone] ?? PAGE_HEX.coated;

  const parts = useModelParts(
    () => buildMagazineParts(params),
    [
      numParam(params, 'width', 22.5),
      numParam(params, 'height', 30),
      numParam(params, 'spineThickness', 2),
      numParam(params, 'openAngle', 8),
      numParam(params, 'pageCurl', 0.32),
      numParam(params, 'leanBack', 5),
    ],
  );

  const coverView = readSlot(slots, 'cover');
  const spineView = readSlot(slots, 'spine');
  const backView = readSlot(slots, 'back');

  const materials = useDisposableRecord<Record<string, THREE.Material>>(
    () => {
      const printRough =
        coverFinish === 'gloss'
          ? 0.26
          : coverFinish === 'matte'
            ? 0.64
            : coverFinish === 'soft'
              ? 0.58
              : 0.86;
      const makeArt = (view: ReturnType<typeof readSlot>) =>
        slotSurfaceMaterial({
          texture: view.texture,
          roughness: printRough,
          fallbackRoughness: printRough,
          metalness: 0,
          clearcoat: coverFinish === 'gloss' ? 0.42 : coverFinish === 'matte' ? 0.06 : 0.12,
          opacity: view.opacity,
          fallbackColor: coverColor,
          polygonOffset: true,
        });

      return {
        coverOuter: makeCoverBoardMaterial(coverFinish, coverColor),
        frontCover: makeCoverBoardMaterial(coverFinish, coverColor),
        pages: paperMaterial({ color: pageHex, roughness: 0.8, bumpScale: 0.007 }),
        coverArt: makeArt(coverView),
        spineArt: makeArt(spineView),
        backArt: makeArt(backView),
      };
    },
    [
      coverFinish,
      coverColor,
      pageHex,
      coverView.texture,
      coverView.opacity,
      spineView.texture,
      spineView.opacity,
      backView.texture,
      backView.opacity,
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

export const MAGAZINE_COVER_MODEL: ModelDefinition = {
  id: 'print-magazine-cover',
  name: 'Standing Magazine Cover Display',
  nameZh: '立式杂志封面陈列',
  category: 'print',
  tags: ['杂志', '封面', '书脊', '期刊', '翻页', '时尚杂志', '画册', '立放杂志', '品牌刊物'],
  blurb: '方脊立式胶装杂志带真实纸叠切口与微启翻页，封面、书脊、封底三处独立贴图。',
  defaultTransform: {
    position: [0, 0.04, 0],
    rotation: [0, 18, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 89,
  slots: [
    { id: 'cover', label: '封面贴图', accept: 'image', aspect: MAGAZINE_COVER_ASPECT, roughness: 0.32 },
    { id: 'spine', label: '书脊贴图', accept: 'image', aspect: MAGAZINE_SPINE_ASPECT, roughness: 0.34 },
    { id: 'back', label: '封底贴图', accept: 'image', aspect: MAGAZINE_COVER_ASPECT, roughness: 0.32 },
  ],
  params: [
    {
      key: 'width',
      label: '封面宽度',
      type: 'slider',
      default: 22.5,
      min: 18,
      max: 26,
      step: 0.5,
      unit: 'cm',
      group: '尺寸',
    },
    {
      key: 'height',
      label: '封面高度',
      type: 'slider',
      default: 30,
      min: 24,
      max: 34,
      step: 0.5,
      unit: 'cm',
      group: '尺寸',
    },
    {
      key: 'spineThickness',
      label: '书脊厚度',
      type: 'slider',
      default: 2,
      min: 1.2,
      max: 3.2,
      step: 0.1,
      unit: 'cm',
      group: '结构',
    },
    {
      key: 'openAngle',
      label: '封面微启角',
      type: 'slider',
      default: 8,
      min: 0,
      max: 24,
      step: 0.5,
      unit: '°',
      group: '翻页',
    },
    {
      key: 'pageCurl',
      label: '页角卷曲度',
      type: 'slider',
      default: 0.32,
      min: 0,
      max: 1,
      step: 0.02,
      group: '翻页',
    },
    {
      key: 'leanBack',
      label: '后仰陈列角',
      type: 'slider',
      default: 5,
      min: -4,
      max: 16,
      step: 1,
      unit: '°',
      group: '陈列',
    },
    {
      key: 'coverFinish',
      label: '封面工艺',
      type: 'select',
      default: 'gloss',
      group: '材质',
      options: [
        { value: 'gloss', label: '高光覆膜' },
        { value: 'matte', label: '哑光覆膜' },
        { value: 'soft', label: '丝绒触感膜' },
        { value: 'uncoated', label: '未涂布艺术纸' },
      ],
    },
    { key: 'coverColor', label: '封面底色', type: 'color', default: '#efece5', group: '材质' },
    {
      key: 'paperTone',
      label: '内页纸色',
      type: 'select',
      default: 'coated',
      group: '内页',
      options: [
        { value: 'coated', label: '铜版白纸' },
        { value: 'cream', label: '米白书纸' },
        { value: 'recycled', label: '再生本白纸' },
      ],
    },
  ],
  Component: MagazineCover,
};
