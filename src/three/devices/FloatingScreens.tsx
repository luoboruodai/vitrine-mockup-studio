/**
 * device-floating-screens — 悬浮手机 + UI 卡片层叠场景（招牌场景）
 * 中央悬浮旗舰手机 + 周围 2~6 张不同深度与微倾角的独立悬浮 UI 玻璃卡片
 */

import React from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps, ResolvedSlot } from '@/types/scene';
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
  useDisposable,
  useDisposableList,
  usePhysicalMaterial,
  usePreset,
  useStandardMaterial,
} from './shared';

const PHONE_W = 7.5;
const PHONE_H = 15.8;
const PHONE_D = 0.82;
const PHONE_SCR_W = 7.12;
const PHONE_SCR_H = (PHONE_SCR_W * 19.5) / 9; // 15.43 cm
const PHONE_BEZEL_D = 0.06;
const PHONE_BEZEL_FRONT_Z = PHONE_D / 2 + 0.018;
const PHONE_SCREEN_Z = PHONE_BEZEL_FRONT_Z + SCREEN_LAYER_GAP;
const PHONE_BASE_Y = 2.6; // 手机底边悬浮高度（> 0）
const PHONE_CENTER_Y = PHONE_BASE_Y + PHONE_H / 2; // 10.5

const BODY_COLORS: Record<string, string> = {
  'space-black': '#2a2b30',
  'titanium-natural': '#9d968b',
  'mist-blue': '#7d90a4',
  ivory: '#e8e2d6',
};

interface CardSpec {
  id: string;
  slotId: string | null;
  w: number;
  h: number;
  pos: [number, number, number];
  rot: [number, number, number];
  phase: number;
}

const CARD_LAYOUT: CardSpec[] = [
  {
    id: 'card1',
    slotId: 'card1',
    w: 9.2,
    h: 5.4,
    pos: [-7.4, 4.2, 2.4],
    rot: [deg(-4), deg(22), deg(-6)],
    phase: 0.0,
  },
  {
    id: 'card2',
    slotId: 'card2',
    w: 5.6,
    h: 7.2,
    pos: [7.6, 3.2, 1.6],
    rot: [deg(3), deg(-24), deg(5)],
    phase: 1.15,
  },
  {
    id: 'card3',
    slotId: 'card3',
    w: 8.0,
    h: 3.6,
    pos: [-6.8, -4.6, 3.2],
    rot: [deg(5), deg(18), deg(4)],
    phase: 2.3,
  },
  {
    id: 'card4',
    slotId: 'card4',
    w: 6.0,
    h: 5.2,
    pos: [7.0, -4.8, 2.6],
    rot: [deg(-3), deg(-20), deg(-5)],
    phase: 3.45,
  },
  {
    id: 'ambient1',
    slotId: null,
    w: 5.2,
    h: 5.2,
    pos: [-5.4, 0.8, -2.8],
    rot: [deg(6), deg(28), deg(-8)],
    phase: 4.6,
  },
  {
    id: 'ambient2',
    slotId: null,
    w: 6.4,
    h: 4.0,
    pos: [5.8, 6.2, -3.2],
    rot: [deg(-5), deg(-26), deg(7)],
    phase: 5.4,
  },
];

interface Box3 { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }
function cardBounds(cx: number, cy: number, cz: number, spec: CardSpec): Box3 {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(spec.rot[0], spec.rot[1], spec.rot[2], 'XYZ'));
  const e = m.elements, t = 0.22;
  const ex = Math.abs(e[0]) * spec.w / 2 + Math.abs(e[4]) * spec.h / 2 + Math.abs(e[8]) * t / 2;
  const ey = Math.abs(e[1]) * spec.w / 2 + Math.abs(e[5]) * spec.h / 2 + Math.abs(e[9]) * t / 2;
  const ez = Math.abs(e[2]) * spec.w / 2 + Math.abs(e[6]) * spec.h / 2 + Math.abs(e[10]) * t / 2;
  return { minX: cx - ex, maxX: cx + ex, minY: cy - ey, maxY: cy + ey, minZ: cz - ez, maxZ: cz + ez };
}
function overlapBox(a: Box3, b: Box3): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY && a.minZ < b.maxZ && a.maxZ > b.minZ;
}
export function computeFloatingCardPositions(spread: number, floatPhase: number, count: number): [number, number, number][] {
  const centerY = PHONE_CENTER_Y, out: [number, number, number][] = [];
  const phoneBox: Box3 = { minX: -PHONE_W / 2 - 0.25, maxX: PHONE_W / 2 + 0.25, minY: 2.5, maxY: PHONE_CENTER_Y + PHONE_H / 2 + 0.2, minZ: -0.95, maxZ: 0.85 };
  for (let i = 0; i < count; i++) {
    const spec = CARD_LAYOUT[i];
    const dirZ = spec.pos[2] >= 0 ? 1 : -1;
    let px = spec.pos[0] * spread, py = PHONE_CENTER_Y + spec.pos[1] * (0.65 + spread * 0.35) + Math.sin(floatPhase + spec.phase) * 0.28, pz = spec.pos[2] * spread;
    for (let step = 0; step < 80; step++) {
      const b = cardBounds(px, py, pz, spec);
      const hitOther = out.some((p, j) => overlapBox(b, cardBounds(p[0], p[1], p[2], CARD_LAYOUT[j])));
      if (!overlapBox(b, phoneBox) && !hitOther) break;
      pz += dirZ * 0.18;
    }
    out.push([px, py, pz]);
  }
  return out;
}

