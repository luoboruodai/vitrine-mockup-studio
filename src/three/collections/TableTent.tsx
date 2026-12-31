/**
 * print-table-tent — 桌面三角立牌 / 桌卡（双面贴图）
 *
 * 结构（几何与取景包围盒共享 commercialShapes.ts 的 buildTableTentParts）：
 * - 前后两片 0.18cm 厚卡纸斜板构成对称 A 字三角立牌（面板微倾角可调、轻微弹性外弓）；
 * - 顶部圆角折脊套包裹两面板顶端切口（嵌接关系），底部切口外沿精确落于局部 y=0；
 * - 正反双面独立贴图槽位沿面板外法线外移 0.018cm，物理窗口始终维持精确 2:3 不拉伸。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  mixHex,
  paperMaterial,
  plasticMaterial,
  slotSurfaceMaterial,
} from '../packaging/shared/materials';
import { numParam, readSlot, strParam } from '../packaging/shared/params';
import { TABLE_TENT_SLOT_ASPECT, buildTableTentParts } from './commercialShapes';
import { useDisposableRecord, useModelParts } from './hooks';

function makeCardMaterial(finish: string, color: string): THREE.MeshPhysicalMaterial {
  switch (finish) {
    case 'coated':
      return plasticMaterial({ color, roughness: 0.36, clearcoat: 0.35 });
    case 'kraft':
      return paperMaterial({
        color,
        fiberHex: mixHex(color, '#5a3d22', 0.5),
        roughness: 0.9,
        bumpScale: 0.018,
      });
    case 'soft':
      return paperMaterial({ color, roughness: 0.9, bumpScale: 0.009 });
    case 'matte':
    default:
      return paperMaterial({ color, roughness: 0.82, bumpScale: 0.012 });
  }
}

export function TableTent({ params, slots }: ModelRenderProps): JSX.Element {
  const cardFinish = strParam(params, 'cardFinish', 'matte');
  const cardColor = strParam(params, 'cardColor', '#f5f2eb');

  const parts = useModelParts(
    () => buildTableTentParts(params),
    [
      numParam(params, 'width', 12),
      numParam(params, 'height', 17.2),
      numParam(params, 'tiltAngle', 18),
      strParam(params, 'printStyle', 'bordered'),
    ],
  );

  const frontView = readSlot(slots, 'front');
  const backView = readSlot(slots, 'back');

  const materials = useDisposableRecord<Record<string, THREE.Material>>(
    () => {
      const printRough = cardFinish === 'coated' ? 0.38 : cardFinish === 'kraft' ? 0.86 : 0.72;
      const makeArt = (view: ReturnType<typeof readSlot>) =>
        slotSurfaceMaterial({
          texture: view.texture,
          roughness: printRough,
          fallbackRoughness: 0.82,
          metalness: 0,
          clearcoat: cardFinish === 'coated' ? 0.3 : 0.04,
          opacity: view.opacity,
          fallbackColor: cardColor,
          polygonOffset: true,
        });

      return {
        card: makeCardMaterial(cardFinish, cardColor),
        creaseCard: makeCardMaterial(cardFinish, cardColor),
        frontArt: makeArt(frontView),
        backArt: makeArt(backView),
      };
    },
    [
      cardFinish,
      cardColor,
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

export const TABLE_TENT_MODEL: ModelDefinition = {
  id: 'print-table-tent',
  name: 'Triangular Table Tent Card',
  nameZh: '桌面三角立牌',
  category: 'print',
  tags: ['桌卡', '台卡', '三角立牌', '桌面立牌', '菜单牌', '席卡', '留座牌', '价签牌', '双面立牌'],
  blurb: '厚卡纸 A 字三角结构配顶部圆折脊，正反双面 2:3 画面适合餐桌、席卡与台面陈列。',
  defaultTransform: {
    position: [0, 0.03, 0],
    rotation: [0, -20, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 52,
  slots: [
    { id: 'front', label: '正面贴图', accept: 'image', aspect: TABLE_TENT_SLOT_ASPECT, roughness: 0.58 },
    { id: 'back', label: '背面贴图', accept: 'image', aspect: TABLE_TENT_SLOT_ASPECT, roughness: 0.58 },
  ],
  params: [
    {
      key: 'width',
      label: '牌面宽度',
      type: 'slider',
      default: 12,
      min: 9,
      max: 20,
      step: 0.5,
      unit: 'cm',
      group: '牌体',
    },
    {
      key: 'height',
      label: '整体高度',
      type: 'slider',
      default: 17.2,
      min: 12,
      max: 28,
      step: 0.1,
      unit: 'cm',
      group: '牌体',
    },
    {
      key: 'tiltAngle',
      label: '面板倾角',
      type: 'slider',
      default: 18,
      min: 10,
      max: 32,
      step: 1,
      unit: '°',
      group: '牌体',
    },
    {
      key: 'printStyle',
      label: '印刷版式',
      type: 'select',
      default: 'bordered',
      group: '印刷',
      options: [
        { value: 'bordered', label: '留白边框（裱卡感）' },
        { value: 'full', label: '满版细边印刷' },
      ],
    },
    {
      key: 'cardFinish',
      label: '卡纸工艺',
      type: 'select',
      default: 'matte',
      group: '材质',
      options: [
        { value: 'matte', label: '哑光棉卡纸' },
        { value: 'coated', label: '高光铜版卡' },
        { value: 'kraft', label: '原色牛皮卡' },
        { value: 'soft', label: '丝绒触感卡' },
      ],
    },
    { key: 'cardColor', label: '卡纸颜色', type: 'color', default: '#f5f2eb', group: '材质' },
  ],
  Component: TableTent,
};
