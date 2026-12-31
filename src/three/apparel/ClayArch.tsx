/**
 * set-clay-arch — 素白陶土拱门阶梯
 *
 * 参考 research/refs/05-clay-art_00.jpg：
 * 圆拱墙（无孔 U 形轮廓挤出 + 微倒角）、几何阶梯、圆柱与方台、大小错落的圆盘展台、
 * 哑光陶土与珠光陶球点缀。地面 y=0。
 */

import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { clayMaterial, presetMaterial } from './materials';
import { applyBoxUVs, clamp, numParam, roundedRectShape, shadeHex, strParam, useDisposable } from './utils';

const CLAY_TINTS: Record<string, string> = {
  white: '#efece6',
  warm: '#e6d9c3',
  sage: '#c7cebf',
  terracotta: '#c67b5c',
};

/** 圆拱墙轮廓（底部开口的 U 形单连通多边形，无需 hole） */
function archBandShape(outerW: number, totalH: number, band: number): THREE.Shape {
  const R = outerW / 2;
  const r = Math.max(1, R - band);
  const sy = Math.max(1, totalH - R);
  const s = new THREE.Shape();
  s.moveTo(-R, 0);
  s.lineTo(-R, sy);
  s.absarc(0, sy, R, Math.PI, 0, true);
  s.lineTo(R, 0);
  s.lineTo(r, 0);
  s.lineTo(r, sy);
  s.absarc(0, sy, r, 0, Math.PI, false);
  s.lineTo(-r, 0);
  s.closePath();
  return s;
}

