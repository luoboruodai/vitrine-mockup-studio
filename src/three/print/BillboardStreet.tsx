import { useMemo } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  DEG,
  createCurvedSheetGeometry,
  createStreetWallTexture,
  pBool,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useDisposableList,
  useTactileMaterial,
} from './shared';

const WALL_W = 184;
const WALL_H = 114;
const WALL_D = 16;
const FRAME_W = 152;
const FRAME_H = 94;
const FRAME_BORDER = 1.6;
const POSTER_ASPECT = 0.7; // 70×100cm 街头海报标准比例

const WALL_FINISHES: Record<
  string,
  { kind: 'concrete' | 'tile' | 'painted'; color: string; roughness: number }
> = {
  concrete: { kind: 'concrete', color: '#a6a39b', roughness: 0.92 },
  tile: { kind: 'tile', color: '#e6e2d8', roughness: 0.38 },
  painted: { kind: 'painted', color: '#d4cec2', roughness: 0.8 },
};

interface PosterPlacement {
  slot: 'ad1' | 'ad2' | 'ad3' | 'ad4';
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  rotZ: number;
  peelCorner: 'tr' | 'bl' | 'br';
}

function BillboardStreetComponent({ params, slots }: ModelRenderProps) {
  const layout = pStr(params, 'layout', 'diptych');
  const backlit = pBool(params, 'backlit', false);
  const wallFinish = pStr(params, 'wallFinish', 'concrete');
  const overlap = pNum(params, 'overlap', 0.35);

  const finish = WALL_FINISHES[wallFinish] ?? WALL_FINISHES.concrete;
  const frontZ = WALL_D * 0.5;
  const frameY = 58;

  // 混凝土矮墙 + 压顶 + 勒脚
  const wallGeos = useDisposableList(
    () => [
      new THREE.BoxGeometry(WALL_W, WALL_H, WALL_D),
      new THREE.BoxGeometry(WALL_W + 3.2, 3.2, WALL_D + 3.2),
      new THREE.BoxGeometry(WALL_W + 1.6, 4.2, WALL_D + 1.8),
      new THREE.BoxGeometry(0.32, WALL_H - 10, 0.05), // 伸缩缝（嵌平细缝，避免凸条横穿灯箱）
    ],
    [],
  );
  const [wallGeo, copingGeo, plinthGeo, jointGeo] = wallGeos;

  // 金属广告框（四边铝型材 + 深色底板）
  const frameGeos = useDisposableList(
    () => [
      new THREE.BoxGeometry(FRAME_W + FRAME_BORDER * 2, FRAME_BORDER, 1.5), // 0: 上下横框
      new THREE.BoxGeometry(FRAME_BORDER, FRAME_H, 1.5), // 1: 左右竖框
      new THREE.BoxGeometry(FRAME_W, FRAME_H, 0.3), // 2: 背板
      new THREE.BoxGeometry(FRAME_W - 1.2, 0.35, 0.35), // 3: 灯箱灯带
    ],
    [],
  );
  const [frameHGeo, frameVGeo, trayGeo, ledGeo] = frameGeos;

  // 排布海报：支持重叠、微歪与撕角翘起
  const placements = useMemo<PosterPlacement[]>(() => {
    // 背板托盘顶面位于 frontZ + 0.27；单张纸 Z 包络厚约 0.145cm，层间 0.17cm 步长保证任意 overlap 下上层最低面恒高于下层最高面
    const innerZ = frontZ + 0.34;
    const layerZ = (i: number) => innerZ + i * 0.17;
    if (layout === 'single') {
      const h = FRAME_H - 2.4;
      const w = h * POSTER_ASPECT;
      return [
        { slot: 'ad1', x: 0, y: frameY, z: layerZ(0), w, h, rotZ: DEG(-0.4), peelCorner: 'tr' },
      ];
    }
    if (layout === 'quad') {
      const h = (FRAME_H - 4.4) * 0.5;
      const w = h * POSTER_ASPECT;
      const gapX = w * 0.5 + 1.6 - overlap * 4.8;
      const gapY = h * 0.5 + 0.9 - overlap * 2.6;
      return [
        { slot: 'ad1', x: -gapX, y: frameY + gapY, z: layerZ(0), w, h, rotZ: DEG(-1.1), peelCorner: 'tr' },
        { slot: 'ad2', x: gapX, y: frameY + gapY, z: layerZ(1), w, h, rotZ: DEG(0.8), peelCorner: 'bl' },
        { slot: 'ad3', x: -gapX, y: frameY - gapY, z: layerZ(2), w, h, rotZ: DEG(0.9), peelCorner: 'br' },
        { slot: 'ad4', x: gapX, y: frameY - gapY, z: layerZ(3), w, h, rotZ: DEG(-0.7), peelCorner: 'tr' },
      ];
    }
    // 默认双联
    const h = FRAME_H - 2.6;
    const w = h * POSTER_ASPECT;
    const dx = w * 0.5 + 2.8 - overlap * 11.5;
    return [
      { slot: 'ad1', x: -dx, y: frameY, z: layerZ(0), w, h, rotZ: DEG(-0.6), peelCorner: 'tr' },
      { slot: 'ad2', x: dx, y: frameY, z: layerZ(1), w, h, rotZ: DEG(0.7), peelCorner: 'bl' },
    ];
  }, [layout, overlap, frontZ]);

  // 每张海报独立的微卷曲 + 撕角翘起薄壳
  const posterGeos = useDisposableList(
    () =>
      placements.map((pl, idx) =>
        createCurvedSheetGeometry({
          width: pl.w,
          height: pl.h,
          thickness: 0.025,
          segX: 14,
          segY: 18,
          deform: (u, v) => {
            const nx = (u - 0.5) * 2;
            const ny = (v - 0.5) * 2;
            // 撕角位置：右上角(tr)、左下角(bl)、右下角(br)
            let dist = 1;
            if (pl.peelCorner === 'tr') dist = Math.hypot(nx - 1, ny - 1);
            else if (pl.peelCorner === 'bl') dist = Math.hypot(nx + 1, ny + 1);
            else dist = Math.hypot(nx - 1, ny + 1);
            const peel = Math.pow(Math.max(0, 1 - dist / 0.42), 2.2) * (0.06 + idx * 0.01);
            const ripple = 0.015 * Math.sin(nx * 3.2 + idx) * Math.cos(ny * 2.6);
            return [0, 0, peel + ripple];
          },
        }),
      ),
    [placements],
  );

  const wallTex = useDisposable(
    () => createStreetWallTexture(finish.kind, finish.color, 1024, 1024),
    [finish],
  );

  const wallMat = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: wallTex,
        bumpMap: wallTex,
        bumpScale: finish.kind === 'concrete' ? 0.08 : finish.kind === 'tile' ? 0.06 : 0.025,
        roughness: finish.roughness,
        metalness: 0,
      }),
    [wallTex, finish],
  );

  const metalMat = useTactileMaterial({
    preset: 'brushed-metal',
    color: '#9da2a8',
    roughness: 0.36,
    metalness: 0.85,
    bumpKind: 'brushed',
    bumpScale: 0.015,
    bumpRepeat: 6,
  });

  const trayMat = useTactileMaterial({
    preset: 'matte-plastic',
    color: '#1e1f23',
    roughness: 0.85,
    bumpKind: null,
  });

  const jointMat = useTactileMaterial({
    preset: 'concrete',
    color: '#5e5c57',
    roughness: 0.95,
    bumpKind: null,
  });

  const ledMat = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: new THREE.Color('#fff8ea'),
        emissiveIntensity: backlit ? 2.2 : 0,
        roughness: 0.4,
      }),
    [backlit],
  );

  const adMaps = {
    ad1: slotTex(slots, 'ad1'),
    ad2: slotTex(slots, 'ad2'),
    ad3: slotTex(slots, 'ad3'),
    ad4: slotTex(slots, 'ad4'),
  };

  const adMats = useDisposableList(
    () =>
      (['ad1', 'ad2', 'ad3', 'ad4'] as const).map((key) => {
        const tex = adMaps[key];
        return new THREE.MeshStandardMaterial({
          color: '#f4f0e7',
          map: tex ?? null,
          roughness: 0.58,
          metalness: 0,
          emissive: new THREE.Color('#ffffff'),
          emissiveMap: backlit ? tex : null,
          emissiveIntensity: backlit ? (tex ? 0.48 : 0.08) : 0,
          side: THREE.DoubleSide,
        });
      }),
    [adMaps.ad1, adMaps.ad2, adMaps.ad3, adMaps.ad4, backlit],
  );

  const slotIndex = { ad1: 0, ad2: 1, ad3: 2, ad4: 3 };

  return (
    <group>
      {/* 矮墙主体（底面对齐 y = 0） */}
      <mesh
        geometry={wallGeo}
        material={wallMat}
        position={[0, WALL_H * 0.5, 0]}
        castShadow
        receiveShadow
      />
      {/* 顶部混凝土压顶 */}
      <mesh
        geometry={copingGeo}
        material={wallMat}
        position={[0, WALL_H + 1.2, 0]}
        castShadow
        receiveShadow
      />
      {/* 底部勒脚 */}
      <mesh
        geometry={plinthGeo}
        material={wallMat}
        position={[0, 2.1, 0]}
        receiveShadow
      />
      {/* 墙面伸缩缝 */}
      <mesh
        geometry={jointGeo}
        material={jointMat}
        position={[-WALL_W * 0.44, WALL_H * 0.5, frontZ + 0.005]}
      />
      <mesh
        geometry={jointGeo}
        material={jointMat}
        position={[WALL_W * 0.44, WALL_H * 0.5, frontZ + 0.005]}
      />

      {/* 金属边框广告位 */}
      <mesh
        geometry={trayGeo}
        material={trayMat}
        position={[0, frameY, frontZ + 0.12]}
        receiveShadow
      />
      <mesh
        geometry={frameHGeo}
        material={metalMat}
        position={[0, frameY + FRAME_H * 0.5 + FRAME_BORDER * 0.5, frontZ + 0.65]}
        castShadow
      />
      <mesh
        geometry={frameHGeo}
        material={metalMat}
        position={[0, frameY - FRAME_H * 0.5 - FRAME_BORDER * 0.5, frontZ + 0.65]}
        castShadow
      />
      <mesh
        geometry={frameVGeo}
        material={metalMat}
        position={[-FRAME_W * 0.5 - FRAME_BORDER * 0.5, frameY, frontZ + 0.65]}
        castShadow
      />
      <mesh
        geometry={frameVGeo}
        material={metalMat}
        position={[FRAME_W * 0.5 + FRAME_BORDER * 0.5, frameY, frontZ + 0.65]}
        castShadow
      />

      {/* 背光灯带 */}
      {backlit && (
        <>
          <mesh
            geometry={ledGeo}
            material={ledMat}
            position={[0, frameY + FRAME_H * 0.5 - 0.35, frontZ + 0.36]}
          />
          <mesh
            geometry={ledGeo}
            material={ledMat}
            position={[0, frameY - FRAME_H * 0.5 + 0.35, frontZ + 0.36]}
          />
        </>
      )}

      {/* 拼贴海报层 */}
      {placements.map((pl, i) => (
        <mesh
          key={pl.slot}
          geometry={posterGeos[i]}
          material={adMats[slotIndex[pl.slot]]}
          position={[pl.x, pl.y, pl.z]}
          rotation={[0, 0, pl.rotZ]}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}

export const BILLBOARD_STREET_MODEL: ModelDefinition = {
  id: 'print-billboard-street',
  name: 'Street Poster Wall',
  nameZh: '街头海报墙',
  category: 'print',
  tags: ['街头', '海报墙', '灯箱', '混凝土', '拼贴', '户外广告'],
  blurb: '清水混凝土矮墙嵌着金属广告框，微翘撕角的拼贴海报带着城市街头的粗粝温度。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -10, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 420,
  slots: [
    { id: 'ad1', label: '海报位 1', accept: 'both', aspect: POSTER_ASPECT, roughness: 0.58 },
    { id: 'ad2', label: '海报位 2', accept: 'both', aspect: POSTER_ASPECT, roughness: 0.58 },
    { id: 'ad3', label: '海报位 3', accept: 'both', aspect: POSTER_ASPECT, roughness: 0.58 },
    { id: 'ad4', label: '海报位 4', accept: 'both', aspect: POSTER_ASPECT, roughness: 0.58 },
  ],
  params: [
    {
      key: 'layout',
      label: '排布版式',
      type: 'select',
      default: 'diptych',
      group: '版式',
      options: [
        { value: 'single', label: '单幅主视觉' },
        { value: 'diptych', label: '双联并排' },
        { value: 'quad', label: '四宫格拼贴' },
      ],
    },
    {
      key: 'overlap',
      label: '重叠程度',
      type: 'slider',
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.05,
      group: '版式',
    },
    {
      key: 'backlit',
      label: '灯箱背光',
      type: 'toggle',
      default: false,
      group: '灯光',
    },
    {
      key: 'wallFinish',
      label: '墙面质感',
      type: 'select',
      default: 'concrete',
      group: '墙体',
      options: [
        { value: 'concrete', label: '清水混凝土' },
        { value: 'tile', label: '画廊白瓷砖' },
        { value: 'painted', label: '暖灰刷漆' },
      ],
    },
  ],
  Component: BillboardStreetComponent,
};
