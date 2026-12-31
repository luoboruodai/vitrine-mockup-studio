/**
 * device-tablet-pro — 13 英寸旗舰平板（含磁吸妙控键盘保护套 + 侧吸手写笔 + 无极支架）
 * 机身尺寸：28.1 × 21.5 × 0.6 cm（横屏），屏幕 4:3
 */

import React, { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  CameraLens,
  KeycapDeck,
  SCREEN_LAYER_GAP,
  ScreenPlane,
  boolParam,
  buildKeyboardLayout,
  colorParam,
  createPillGeometry,
  createSlabGeometry,
  deg,
  roundedRectShape,
  numParam,
  slotRoughness,
  slotTexture,
  useDisposable,
  useDisposableList,
  usePhysicalMaterial,
  usePreset,
  useStandardMaterial,
} from './shared';

const W = 28.1;
const H = 21.5;
const D = 0.6;

const SCREEN_W = 26.4;
const SCREEN_H = 19.8; // 精确 4:3
const SCREEN_R = 0.85;

const BEZEL_D = 0.04;
const BEZEL_FRONT_Z = D / 2 + 0.015;
const SCREEN_Z = BEZEL_FRONT_Z + SCREEN_LAYER_GAP;

const BODY_COLORS: Record<string, string> = {
  'space-black': '#2b2c31',
  silver: '#d4d6da',
  'space-gray': '#6f7278',
  midnight: '#2e3846',
};

const BACKPLATE_Z = -D / 2 - 0.08; // 中心 Z：厚 0.20，前面嵌入机身背 0.02cm，背板背面 z=-0.48

function roundedPathAt(cx: number, cy: number, w: number, h: number, r: number, PathCtor: typeof THREE.Shape): THREE.Path {
  const s = new PathCtor();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(cx - hw + r, cy - hh);
  s.lineTo(cx + hw - r, cy - hh);
  s.quadraticCurveTo(cx + hw, cy - hh, cx + hw, cy - hh + r);
  s.lineTo(cx + hw, cy + hh - r);
  s.quadraticCurveTo(cx + hw, cy + hh, cx + hw - r, cy + hh);
  s.lineTo(cx - hw + r, cy + hh);
  s.quadraticCurveTo(cx - hw, cy + hh, cx - hw, cy + hh - r);
  s.lineTo(cx - hw, cy - hh + r);
  s.quadraticCurveTo(cx - hw, cy - hh, cx - hw + r, cy - hh);
  s.closePath();
  return s;
}

function createTabletBackplateGeometry(): THREE.BufferGeometry {
  const shape = roundedRectShape(W - 0.24, H - 0.24, 1.0);
  // 镜头台阶独立开孔：2.05×2.05 净孔大于 1.75×1.75 台阶，镜头与闪光灯完全处于孔窗内
  shape.holes.push(roundedPathAt(-W / 2 + 1.55, H / 2 - 1.55, 2.05, 2.05, 0.5, THREE.Path as unknown as typeof THREE.Shape));
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: 0.2 - 0.06,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 14,
    steps: 1,
  });
  raw.computeBoundingBox();
  const cz = (raw.boundingBox!.min.z + raw.boundingBox!.max.z) * 0.5;
  raw.translate(0, 0, -cz);
  const out = toCreasedNormals(raw, Math.PI / 3);
  if (out !== raw) raw.dispose();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

function createLinkGeometry(
  start: THREE.Vector3,
  end: THREE.Vector3,
  width: number,
  depth: number,
  embed: number,
  normalizeGround: boolean,
): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const eY = dir.normalize();
  const eX = new THREE.Vector3(1, 0, 0);
  const eZ = new THREE.Vector3().crossVectors(eX, eY).normalize();
  const basis = new THREE.Matrix4().makeBasis(eX, eY, eZ);
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  basis.setPosition(mid);
  const raw = new RoundedBoxGeometry(width, len + embed, depth, 2, Math.min(0.1, depth * 0.3));
  raw.applyMatrix4(basis);
  if (normalizeGround) {
    raw.computeBoundingBox();
    raw.translate(0, -(raw.boundingBox?.min.y ?? 0), 0);
  }
  raw.computeBoundingBox();
  raw.computeBoundingSphere();
  return raw;
}