function buildArch(outerW: number, totalH: number, band: number, depth: number): THREE.BufferGeometry {
  const bevel = 0.4;
  const geo = new THREE.ExtrudeGeometry(archBandShape(outerW, totalH, band), {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 30,
  });
  // bevelSize 会向轮廓外扩（含向下），抬升 bevel 使拱脚恰好落在 y=0
  geo.translate(0, bevel, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

/** 圆角方台：宽 w（X）、高 h（Y，底面在 y=0）、深 d（Z） */
function buildRoundedBox(w: number, h: number, d: number, r = 0.45): THREE.BufferGeometry {
  const rr = Math.min(r, w / 4, h / 4, d / 4);
  const shape = roundedRectShape(w - rr * 2, d - rr * 2, rr);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h - rr * 2,
    bevelEnabled: true,
    bevelThickness: rr,
    bevelSize: rr,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, rr, 0);
  geo.computeVertexNormals();
  return geo;
}

interface Placement {
  pos: [number, number, number];
  rotY?: number;
}

function ClayArchComponent({ params }: ModelRenderProps) {
  const tintKey = strParam(params, 'clayTint', 'white');
  const tint = CLAY_TINTS[tintKey] ?? CLAY_TINTS.white;
  const archCount = Math.round(clamp(numParam(params, 'archCount', 2), 1, 3));
  const podiumHeight = clamp(numParam(params, 'podiumHeight', 28), 10, 40);
  const arrangement = strParam(params, 'arrangement', 'staggered');

  const geo = useDisposable(
    () => {
      const archBig = buildArch(96, 112, 13, 13);
      const archMid = buildArch(62, 76, 10, 10);
      const archSmall = buildArch(38, 48, 7, 8);

      const cylMain = new THREE.CylinderGeometry(11.5, 11.5, podiumHeight, 48, 1);
      cylMain.translate(0, podiumHeight / 2, 0);
      const cylTall = new THREE.CylinderGeometry(8.8, 8.8, 48, 44, 1);
      cylTall.translate(0, 24, 0);
      const disc = new THREE.CylinderGeometry(13.5, 13.5, 3.6, 48, 1);
      disc.translate(0, 1.8, 0);

      const cube = buildRoundedBox(22, 22, 22, 0.5);

      // 5 级实心阶梯（每级踏面外挑 1.6cm）
      const steps: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 5; i++) {
        const h = (i + 1) * 4.6;
        steps.push(buildRoundedBox(32, h, 10.5, 0.35));
      }

      const sphereLg = new THREE.SphereGeometry(10.5, 40, 28);
      const sphereMd = new THREE.SphereGeometry(7.4, 36, 24);
      const sphereSm = new THREE.SphereGeometry(5.4, 32, 22);
      const sphereXs = new THREE.SphereGeometry(2.2, 24, 16);

      // 细管小拱
      const uPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        if (t < 0.3) {
          uPts.push(new THREE.Vector3(-13, (t / 0.3) * 23, 0));
        } else if (t > 0.7) {
          uPts.push(new THREE.Vector3(13, ((1 - t) / 0.3) * 23, 0));
        } else {
          const a = Math.PI - ((t - 0.3) / 0.4) * Math.PI;
          uPts.push(new THREE.Vector3(Math.cos(a) * 13, 23 + Math.sin(a) * 13, 0));
        }
      }
      const tubeArch = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(uPts), 56, 1.15, 10, false);

      const all = [
        archBig,
        archMid,
        archSmall,
        cylMain,
        cylTall,
        disc,
        cube,
        ...steps,
        sphereLg,
        sphereMd,
        sphereSm,
        sphereXs,
        tubeArch,
      ];
      // 素陶材质按 10cm/UV 单位映射：统一拱门/柱/方台/阶梯/拱管的气孔物理尺度
      for (const g of [archBig, archMid, archSmall, cylMain, cylTall, disc, cube, ...steps, tubeArch]) {
        applyBoxUVs(g, 10);
      }
      return {
        archBig,
        archMid,
        archSmall,
        cylMain,
        cylTall,
        disc,
        cube,
        steps,
        sphereLg,
        sphereMd,
        sphereSm,
        sphereXs,
        tubeArch,
        dispose: () => {
          for (const g of all) g.dispose();
        },
      };
    },
    [podiumHeight],
  );

  const mats = useDisposable(
    () => {
      const clay = clayMaterial(tint, 0.82);
      const pearl = presetMaterial('ceramic', {
        color: shadeHex(tint, 0.03),
        roughness: 0.24,
        metalness: 0.04,
        clearcoat: 0.55,
      });
      return {
        clay,
        pearl,
        dispose: () => {
          clay.dispose();
          pearl.dispose();
        },
      };
    },
    [tint],
  );

  const layout = (() => {
    if (arrangement === 'symmetric') {
      return {
        big: { pos: [0, 0, -40], rotY: 0 } as Placement,
        mid: { pos: [-44, 0, -18], rotY: 0.42 } as Placement,
        small: { pos: [44, 0, -18], rotY: -0.42 } as Placement,
        mainCyl: { pos: [0, 0, 12] } as Placement,
        tallCyl: { pos: [28, 0, -12] } as Placement,
        tallCylMirror: { pos: [-28, 0, -12] } as Placement,
        cube: { pos: [-42, 0, 14] } as Placement,
        disc: { pos: [22, 0, 20] } as Placement,
        stairOrigin: [0, 0, -30] as [number, number, number],
        stairRotY: 0,
        lgSphere: [42, 10.5, 16] as [number, number, number],
        tubeArch: { pos: [44, 0, -2], rotY: -0.25 } as Placement,
        symmetric: true,
        minimal: false,
      };
    }
    if (arrangement === 'minimal') {
      return {
        big: { pos: [-6, 0, -38], rotY: 0.08 } as Placement,
        mid: { pos: [40, 0, -20], rotY: -0.5 } as Placement,
        small: { pos: [-46, 0, -6], rotY: 0.55 } as Placement,
        mainCyl: { pos: [-4, 0, 8] } as Placement,
        tallCyl: { pos: [32, 0, -18] } as Placement,
        tallCylMirror: null,
        cube: null,
        disc: { pos: [16, 0, 20] } as Placement,
        stairOrigin: null,
        stairRotY: 0,
        lgSphere: [24, 10.5, -4] as [number, number, number],
        tubeArch: null,
        symmetric: false,
        minimal: true,
      };
    }
    return {
      big: { pos: [-10, 0, -38], rotY: 0.1 } as Placement,
      mid: { pos: [42, 0, -18], rotY: -0.52 } as Placement,
      small: { pos: [-50, 0, 4], rotY: 0.6 } as Placement,
      mainCyl: { pos: [-14, 0, 4] } as Placement,
      tallCyl: { pos: [34, 0, -24] } as Placement,
      tallCylMirror: null,
      cube: { pos: [-42, 0, 14] } as Placement,
      disc: { pos: [4, 0, 20] } as Placement,
      stairOrigin: [16, 0, -4] as [number, number, number],
      stairRotY: -0.22,
      lgSphere: [46, 10.5, 12] as [number, number, number],
      tubeArch: { pos: [44, 0, 0], rotY: -0.32 } as Placement,
      symmetric: false,
      minimal: false,
    };
  })();

  return (
    <group>
      {/* 拱门群 */}
      <mesh geometry={geo.archBig} material={mats.clay} position={layout.big.pos} rotation={[0, layout.big.rotY ?? 0, 0]} castShadow receiveShadow />
      {archCount >= 2 && (
        <mesh geometry={geo.archMid} material={mats.clay} position={layout.mid.pos} rotation={[0, layout.mid.rotY ?? 0, 0]} castShadow receiveShadow />
      )}
      {archCount >= 3 && (
        <mesh geometry={geo.archSmall} material={mats.clay} position={layout.small.pos} rotation={[0, layout.small.rotY ?? 0, 0]} castShadow receiveShadow />
      )}

      {/* 主圆柱展台（顶面 y = podiumHeight） */}
      <mesh geometry={geo.cylMain} material={mats.clay} position={layout.mainCyl.pos} castShadow receiveShadow />

      {/* 高圆柱 + 顶球（顶面 y = 48cm） */}
      <mesh geometry={geo.cylTall} material={mats.clay} position={layout.tallCyl.pos} castShadow receiveShadow />
      <mesh
        geometry={geo.sphereMd}
        material={mats.pearl}
        position={[layout.tallCyl.pos[0], 48 + 7.2, layout.tallCyl.pos[2]]}
        castShadow
        receiveShadow
      />
      {layout.tallCylMirror && (
        <>
          <mesh geometry={geo.cylTall} material={mats.clay} position={layout.tallCylMirror.pos} castShadow receiveShadow />
          <mesh
            geometry={geo.sphereMd}
            material={mats.pearl}
            position={[layout.tallCylMirror.pos[0], 48 + 7.2, layout.tallCylMirror.pos[2]]}
            castShadow
            receiveShadow
          />
        </>
      )}

      {/* 方台 + 哑光陶球（顶面 y = 22cm） */}
      {layout.cube && (
        <>
          <mesh geometry={geo.cube} material={mats.clay} position={layout.cube.pos} castShadow receiveShadow />
          <mesh
            geometry={geo.sphereMd}
            material={mats.clay}
            position={[layout.cube.pos[0], 22 + 7.4, layout.cube.pos[2]]}
            castShadow
            receiveShadow
          />
        </>
      )}

      {/* 低圆盘展台（顶面 y = 3.6cm） */}
      <mesh geometry={geo.disc} material={mats.clay} position={layout.disc.pos} castShadow receiveShadow />
      {!layout.minimal && (
        <mesh
          geometry={geo.sphereSm}
          material={mats.pearl}
          position={[layout.disc.pos[0] - 4, 3.6 + 5.3, layout.disc.pos[2] + 2]}
          castShadow
          receiveShadow
        />
      )}

      {/* 几何阶梯（每级 4.6cm，最高踏面 y = 23cm） */}
      {layout.stairOrigin && (
        <group position={layout.stairOrigin} rotation={[0, layout.stairRotY, 0]}>
          {geo.steps.map((s, i) => (
            <mesh key={i} geometry={s} material={mats.clay} position={[0, 0, -i * 8.9]} castShadow receiveShadow />
          ))}
        </group>
      )}

      {/* 细管小拱与地面球体点缀 */}
      {layout.tubeArch && (
        <mesh geometry={geo.tubeArch} material={mats.clay} position={layout.tubeArch.pos} rotation={[0, layout.tubeArch.rotY ?? 0, 0]} castShadow receiveShadow />
      )}
      <mesh geometry={geo.sphereLg} material={mats.pearl} position={layout.lgSphere} castShadow receiveShadow />
      {!layout.minimal && (
        <mesh
          geometry={geo.sphereXs}
          material={mats.pearl}
          position={[layout.lgSphere[0] + 12, 2.2, layout.lgSphere[2] + 4]}
          castShadow
          receiveShadow
        />
      )}
    </group>
  );
}