interface FloatingCardProps {
  spec: CardSpec;
  spread: number;
  floatPhase: number;
  brightness: number;
  texture: THREE.Texture | null;
  roughness: number;
  slot?: ResolvedSlot;
  worldPos?: [number, number, number];
}

function FloatingCard({
  spec,
  spread,
  floatPhase,
  brightness,
  texture,
  roughness,
  slot,
  worldPos,
}: FloatingCardProps): React.JSX.Element {
  const { w, h } = spec;
  const radius = Math.min(w, h) * 0.16;
  const thickness = 0.22;

  const slabGeom = useDisposable(
    () => createSlabGeometry(w, h, thickness, radius, 0.07, 12, 2),
    [w, h, thickness, radius],
  );

  const glassMat = usePhysicalMaterial(
    {
      color: '#1b1d24',
      roughness: 0.22,
      metalness: 0.08,
      transmission: texture ? 0.25 : 0.58,
      ior: 1.5,
      thickness: 0.6,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25,
      transparent: false,
      opacity: 1,
    },
    [texture],
  );

  // 无贴图时的程序化 UI 骨架元素（低分段挤出，6 卡全开仍严控总面数）
  const skeletonGeoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(0.46, 0.46, 0.03, 18), // 0: 头像/封面圆
      createSlabGeometry(1, 0.24, 0.025, 0.11, 0.004, 5, 1), // 1: 标题条（单位宽，按卡片缩放）
      createSlabGeometry(1, 0.18, 0.025, 0.085, 0.004, 5, 1), // 2: 副标题条
      createSlabGeometry(1.1, 0.42, 0.03, 0.2, 0.005, 6, 1), // 3: 酸柠强调胶囊按钮
    ],
    [],
  );
  const avatarMat = useStandardMaterial(
    {
      color: '#3a3f4d',
      roughness: 0.4,
      emissive: new THREE.Color('#262a35'),
      emissiveIntensity: 0.4,
    },
    [],
  );
  const barLightMat = useStandardMaterial(
    {
      color: '#e9e5dc',
      roughness: 0.45,
      emissive: new THREE.Color('#e9e5dc'),
      emissiveIntensity: 0.25,
    },
    [],
  );
  const barDimMat = useStandardMaterial(
    {
      color: '#6e7380',
      roughness: 0.5,
      emissive: new THREE.Color('#6e7380'),
      emissiveIntensity: 0.18,
    },
    [],
  );
  const accentMat = useStandardMaterial(
    {
      color: '#d8ff4a',
      roughness: 0.3,
      emissive: new THREE.Color('#d8ff4a'),
      emissiveIntensity: 0.45,
    },
    [],
  );

  const bobY = Math.sin(floatPhase + spec.phase) * 0.28;
  const swayZ = Math.sin(floatPhase * 0.7 + spec.phase) * deg(1.3);

  const px = worldPos ? worldPos[0] : spec.pos[0] * spread;
  const py = worldPos ? worldPos[1] : PHONE_CENTER_Y + spec.pos[1] * (0.65 + spread * 0.35) + bobY;
  const pz = worldPos ? worldPos[2] : spec.pos[2] * spread;

  const pad = 0.26;
  const innerR = Math.max(0.2, radius - pad * 0.6);
  const avScale = Math.min(0.42, h * 0.1) / 0.46;
  const mx = Math.min(0.55, w * 0.09), my = Math.min(0.5, h * 0.11);
  const avR = 0.46 * avScale, ax = -w / 2 + mx + avR, ay = h / 2 - my - avR;
  const tx0 = ax + avR + 0.24;
  const barW = Math.max(0.3, Math.min(w * 0.4, w / 2 - mx - tx0));

  return (
    <group position={[px, py, pz]} rotation={[spec.rot[0], spec.rot[1], spec.rot[2] + swayZ]}>
      {/* 毛玻璃卡片底托 */}
      <mesh geometry={slabGeom} material={glassMat} castShadow={false} receiveShadow={false} />

      {texture ? (
        <ScreenPlane
          width={w - pad * 2}
          height={h - pad * 2}
          radius={innerR}
          texture={texture}
          slot={slot}
          brightness={brightness}
          roughness={roughness}
          position={[0, 0, thickness / 2 + SCREEN_LAYER_GAP]}
        />
      ) : (
        <group position={[0, 0, thickness / 2 + 0.011]}>
          <mesh geometry={skeletonGeoms[0]} material={avatarMat} rotation={[Math.PI / 2, 0, 0]} scale={[avScale, 1, avScale]} position={[ax, ay, 0]} />
          <mesh geometry={skeletonGeoms[1]} material={barLightMat} scale={[barW, 1, 1]} position={[tx0 + barW * 0.5, ay + 0.14, 0]} />
          <mesh geometry={skeletonGeoms[2]} material={barDimMat} scale={[barW * 0.68, 1, 1]} position={[tx0 + barW * 0.34, ay - 0.2, 0]} />
          <mesh geometry={skeletonGeoms[3]} material={accentMat} position={[-w / 2 + mx + 0.6, -h / 2 + my + 0.2, 0]} />
        </group>
      )}
    </group>
  );
}

function FloatingScreensComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const spread = numParam(params, 'spread', 1, 0.5, 2);
  const cardCount = Math.round(numParam(params, 'cardCount', 5, 2, 6));
  const floatPhase = numParam(params, 'floatPhase', 0, 0, 6.28);
  const bodyColor = colorParam(params, 'bodyColor', BODY_COLORS, 'space-black');
  const screenBrightness = numParam(params, 'screenBrightness', 1.05, 0, 2);

  const mainTex = slotTexture(slots, 'mainScreen');
  const mainRough = slotRoughness(slots, 'mainScreen', 0.12);

  const frameMat = usePreset('titanium', {
    color: bodyColor,
    roughness: 0.3,
    metalness: 0.92,
  });
  const glassMat = usePhysicalMaterial(
    { color: '#050507', roughness: 0.08, metalness: 0.08, clearcoat: 1 },
    [],
  );
  const backMat = usePhysicalMaterial(
    { color: bodyColor, roughness: 0.36, metalness: 0.14, clearcoat: 0.6 },
    [bodyColor],
  );

  const phoneFrameGeom = useDisposable(
    () => createSlabGeometry(PHONE_W, PHONE_H, PHONE_D, 0.96, 0.13, 16, 3),
    [],
  );
  const phoneBezelGeom = useDisposable(
    () => createSlabGeometry(PHONE_W - 0.22, PHONE_H - 0.22, PHONE_BEZEL_D, 0.86, 0.012, 14, 2),
    [],
  );
  const phoneBackGeom = useDisposable(
    () => createSlabGeometry(PHONE_W - 0.24, PHONE_H - 0.24, 0.06, 0.86, 0.012, 14, 2),
    [],
  );
  const camPlateauGeom = useDisposable(
    () => createSlabGeometry(3.15, 3.3, 0.16, 0.72, 0.03, 16, 2),
    [],
  );
  const islandGeom = useDisposable(() => createPillGeometry(1.8, 0.5, 0.016, 0.004, 12), []);
  const btnGeom = useDisposable(() => createPillGeometry(0.22, 1.4, 0.09, 0.02, 8), []);

  const phoneBob = Math.sin(floatPhase) * 0.18;
  const cardPositions = React.useMemo(() => computeFloatingCardPositions(spread, floatPhase, cardCount), [spread, floatPhase, cardCount]);

  return (
    <group>
      {/* 中央悬浮手机 */}
      <group position={[0, PHONE_CENTER_Y + phoneBob, 0]} rotation={[deg(-2), 0, 0]}>
        <mesh geometry={phoneFrameGeom} material={frameMat} castShadow receiveShadow />
        <mesh
          geometry={phoneBezelGeom}
          material={glassMat}
          position={[0, 0, PHONE_BEZEL_FRONT_Z - PHONE_BEZEL_D / 2]}
        />
        <mesh
          geometry={phoneBackGeom}
          material={backMat}
          position={[0, 0, -(PHONE_D / 2 - 0.012)]}
          castShadow
          receiveShadow
        />

        {/* 主屏幕 */}
        <ScreenPlane
          width={PHONE_SCR_W}
          height={PHONE_SCR_H}
          radius={0.78}
          texture={mainTex}
          slot={slots.mainScreen}
          brightness={screenBrightness}
          roughness={mainRough}
          position={[0, 0, PHONE_SCREEN_Z]}
        />
        <mesh
          geometry={islandGeom}
          material={glassMat}
          position={[0, PHONE_SCR_H / 2 - 0.6, PHONE_SCREEN_Z + 0.012]}
        />

        {/* 背部双摄模组 */}
        <group position={[1.72, 5.65, -PHONE_D / 2]}>
          <mesh
            geometry={camPlateauGeom}
            material={backMat}
            position={[0, 0, -0.07]}
            castShadow
          />
          <CameraLens
            radius={0.64}
            protrusion={0.16}
            ringMaterial={frameMat}
            position={[0, 0.78, -0.15]}
          />
          <CameraLens
            radius={0.64}
            protrusion={0.16}
            ringMaterial={frameMat}
            position={[0, -0.78, -0.15]}
          />
        </group>

        {/* 侧键 */}
        <mesh
          geometry={btnGeom}
          material={frameMat}
          rotation={[0, Math.PI / 2, 0]}
          position={[PHONE_W / 2 + 0.02, 2.5, 0]}
          castShadow
        />
        <mesh
          geometry={btnGeom}
          material={frameMat}
          rotation={[0, Math.PI / 2, 0]}
          position={[-PHONE_W / 2 - 0.02, 2.9, 0]}
          castShadow
        />
      </group>

      {/* 周围独立悬浮 UI 小卡片（不同深度与微倾角） */}
      {CARD_LAYOUT.slice(0, cardCount).map((spec, i) => (
        <FloatingCard
          key={spec.id}
          spec={spec}
          spread={spread}
          floatPhase={floatPhase}
          brightness={screenBrightness}
          texture={spec.slotId ? slotTexture(slots, spec.slotId) : null}
          roughness={spec.slotId ? slotRoughness(slots, spec.slotId, 0.14) : 0.18}
          slot={spec.slotId ? slots[spec.slotId] : undefined}
          worldPos={cardPositions[i]}
        />
      ))}
    </group>
  );
}

