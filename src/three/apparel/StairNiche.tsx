/**
 * set-stair-niche — 建筑壁龛与阶梯
 *
 * 参考 research/refs/05-clay-art_04.jpg：
 * 厚墙体中挖出矩形壁龛（挤出带孔 + 背板封底），内部不对称悬浮层板，
 * 前方一段小阶梯通往壁龛台面，并点缀少量素陶静物。地面 y=0。
 */

import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { clayMaterial, presetMaterial } from './materials';
import {
  applyBoxUVs,
  boolParam,
  clamp,
  mirrorGeometryX,
  numParam,
  roundedRectShape,
  shadeHex,
  strParam,
  useDisposable,
} from './utils';

const CLAY_TINTS: Record<string, string> = {
  white: '#efece6',
  warm: '#e6d9c3',
  sage: '#c7cebf',
  terracotta: '#c67b5c',
};

const WALL_W = 150;
const WALL_H = 130;
const WALL_D = 30;
const WALL_FRONT_Z = -12;

const NICHE_W = 68;
const NICHE_H = 84;
const NICHE_SILL_Y = 26;
const NICHE_CX = 14; // 未镜像时的壁龛中心 X

const STEP_COUNT = 5;
const STEP_H = NICHE_SILL_Y / STEP_COUNT; // 5.2cm
const STEP_D = 11;
const STEP_W = 34;

interface ShelfSpec {
  y: number;
  /** 相对壁龛中心的 x 偏移 */
  cx: number;
  w: number;
}

const SHELVES: ShelfSpec[] = [
  { y: 56, cx: 0, w: NICHE_W },
  { y: 82, cx: -13, w: 42 },
  { y: 96, cx: 15, w: 38 },
  { y: 40, cx: 19, w: 30 },
];

function roundedBox(w: number, h: number, d: number, r = 0.35): THREE.BufferGeometry {
  const rr = Math.min(r, w / 4, h / 4, d / 4);
  const shape = roundedRectShape(w - rr * 2, d - rr * 2, rr);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h - rr * 2,
    bevelEnabled: true,
    bevelThickness: rr,
    bevelSize: rr,
    bevelSegments: 2,
    curveSegments: 3,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, rr, 0);
  geo.computeVertexNormals();
  return geo;
}

