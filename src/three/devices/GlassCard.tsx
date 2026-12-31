/**
 * device-glass-card — 悬浮毛玻璃卡片（SuperOPC 招牌）
 * MeshPhysicalMaterial 透射玻璃 + 弧形倒角侧边 + 1~3 张错位层叠 + 正面 artwork 贴图槽
 */

import React from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  SCREEN_LAYER_GAP,
  ScreenPlane,
  boolParam,
  createSlabGeometry,
  deg,
  numParam,
  slotRoughness,
  slotTexture,
  strParam,
  useDisposable,
  usePhysicalMaterial,
} from './shared';

const RATIO_SIZES: Record<string, [number, number]> = {
  '3:4': [12.0, 16.0],
  '1:1': [13.6, 13.6],
  '9:16': [9.0, 16.0],
  '16:9': [18.0, 10.125],
};

interface TintSpec {
  surface: string;
  attenuation: string;
  distance: number;
}

const GLASS_TINTS: Record<string, TintSpec> = {
  clear: { surface: '#f8fafc', attenuation: '#eef4f8', distance: 18 },
  tea: { surface: '#e8d4b4', attenuation: '#b98345', distance: 3.2 },
  smoke: { surface: '#8b909b', attenuation: '#3a3f4a', distance: 2.6 },
  acid: { surface: '#eaff8a', attenuation: '#d8ff4a', distance: 3.0 },
};

const STACK_OFFSETS: { pos: [number, number, number]; rot: [number, number, number] }[] = [
  { pos: [0, 0, 0], rot: [0, 0, 0] },
  { pos: [1.7, 0.55, -1.9], rot: [deg(2), deg(-9), deg(-2.5)] },
  { pos: [-1.6, 1.1, -3.7], rot: [deg(-2), deg(8), deg(3)] },
];

function GlassCardComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const tintKey = strParam(params, 'glassTint', 'clear');
  const tint = GLASS_TINTS[tintKey] ?? GLASS_TINTS.clear;
  const roughness = numParam(params, 'roughness', 0.22, 0, 1);
  const thickness = numParam(params, 'thickness', 0.28, 0.1, 0.6);
  const curvedEdge = boolParam(params, 'curvedEdge', true);
  const highlightIntensity = numParam(params, 'highlightIntensity', 1, 0, 2);
  const ratioKey = strParam(params, 'cardRatio', '3:4');
  const count = Math.round(numParam(params, 'count', 1, 1, 3));

  const artworkTex = slotTexture(slots, 'artwork');
  const artworkRough = slotRoughness(slots, 'artwork', 0.18);

  const [cardW, cardH] = RATIO_SIZES[ratioKey] ?? RATIO_SIZES['3:4'];
  const cornerR = Math.min(cardW, cardH) * 0.11;

  // 弧形倒角 vs 平直切边
  const edgeBevel = curvedEdge ? Math.min(thickness * 0.46, 0.24) : Math.min(0.02, thickness * 0.15);
  const bevelSegs = curvedEdge ? 5 : 1;

  const cardGeom = useDisposable(
    () => createSlabGeometry(cardW, cardH, thickness, cornerR, edgeBevel, 24, bevelSegs, Math.PI / 2.2),
    [cardW, cardH, thickness, cornerR, edgeBevel, bevelSegs],
  );

  // 物理透射毛玻璃材质（attenuationColor 让厚玻璃边缘呈现真实色深）
  const glassMat = usePhysicalMaterial(
    {
      color: new THREE.Color(tint.surface),
      roughness,
      metalness: 0,
      transmission: Math.max(0.72, 0.97 - roughness * 0.16),
      ior: 1.52,
      thickness: thickness * 2.4,
      attenuationColor: new THREE.Color(tint.attenuation),
      attenuationDistance: tint.distance,
      clearcoat: Math.min(1, 0.3 + highlightIntensity * 0.45),
      clearcoatRoughness: Math.max(0.02, roughness * 0.32),
      envMapIntensity: 0.55 + highlightIntensity * 0.85,
      specularIntensity: Math.min(1.6, 0.45 + highlightIntensity * 0.55),
      dispersion: curvedEdge ? 0.18 : 0.04,
    },
    [tint, roughness, thickness, highlightIntensity, curvedEdge],
  );

  const inset = 0.55;
  const artW = Math.max(1, cardW - inset * 2);
  const artH = Math.max(1, cardH - inset * 2);
  const artR = Math.max(0.2, cornerR - inset * 0.75);

  const hoverY = 0.35;
  const stackPositions = React.useMemo(() => {
    const zExtent = (rot: [number, number, number]) => {
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'XYZ'));
      const e = m.elements;
      return Math.abs(e[2]) * cardW * 0.5 + Math.abs(e[6]) * cardH * 0.5 + Math.abs(e[10]) * thickness * 0.5;
    };
    const out: [number, number, number][] = [];
    let prevMinZ = -thickness * 0.5;
    for (let i = 0; i < count; i++) {
      const spec = STACK_OFFSETS[i];
      const ext = zExtent(spec.rot);
      const posZ = i === 0 ? 0 : Math.min(spec.pos[2], prevMinZ - 0.14 - ext);
      const cx = spec.pos[0], cy = cardH / 2 + hoverY + spec.pos[1];
      out.push([cx, cy, posZ]);
      prevMinZ = Math.min(prevMinZ, posZ - ext);
    }
    return out;
  }, [cardW, cardH, thickness, count]);

  return (
    <group>
      {STACK_OFFSETS.slice(0, count).map((layer, idx) => (
        <group
          key={idx}
          position={stackPositions[idx]}
          rotation={layer.rot}
        >
          {/* 圆角毛玻璃板 */}
          <mesh geometry={cardGeom} material={glassMat} castShadow={false} receiveShadow={false} />

          {/* 最前层承载正面 artwork 贴图（独立 mesh，+Z 法线，0..1 UV） */}
          {idx === 0 && artworkTex && (
            <ScreenPlane
              width={artW}
              height={artH}
              radius={artR}
              texture={artworkTex}
              slot={slots.artwork}
              roughness={artworkRough}
              sourceAspect={slots.artwork?.spec.aspect ?? 3 / 4}
              position={[0, 0, thickness / 2 + SCREEN_LAYER_GAP]}
            />
          )}
        </group>
      ))}
    </group>
  );
}

