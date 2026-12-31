/**
 * device-phone-duo — 横向书本式内折双屏手机
 * 展开尺寸：约 14.8 × 15.6 × 0.52 cm，foldAngle 0° 展开平躺 ↔ 175° 接近合拢（内屏相对收拢）
 */

import React from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  CameraLens,
  SCREEN_LAYER_GAP,
  ScreenPlane,
  boolParam,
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
  type CornerRadii,
} from './shared';

const HALF_W = 7.3;
const H = 15.6;
const D = 0.52;
const HINGE_GAP = 0.08;
const WING_OFFSET = HINGE_GAP + HALF_W / 2; // 3.73（与取景剖面一致）

const INNER_W = 6.98;
const INNER_H = (2 * INNER_W * 15.2) / 14.24; // 两半合计物理宽高比严格等于 14.24/15.2
const OUTER_W = 6.95;
const OUTER_H = (OUTER_W * 19.5) / 9; // 15.058 cm，9:19.5

const BEZEL_D = 0.04;
const BEZEL_FRONT_Z = D / 2 + 0.015;
const SCREEN_Z = BEZEL_FRONT_Z + SCREEN_LAYER_GAP;

// 双轴铰链偏置枢轴：两枢轴分置中缝两侧且位于内屏面之后，刚性翼板在 0..175° 全程内屏互不穿插
const PIVOT_X = 0.195;
const PIVOT_Z = 0.14;
const HINGE_BARREL_Z = -0.5;
const HINGE_BARREL_R = 0.235;

const LEFT_RADII: CornerRadii = { tl: 0.88, tr: 0.22, br: 0.22, bl: 0.88 };
const RIGHT_RADII: CornerRadii = { tl: 0.22, tr: 0.88, br: 0.88, bl: 0.22 };
const LEFT_SCREEN_RADII: CornerRadii = { tl: 0.55, tr: 0.34, br: 0.34, bl: 0.55 };
const RIGHT_SCREEN_RADII: CornerRadii = { tl: 0.34, tr: 0.55, br: 0.55, bl: 0.34 };

const BODY_COLORS: Record<string, string> = {
  obsidian: '#26272c',
  'titanium-gray': '#8b8a86',
  ivory: '#e5dfd4',
  pine: '#3f5e54',
};

export interface PhoneDuoFoldLayout {
  halfRad: number;
  pivotX: number;
  pivotZ: number;
  /** 嵌套补偿平移：使真实点云 AABB 中心对齐既有取景剖面包络中心（不改动 stage/framing.ts） */
  offset: [number, number, number];
}

// 旧取景剖面按外折方向建模且属冻结文件；这里按折角平滑插值局部平移，使真实内折点云在自动取景下居中不裁切。
// 表中数值为纯数值投影优化结果（16:9 / 1:1 / 3:4 画幅共同收敛），模型局部刚体旋转下保持旋转等变。
const FRAME_OFFSET_TABLE: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0],
  [5, 0.036, -0.287],
  [10, 0.037, -0.854],
  [15, -0.011, -1.57],
  [20, 0.04, -2.085],
  [25, -0.009, -2.748],
  [30, 0.043, -3.258],
  [35, -0.006, -3.915],
  [40, 0.045, -4.418],
  [45, 0.047, -4.967],
  [50, 0.048, -5.511],
  [55, 0.049, -6.049],
  [60, 0.051, -6.582],
  [65, 0.252, -6.508],
  [70, 0.453, -6.427],
  [75, 0.655, -6.288],
  [80, 0.806, -6.341],
  [85, 0.908, -6.535],
  [90, 1.059, -6.663],
  [95, 1.16, -6.83],
  [100, 1.261, -6.988],
  [105, 1.363, -7.135],
  [110, 1.464, -7.221],
  [115, 1.565, -7.346],
  [120, 1.616, -7.51],
  [125, 1.617, -7.612],
  [130, 1.519, -7.902],
  [135, 1.57, -7.68],
  [140, 1.521, -7.695],
  [145, 1.372, -7.897],
  [150, 1.373, -7.636],
  [155, 1.324, -7.311],
  [160, 1.074, -7.274],
  [165, 0.875, -7.068],
  [170, 0.626, -6.949],
  [175, 0.377, -6.816],
];