function StairNicheComponent({ params }: ModelRenderProps) {
  const tintKey = strParam(params, 'clayTint', 'warm');
  const tint = CLAY_TINTS[tintKey] ?? CLAY_TINTS.warm;
  const nicheDepth = clamp(numParam(params, 'nicheDepth', 13), 6, 18);
  const shelfCount = Math.round(clamp(numParam(params, 'shelfCount', 3), 1, 4));
  const mirror = boolParam(params, 'mirror', false);

  const geo = useDisposable(
    () => {
      // 带矩形孔的主墙体（沿 -Z 挤出）
      const outer = new THREE.Shape();
      outer.moveTo(-WALL_W / 2, 0);
      outer.lineTo(WALL_W / 2, 0);
      outer.lineTo(WALL_W / 2, WALL_H);
      outer.lineTo(-WALL_W / 2, WALL_H);
      outer.closePath();

      const nx0 = NICHE_CX - NICHE_W / 2;
      const nx1 = NICHE_CX + NICHE_W / 2;
      const ny0 = NICHE_SILL_Y;
      const ny1 = NICHE_SILL_Y + NICHE_H;
      const hole = new THREE.Path();
      hole.moveTo(nx0, ny0);
      hole.lineTo(nx0, ny1);
      hole.lineTo(nx1, ny1);
      hole.lineTo(nx1, ny0);
      hole.closePath();
      outer.holes.push(hole);

      const wallBevel = 0.35;
      const wall = new THREE.ExtrudeGeometry(outer, {
        depth: WALL_D - wallBevel * 2,
        bevelEnabled: true,
        bevelThickness: wallBevel,
        bevelSize: wallBevel,
        bevelSegments: 2,
        curveSegments: 2,
      });
      // 前面位于 z = WALL_FRONT_Z；bevelSize 外扩会使墙底低于 y=0，故同步抬升
      wall.translate(0, wallBevel, WALL_FRONT_Z - (WALL_D - wallBevel * 2));
      wall.computeVertexNormals();

      // 壁龛背板（填住孔的后段，形成 nicheDepth 深的凹槽）
      const backThick = WALL_D - nicheDepth - 0.4;
      const nicheBack = new THREE.BoxGeometry(NICHE_W + 1.2, NICHE_H + 1.2, backThick);
      nicheBack.translate(NICHE_CX, NICHE_SILL_Y + NICHE_H / 2, WALL_FRONT_Z - nicheDepth - backThick / 2);

      // 壁龛内衬细框（台面与顶板微微凸出 0.4cm，强调阴影缝）
      const sillLip = roundedBox(NICHE_W + 2.4, 1.6, nicheDepth + 1.6, 0.3);
      sillLip.translate(NICHE_CX, NICHE_SILL_Y - 1.6, WALL_FRONT_Z - nicheDepth / 2 + 0.4);

      // 不对称悬浮层板
      const shelfDepth = nicheDepth - 1.4;
      const shelves = SHELVES.map((s) => {
        const g = roundedBox(s.w, 2.4, shelfDepth, 0.28);
        g.translate(NICHE_CX + s.cx, s.y, WALL_FRONT_Z - nicheDepth / 2 - 0.3);
        return g;
      });

      // 通往壁龛的小阶梯（位于壁龛一侧）
      const stairCx = NICHE_CX - 4;
      const steps: THREE.BufferGeometry[] = [];
      for (let i = 0; i < STEP_COUNT; i++) {
        const g = roundedBox(STEP_W, (i + 1) * STEP_H, STEP_D, 0.35);
        g.translate(stairCx, 0, WALL_FRONT_Z + (STEP_COUNT - i) * 9.4 - 4.7);
        steps.push(g);
      }

      // 素陶静物点缀（陶球 + 细颈瓶）
      const orb = new THREE.SphereGeometry(6.2, 34, 24);
      orb.translate(NICHE_CX - 20, 56 + 2.4 + 6.1, WALL_FRONT_Z - nicheDepth / 2);

      const vasePts: THREE.Vector2[] = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(3.4, 0),
        new THREE.Vector2(3.9, 2.5),
        new THREE.Vector2(3.6, 8.5),
        new THREE.Vector2(2.1, 12.2),
        new THREE.Vector2(1.7, 15.2),
        new THREE.Vector2(2.1, 15.8),
        new THREE.Vector2(1.6, 15.8),
        new THREE.Vector2(1.35, 12.6),
        new THREE.Vector2(0, 12.2),
      ];
      const vase = new THREE.LatheGeometry(vasePts, 36);
      vase.computeVertexNormals();
      vase.translate(NICHE_CX + 21, NICHE_SILL_Y, WALL_FRONT_Z - nicheDepth / 2);

      // 镜像：直接翻转 X 坐标并修正绕序（兼容非索引的 ExtrudeGeometry）
      const parts = [wall, nicheBack, sillLip, ...shelves, ...steps, orb, vase];
      if (mirror) {
        for (const g of parts) mirrorGeometryX(g);
      }
      // 素陶墙体/层板/阶梯按 10cm 物理尺度统一气孔 UV（在镜像后计算主轴投影）
      for (const g of [wall, nicheBack, sillLip, ...shelves, ...steps]) {
        applyBoxUVs(g, 10);
      }

      return {
        wall,
        nicheBack,
        sillLip,
        shelves,
        steps,
        orb,
        vase,
        dispose: () => {
          for (const g of parts) g.dispose();
        },
      };
    },
    [nicheDepth, mirror],
  );

  const mats = useDisposable(
    () => {
      const clay = clayMaterial(tint, 0.8);
      const inner = clayMaterial(shadeHex(tint, -0.045), 0.84);
      const accent = presetMaterial('ceramic', {
        color: shadeHex(tint, 0.035),
        roughness: 0.32,
        clearcoat: 0.35,
      });
      return {
        clay,
        inner,
        accent,
        dispose: () => {
          clay.dispose();
          inner.dispose();
          accent.dispose();
        },
      };
    },
    [tint],
  );

  return (
    <group>
      <mesh geometry={geo.wall} material={mats.clay} castShadow receiveShadow />
      <mesh geometry={geo.nicheBack} material={mats.inner} receiveShadow />
      <mesh geometry={geo.sillLip} material={mats.clay} castShadow receiveShadow />
      {geo.shelves.slice(0, shelfCount).map((g, i) => (
        <mesh key={i} geometry={g} material={mats.clay} castShadow receiveShadow />
      ))}
      {geo.steps.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.clay} castShadow receiveShadow />
      ))}
      {/* 静物点缀：陶球放在第 1 块层板上（仅当该层板存在） */}
      {shelfCount >= 1 && <mesh geometry={geo.orb} material={mats.accent} castShadow receiveShadow />}
      <mesh geometry={geo.vase} material={mats.accent} castShadow receiveShadow />
    </group>
  );
}

export const STAIR_NICHE_MODEL: ModelDefinition = {
  id: 'set-stair-niche',
  name: 'Stair & Niche',
  nameZh: '建筑壁龛与阶梯',
  category: 'set',
  tags: ['壁龛', '阶梯', '建筑', '层板', '陶土', '静物'],
  blurb: '在墙里凿出一格安静，让物件自己成为展品（壁龛台面 y=26cm，阶梯每级 5.2cm，层板位于 y=56/82/96/40cm）。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 185,
  slots: [],
  params: [
    {
      key: 'clayTint',
      label: '陶土色',
      type: 'select',
      default: 'warm',
      group: '材质',
      options: [
        { value: 'white', label: '素白' },
        { value: 'warm', label: '暖米' },
        { value: 'sage', label: '鼠尾草' },
        { value: 'terracotta', label: '赤陶' },
      ],
    },
    {
      key: 'nicheDepth',
      label: '壁龛深度',
      type: 'slider',
      default: 13,
      min: 6,
      max: 18,
      step: 1,
      unit: 'cm',
      group: '结构',
    },
    { key: 'shelfCount', label: '层板数量', type: 'slider', default: 3, min: 1, max: 4, step: 1, group: '结构' },
    { key: 'mirror', label: '左右镜像', type: 'toggle', default: false, group: '结构' },
  ],
  Component: StairNicheComponent,
};
