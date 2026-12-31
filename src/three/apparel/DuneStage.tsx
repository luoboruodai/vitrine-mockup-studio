/**
 * set-dune-stage — 暖沙丘陵舞台
 *
 * 参考 research/refs/05-clay-art_03.jpg：
 * 多频正弦 + 分形噪声构成的光滑沙丘曲面（含沙脊与风纹），中央留出平缓舞台，
 * 2~3 个半埋圆形矮展台（顶边微倒角）。地面 y=0。
 */

import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { clayMaterial, presetMaterial } from './materials';
import { sandBumpTexture, scaleUVs } from './textures';
import {
  applyBoxUVs,
  buildParametricSurface,
  clamp,
  fbm2,
  numParam,
  shadeHex,
  smoothstep,
  strParam,
  useDisposable,
} from './utils';

const SAND_COLORS: Record<string, string> = {
  warm: '#e3caa6',
  peach: '#e8baa0',
  moon: '#e9e5dd',
};

const SIZE_X = 220;
const SIZE_Z = 160;

interface PodiumSpec {
  r: number;
  top: number;
  x: number;
  z: number;
}

const PODIUMS: PodiumSpec[] = [
  { r: 19, top: 7.5, x: 4, z: 8 },
  { r: 13, top: 11, x: -36, z: -18 },
  { r: 10.5, top: 5, x: 40, z: -8 },
];

/** 沙丘高度场（始终 ≥ 0） */
function duneY(x: number, z: number, amp: number, ripple: number): number {
  const d1 = Math.sin(x * 0.023 + z * 0.014 + 0.6) * 0.55;
  const d2 = Math.sin(x * 0.011 - z * 0.028 + 2.1) * 0.42;
  const d3 = fbm2(x * 0.016 + 3.1, z * 0.016 - 1.7, 3) * 0.45;
  // 沙脊：背风面缓、迎风面略陡
  const ridge = Math.pow(1 - Math.abs(Math.sin(x * 0.019 + z * 0.012 - 0.4)), 2.2) * 0.55;

  const raw = (d1 + d2 + d3) / 1.42;
  const norm = clamp(raw * 0.5 + 0.5, 0, 1);
  let h = (Math.pow(norm, 1.3) * 0.72 + ridge * 0.38) * amp;

  // 中央主舞台与次展台周围压平
  const dC = Math.hypot(x - 4, z - 8);
  const dL = Math.hypot(x + 36, z + 18);
  const dR = Math.hypot(x - 40, z + 8);
  const flat = Math.min(smoothstep(19, 46, dC), smoothstep(13, 30, dL), smoothstep(11, 26, dR));
  h = h * (0.12 + 0.88 * flat) + 0.6 * (1 - flat);

  // 外缘柔和收落到地面
  const ex = 1 - smoothstep(SIZE_X * 0.35, SIZE_X * 0.5, Math.abs(x));
  const ez = 1 - smoothstep(SIZE_Z * 0.33, SIZE_Z * 0.5, Math.abs(z));
  const edge = ex * ez;

  // 风纹（顺着主风向的细密沙波纹）
  const rip = Math.sin(x * 0.58 + Math.sin(z * 0.085) * 2.6) * 0.3 * ripple * flat * edge;

  return Math.max(0, h * edge + rip);
}

/** 顶边微倒角的圆展台（底端埋在沙下 8cm） */
function buildDiscPodium(r: number, top: number): THREE.BufferGeometry {
  const buried = -8;
  const fillet = 0.65;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, buried),
    new THREE.Vector2(r, buried),
    new THREE.Vector2(r, top - fillet),
  ];
  for (let i = 1; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - fillet + Math.cos(a) * fillet, top - fillet + Math.sin(a) * fillet));
  }
  pts.push(new THREE.Vector2(0, top));
  const geo = new THREE.LatheGeometry(pts, 56);
  geo.computeVertexNormals();
  return geo;
}

function DuneStageComponent({ params }: ModelRenderProps) {
  const sandKey = strParam(params, 'sandColor', 'warm');
  const sandColor = SAND_COLORS[sandKey] ?? SAND_COLORS.warm;
  const duneHeight = clamp(numParam(params, 'duneHeight', 14), 5, 30);
  const podiumCount = Math.round(clamp(numParam(params, 'podiumCount', 3), 0, 3));
  const ripple = clamp(numParam(params, 'ripple', 0.55), 0, 1);

  const duneGeo = useDisposable(
    () => {
      const g = buildParametricSurface(
        (u, v, out) => {
          const x = (u - 0.5) * SIZE_X;
          const z = (v - 0.5) * SIZE_Z;
          out.set(x, duneY(x, z, duneHeight, ripple), z);
        },
        { slices: 112, stacks: 82, flipWinding: true },
      );
      scaleUVs(g, SIZE_X / 26, SIZE_Z / 26);
      return g;
    },
    [duneHeight, ripple],
  );

  const podiumGeos = useDisposable(
    () => {
      const list = PODIUMS.map((p) => applyBoxUVs(buildDiscPodium(p.r, p.top), 10));
      return {
        list,
        dispose: () => {
          for (const g of list) g.dispose();
        },
      };
    },
    [],
  );

  const mats = useDisposable(
    () => {
      const sand = presetMaterial('clay', { color: sandColor, roughness: 0.95, metalness: 0 });
      // 沙丘使用细砂颗粒 bump 与哑光漫射，关闭陶土法线/气孔避免圆台气孔出现在沙面上
      sand.normalMap = null;
      sand.roughnessMap = null;
      sand.aoMap = null;
      sand.diffuseRoughness = 0.75;
      sand.bumpMap = sandBumpTexture();
      sand.bumpScale = 0.035;
      const podium = clayMaterial(shadeHex(sandColor, 0.045), 0.66);
      return {
        sand,
        podium,
        dispose: () => {
          sand.dispose();
          podium.dispose();
        },
      };
    },
    [sandColor],
  );

  return (
    <group>
      <mesh geometry={duneGeo} material={mats.sand} receiveShadow castShadow />
      {PODIUMS.slice(0, podiumCount).map((p, i) => (
        <mesh key={i} geometry={podiumGeos.list[i]} material={mats.podium} position={[p.x, 0, p.z]} castShadow receiveShadow />
      ))}
    </group>
  );
}

export const DUNE_STAGE_MODEL: ModelDefinition = {
  id: 'set-dune-stage',
  name: 'Dune Stage',
  nameZh: '暖沙丘陵舞台',
  category: 'set',
  tags: ['沙丘', '自然', '暖调', '展台', '极简', '氛围'],
  blurb: '风把沙推成丘陵，给作品留出一整块安静的圆（主圆台顶 y=7.5cm，次台 11cm，矮台 5cm）。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 200,
  slots: [],
  params: [
    {
      key: 'sandColor',
      label: '沙色',
      type: 'select',
      default: 'warm',
      group: '材质',
      options: [
        { value: 'warm', label: '暖沙' },
        { value: 'peach', label: '粉橘' },
        { value: 'moon', label: '月白' },
      ],
    },
    { key: 'duneHeight', label: '沙丘高度', type: 'slider', default: 14, min: 5, max: 30, step: 1, unit: 'cm', group: '地形' },
    { key: 'ripple', label: '风纹强度', type: 'slider', default: 0.55, min: 0, max: 1, step: 0.01, group: '地形' },
    { key: 'podiumCount', label: '圆台数量', type: 'slider', default: 3, min: 0, max: 3, step: 1, group: '布局' },
  ],
  Component: DuneStageComponent,
};