function sampleFrameOffset(foldAngle: number): [number, number] {
  const f = THREE.MathUtils.clamp(foldAngle, 0, 175);
  for (let i = 1; i < FRAME_OFFSET_TABLE.length; i++) {
    const b = FRAME_OFFSET_TABLE[i];
    if (f <= b[0]) {
      const a = FRAME_OFFSET_TABLE[i - 1];
      const t = (f - a[0]) / (b[0] - a[0] || 1);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  }
  const last = FRAME_OFFSET_TABLE[FRAME_OFFSET_TABLE.length - 1];
  return [last[1], last[2]];
}

export function computePhoneDuoLayout(foldAngle: number): PhoneDuoFoldLayout {
  const halfRad = deg(foldAngle * 0.5);
  const [ox, oz] = sampleFrameOffset(foldAngle);
  return {
    halfRad,
    pivotX: PIVOT_X,
    pivotZ: PIVOT_Z,
    offset: [ox, 0, oz],
  };
}

function PhoneDuoComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const foldAngle = numParam(params, 'foldAngle', 35, 0, 175);
  const bodyColor = colorParam(params, 'bodyColor', BODY_COLORS, 'obsidian');
  const screenBrightness = numParam(params, 'screenBrightness', 1, 0, 2);
  const showHinge = boolParam(params, 'showHinge', true);

  const outerTex = slotTexture(slots, 'outerScreen');
  const innerTex = slotTexture(slots, 'innerScreen');
  const outerRough = slotRoughness(slots, 'outerScreen', 0.12);
  const innerRough = slotRoughness(slots, 'innerScreen', 0.16);

  const layout = computePhoneDuoLayout(foldAngle);

  const frameMat = usePreset('titanium', {
    color: bodyColor,
    roughness: 0.27,
    metalness: 0.92,
  });
  const backGlassMat = usePhysicalMaterial(
    {
      color: bodyColor,
      roughness: 0.32,
      metalness: 0.12,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.2,
    },
    [bodyColor],
  );
  const bezelMat = usePhysicalMaterial(
    { color: '#050507', roughness: 0.07, metalness: 0.06, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.15 },
    [],
  );
  const hingeMat = usePreset('brushed-metal', {
    color: bodyColor,
    roughness: 0.22,
    metalness: 0.96,
  });
  const darkMat = useStandardMaterial({ color: '#070709', roughness: 0.58, metalness: 0.1 }, []);

  const leftFrameGeom = useDisposable(
    () => createSlabGeometry(HALF_W, H, D, 0.88, 0.09, 18, 3, Math.PI / 3, LEFT_RADII),
    [],
  );
  const rightFrameGeom = useDisposable(
    () => createSlabGeometry(HALF_W, H, D, 0.88, 0.09, 18, 3, Math.PI / 3, RIGHT_RADII),
    [],
  );
  const leftBezelGeom = useDisposable(
    () => createSlabGeometry(HALF_W - 0.08, H - 0.16, BEZEL_D, 0.8, 0.008, 16, 1, Math.PI / 3, LEFT_RADII),
    [],
  );
  const rightBezelGeom = useDisposable(
    () => createSlabGeometry(HALF_W - 0.08, H - 0.16, BEZEL_D, 0.8, 0.008, 16, 1, Math.PI / 3, RIGHT_RADII),
    [],
  );
  const leftBackGeom = useDisposable(
    () => createSlabGeometry(HALF_W - 0.14, H - 0.18, BEZEL_D, 0.8, 0.008, 16, 1, Math.PI / 3, LEFT_RADII),
    [],
  );
  const rightBackGeom = useDisposable(
    () => createSlabGeometry(HALF_W - 0.08, H - 0.16, BEZEL_D, 0.8, 0.008, 16, 1, Math.PI / 3, RIGHT_RADII),
    [],
  );

  const detailGeoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(HINGE_BARREL_R, HINGE_BARREL_R, H - 0.5, 32, 1), // 0: 后置铰链脊
      new THREE.CylinderGeometry(0.238, 0.238, 0.18, 28, 1), // 1: 铰链端盖
      createPillGeometry(1.35, 4.6, 0.18, 0.03, 12), // 2: 后置三摄胶囊岛
      createPillGeometry(0.22, 1.5, 0.09, 0.02, 8), // 3: 侧边电源键
      createPillGeometry(0.22, 0.95, 0.09, 0.02, 8), // 4: 音量键
      new THREE.CylinderGeometry(0.09, 0.09, 0.01, 18), // 5: 前摄挖孔
      new THREE.TorusGeometry(0.231, 0.01, 8, 32), // 6: 铰链节间细槽环
    ],
    [],
  );

  return (
    <group position={[0, H / 2, 0]}>
      <group position={layout.offset}>
        {/* 后置铰链脊（双轴偏置枢轴外侧护脊，与两翼全程留净距） */}
        {showHinge && (
          <group position={[0, 0, HINGE_BARREL_Z]}>
            <mesh geometry={detailGeoms[0]} material={hingeMat} castShadow receiveShadow />
            <mesh geometry={detailGeoms[1]} material={frameMat} position={[0, H / 2 - 0.34, 0]} />
            <mesh geometry={detailGeoms[1]} material={frameMat} position={[0, -(H / 2 - 0.34), 0]} />
            <mesh
              geometry={detailGeoms[6]}
              material={darkMat}
              rotation={[Math.PI / 2, 0, 0]}
              position={[0, 2.4, 0]}
            />
            <mesh
              geometry={detailGeoms[6]}
              material={darkMat}
              rotation={[Math.PI / 2, 0, 0]}
              position={[0, -2.4, 0]}
            />
          </group>
        )}

        {/* 左翼：绕左偏置枢轴正向内折，内屏朝 +Z 起折后朝内相对 */}
        <group position={[-layout.pivotX, 0, layout.pivotZ]} rotation={[0, layout.halfRad, 0]}>
          <group position={[-(WING_OFFSET - layout.pivotX), 0, -layout.pivotZ]}>
            <mesh geometry={leftFrameGeom} material={frameMat} castShadow receiveShadow />
            <mesh
              geometry={leftBezelGeom}
              material={bezelMat}
              position={[0, 0, BEZEL_FRONT_Z - BEZEL_D / 2]}
            />
            <mesh
              geometry={leftBackGeom}
              material={backGlassMat}
              position={[0, 0, -(BEZEL_FRONT_Z - BEZEL_D / 2)]}
              castShadow
              receiveShadow
            />
            <ScreenPlane
              width={INNER_W}
              height={INNER_H}
              radius={0.55}
              cornerRadii={LEFT_SCREEN_RADII}
              texture={innerTex}
              slot={slots.innerScreen}
              brightness={screenBrightness}
              roughness={innerRough}
              uMin={0}
              uMax={0.5}
              position={[0.07, 0, SCREEN_Z]}
            />
            {/* 左背竖排三摄模组（合上时位于左外侧背面） */}
            <group position={[-1.85, 4.4, -D / 2]}>
              <mesh geometry={detailGeoms[2]} material={frameMat} position={[0, 0, -0.07]} castShadow />
              <CameraLens
                radius={0.46}
                protrusion={0.12}
                ringMaterial={hingeMat}
                position={[0, 1.42, -0.16]}
              />
              <CameraLens
                radius={0.46}
                protrusion={0.12}
                ringMaterial={hingeMat}
                position={[0, 0, -0.16]}
              />
              <CameraLens
                radius={0.46}
                protrusion={0.12}
                ringMaterial={hingeMat}
                position={[0, -1.42, -0.16]}
              />
            </group>
          </group>
        </group>

        {/* 右翼：绕右偏置枢轴负向内折，与外屏/左背相机分处外侧 */}
        <group position={[layout.pivotX, 0, layout.pivotZ]} rotation={[0, -layout.halfRad, 0]}>
          <group position={[WING_OFFSET - layout.pivotX, 0, -layout.pivotZ]}>
            <mesh geometry={rightFrameGeom} material={frameMat} castShadow receiveShadow />
            <mesh
              geometry={rightBezelGeom}
              material={bezelMat}
              position={[0, 0, BEZEL_FRONT_Z - BEZEL_D / 2]}
            />
            <mesh
              geometry={rightBackGeom}
              material={bezelMat}
              position={[0, 0, -(BEZEL_FRONT_Z - BEZEL_D / 2)]}
              castShadow
              receiveShadow
            />
            <ScreenPlane
              width={INNER_W}
              height={INNER_H}
              radius={0.55}
              cornerRadii={RIGHT_SCREEN_RADII}
              texture={innerTex}
              slot={slots.innerScreen}
              brightness={screenBrightness}
              roughness={innerRough}
              uMin={0.5}
              uMax={1}
              position={[-0.07, 0, SCREEN_Z]}
            />
            <mesh
              geometry={detailGeoms[5]}
              material={darkMat}
              rotation={[Math.PI / 2, 0, 0]}
              position={[2.42, INNER_H / 2 - 0.34, SCREEN_Z + 0.008]}
            />
            <ScreenPlane
              width={OUTER_W}
              height={OUTER_H}
              radius={0.78}
              texture={outerTex}
              slot={slots.outerScreen}
              brightness={screenBrightness}
              roughness={outerRough}
              position={[0, 0, -SCREEN_Z]}
              rotation={[0, Math.PI, 0]}
            />
            <mesh
              geometry={detailGeoms[5]}
              material={darkMat}
              rotation={[Math.PI / 2, 0, 0]}
              position={[0, OUTER_H / 2 - 0.52, -(SCREEN_Z + 0.008)]}
            />
            <mesh
              geometry={detailGeoms[3]}
              material={frameMat}
              rotation={[0, Math.PI / 2, 0]}
              position={[HALF_W / 2 + 0.02, 2.6, 0]}
              castShadow
            />
            <mesh
              geometry={detailGeoms[4]}
              material={frameMat}
              rotation={[0, Math.PI / 2, 0]}
              position={[HALF_W / 2 + 0.02, 4.15, 0]}
              castShadow
            />
          </group>
        </group>
      </group>
    </group>
  );
}