export const FLOATING_SCREENS_MODEL: ModelDefinition = {
  id: 'device-floating-screens',
  name: 'Floating UI Stage',
  nameZh: '悬浮手机与 UI 卡片',
  category: 'device',
  tags: ['悬浮', '手机', 'UI 卡片', '层叠', '招牌场景', 'Glassmorphism'],
  blurb: '手机悬在暗色舞台中央，零碎界面像失重的明信片绕着它漂浮。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -12, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 58,
  slots: [
    {
      id: 'mainScreen',
      label: '手机主屏',
      accept: 'both',
      aspect: 9 / 19.5,
      emissive: true,
      roughness: 0.12,
    },
    {
      id: 'card1',
      label: '悬浮卡片 1',
      accept: 'both',
      aspect: 9.2 / 5.4,
      emissive: true,
      roughness: 0.14,
    },
    {
      id: 'card2',
      label: '悬浮卡片 2',
      accept: 'both',
      aspect: 5.6 / 7.2,
      emissive: true,
      roughness: 0.14,
    },
    {
      id: 'card3',
      label: '悬浮卡片 3',
      accept: 'both',
      aspect: 8.0 / 3.6,
      emissive: true,
      roughness: 0.14,
    },
    {
      id: 'card4',
      label: '悬浮卡片 4',
      accept: 'both',
      aspect: 6.0 / 5.2,
      emissive: true,
      roughness: 0.14,
    },
  ],
  params: [
    {
      key: 'spread',
      label: '展开间距',
      type: 'slider',
      default: 1,
      min: 0.5,
      max: 2,
      step: 0.05,
      group: '布局',
    },
    {
      key: 'cardCount',
      label: '卡片数量',
      type: 'slider',
      default: 5,
      min: 2,
      max: 6,
      step: 1,
      group: '布局',
    },
    {
      key: 'floatPhase',
      label: '漂浮相位',
      type: 'slider',
      default: 0,
      min: 0,
      max: 6.28,
      step: 0.02,
      group: '动效',
    },
    {
      key: 'bodyColor',
      label: '手机配色',
      type: 'select',
      default: 'space-black',
      group: '外观',
      options: [
        { value: 'space-black', label: '深空黑' },
        { value: 'titanium-natural', label: '钛原色' },
        { value: 'mist-blue', label: '雾蓝' },
        { value: 'ivory', label: '象牙白' },
      ],
    },
    {
      key: 'screenBrightness',
      label: '屏幕亮度',
      type: 'slider',
      default: 1.05,
      min: 0,
      max: 2,
      step: 0.05,
      group: '屏幕',
    },
  ],
  Component: FloatingScreensComponent,
};
