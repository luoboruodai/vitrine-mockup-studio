/**
 * pack-dropper-bottle — 滴管精油瓶 + 配套折叠纸盒
 * 参考：research/refs/03-packaging_02.jpg（波士顿圆瓶 + 竖棱防滑滴管盖 + 玻璃吸管 + 素白外盒）
 */

import { useMemo, type JSX } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { useDisposable } from './shared/hooks';
import { glassMaterial, liquidMaterial, metalMaterial, mixHex, paperMaterial, plasticMaterial } from './shared/materials';
import { boolParam, smoothstep, strParam } from './shared/params';
import { Profile, latheGeometry } from './shared/profile';
import { SlotPlane } from './shared/SlotPlane';
import { WrapLabel } from './shared/WrapLabel';

const BOTTLE_R = 1.65;
const BOTTLE_POS: [number, number, number] = [-2.35, 0, 0.35];
const BOX_POS: [number, number, number] = [1.65, 0, -0.55];
const BOX_W = 4.6;
const BOX_H = 12.2;
const BOX_D = 4.6;

function buildBottleOuter(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 0.26)
    .splineTo(
      [
        [0.38, 0.24],
        [0.78, 0.14],
        [1.08, 0.03],
        [1.2, 0.0],
      ],
      16,
    )
    .quadTo(1.62, 0.0, BOTTLE_R, 0.36, 10)
    .lineTo(BOTTLE_R, 6.75)
    // 波士顿圆瓶标志性圆润瓶肩
    .cubicTo(BOTTLE_R, 7.55, 1.32, 7.96, 0.92, 8.0, 22)
    .lineTo(0.92, 9.0)
    .points();
}

function buildBottleFull(): THREE.Vector2[] {
  const outer = buildBottleOuter();
  const p = new Profile().moveTo(outer[0].x, outer[0].y);
  for (let i = 1; i < outer.length; i++) p.lineTo(outer[i].x, outer[i].y);
  return p
    .lineTo(0.72, 9.0)
    .lineTo(0.72, 7.95)
    .cubicTo(1.1, 7.86, 1.44, 7.42, 1.44, 6.7, 18)
    .lineTo(1.44, 0.85)
    .quadTo(1.44, 0.56, 1.15, 0.56, 8)
    .lineTo(0, 0.56)
    .points();
}

function buildLiquid(): THREE.Vector2[] {
  const top = 5.35;
  return new Profile()
    .moveTo(0, 0.58)
    .lineTo(1.41, 0.58)
    .lineTo(1.41, top + 0.05)
    .quadTo(1.24, top, 0.95, top, 8)
    .lineTo(0, top)
    .points();
}

/** 玻璃吸管：底部收口成尖嘴，便于吸取精油 */
function buildPipette(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 1.12)
    .lineTo(0.06, 1.14)
    .quadTo(0.15, 1.32, 0.165, 1.72, 10)
    .lineTo(0.165, 8.75)
    .lineTo(0.115, 8.75)
    .lineTo(0.115, 1.78)
    .quadTo(0.1, 1.44, 0.03, 1.26, 8)
    .lineTo(0, 1.25)
    .points();
}

/** 硅胶胶头：柔软哑光的水滴状球头 */
function buildBulb(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 10.08)
    .lineTo(0.6, 10.08)
    .lineTo(0.6, 10.46)
    .cubicTo(0.6, 11.16, 0.48, 11.86, 0.0, 12.08, 20)
    .points();
}

/** 竖向防滑棱纹盖：在圆柱侧壁上做真实几何棱纹，剪影也成立 */
function buildRibbedCapGeometry(): THREE.BufferGeometry {
  const radius = 1.06;
  const height = 1.82;
  const ribs = 48;
  const geo = new THREE.CylinderGeometry(radius, radius, height, 288, 6, false);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const half = height / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.2) continue;
    const theta = Math.atan2(x, z);
    const wave = Math.pow(0.5 + 0.5 * Math.cos(theta * ribs), 0.65);
    // 顶部收边处棱纹渐隐，底部利落截断
    const taper = 1 - smoothstep(0.55, 1.0, y / half);
    const nr = r + 0.055 * wave * taper;
    pos.setXYZ(i, (x / r) * nr, y, (z / r) * nr);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

interface GlassTintSpec {
  surface: string;
  attenuation: string;
  distance: number;
}

