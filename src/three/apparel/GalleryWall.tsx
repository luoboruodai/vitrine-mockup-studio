/**
 * set-gallery-wall — 画廊墙角
 *
 * 参考 research/refs/06-gallery-y2k_02.jpg：
 * 两面垂直墙 + 地面（橡木 / 水磨石 / 微水泥），
 * 墙面可选小方瓷砖 / 微水泥 / 乳胶漆 / 轨道射灯墙，顶部设挂画轨道与钢丝吊钩。
 * 地面 y=0，两面墙位于 -Z 与 -X 侧，主视角从 +Z 看入墙角。
 */

import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { presetMaterial } from './materials';
import {
  microcementTexture,
  oakFloorTexture,
  paintBumpTexture,
  scaleUVs,
  terrazzoTexture,
  tileWallBumpTexture,
  tileWallTexture,
} from './textures';
import { boolParam, shadeHex, strParam, useDisposable } from './utils';

const ROOM_SIZES: Record<string, { w: number; d: number; h: number }> = {
  small: { w: 190, d: 170, h: 200 },
  medium: { w: 260, d: 220, h: 260 },
  large: { w: 340, d: 280, h: 320 },
};

function GalleryWallComponent({ params }: ModelRenderProps) {
  const wallStyle = strParam(params, 'wallStyle', 'tile');
  const wallColor = strParam(params, 'wallColor', '#efece6');
  const floorStyle = strParam(params, 'floorStyle', 'terrazzo');
  const sizeKey = strParam(params, 'roomSize', 'medium');
  const room = ROOM_SIZES[sizeKey] ?? ROOM_SIZES.medium;
  const withSpotlight = boolParam(params, 'withSpotlight', false) || wallStyle === 'spotlight';

  const { w, d, h } = room;

  const geo = useDisposable(
    () => {
      // 地面
      const floor = new THREE.PlaneGeometry(w, d);
      floor.rotateX(-Math.PI / 2);
      if (floorStyle === 'oak') {
        scaleUVs(floor, w / 130, d / 84);
      } else if (floorStyle === 'terrazzo') {
        scaleUVs(floor, w / 65, d / 65);
      } else {
        scaleUVs(floor, w / 120, d / 120);
      }

      // 后墙（z = -d/2，朝 +Z）
      const backWall = new THREE.PlaneGeometry(w, h);
      backWall.translate(0, h / 2, 0);
      // 左墙（x = -w/2，朝 +X）
      const leftWall = new THREE.PlaneGeometry(d, h);
      leftWall.rotateY(Math.PI / 2);
      leftWall.translate(0, h / 2, 0);

      if (wallStyle === 'tile') {
        // 一张贴图含 4×4 格，按 6×12cm 竖砖缩放
        scaleUVs(backWall, w / 24, h / 48);
        scaleUVs(leftWall, d / 24, h / 48);
      } else {
        scaleUVs(backWall, w / 110, h / 110);
        scaleUVs(leftWall, d / 110, h / 110);
      }

      // 踢脚线（或瓷砖墙的阴影缝）
      const isTile = wallStyle === 'tile';
      const bbH = isTile ? 1.4 : 7.5;
      const bbT = isTile ? 0.5 : 1.4;
      const bbBack = new THREE.BoxGeometry(w, bbH, bbT);
      bbBack.translate(0, bbH / 2, -d / 2 + bbT / 2);
      const bbLeft = new THREE.BoxGeometry(bbT, bbH, d);
      bbLeft.translate(-w / 2 + bbT / 2, bbH / 2, 0);

      // 顶部挂画轨道（距顶 16cm）
      const railY = h - 16;
      const railBack = new THREE.BoxGeometry(w - 1, 3.6, 2.6);
      railBack.translate(0, railY, -d / 2 + 1.5);
      const railLeft = new THREE.BoxGeometry(2.6, 3.6, d - 1);
      railLeft.translate(-w / 2 + 1.5, railY, 0);

      // 挂画钢丝与挂钩
      const cables: THREE.BufferGeometry[] = [];
      const hooks: THREE.BufferGeometry[] = [];
      for (const cx of [-w * 0.2, w * 0.18]) {
        const cable = new THREE.CylinderGeometry(0.11, 0.11, 46, 6);
        cable.translate(cx, railY - 1.8 - 23, -d / 2 + 2.6);
        cables.push(cable);
        const hook = new THREE.TorusGeometry(0.85, 0.16, 6, 12, Math.PI * 1.25);
        hook.rotateZ(Math.PI * 0.85);
        hook.translate(cx, railY - 1.8 - 46, -d / 2 + 2.6);
        hooks.push(hook);
      }

      // 射灯轨道与灯头
      const trackParts: THREE.BufferGeometry[] = [];
      const lensParts: THREE.BufferGeometry[] = [];
      if (withSpotlight) {
        const trackY = h - 6;
        const track = new THREE.BoxGeometry(w * 0.78, 2.4, 3.2);
        track.translate(0, trackY, -d * 0.18);
        trackParts.push(track);
        for (const lx of [-w * 0.24, 0, w * 0.24]) {
          const stem = new THREE.CylinderGeometry(0.6, 0.6, 5.5, 8);
          stem.translate(lx, trackY - 3.8, -d * 0.18);
          trackParts.push(stem);

          const can = new THREE.CylinderGeometry(3.4, 3.9, 11, 20, 1, true);
          const lens = new THREE.CircleGeometry(3.1, 20);
          lens.rotateX(Math.PI / 2);
          lens.translate(0, -5.4, 0);
          const cap = new THREE.SphereGeometry(3.4, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
          cap.translate(0, 5.5, 0);

          const pivot = new THREE.Vector3(lx, trackY - 7.5, -d * 0.18);
          const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.62, 0, lx * 0.0012));
          for (const g of [can, cap]) {
            g.applyQuaternion(tilt);
            g.translate(pivot.x, pivot.y, pivot.z);
          }
          lens.applyQuaternion(tilt);
          lens.translate(pivot.x, pivot.y, pivot.z);

          trackParts.push(can, cap);
          lensParts.push(lens);
        }
      }

      const all = [
        floor,
        backWall,
        leftWall,
        bbBack,
        bbLeft,
        railBack,
        railLeft,
        ...cables,
        ...hooks,
        ...trackParts,
        ...lensParts,
      ];
      return {
        floor,
        backWall,
        leftWall,
        baseboards: [bbBack, bbLeft],
        rails: [railBack, railLeft],
        cables,
        hooks,
        trackParts,
        lensParts,
        dispose: () => {
          for (const g of all) g.dispose();
        },
      };
    },
    [w, d, h, wallStyle, floorStyle, withSpotlight],
  );

  const mats = useDisposable(
    () => {
      // 墙面
      let wall: THREE.MeshStandardMaterial;
      if (wallStyle === 'tile') {
        wall = presetMaterial('ceramic', {
          color: wallColor,
          roughness: 0.26,
          metalness: 0,
          clearcoat: 0.45,
          map: tileWallTexture(),
        });
        wall.bumpMap = tileWallBumpTexture();
        wall.bumpScale = 0.14;
      } else if (wallStyle === 'microcement') {
        wall = presetMaterial('concrete', {
          color: wallColor,
          roughness: 0.8,
          metalness: 0,
          map: microcementTexture(),
        });
        wall.bumpMap = paintBumpTexture();
        wall.bumpScale = 0.02;
      } else {
        wall = presetMaterial('matte-plastic', { color: wallColor, roughness: 0.93, metalness: 0 });
        wall.bumpMap = paintBumpTexture();
        wall.bumpScale = 0.016;
      }

      // 地面
      let floor: THREE.MeshStandardMaterial;
      if (floorStyle === 'oak') {
        floor = presetMaterial('matte-plastic', {
          color: '#ffffff',
          roughness: 0.5,
          metalness: 0,
          clearcoat: 0.15,
          map: oakFloorTexture(),
        });
      } else if (floorStyle === 'terrazzo') {
        floor = presetMaterial('stone', { color: '#ffffff', roughness: 0.36, metalness: 0, map: terrazzoTexture() });
      } else {
        floor = presetMaterial('concrete', { color: '#e6e2da', roughness: 0.72, metalness: 0, map: microcementTexture() });
      }

      const isTile = wallStyle === 'tile';
      const baseboard = presetMaterial('matte-plastic', {
        color: isTile ? '#3a3835' : shadeHex(wallColor, -0.06),
        roughness: 0.7,
      });
      const rail = presetMaterial('matte-plastic', { color: '#f2f0eb', roughness: 0.55 });
      const steel = presetMaterial('brushed-metal', { color: '#c8c6c0', roughness: 0.28, metalness: 0.95 });
      const track = presetMaterial('matte-plastic', { color: '#1d1d20', roughness: 0.48, metalness: 0.3 });
      const lens = new THREE.MeshStandardMaterial({
        color: '#fff6e2',
        emissive: new THREE.Color('#ffe9c4'),
        emissiveIntensity: 2.2,
        roughness: 0.25,
      });

      const all = [wall, floor, baseboard, rail, steel, track, lens];
      return {
        wall,
        floor,
        baseboard,
        rail,
        steel,
        track,
        lens,
        dispose: () => {
          for (const m of all) m.dispose();
        },
      };
    },
    [wallStyle, wallColor, floorStyle],
  );

  return (
    <group>
      <mesh geometry={geo.floor} material={mats.floor} receiveShadow />
      <mesh geometry={geo.backWall} material={mats.wall} position={[0, 0, -d / 2]} receiveShadow />
      <mesh geometry={geo.leftWall} material={mats.wall} position={[-w / 2, 0, 0]} receiveShadow />

      {geo.baseboards.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.baseboard} receiveShadow />
      ))}
      {geo.rails.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.rail} castShadow />
      ))}
      {geo.cables.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.steel} />
      ))}
      {geo.hooks.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.steel} />
      ))}
      {geo.trackParts.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.track} castShadow />
      ))}
      {geo.lensParts.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.lens} />
      ))}
    </group>
  );
}

