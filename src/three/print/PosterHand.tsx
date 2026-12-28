import { useMemo } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  DEG,
  createCurvedSheetGeometry,
  pBool,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useDisposableList,
  useTactileMaterial,
} from './shared';

const POSTER_W = 42;
const POSTER_H = 59.4;
const POSTER_BOTTOM_Y = 7.2;
const POSTER_CENTER_Y = POSTER_BOTTOM_Y + POSTER_H * 0.5;

interface FingerSpec {
  pos: [number, number, number];
  rot: [number, number, number];
  lenA: number;
  lenB: number;
  radius: number;
  bend: number;
}

function SculptedHand({
  variant,
  material,
}: {
  variant: 'topRight' | 'bottomLeft';
  material: THREE.Material;
}) {
  const geos = useDisposableList(
    () => [
      new THREE.CapsuleGeometry(1, 1, 8, 14), // 0: generic finger segment
      new THREE.SphereGeometry(1, 20, 14), // 1: palm / knuckle pad
      new THREE.CylinderGeometry(1, 1.06, 1, 20, 1), // 2: wrist forearm
      new THREE.TorusGeometry(1, 0.08, 8, 24), // 3: cuff rim
    ],
    [],
  );
  const [segGeo, padGeo, wristGeo, cuffGeo] = geos;

  const config = useMemo(() => {
    if (variant === 'topRight') {
      // 右上手持握海报右上角：拇指轻压正面，四指绕至背面
      const fingers: FingerSpec[] = [
        { pos: [-1.1, 1.6, -1.4], rot: [DEG(78), DEG(-12), DEG(18)], lenA: 2.7, lenB: 2.1, radius: 0.62, bend: DEG(32) },
        { pos: [0.3, 2.1, -1.6], rot: [DEG(84), DEG(-6), DEG(10)], lenA: 3.0, lenB: 2.3, radius: 0.64, bend: DEG(36) },
        { pos: [1.6, 1.9, -1.5], rot: [DEG(88), DEG(4), DEG(4)], lenA: 2.8, lenB: 2.1, radius: 0.6, bend: DEG(34) },
        { pos: [2.8, 1.4, -1.3], rot: [DEG(92), DEG(14), DEG(-6)], lenA: 2.2, lenB: 1.7, radius: 0.54, bend: DEG(28) },
      ];
      return {
        palmPos: [2.2, 1.2, -2.6] as [number, number, number],
        palmRot: [DEG(18), DEG(-26), DEG(-34)] as [number, number, number],
        palmScale: [3.2, 3.9, 1.25] as [number, number, number],
        wristPos: [6.8, -1.6, -4.4] as [number, number, number],
        wristRot: [DEG(22), DEG(12), DEG(-56)] as [number, number, number],
        wristScale: [2.1, 9.5, 1.7] as [number, number, number],
        cuffPos: [10.6, -4.2, -6.1] as [number, number, number],
        cuffRot: [DEG(22), DEG(12), DEG(-56)] as [number, number, number],
        cuffScale: [2.25, 2.25, 1.85] as [number, number, number],
        thumbPos: [-1.6, -0.2, 0.55] as [number, number, number],
        thumbRot: [DEG(8), DEG(-18), DEG(52)] as [number, number, number],
        thumbLen: 2.6,
        thumbRadius: 0.76,
        fingers,
      };
    }
    // 左手托住左下角：四指在正面微张托底，拇指在背面支撑
    const fingers: FingerSpec[] = [
      { pos: [-1.2, 0.9, 0.85], rot: [DEG(-12), DEG(16), DEG(68)], lenA: 2.9, lenB: 2.3, radius: 0.62, bend: DEG(-18) },
      { pos: [-0.3, 0.2, 1.0], rot: [DEG(-8), DEG(10), DEG(78)], lenA: 3.2, lenB: 2.5, radius: 0.64, bend: DEG(-14) },
      { pos: [0.3, -0.8, 0.95], rot: [DEG(-6), DEG(4), DEG(88)], lenA: 3.0, lenB: 2.3, radius: 0.6, bend: DEG(-12) },
      { pos: [0.6, -1.8, 0.8], rot: [DEG(-4), DEG(-6), DEG(98)], lenA: 2.4, lenB: 1.8, radius: 0.54, bend: DEG(-10) },
    ];
    return {
      palmPos: [-1.8, -1.2, -1.2] as [number, number, number],
      palmRot: [DEG(-16), DEG(22), DEG(28)] as [number, number, number],
      palmScale: [3.3, 3.8, 1.2] as [number, number, number],
      wristPos: [2.2, -3.1, -3.2] as [number, number, number],
      wristRot: [DEG(28), DEG(-14), DEG(-42)] as [number, number, number],
      wristScale: [2.05, 8.8, 1.65] as [number, number, number],
      cuffPos: [5.3, -5.4, -5.1] as [number, number, number],
      cuffRot: [DEG(28), DEG(-14), DEG(-42)] as [number, number, number],
      cuffScale: [2.2, 2.2, 1.8] as [number, number, number],
      thumbPos: [-2.2, 1.6, -1.6] as [number, number, number],
      thumbRot: [DEG(-18), DEG(12), DEG(24)] as [number, number, number],
      thumbLen: 2.5,
      thumbRadius: 0.74,
      fingers,
    };
  }, [variant]);

  return (
    <group>
      {/* 手掌雕塑体 */}
      <mesh
        geometry={padGeo}
        material={material}
        position={config.palmPos}
        rotation={config.palmRot}
        scale={config.palmScale}
        castShadow
        receiveShadow
      />
      {/* 手腕与前臂 */}
      <mesh
        geometry={wristGeo}
        material={material}
        position={config.wristPos}
        rotation={config.wristRot}
        scale={config.wristScale}
        castShadow
        receiveShadow
      />
      {/* 极简雕塑袖口环 */}
      <mesh
        geometry={cuffGeo}
        material={material}
        position={config.cuffPos}
        rotation={[config.cuffRot[0] + DEG(90), config.cuffRot[1], config.cuffRot[2]]}
        scale={config.cuffScale}
        castShadow
      />
      {/* 拇指 */}
      <group position={config.thumbPos} rotation={config.thumbRot}>
        <mesh
          geometry={segGeo}
          material={material}
          scale={[config.thumbRadius, config.thumbLen * 0.55, config.thumbRadius * 0.92]}
          castShadow
        />
        <mesh
          geometry={segGeo}
          material={material}
          position={[0, config.thumbLen * 0.62, 0.15]}
          rotation={[DEG(-14), 0, 0]}
          scale={[config.thumbRadius * 0.88, config.thumbLen * 0.45, config.thumbRadius * 0.85]}
          castShadow
        />
      </group>
      {/* 四指双关节 */}
      {config.fingers.map((f, i) => (
        <group key={i} position={f.pos} rotation={f.rot}>
          <mesh
            geometry={segGeo}
            material={material}
            position={[0, f.lenA * 0.42, 0]}
            scale={[f.radius, f.lenA * 0.48, f.radius * 0.9]}
            castShadow
          />
          <group position={[0, f.lenA * 0.9, 0]} rotation={[f.bend, 0, 0]}>
            <mesh
              geometry={segGeo}
              material={material}
              position={[0, f.lenB * 0.42, 0]}
              scale={[f.radius * 0.88, f.lenB * 0.46, f.radius * 0.82]}
              castShadow
            />
          </group>
        </group>
      ))}
    </group>
  );
}

