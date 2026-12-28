/**
 * set-stone-podium — 原石 / 水磨石展台组
 *
 * 高低错落的方台，边缘通过三维噪声做微崩角处理，表面有极轻微采石起伏。
 * 支持水磨石 / 清水混凝土 / 米黄洞石 / 黑玄武岩四种石材。地面 y=0。
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { presetMaterial } from './materials';
import {
  basaltTexture,
  concreteTexture,
  scaleUVs,
  stoneBumpTexture,
  terrazzoTexture,
  travertineTexture,
} from './textures';
import { clamp, noise3, numParam, smoothstep, strParam, useDisposable } from './utils';

interface BlockSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  z: number;
  rotY: number;
  seed: number;
}

const BLOCKS: BlockSpec[] = [
  { w: 34, h: 28, d: 30, x: 0, z: 0, rotY: 0.06, seed: 1.7 },
  { w: 44, h: 11, d: 30, x: -32, z: 18, rotY: -0.22, seed: 5.3 },
  { w: 24, h: 40, d: 24, x: 33, z: -16, rotY: 0.31, seed: 9.1 },
  { w: 26, h: 7, d: 26, x: 22, z: 26, rotY: -0.12, seed: 13.9 },
];

interface StoneStyle {
  preset: 'stone' | 'concrete';
  map: () => THREE.CanvasTexture;
  color: string;
  roughness: number;
  bumpScale: number;
}

const STONE_STYLES: Record<string, StoneStyle> = {
  terrazzo: { preset: 'stone', map: terrazzoTexture, color: '#ffffff', roughness: 0.42, bumpScale: 0.018 },
  concrete: { preset: 'concrete', map: concreteTexture, color: '#f2f0ec', roughness: 0.88, bumpScale: 0.06 },
  travertine: { preset: 'stone', map: travertineTexture, color: '#ffffff', roughness: 0.78, bumpScale: 0.08 },
  basalt: { preset: 'stone', map: basaltTexture, color: '#ffffff', roughness: 0.62, bumpScale: 0.05 },
};

/** 带微崩角与轻微采石起伏的石块，底面在 y=0 */
function buildStoneBlock(spec: BlockSpec, heightScale: number): THREE.BufferGeometry {
  const h = spec.h * heightScale;
  const geo = new RoundedBoxGeometry(spec.w, h, spec.d, 6, Math.min(0.75, h / 5));
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const hw = spec.w / 2;
  const hh = h / 2;
  const hd = spec.d / 2;
  const chipAmp = Math.min(0.95, Math.min(spec.w, h, spec.d) * 0.08);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // 归一化到 [-1, 1]，检测靠近棱边的程度
    const ax = Math.abs(v.x) / hw;
    const ay = Math.abs(v.y) / hh;
    const az = Math.abs(v.z) / hd;
    const top = Math.max(ax, ay, az);
    const mid = ax + ay + az - top - Math.min(ax, ay, az);
    // 第二大的分量越接近 1，越靠近一条棱
    const edge = smoothstep(0.84, 0.99, mid) * smoothstep(0.9, 1.0, top);

    const n1 = noise3(v.x * 0.19 + spec.seed, v.y * 0.19 - spec.seed, v.z * 0.19 + spec.seed * 0.5);
    const n2 = noise3(v.x * 0.55 - spec.seed, v.y * 0.55 + spec.seed, v.z * 0.55);
    const chip = Math.max(0, n1 * 0.65 + n2 * 0.35 - 0.42) * 2.4 * chipAmp * edge;
    // 表面极轻微起伏（底面保持平整，确保稳稳落地）
    const bottomMask = smoothstep(-hh, -hh + 1.5, v.y);
    const undulate = (n1 - 0.5) * 0.24 * bottomMask;

    const len = v.length() || 1;
    const k = (-chip + undulate) / len;
    pos.setXYZ(i, v.x + v.x * k, v.y + v.y * k, v.z + v.z * k);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.translate(0, hh, 0);
  const s = Math.max(spec.w, h, spec.d) / 42;
  scaleUVs(geo, s, s);
  return geo;
}

function StonePodiumComponent({ params }: ModelRenderProps) {
  const stoneKey = strParam(params, 'stoneType', 'travertine');
  const style = STONE_STYLES[stoneKey] ?? STONE_STYLES.travertine;
  const count = Math.round(clamp(numParam(params, 'count', 3), 1, 4));
  const spread = clamp(numParam(params, 'spread', 1), 0.6, 1.6);
  const heightScale = clamp(numParam(params, 'heightScale', 1), 0.5, 1.6);

  const geos = useDisposable(
    () => {
      const list = BLOCKS.map((b) => buildStoneBlock(b, heightScale));
      return {
        list,
        dispose: () => {
          for (const g of list) g.dispose();
        },
      };
    },
    [heightScale],
  );

  const mat = useDisposable(
    () => {
      const m = presetMaterial(style.preset, {
        color: style.color,
        roughness: style.roughness,
        metalness: 0,
        map: style.map(),
      });
      m.bumpMap = stoneBumpTexture();
      m.bumpScale = style.bumpScale;
      return m;
    },
    [stoneKey],
  );

  return (
    <group>
      {BLOCKS.slice(0, count).map((b, i) => (
        <mesh
          key={i}
          geometry={geos.list[i]}
          material={mat}
          position={[b.x * spread, 0, b.z * spread]}
          rotation={[0, b.rotY, 0]}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}

export const STONE_PODIUM_MODEL: ModelDefinition = {
  id: 'set-stone-podium',
  name: 'Stone Podium Set',
  nameZh: '原石水磨石展台组',
  category: 'set',
  tags: ['石材', '水磨石', '洞石', '混凝土', '展台', '静物'],
  blurb: '被时间磨钝棱角的石块，替作品垫高半寸气场（主台顶 y=28cm，高柱 40cm，长板 11cm，矮墩 7cm，均随高度缩放）。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 160,
  slots: [],
  params: [
    {
      key: 'stoneType',
      label: '石材',
      type: 'select',
      default: 'travertine',
      group: '材质',
      options: [
        { value: 'terrazzo', label: '水磨石' },
        { value: 'concrete', label: '清水混凝土' },
        { value: 'travertine', label: '米黄洞石' },
        { value: 'basalt', label: '黑玄武岩' },
      ],
    },
    { key: 'count', label: '展台数量', type: 'slider', default: 3, min: 1, max: 4, step: 1, group: '布局' },
    { key: 'spread', label: '散布间距', type: 'slider', default: 1, min: 0.6, max: 1.6, step: 0.05, group: '布局' },
    {
      key: 'heightScale',
      label: '高度缩放',
      type: 'slider',
      default: 1,
      min: 0.5,
      max: 1.6,
      step: 0.05,
      unit: '×',
      group: '布局',
    },
  ],
  Component: StonePodiumComponent,
};