export const GLASS_CARD_MODEL: ModelDefinition = {
  id: 'device-glass-card',
  name: 'Glass Card',
  nameZh: '悬浮毛玻璃卡片',
  category: 'device',
  tags: ['毛玻璃', 'Glassmorphism', '卡片', 'UI', '悬浮', '透射'],
  blurb: '把界面封进一块会呼吸的雾面玻璃，光在倒角处拐了个弯。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -12, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 44,
  slots: [
    {
      id: 'artwork',
      label: '卡面视觉',
      accept: 'both',
      aspect: 3 / 4,
      emissive: false,
      roughness: 0.18,
    },
  ],
  params: [
    {
      key: 'glassTint',
      label: '玻璃色调',
      type: 'select',
      default: 'clear',
      group: '外观',
      options: [
        { value: 'clear', label: '无色' },
        { value: 'tea', label: '茶色' },
        { value: 'smoke', label: '烟灰' },
        { value: 'acid', label: '酸柠' },
      ],
    },
    {
      key: 'cardRatio',
      label: '卡片比例',
      type: 'select',
      default: '3:4',
      group: '结构',
      options: [
        { value: '3:4', label: '3:4' },
        { value: '1:1', label: '1:1' },
        { value: '9:16', label: '9:16' },
        { value: '16:9', label: '16:9' },
      ],
    },
    {
      key: 'count',
      label: '层叠张数',
      type: 'slider',
      default: 1,
      min: 1,
      max: 3,
      step: 1,
      group: '结构',
    },
    {
      key: 'thickness',
      label: '玻璃厚度',
      type: 'slider',
      default: 0.28,
      min: 0.1,
      max: 0.6,
      step: 0.02,
      unit: 'cm',
      group: '结构',
    },
    {
      key: 'curvedEdge',
      label: '弧形倒角',
      type: 'toggle',
      default: true,
      group: '结构',
    },
    {
      key: 'roughness',
      label: '磨砂程度',
      type: 'slider',
      default: 0.22,
      min: 0,
      max: 1,
      step: 0.02,
      group: '材质',
    },
    {
      key: 'highlightIntensity',
      label: '边缘高光',
      type: 'slider',
      default: 1,
      min: 0,
      max: 2,
      step: 0.05,
      group: '材质',
    },
  ],
  Component: GlassCardComponent,
};
