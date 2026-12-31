/**
 * pack-shopping-bag — 精品纸质购物袋（侧风琴折 + 棉绳/缎带提手 + 正反双面贴图）
 *
 * 结构（几何与取景包围盒共享 commercialShapes.ts 的 buildShoppingBagParts）：
 * - 前/后纸面独立实厚曲面板（纸厚 0.14cm），饱满度驱动腹部微鼓且四边平直收口；
 * - 左右各两片真实厚纸板风琴折翼构成 V 形内折（内折深度可调），袋底内嵌封底板与袋口内衬条；
 * - 棉绳提手带螺旋绞纹与圆气眼（缎带款配横向椭圆气眼与斜纹编织法线），提手沿外法线出孔不穿插纸面；
 * - 正反独立贴图槽位沿曲面法线外移 0.018cm，物理窗口严格 4:5，空槽时与袋纸同色隐去。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  metalMaterial,
  mixHex,
  paperMaterial,
  plasticMaterial,
  slotSurfaceMaterial,
} from '../packaging/shared/materials';
import { getSatinNormalTexture } from '../packaging/shared/textures';
import { numParam, readSlot, strParam } from '../packaging/shared/params';
import { BAG_SLOT_ASPECT, buildShoppingBagParts } from './commercialShapes';
import { getRopeTwistNormalTexture } from './textures';
import { useDisposableRecord, useModelParts } from './hooks';

function makeBagPaper(finish: string, color: string, inner: boolean): THREE.MeshPhysicalMaterial {
  if (!inner && finish === 'coated') {
    return plasticMaterial({ color, roughness: 0.4, clearcoat: 0.32 });
  }
  if (!inner && finish === 'soft') {
    const mat = paperMaterial({ color, roughness: 0.88, bumpScale: 0.01 });
    mat.sheen = 0.32;
    mat.sheenRoughness = 0.7;
    return mat;
  }
  if (!inner && finish === 'kraft') {
    return paperMaterial({
      color,
      fiberHex: mixHex(color, '#5a3d22', 0.5),
      roughness: 0.9,
      bumpScale: 0.018,
    });
  }
  return paperMaterial({
    color,
    roughness: inner ? 0.9 : 0.82,
    bumpScale: inner ? 0.012 : 0.011,
  });
}

export function ShoppingBag({ params, slots }: ModelRenderProps): JSX.Element {
  const paperFinish = strParam(params, 'paperFinish', 'matte');
  const bagColor = strParam(params, 'bagColor', '#f3efe7');
  const handleType = strParam(params, 'handleType', 'rope');
  const isRope = handleType === 'rope';
  const handleColor = strParam(params, 'handleColor', '#262422');
  const grommetFinish = strParam(params, 'grommetFinish', 'gold');

  const parts = useModelParts(
    () => buildShoppingBagParts(params),
    [
      numParam(params, 'width', 32),
      numParam(params, 'height', 51),
      numParam(params, 'depth', 12),
      numParam(params, 'handleRise', 11),
      numParam(params, 'gussetDepth', 3.6),
      numParam(params, 'fullness', 0.35),
      handleType,
    ],
  );

  const frontView = readSlot(slots, 'front');
  const backView = readSlot(slots, 'back');

  const materials = useDisposableRecord<Record<string, THREE.Material>>(
    () => {
      const bodyRoughness = paperFinish === 'coated' ? 0.42 : paperFinish === 'kraft' ? 0.88 : 0.78;
      const makeArt = (view: ReturnType<typeof readSlot>) =>
        slotSurfaceMaterial({
          texture: view.texture,
          roughness: paperFinish === 'coated' ? 0.42 : view.roughness,
          fallbackRoughness: bodyRoughness,
          metalness: 0,
          clearcoat: paperFinish === 'coated' ? 0.28 : 0.04,
          opacity: view.opacity,
          fallbackColor: bagColor,
          polygonOffset: true,
        });

      let handleMat: THREE.MeshPhysicalMaterial;
      if (isRope) {
        handleMat = plasticMaterial({ color: handleColor, roughness: 0.8, clearcoat: 0.02, sheen: 0.32 });
        handleMat.normalMap = getRopeTwistNormalTexture();
        handleMat.normalScale = new THREE.Vector2(0.62, 0.62);
      } else {
        handleMat = plasticMaterial({ color: handleColor, roughness: 0.36, clearcoat: 0.22, sheen: 0.42 });
        handleMat.normalMap = getSatinNormalTexture();
        handleMat.normalScale = new THREE.Vector2(0.2, 0.2);
      }

      const grommetColor =
        grommetFinish === 'silver' ? '#dfe3e8' : grommetFinish === 'gunmetal' ? '#3b3d44' : '#e3c28d';

      return {
        paper: makeBagPaper(paperFinish, bagColor, false),
        paperInner: makeBagPaper(paperFinish, bagColor, true),
        gussetPaper: makeBagPaper(paperFinish, bagColor, true),
        frontArt: makeArt(frontView),
        backArt: makeArt(backView),
        handle: handleMat,
        grommet: metalMaterial({
          color: grommetColor,
          roughness: grommetFinish === 'gunmetal' ? 0.34 : 0.2,
          metalness: grommetFinish === 'gunmetal' ? 0.86 : 1,
          anisotropy: 0.3,
        }),
      };
    },
    [
      paperFinish,
      bagColor,
      isRope,
      handleColor,
      grommetFinish,
      frontView.texture,
      frontView.roughness,
      frontView.opacity,
      backView.texture,
      backView.roughness,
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

export const SHOPPING_BAG_MODEL: ModelDefinition = {
  id: 'pack-shopping-bag',
  name: 'Boutique Paper Shopping Bag',
  nameZh: '精品纸质购物袋',
  category: 'packaging',
  tags: ['购物袋', '纸袋', '手提袋', '精品袋', '风琴折', '棉绳提手', '缎带提手', '气眼扣', '品牌包装'],
  blurb: 'V 形侧风琴折配棉绳气眼提手，正反双面独立印刷位还原精品店纸袋质感。',
  defaultTransform: {
    position: [0, 0.04, 0],
    rotation: [0, -20, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 150,
  slots: [
    { id: 'front', label: '正面贴图', accept: 'image', aspect: BAG_SLOT_ASPECT, roughness: 0.62 },
    { id: 'back', label: '背面贴图', accept: 'image', aspect: BAG_SLOT_ASPECT, roughness: 0.62 },
  ],
  params: [
    {
      key: 'width',
      label: '袋身宽度',
      type: 'slider',
      default: 32,
      min: 26,
      max: 40,
      step: 0.5,
      unit: 'cm',
      group: '袋体',
    },
    {
      key: 'height',
      label: '总高（含提手）',
      type: 'slider',
      default: 51,
      min: 42,
      max: 62,
      step: 0.5,
      unit: 'cm',
      group: '袋体',
    },
    {
      key: 'depth',
      label: '侧宽深度',
      type: 'slider',
      default: 12,
      min: 9,
      max: 16,
      step: 0.5,
      unit: 'cm',
      group: '袋体',
    },
    {
      key: 'gussetDepth',
      label: '风琴折内折',
      type: 'slider',
      default: 3.6,
      min: 2,
      max: 5,
      step: 0.1,
      unit: 'cm',
      group: '袋体',
    },
    {
      key: 'fullness',
      label: '袋身饱满度',
      type: 'slider',
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.05,
      group: '袋体',
    },
    {
      key: 'paperFinish',
      label: '纸张工艺',
      type: 'select',
      default: 'matte',
      group: '材质',
      options: [
        { value: 'matte', label: '哑光艺术纸' },
        { value: 'kraft', label: '原色牛皮纸' },
        { value: 'coated', label: '亮膜铜版纸' },
        { value: 'soft', label: '丝绒触感纸' },
      ],
    },
    { key: 'bagColor', label: '袋身颜色', type: 'color', default: '#f3efe7', group: '材质' },
    {
      key: 'handleType',
      label: '提手样式',
      type: 'select',
      default: 'rope',
      group: '提手',
      options: [
        { value: 'rope', label: '绞纹棉绳提手' },
        { value: 'ribbon', label: '罗纹缎带提手' },
      ],
    },
    {
      key: 'handleRise',
      label: '提手拱高',
      type: 'slider',
      default: 11,
      min: 7,
      max: 15,
      step: 0.5,
      unit: 'cm',
      group: '提手',
    },
    { key: 'handleColor', label: '提手颜色', type: 'color', default: '#262422', group: '提手' },
    {
      key: 'grommetFinish',
      label: '气眼五金',
      type: 'select',
      default: 'gold',
      group: '提手',
      options: [
        { value: 'gold', label: '香槟金' },
        { value: 'silver', label: '亮银' },
        { value: 'gunmetal', label: '枪黑' },
      ],
    },
  ],
  Component: ShoppingBag,
};