function PosterHandComponent({ params, slots }: ModelRenderProps) {
  const curl = pNum(params, 'curl', 0.35);
  const showHands = pBool(params, 'showHands', true);
  const paperTint = pStr(params, 'paperTint', '#f6f3eb');
  const handTone = pStr(params, 'handTone', '#c78d72');
  const posterMap = slotTex(slots, 'poster');

  const posterGeo = useDisposable(
    () =>
      createCurvedSheetGeometry({
        width: POSTER_W,
        height: POSTER_H,
        thickness: 0.028,
        segX: 26,
        segY: 36,
        deform: (u, v) => {
          const nx = (u - 0.5) * 2; // -1..1
          const ny = (v - 0.5) * 2; // -1..1
          // 两侧边缘自然内卷
          const edgeCurl = curl * 2.6 * Math.pow(Math.abs(nx), 2.2);
          // 对角握持带来的柔和扭转（右上与左下被固定，自由角微翘）
          const diagTwist = curl * 1.15 * nx * ny;
          // 顶边重力微下垂与柔和起伏
          const topSag = -0.55 * (1 - nx * nx * 0.6) * Math.max(0, ny) * (0.4 + curl * 0.8);
          const wave = Math.sin(nx * Math.PI * 1.3 + ny * 0.8) * 0.22 * curl;
          return [0, topSag, edgeCurl + diagTwist + wave];
        },
      }),
    [curl],
  );

  const posterMat = useTactileMaterial({
    preset: 'paper',
    color: paperTint,
    map: posterMap,
    roughness: 0.58,
    bumpKind: 'paper',
    bumpScale: 0.014,
    bumpRepeat: 5,
  });

  const handMat = useTactileMaterial({
    preset: 'clay',
    color: handTone,
    roughness: 0.62,
    bumpKind: 'noise',
    bumpScale: 0.008,
    bumpRepeat: 3,
    sheen: 0.15,
  });

  // 使纸面弯曲后的右上角与左下角手部精确贴合
  const cornerZ = curl * 2.6;
  const topRightDiag = -curl * 1.15;
  const bottomLeftDiag = -curl * 1.15;

  return (
    <group>
      <mesh
        geometry={posterGeo}
        material={posterMat}
        position={[0, POSTER_CENTER_Y, 0]}
        castShadow
        receiveShadow
      />
      {showHands && (
        <>
          <group
            position={[
              POSTER_W * 0.5 - 1.2,
              POSTER_CENTER_Y + POSTER_H * 0.5 - 1.8,
              cornerZ + topRightDiag,
            ]}
          >
            <SculptedHand variant="topRight" material={handMat} />
          </group>
          <group
            position={[
              -POSTER_W * 0.5 + 6.5,
              POSTER_BOTTOM_Y + 1.6,
              cornerZ * 0.6 + bottomLeftDiag,
            ]}
          >
            <SculptedHand variant="bottomLeft" material={handMat} />
          </group>
        </>
      )}
    </group>
  );
}

export const POSTER_HAND_MODEL: ModelDefinition = {
  id: 'print-poster-hand',
  name: 'Hand-Held A2 Poster',
  nameZh: '双手持握海报',
  category: 'print',
  tags: ['海报', '手持', 'A2', '铜版纸', '独立出版', '雕塑手'],
  blurb: '微卷厚铜版纸与极简雕塑双手，定格画廊布展时的专注一瞬。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -6, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 160,
  slots: [
    {
      id: 'poster',
      label: '海报正面',
      accept: 'both',
      aspect: POSTER_W / POSTER_H,
      roughness: 0.58,
    },
  ],
  params: [
    {
      key: 'curl',
      label: '纸张卷曲度',
      type: 'slider',
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.05,
      group: '纸张',
    },
    {
      key: 'paperTint',
      label: '纸张底色',
      type: 'color',
      default: '#f6f3eb',
      group: '纸张',
    },
    {
      key: 'showHands',
      label: '显示雕塑手部',
      type: 'toggle',
      default: true,
      group: '手部',
    },
    {
      key: 'handTone',
      label: '手部雕塑色调',
      type: 'color',
      default: '#c78d72',
      group: '手部',
    },
  ],
  Component: PosterHandComponent,
};