export interface TabletStandBuild {
  backplateGeom: THREE.BufferGeometry;
  supportGeom: THREE.BufferGeometry | null;
  pivotY: number;
  pivotZ: number;
  dispose: () => void;
}

/** 纯函数构建支架联动几何：平板支点、背板与悬臂/背撑共享同一变换，参数全程无悬浮与插地 */
export function buildTabletStand(params: { standAngle: number; withKeyboard: boolean }): TabletStandBuild {
  const standAngle = THREE.MathUtils.clamp(params.standAngle, 0, 70);
  const withKeyboard = params.withKeyboard;
  const a = deg(standAngle);
  const bottomCandidates = [
      [0, -D / 2],
      [0, D / 2],
      [0.12, BACKPLATE_Z - 0.1],
      [0.12, BACKPLATE_Z + 0.1],
    ];
    let minRelY = Infinity;
    for (const [y0, z0] of bottomCandidates) minRelY = Math.min(minRelY, y0 * Math.cos(a) + z0 * Math.sin(a));
    const pivotY = (withKeyboard ? 0.72 : 0) + 0.015 - minRelY;
  const pivotZ = withKeyboard ? -8.6 + standAngle * 0.065 : 1.2;
  const backplateGeom = createTabletBackplateGeometry();

  // 由子组内局部点 (0, localY, localZ) 换算到平板底部支点坐标系中的世界位置
  const toStandPoint = (localY: number, localZ: number): THREE.Vector3 => {
    const y0 = H / 2 + localY;
    const y = y0 * Math.cos(a) + localZ * Math.sin(a);
    const z = -y0 * Math.sin(a) + localZ * Math.cos(a);
    return new THREE.Vector3(0, pivotY + y, pivotZ + z);
  };

  let supportGeom: THREE.BufferGeometry | null = null;
  if (withKeyboard) {
    const start = new THREE.Vector3(0, 0.78, -9.55); // 底座后沿转轴桶中心
    const end = toStandPoint(-3.8, -0.4); // 背板实体内部连接点
    supportGeom = createLinkGeometry(start, end, 5.4, 0.86, 0.55, false);
  } else if (standAngle > 2) {
    const end = toStandPoint(-1.2, -0.38);
    const start = new THREE.Vector3(0, 0.2, end.z - (4.2 + standAngle * 0.06));
    supportGeom = createLinkGeometry(start, end, 3.8, 0.26, 0.4, true);
  }

  return {
    backplateGeom,
    supportGeom,
    pivotY,
    pivotZ,
    dispose: () => {
      backplateGeom.dispose();
      supportGeom?.dispose();
    },
  };
}

const KEYBOARD_ROWS: number[][] = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.4],
  [1.4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1.6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.8],
  [2.1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.3],
  [1, 1, 1, 1.2, 4.8, 1.2, 1, 1, 1, 1.4],
];

function TabletProComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const bodyColor = colorParam(params, 'bodyColor', BODY_COLORS, 'space-black');
  const withKeyboard = boolParam(params, 'withKeyboard', true);
  const withPencil = boolParam(params, 'withPencil', true);
  const standAngle = numParam(params, 'standAngle', 18, 0, 70);
  const screenBrightness = numParam(params, 'screenBrightness', 1, 0, 2);

  const screenTex = slotTexture(slots, 'screen');
  const screenRough = slotRoughness(slots, 'screen', 0.12);

  const bodyMat = usePreset('aluminum', {
    color: bodyColor,
    roughness: 0.26,
    metalness: 0.9,
  });
  const bezelMat = usePhysicalMaterial(
    { color: '#050507', roughness: 0.08, metalness: 0.08, clearcoat: 1 },
    [],
  );
  const folioMat = usePreset('matte-plastic', {
    color: '#1d1d22',
    roughness: 0.72,
    metalness: 0.04,
  });
  const trackpadMat = usePhysicalMaterial(
    { color: '#25262c', roughness: 0.18, metalness: 0.1, clearcoat: 0.9 },
    [],
  );
  const pencilMat = usePreset('ceramic', {
    color: '#f3f0e8',
    roughness: 0.28,
    metalness: 0.02,
  });
  const pencilRingMat = usePreset('titanium', {
    color: '#b8b5ae',
    roughness: 0.25,
    metalness: 0.9,
  });
  const darkMat = useStandardMaterial({ color: '#070709', roughness: 0.6, metalness: 0.1 }, []);

  // 平板机身几何
  const frameGeom = useDisposable(() => createSlabGeometry(W, H, D, 1.05, 0.09, 16, 3), []);
  const bezelGeom = useDisposable(
    () => createSlabGeometry(W - 0.16, H - 0.16, BEZEL_D, 0.98, 0.008, 14, 1),
    [],
  );
  const camPlateauGeom = useDisposable(
    () => createSlabGeometry(1.75, 1.75, 0.18, 0.45, 0.03, 12, 2),
    [],
  );

  // 键盘保护套与手写笔几何
  const kbBaseGeom = useDisposable(
    () => createSlabGeometry(W + 0.3, 21.6, 0.55, 1.1, 0.1, 14, 2),
    [],
  );
  const kbHingeGeom = useDisposable(
    () => new THREE.CylinderGeometry(0.32, 0.32, W - 3.2, 24, 1),
    [],
  );
  const trackpadGeom = useDisposable(
    () => createSlabGeometry(12.6, 7.2, 0.05, 0.42, 0.01, 12, 1),
    [],
  );

  const pencilGeoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(0.42, 0.42, 16.6, 24, 1), // 0: 笔身
      new THREE.CylinderGeometry(0.426, 0.426, 0.18, 24, 1), // 1: 金属尾环
      new THREE.ConeGeometry(0.42, 1.15, 24, 1), // 2: 笔尖锥
    ],
    [],
  );

  const miscGeoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(0.11, 0.11, 0.015, 14), // 0: 前摄
      createPillGeometry(0.95, 0.3, 0.06, 0.01, 8), // 1: USB-C
      new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16), // 2: 闪光灯/LiDAR
    ],
    [],
  );

  const keys = useMemo(() => buildKeyboardLayout(25.4, 1.55, 0.16, KEYBOARD_ROWS, 0.58), []);
  const stand = useDisposable(
    () => buildTabletStand({ standAngle, withKeyboard }),
    [standAngle, withKeyboard],
  );
  const { pivotY, pivotZ } = stand;

  return (
    <group>
      {/* 磁吸妙控键盘保护套底座 */}
      {withKeyboard && (
        <group>
          <mesh
            geometry={kbBaseGeom}
            material={folioMat}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.275, 0]}
            castShadow
            receiveShadow
          />
          <KeycapDeck
            keys={keys}
            position={[0, 0.55, -3.6]}
            keyHeight={0.16}
            color="#16161a"
            backlight={0.25}
          />
          <mesh
            geometry={trackpadGeom}
            material={trackpadMat}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.56, 6.3]}
            receiveShadow
          />
          {/* 背部悬臂转轴与刚性支撑臂（两端分别嵌入转轴桶与背板） */}
          <mesh
            geometry={kbHingeGeom}
            material={folioMat}
            rotation={[0, 0, Math.PI / 2]}
            position={[0, 0.78, -9.55]}
            castShadow
          />
          {stand.supportGeom && (
            <mesh geometry={stand.supportGeom} material={folioMat} castShadow receiveShadow />
          )}
        </group>
      )}

      {/* 无键盘时的落地折叠背撑（最低点精确归零） */}
      {!withKeyboard && stand.supportGeom && (
        <mesh geometry={stand.supportGeom} material={folioMat} castShadow receiveShadow />
      )}

      {/* 平板主体（绕底边支点向后仰 standAngle） */}
      <group position={[0, pivotY, pivotZ]} rotation={[-deg(standAngle), 0, 0]}>
        <group position={[0, H / 2, 0]}>
          <mesh geometry={frameGeom} material={bodyMat} castShadow receiveShadow />
          {/* 带镜头开孔的磁吸背板与机身刚性贴合，随平板同步倾仰 */}
          <mesh
            geometry={stand.backplateGeom}
            material={folioMat}
            position={[0, 0, BACKPLATE_Z]}
            castShadow
            receiveShadow
          />
          <mesh
            geometry={bezelGeom}
            material={bezelMat}
            position={[0, 0, BEZEL_FRONT_Z - BEZEL_D / 2]}
          />

          {/* 4:3 屏幕（与黑边盖板保持 SCREEN_LAYER_GAP 真实层距） */}
          <ScreenPlane
            width={SCREEN_W}
            height={SCREEN_H}
            radius={SCREEN_R}
            texture={screenTex}
            slot={slots.screen}
            brightness={screenBrightness}
            roughness={screenRough}
            position={[0, 0, SCREEN_Z]}
          />

          {/* 横屏顶边前摄（位于屏幕上方黑边区，贴合盖板正面） */}
          <mesh
            geometry={miscGeoms[0]}
            material={darkMat}
            rotation={[Math.PI / 2, 0, 0]}
            position={[0, H / 2 - 0.42, BEZEL_FRONT_Z + 0.0085]}
          />

          {/* 背部左上角方形单摄 + LiDAR + 闪光灯 */}
          <group position={[-W / 2 + 1.55, H / 2 - 1.55, -D / 2]}>
            <mesh
              geometry={camPlateauGeom}
              material={bodyMat}
              position={[0, 0, -0.08]}
              castShadow
            />
            <CameraLens
              radius={0.48}
              protrusion={0.12}
              ringMaterial={bodyMat}
              position={[-0.32, 0.32, -0.17]}
            />
            <mesh
              geometry={miscGeoms[2]}
              material={darkMat}
              rotation={[Math.PI / 2, 0, 0]}
              position={[0.42, 0.32, -0.18]}
            />
            <mesh
              geometry={miscGeoms[2]}
              material={bezelMat}
              rotation={[Math.PI / 2, 0, 0]}
              position={[0.42, -0.35, -0.18]}
            />
          </group>

          {/* 右侧 USB-C 接口 */}
          <mesh
            geometry={miscGeoms[1]}
            material={darkMat}
            rotation={[0, Math.PI / 2, 0]}
            position={[W / 2 + 0.005, 0, 0]}
          />

          {/* 侧吸手写笔（磁吸贴合于横屏顶部长边） */}
          {withPencil && (
            <group position={[1.2, H / 2 + 0.4, 0]} rotation={[0, 0, Math.PI / 2]}>
              <mesh geometry={pencilGeoms[0]} material={pencilMat} castShadow receiveShadow />
              <mesh
                geometry={pencilGeoms[1]}
                material={pencilRingMat}
                position={[0, 7.6, 0]}
              />
              <mesh
                geometry={pencilGeoms[2]}
                material={pencilMat}
                rotation={[Math.PI, 0, 0]}
                position={[0, -8.875, 0]}
                castShadow
              />
            </group>
          )}
        </group>
      </group>
    </group>
  );
}

