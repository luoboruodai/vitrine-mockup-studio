import { useMemo } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  DEG,
  createCurvedSheetGeometry,
  createRoundedRectShape,
  mulberry32,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useDisposableList,
  useTactileMaterial,
} from './shared';

const WALL_W = 58;
const WALL_H = 76;
const WALL_D = 1.8;
const POSTER_W = 42;
const POSTER_H = 59.4;
const POSTER_CENTER_Y = 39.5;
const POSTER_Z = 0.1;

const TAPE_PRESETS: Record<string, { color: string; opacity: number; roughness: number }> = {
  sakura: { color: '#f3a6b8', opacity: 0.84, roughness: 0.76 },
  kraft: { color: '#c69b6d', opacity: 0.88, roughness: 0.82 },
  lime: { color: '#d8ff4a', opacity: 0.86, roughness: 0.74 },
  clear: { color: '#eef1f3', opacity: 0.38, roughness: 0.42 },
};

interface TapePlacement {
  x: number;
  y: number;
  z: number;
  rotZ: number;
  seed: number;
}

function posterWarpDz(u: number, v: number, paperWarp: number): number {
  const nx = (u - 0.5) * 2;
  const ny = (v - 0.5) * 2;
  const cornerDist = Math.min(
    Math.hypot(nx + 1, ny - 1),
    Math.hypot(nx - 1, ny - 1),
    Math.hypot(nx + 1, ny + 1),
    Math.hypot(nx - 1, ny + 1),
  );
  const free = THREE.MathUtils.smoothstep(cornerDist, 0.18, 0.85);
  const bulge =
    (0.28 + paperWarp * 0.52) *
    Math.cos(nx * Math.PI * 0.5) *
    Math.cos(ny * Math.PI * 0.48) *
    (0.35 + free * 0.65);
  const ripple =
    paperWarp *
    0.22 *
    free *
    Math.sin(nx * 4.6 + ny * 2.8) *
    Math.cos(ny * 3.4 - nx * 1.6);
  const bottomLift = paperWarp * 0.24 * free * Math.max(0, -ny) * (0.4 + 0.6 * nx * nx);
  return bulge + ripple + bottomLift;
}