export const PHONE_DUO_MODEL: ModelDefinition = {
  id: 'device-phone-duo',
  name: 'Phone Duo',
  nameZh: '横向折叠双屏手机',
  category: 'device',
  tags: ['折叠屏', '双屏', '手机', '铰链', '平板手机'],
  blurb: '像翻开一本口袋画册，内外两块屏幕随铰链呼吸开合。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -15, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 38,
  slots: [
    {
      id: 'outerScreen',
      label: '外屏',
      accept: 'both',
      aspect: 9 / 19.5,
      emissive: true,
      roughness: 0.12,
    },
    {
      id: 'innerScreen',
      label: '展开内屏',
      accept: 'both',
      aspect: 14.24 / 15.2,
      emissive: true,
      roughness: 0.16,
    },
  ],
  params: [
    {
      key: 'foldAngle',
      label: '折叠角度',
      type: 'slider',
      default: 35,
      min: 0,
      max: 175,
      step: 1,
      unit: '°',
      group: '结构',
    },
    {
      key: 'bodyColor',
      label: '机身配色',
      type: 'select',
      default: 'obsidian',
      group: '外观',
      options: [
        { value: 'obsidian', label: '曜石黑' },
        { value: 'titanium-gray', label: '钛灰' },
        { value: 'ivory', label: '象牙白' },
        { value: 'pine', label: '松石绿' },
      ],
    },
    {
      key: 'showHinge',
      label: '显示铰链',
      type: 'toggle',
      default: true,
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
  Component: PhoneDuoComponent,
};