const GLASS_TINTS: Record<string, GlassTintSpec> = {
  amber: { surface: '#f3dcc0', attenuation: '#b0621a', distance: 1.7 },
  clear: { surface: '#ffffff', attenuation: '#eef4f2', distance: 14 },
  cobalt: { surface: '#cfdcff', attenuation: '#1b45b4', distance: 1.5 },
  green: { surface: '#d6eee0', attenuation: '#1c5436', distance: 1.7 },
};

export function DropperBottleSet({ params, slots }: ModelRenderProps): JSX.Element {
  const glassTint = strParam(params, 'glassTint', 'amber');
  const showBox = boolParam(params, 'showBox', true);
  const dropperFinish = strParam(params, 'dropperFinish', 'white');
  const liquidColor = strParam(params, 'liquidColor', '#dca046');
  const boxColor = strParam(params, 'boxColor', '#f4f1ea');

  const tint = GLASS_TINTS[glassTint] ?? GLASS_TINTS.amber;
  const outerProfile = useMemo(() => buildBottleOuter(), []);

  const bottleGeo = useDisposable(() => latheGeometry(buildBottleFull(), 64), []);
  const liquidGeo = useDisposable(() => latheGeometry(buildLiquid(), 48), []);
  const pipetteGeo = useDisposable(() => latheGeometry(buildPipette(), 32), []);
  const bulbGeo = useDisposable(() => latheGeometry(buildBulb(), 48), []);
  const capGeo = useDisposable(() => buildRibbedCapGeometry(), []);
  const tamperGeo = useDisposable(() => new THREE.CylinderGeometry(1.07, 1.07, 0.3, 64), []);
  const threadGeo = useDisposable(() => new THREE.TorusGeometry(0.925, 0.035, 10, 48), []);
  const dropGeo = useDisposable(() => new THREE.SphereGeometry(0.085, 16, 12), []);
  const boxGeo = useDisposable(() => new RoundedBoxGeometry(BOX_W, BOX_H - 0.38, BOX_D, 3, 0.035), []);
  const flapGeo = useDisposable(() => new RoundedBoxGeometry(BOX_W + 0.012, 0.16, BOX_D + 0.012, 2, 0.025), []);
  const seamGeo = useDisposable(() => new THREE.BoxGeometry(BOX_W + 0.01, 0.035, 0.05), []);

  const glassMat = useDisposable(
    () =>
      glassMaterial({
        color: tint.surface,
        attenuationColor: tint.attenuation,
        attenuationDistance: tint.distance,
        thickness: 0.7,
        roughness: 0.045,
        dispersion: 0.18,
      }),
    [tint.surface, tint.attenuation, tint.distance],
  );

  const pipetteMat = useDisposable(
    () => glassMaterial({ color: '#ffffff', roughness: 0.03, thickness: 0.12, ior: 1.5 }),
    [],
  );

  const liquidMat = useDisposable(
    () => liquidMaterial({ color: liquidColor, attenuationDistance: 1.9 }),
    [liquidColor],
  );

  const closureMat = useDisposable(() => {
    switch (dropperFinish) {
      case 'black':
        return plasticMaterial({ color: '#1d1d20', roughness: 0.5, clearcoat: 0.1 });
      case 'gold':
        return metalMaterial({ color: '#e0be86', roughness: 0.2, anisotropy: 0.4 });
      case 'silver':
        return metalMaterial({ color: '#dde1e6', roughness: 0.18, anisotropy: 0.4 });
      case 'white':
      default:
        return plasticMaterial({ color: '#f4f2ec', roughness: 0.42, clearcoat: 0.16 });
    }
  }, [dropperFinish]);

  const bulbMat = useDisposable(
    () =>
      plasticMaterial({
        color: dropperFinish === 'black' ? '#232327' : '#f6f4ef',
        roughness: 0.74,
        sheen: 0.35,
        clearcoat: 0.02,
      }),
    [dropperFinish],
  );

  const boxMat = useDisposable(
    () => paperMaterial({ color: boxColor, roughness: 0.84, bumpScale: 0.012 }),
    [boxColor],
  );
  const seamMat = useDisposable(
    () => paperMaterial({ color: mixHex(boxColor, '#000000', 0.28), roughness: 0.9, grain: false }),
    [boxColor],
  );

  return (
    <group>
      {/* ── 滴管瓶 ── */}
      <group position={BOTTLE_POS}>
        <mesh geometry={bottleGeo} material={glassMat} receiveShadow />
        {/* 瓶口螺纹 */}
        <mesh geometry={threadGeo} material={glassMat} position={[0, 7.78, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={threadGeo} material={glassMat} position={[0, 7.96, 0]} rotation={[Math.PI / 2, 0, 0]} />
        {/* 瓶内精油 */}
        <mesh geometry={liquidGeo} material={liquidMat} renderOrder={1} />
        {/* 玻璃吸管与悬垂液滴 */}
        <mesh geometry={pipetteGeo} material={pipetteMat} renderOrder={2} />
        <mesh geometry={dropGeo} material={liquidMat} position={[0, 1.06, 0]} renderOrder={2} />

        {/* 瓶身标签（240° 环绕，接缝朝后） */}
        <WrapLabel
          slot={slots.bottleLabel}
          profile={outerProfile}
          yMin={1.6}
          yMax={5.8}
          wrapDeg={240}
          fallbackColor="#f5f2ec"
          roughness={0.5}
        />

        {/* 防盗圈 + 竖棱防滑盖 + 硅胶胶头 */}
        <mesh geometry={tamperGeo} material={closureMat} position={[0, 8.2, 0]} castShadow receiveShadow />
        <mesh geometry={capGeo} material={closureMat} position={[0, 9.24, 0]} castShadow receiveShadow />
        <mesh geometry={bulbGeo} material={bulbMat} castShadow receiveShadow />
      </group>

      {/* ── 配套折叠纸盒 ── */}
      {showBox && (
        <group position={BOX_POS}>
          <mesh geometry={boxGeo} material={boxMat} position={[0, (BOX_H - 0.38) / 2, 0]} castShadow receiveShadow />
          {/* 顶部插舌盖 */}
          <mesh geometry={flapGeo} material={boxMat} position={[0, BOX_H - 0.3, 0]} castShadow receiveShadow />
          {/* 前侧插舌折缝 */}
          <mesh geometry={seamGeo} material={seamMat} position={[0, BOX_H - 0.54, BOX_D / 2 + 0.006]} />
          <mesh geometry={seamGeo} material={seamMat} position={[0, 0.12, BOX_D / 2 + 0.006]} />
          <SlotPlane
            slot={slots.boxFront}
            width={BOX_W - 0.4}
            height={(BOX_W - 0.4) / (slots.boxFront?.spec.aspect ?? 0.38)}
            position={[0, BOX_H * 0.49, BOX_D / 2 + 0.012]}
            fallbackColor={boxColor}
            roughness={0.72}
          />
          <SlotPlane
            slot={slots.boxSide}
            width={BOX_D - 0.4}
            height={(BOX_D - 0.4) / (slots.boxSide?.spec.aspect ?? 0.38)}
            position={[BOX_W / 2 + 0.012, BOX_H * 0.49, 0]}
            rotation={[0, Math.PI / 2, 0]}
            fallbackColor={boxColor}
            roughness={0.72}
          />
        </group>
      )}
    </group>
  );
}

export const dropperBottleModel: ModelDefinition = {
  id: 'pack-dropper-bottle',
  name: 'Dropper Bottle & Carton',
  nameZh: '滴管精油瓶套装',
  category: 'packaging',
  tags: ['滴管', '精油', '精华', '纸盒', '琥珀玻璃', '护肤'],
  blurb: '琥珀玻璃滤去杂光，一滴植物精粹与它的素白外盒并肩而立。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 34,
  slots: [
    { id: 'bottleLabel', label: '瓶身标签', accept: 'image', aspect: 1.65, roughness: 0.5 },
    { id: 'boxFront', label: '纸盒正面', accept: 'image', aspect: 0.38, roughness: 0.72 },
    { id: 'boxSide', label: '纸盒侧面', accept: 'image', aspect: 0.38, roughness: 0.72 },
  ],
  params: [
    {
      key: 'glassTint',
      label: '玻璃色泽',
      type: 'select',
      default: 'amber',
      group: '瓶身',
      options: [
        { value: 'amber', label: '琥珀' },
        { value: 'clear', label: '无色' },
        { value: 'cobalt', label: '钴蓝' },
        { value: 'green', label: '墨绿' },
      ],
    },
    { key: 'liquidColor', label: '液体颜色', type: 'color', default: '#dca046', group: '瓶身' },
    {
      key: 'dropperFinish',
      label: '滴管盖',
      type: 'select',
      default: 'white',
      group: '滴管',
      options: [
        { value: 'white', label: '奶白' },
        { value: 'black', label: '哑黑' },
        { value: 'gold', label: '香槟金' },
        { value: 'silver', label: '银' },
      ],
    },
    { key: 'showBox', label: '显示纸盒', type: 'toggle', default: true, group: '纸盒' },
    { key: 'boxColor', label: '纸盒颜色', type: 'color', default: '#f4f1ea', group: '纸盒' },
  ],
  Component: DropperBottleSet,
};