export const CLAY_ARCH_MODEL: ModelDefinition = {
  id: 'set-clay-arch',
  name: 'Clay Arch Steps',
  nameZh: '素白陶土拱门阶梯',
  category: 'set',
  tags: ['陶土', '拱门', '阶梯', '极简', '展台', '建筑'],
  blurb: '把光折进拱券里，留白处正好安放一件作品（主圆柱顶 y=28cm，方台 22cm，圆盘 3.6cm，阶梯每级 4.6cm）。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 190,
  slots: [],
  params: [
    {
      key: 'clayTint',
      label: '陶土色',
      type: 'select',
      default: 'white',
      group: '材质',
      options: [
        { value: 'white', label: '素白' },
        { value: 'warm', label: '暖米' },
        { value: 'sage', label: '鼠尾草' },
        { value: 'terracotta', label: '赤陶' },
      ],
    },
    {
      key: 'arrangement',
      label: '构图',
      type: 'select',
      default: 'staggered',
      group: '布局',
      options: [
        { value: 'staggered', label: '错落' },
        { value: 'symmetric', label: '对称' },
        { value: 'minimal', label: '极简' },
      ],
    },
    { key: 'archCount', label: '拱门数量', type: 'slider', default: 2, min: 1, max: 3, step: 1, group: '布局' },
    {
      key: 'podiumHeight',
      label: '主展台高度',
      type: 'slider',
      default: 28,
      min: 10,
      max: 40,
      step: 1,
      unit: 'cm',
      group: '布局',
    },
  ],
  Component: ClayArchComponent,
};