export const GALLERY_WALL_MODEL: ModelDefinition = {
  id: 'set-gallery-wall',
  name: 'Gallery Corner',
  nameZh: '画廊墙角',
  category: 'set',
  tags: ['画廊', '瓷砖墙', '墙角', '画框', '展览', '空间'],
  blurb: '转角那面墙永远留给下一张还没装框的海报（地面 y=0，挂画轨道距顶 16cm，吊钩垂至轨道下 48cm）。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 220,
  slots: [],
  params: [
    {
      key: 'wallStyle',
      label: '墙面材质',
      type: 'select',
      default: 'tile',
      group: '墙面',
      options: [
        { value: 'tile', label: '小方瓷砖' },
        { value: 'microcement', label: '微水泥' },
        { value: 'paint', label: '乳胶漆' },
        { value: 'spotlight', label: '轨道射灯墙' },
      ],
    },
    { key: 'wallColor', label: '墙面颜色', type: 'color', default: '#efece6', group: '墙面' },
    { key: 'withSpotlight', label: '轨道射灯', type: 'toggle', default: false, group: '墙面' },
    {
      key: 'floorStyle',
      label: '地面材质',
      type: 'select',
      default: 'terrazzo',
      group: '地面',
      options: [
        { value: 'oak', label: '橡木' },
        { value: 'terrazzo', label: '水磨石' },
        { value: 'microcement', label: '微水泥' },
      ],
    },
    {
      key: 'roomSize',
      label: '空间尺寸',
      type: 'select',
      default: 'medium',
      group: '布局',
      options: [
        { value: 'small', label: '小（190×170）' },
        { value: 'medium', label: '中（260×220）' },
        { value: 'large', label: '大（340×280）' },
      ],
    },
  ],
  Component: GalleryWallComponent,
};