export const TABLET_PRO_MODEL: ModelDefinition = {
  id: 'device-tablet-pro',
  name: 'Tablet Pro 13',
  nameZh: '13 英寸平板',
  category: 'device',
  tags: ['平板', 'iPad', '键盘', '手写笔', '4:3'],
  blurb: '摊开一张会发光的速写纸，键盘与笔尖都在等灵感落座。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -15, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 68,
  slots: [
    {
      id: 'screen',
      label: '平板屏幕',
      accept: 'both',
      aspect: 4 / 3,
      emissive: true,
      roughness: 0.12,
    },
  ],
  params: [
    {
      key: 'bodyColor',
      label: '机身配色',
      type: 'select',
      default: 'space-black',
      group: '外观',
      options: [
        { value: 'space-black', label: '深空黑' },
        { value: 'silver', label: '银色' },
        { value: 'space-gray', label: '深空灰' },
        { value: 'midnight', label: '午夜蓝' },
      ],
    },
    {
      key: 'withKeyboard',
      label: '妙控键盘套',
      type: 'toggle',
      default: true,
      group: '配件',
    },
    {
      key: 'withPencil',
      label: '侧吸手写笔',
      type: 'toggle',
      default: true,
      group: '配件',
    },
    {
      key: 'standAngle',
      label: '支架倾角',
      type: 'slider',
      default: 18,
      min: 0,
      max: 70,
      step: 1,
      unit: '°',
      group: '结构',
    },
    {
      key: 'screenBrightness',
      label: '屏幕亮度',
      type: 'slider',
      default: 1,
      min: 0,
      max: 2,
      step: 0.05,
      group: '屏幕',
    },
  ],
  Component: TabletProComponent,
};