/** 贴合海报曲面与墙面落差的撕边胶带（墙段贴墙 z≈0.004，跨纸段平滑爬升贴合纸面，杜绝悬空与切纸穿模） */
function createDrapedTapeGeometry(tp: TapePlacement, paperWarp: number): THREE.BufferGeometry {
  const length = 6.4;
  const width = 2.05;
  const segL = 28;
  const segW = 4;
  const rng = mulberry32(101 + tp.seed * 37);
  const jagL = Array.from({ length: segW + 1 }, (_, j) => (j === 0 || j === segW ? 0.08 : (rng() - 0.45) * 0.42 + (j % 2 === 0 ? 0.14 : -0.12)));
  const jagR = Array.from({ length: segW + 1 }, (_, j) => (j === 0 || j === segW ? 0.06 : (rng() - 0.45) * 0.42 + (j % 2 === 0 ? -0.12 : 0.14)));
  const cosR = Math.cos(tp.rotZ);
  const sinR = Math.sin(tp.rotZ);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segL; i++) {
    const ti = i / segL;
    const endL = Math.pow(1 - ti, 8);
    const endR = Math.pow(ti, 8);
    for (let j = 0; j <= segW; j++) {
      const tj = j / segW;
      const s = (ti - 0.5) * length + jagL[j] * endL + jagR[j] * endR;
      const t = (tj - 0.5) * width;
      const dx = s * cosR - t * sinR;
      const dy = s * sinR + t * cosR;
      const wx = tp.x + dx;
      const wy = tp.y + dy;
      const u = wx / POSTER_W + 0.5;
      const v = (wy - POSTER_CENTER_Y) / POSTER_H + 0.5;
      const inset = Math.min(u, 1 - u) * POSTER_W;
      const insetY = Math.min(v, 1 - v) * POSTER_H;
      const dEdge = Math.min(inset, insetY);
      const w = THREE.MathUtils.smoothstep(dEdge, -0.6, 0.6);
      const paperTopZ = POSTER_Z + posterWarpDz(u, v, paperWarp) + 0.012;
      const z = (0.004 * (1 - w) + (paperTopZ + 0.006) * w);
      positions.push(wx, wy, z);
      uvs.push(ti, tj);
    }
  }
  const cols = segW + 1;
  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * cols + j;
      const b = a + cols;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function PosterWallComponent({ params, slots }: ModelRenderProps) {
  const tapeColor = pStr(params, 'tapeColor', 'sakura');
  const tapeCount = Math.round(Math.max(2, Math.min(4, pNum(params, 'tapeCount', 4))));
  const wallColor = pStr(params, 'wallColor', '#d8d5ce');
  const paperWarp = pNum(params, 'paperWarp', 0.4);
  const posterMap = slotTex(slots, 'poster');

  const tapeCfg = TAPE_PRESETS[tapeColor] ?? TAPE_PRESETS.sakura;

  // 微凸倒角墙面板（底部对齐 y = 0）
  const wallGeo = useDisposable(() => {
    const shape = createRoundedRectShape(WALL_W, WALL_H, 0.35);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: WALL_D - 0.24,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.12,
      bevelSegments: 2,
      curveSegments: 4,
    });
    // 令正面 (+Z) 位于 z = 0，背面向 -Z 延伸
    geo.translate(0, WALL_H * 0.5, -WALL_D + 0.12);
    geo.computeVertexNormals();
    return geo;
  }, []);

  // 手工贴墙起伏纸张（四角被胶带压住，中部与底边有空气感微鼓）
  const posterGeo = useDisposable(
    () =>
      createCurvedSheetGeometry({
        width: POSTER_W,
        height: POSTER_H,
        thickness: 0.024,
        segX: 24,
        segY: 32,
        deform: (u, v) => {
          return [0, 0, posterWarpDz(u, v, paperWarp)];
        },
      }),
    [paperWarp],
  );

  const tapePlacements = useMemo<TapePlacement[]>(() => {
    const hw = POSTER_W * 0.5;
    const hh = POSTER_H * 0.5;
    const cy = POSTER_CENTER_Y;
    const topLeft: TapePlacement = {
      x: -hw + 0.4,
      y: cy + hh - 0.3,
      z: POSTER_Z + 0.12,
      rotZ: DEG(-38),
      seed: 0,
    };
    const topRight: TapePlacement = {
      x: hw - 0.4,
      y: cy + hh - 0.3,
      z: POSTER_Z + 0.12,
      rotZ: DEG(38),
      seed: 1,
    };
    if (tapeCount === 2) return [topLeft, topRight];
    if (tapeCount === 3) {
      return [
        topLeft,
        topRight,
        {
          x: 0.2,
          y: cy - hh + 0.25,
          z: POSTER_Z + 0.14 + paperWarp * 0.16,
          rotZ: DEG(4),
          seed: 2,
        },
      ];
    }
    return [
      topLeft,
      topRight,
      {
        x: -hw + 0.4,
        y: cy - hh + 0.3,
        z: POSTER_Z + 0.13,
        rotZ: DEG(36),
        seed: 3,
      },
      {
        x: hw - 0.4,
        y: cy - hh + 0.3,
        z: POSTER_Z + 0.13,
        rotZ: DEG(-36),
        seed: 4,
      },
    ];
  }, [tapeCount, paperWarp]);

  // 手工撕边和纸胶带（按各自落点贴合纸面起伏与墙面）
  const tapeGeos = useDisposableList(
    () => tapePlacements.map((tp) => createDrapedTapeGeometry(tp, paperWarp)),
    [tapePlacements, paperWarp],
  );

  const wallMat = useTactileMaterial({
    preset: 'concrete',
    color: wallColor,
    roughness: 0.88,
    bumpKind: 'concrete',
    bumpScale: 0.045,
    bumpRepeat: 3,
  });

  const posterMat = useTactileMaterial({
    preset: 'paper',
    color: '#f7f4ed',
    map: posterMap,
    roughness: 0.62,
    bumpKind: 'paper',
    bumpScale: 0.014,
    bumpRepeat: 5,
  });

  const tapeMat = useTactileMaterial({
    preset: tapeColor === 'kraft' ? 'kraft' : 'paper',
    color: tapeCfg.color,
    roughness: tapeCfg.roughness,
    opacity: tapeCfg.opacity,
    side: THREE.DoubleSide,
    bumpKind: 'paper',
    bumpScale: 0.02,
    bumpRepeat: 2,
    polygonOffset: true,
  });

  return (
    <group>
      <mesh geometry={wallGeo} material={wallMat} castShadow receiveShadow />
      <mesh
        geometry={posterGeo}
        material={posterMat}
        position={[0, POSTER_CENTER_Y, POSTER_Z]}
        castShadow
        receiveShadow
      />
      {tapePlacements.map((tp, i) => (
        <mesh
          key={i}
          geometry={tapeGeos[i]}
          material={tapeMat}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}

export const POSTER_WALL_MODEL: ModelDefinition = {
  id: 'print-poster-wall',
  name: 'Washi-Taped Wall Poster',
  nameZh: '胶带贴墙海报',
  category: 'print',
  tags: ['海报', '和纸胶带', '照片墙', '画廊', '手作', 'A2'],
  blurb: '手撕和纸胶带压住微鼓纸角，留住独立画廊里随手钉起的一面灵感墙。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -8, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 185,
  slots: [
    {
      id: 'poster',
      label: '海报画面',
      accept: 'both',
      aspect: POSTER_W / POSTER_H,
      roughness: 0.62,
    },
  ],
  params: [
    {
      key: 'tapeColor',
      label: '胶带款式',
      type: 'select',
      default: 'sakura',
      group: '胶带',
      options: [
        { value: 'sakura', label: '樱粉和纸' },
        { value: 'kraft', label: '原色牛皮' },
        { value: 'lime', label: '荧光酸柠' },
        { value: 'clear', label: '雾面透明' },
      ],
    },
    {
      key: 'tapeCount',
      label: '胶带数量',
      type: 'slider',
      default: 4,
      min: 2,
      max: 4,
      step: 1,
      group: '胶带',
    },
    {
      key: 'paperWarp',
      label: '纸张起伏',
      type: 'slider',
      default: 0.4,
      min: 0,
      max: 1,
      step: 0.05,
      group: '纸张',
    },
    {
      key: 'wallColor',
      label: '墙面颜色',
      type: 'color',
      default: '#d8d5ce',
      group: '背景板',
    },
  ],
  Component: PosterWallComponent,
};
