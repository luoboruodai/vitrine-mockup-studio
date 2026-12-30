/**
 * print-poster-triptych — 三联画廊装裱海报（可扇形内扣陈列，含独立展脚与背柱）
 *
 * 每一联独立结构（真实层厚 + 非共面空气层）：
 * 45° 榫接金属/实木框条 → MDF 背板 → 微卷曲艺术纸画芯（贴图）→ 45° 斜切露白卡纸衬边
 * → 框壁锚定金属内衬环 → 独立空气层 → 低反亚克力覆面（renderOrder 置于最后）。
 * 三联共享净窗比例 0.7（27.3 × 39cm 可见窗，画芯 28 × 40cm 四边均匀藏入衬边下 2.5%，UV 零拉伸）。
 */

import { useMemo, type JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps, ParamSpec } from '@/types/scene';
import {
  metalMaterial,
  mixHex,
  paperMaterial,
  slotSurfaceMaterial,
} from '../packaging/shared/materials';
import { boolParam, clamp, numParam, readSlot, strParam } from '../packaging/shared/params';
import { getRoundedRectAlpha } from '../packaging/shared/textures';
import {
  beveledMatGeometry,
  curvedSheetGeometry,
  horizontalPlateGeometry,
  miteredFrameGeometry,
  roundedFrameGeometry,
  roundedSlabGeometry,
} from './geometry';
import { useDisposable, useDisposableList, useDisposableRecord } from './hooks';
import { getFrameWoodTexture } from './textures';

const ART_ASPECT = 0.7;
const WIN_W = 27.3;
const WIN_H = 39.0; // 27.3 / 39 = 0.7 精确
const PAPER_W = 28.0;
const PAPER_H = 40.0; // 28 / 40 = 0.7，与可见窗严格等比（四边各藏 2.5%）
const FRAME_D = 2.2;
const FRAME_BOTTOM_Y = 8.5;

interface FrameStyle {
  kind: 'metal' | 'wood';
  color: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  wood?: 'oak' | 'walnut';
}

const FRAME_STYLES: Record<string, FrameStyle> = {
  black: { kind: 'metal', color: '#232429', metalness: 0.78, roughness: 0.36, clearcoat: 0.15 },
  silver: { kind: 'metal', color: '#c6cbd2', metalness: 0.9, roughness: 0.3, clearcoat: 0.12 },
  champagne: { kind: 'metal', color: '#cfb992', metalness: 0.88, roughness: 0.28, clearcoat: 0.18 },
  oak: { kind: 'wood', color: '#ffffff', metalness: 0, roughness: 0.52, clearcoat: 0.18, wood: 'oak' },
  walnut: { kind: 'wood', color: '#ffffff', metalness: 0, roughness: 0.48, clearcoat: 0.2, wood: 'walnut' },
};

const TRIPTYCH_SLOT_IDS = ['left', 'center', 'right'] as const;

function makePaperCurlGeometry(phase: number, curl: number): THREE.BufferGeometry {
  const amp = curl * 0.055;
  return curvedSheetGeometry(PAPER_W, PAPER_H, 0.03, 16, 22, (u, v) => {
    const nx = (u - 0.5) * 2;
    const edgeLift = Math.pow(Math.abs(nx), 2.2) * 0.55 + Math.pow(Math.abs(v - 0.5) * 2, 3) * 0.25;
    const wave = Math.sin((u * 1.4 + v * 0.9) * Math.PI + phase) * 0.35;
    return amp * (edgeLift + wave);
  });
}

function makeFrameMaterial(style: FrameStyle): THREE.MeshPhysicalMaterial {
  if (style.kind === 'wood' && style.wood) {
    return new THREE.MeshPhysicalMaterial({
      color: style.color,
      map: getFrameWoodTexture(style.wood),
      metalness: 0,
      roughness: style.roughness,
      clearcoat: style.clearcoat,
      clearcoatRoughness: 0.38,
    });
  }
  return metalMaterial({
    color: style.color,
    roughness: style.roughness,
    metalness: style.metalness,
    clearcoat: style.clearcoat,
  });
}

export function PosterTriptych({ params, slots }: ModelRenderProps): JSX.Element {
  const styleKey = strParam(params, 'frameFinish', 'black');
  const style = FRAME_STYLES[styleKey] ?? FRAME_STYLES.black;
  const frameWidth = clamp(numParam(params, 'frameWidth', 1.2), 0.6, 2.8);
  const matWidth = clamp(numParam(params, 'matWidth', 1.8), 0.6, 4.5);
  const matColor = strParam(params, 'matColor', '#f4f1ea');
  const glazing = boolParam(params, 'glazing', true);
  const gap = clamp(numParam(params, 'gap', 4.5), 1.5, 16);
  const arc = clamp(numParam(params, 'arc', 0), 0, 18);
  const paperCurl = clamp(numParam(params, 'paperCurl', 0.25), 0, 1);

  const innerClearW = WIN_W + 2 * matWidth;
  const innerClearH = WIN_H + 2 * matWidth;
  const outerW = innerClearW + 2 * frameWidth;
  const outerH = innerClearH + 2 * frameWidth;
  const matOuterW = innerClearW - 0.12;
  const matOuterH = innerClearH - 0.12;
  const frameCenterY = FRAME_BOTTOM_Y + outerH * 0.5;
  const postTopY = frameCenterY + 8.2;
  const postBottomY = 1.0;
  const postH = postTopY - postBottomY;
  const postCenterY = (postTopY + postBottomY) * 0.5;

  const step = outerW + gap;
  const panelX = [-step, 0, step];
  const panelYawDeg = [arc, 0, -arc];

  const geos = useDisposableRecord(
    () => ({
      frame: miteredFrameGeometry(outerW, outerH, frameWidth, FRAME_D),
      lip: roundedFrameGeometry(innerClearW + 0.06, innerClearH + 0.06, 0.5, innerClearW - 0.34, innerClearH - 0.34, 0.3, 0.32, 0.035),
      back: new THREE.BoxGeometry(innerClearW - 0.04, innerClearH - 0.04, 0.28),
      mat: beveledMatGeometry(matOuterW, matOuterH, WIN_W, WIN_H, 0.18, 0.14),
      glass: new THREE.PlaneGeometry(innerClearW - 0.04, innerClearH - 0.04),
      foot: horizontalPlateGeometry(14, 16, 1.2, 1.2, 0.12),
      post: roundedSlabGeometry(4.2, postH, 0.45, 1.3, 0.06),
      boss: new THREE.CylinderGeometry(0.48, 0.48, 1.13, 24).rotateX(Math.PI / 2),
    }),
    [outerW, outerH, frameWidth, innerClearW, innerClearH, matOuterW, matOuterH, postH],
  );

  const paperGeos = useDisposableList(
    () => [
      makePaperCurlGeometry(0, paperCurl),
      makePaperCurlGeometry(1.35, paperCurl),
      makePaperCurlGeometry(2.7, paperCurl),
    ],
    [paperCurl],
  );

  const frameMat = useDisposable(() => makeFrameMaterial(style), [style]);
  const lipMat = useDisposable(() => {
    if (style.kind === 'wood') {
      return metalMaterial({ color: '#cbb388', roughness: 0.28, metalness: 0.88, clearcoat: 0.2 });
    }
    return metalMaterial({
      color: style.color,
      roughness: Math.max(0.18, style.roughness - 0.1),
      metalness: Math.min(1, style.metalness + 0.08),
      clearcoat: 0.3,
    });
  }, [style]);

  const backMat = useDisposable(
    () => paperMaterial({ color: '#8b7a64', roughness: 0.88, bumpScale: 0.02 }),
    [],
  );

  const matFaceMat = useDisposable(
    () => paperMaterial({ color: matColor, roughness: 0.88, bumpScale: 0.01 }),
    [matColor],
  );
  const matBevelMat = useDisposable(
    () =>
      paperMaterial({
        color: mixHex(matColor, '#ffffff', 0.55),
        roughness: 0.94,
        bumpScale: 0.008,
      }),
    [matColor],
  );
  const matBoardMaterials = useMemo<THREE.Material[]>(
    () => [matFaceMat, matBevelMat],
    [matFaceMat, matBevelMat],
  );

  const glazingMat = useDisposable(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.05,
        metalness: 0,
        transparent: true,
        opacity: 0.13,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        envMapIntensity: 2.0,
        depthWrite: false,
      }),
    [],
  );

  const standMat = useDisposable(
    () => metalMaterial({ color: '#2c2d31', roughness: 0.42, metalness: 0.75, clearcoat: 0.1 }),
    [],
  );

  // 三个槽位材质分别独立读取贴图与摆放参数（readSlot 为纯函数，无条件调用顺序恒定）
  const leftView = readSlot(slots, 'left');
  const centerView = readSlot(slots, 'center');
  const rightView = readSlot(slots, 'right');
  const paperMats = useDisposableList(
    () =>
      [leftView, centerView, rightView].map((view) => {
        const corner = view.cornerRadius;
        return slotSurfaceMaterial({
          texture: view.texture,
          roughness: view.roughness,
          metalness: 0,
          clearcoat: 0.06,
          opacity: view.opacity,
          alphaMap: corner > 0.001 ? getRoundedRectAlpha(corner, ART_ASPECT) : null,
          fallbackColor: '#f5f2ea',
          fallbackRoughness: view.roughness,
          polygonOffset: true,
        });
      }),
    [
      leftView.texture, leftView.opacity, leftView.cornerRadius, leftView.roughness,
      centerView.texture, centerView.opacity, centerView.cornerRadius, centerView.roughness,
      rightView.texture, rightView.opacity, rightView.cornerRadius, rightView.roughness,
    ],
  );

  return (
    <group>
      {TRIPTYCH_SLOT_IDS.map((slotId, idx) => (
        <group
          key={slotId}
          position={[panelX[idx], 0, 0]}
          rotation={[0, THREE.MathUtils.degToRad(panelYawDeg[idx]), 0]}
        >
          {/* 展脚底板（底面局部 y = 0，z ∈ [-13, +3]） */}
          <mesh geometry={geos.foot} material={standMat} position={[0, 0.6, -5.0]} castShadow receiveShadow />
          {/* 背部金属立杆（z ∈ [-2.7, -1.4]，与画框背留 0.3cm 间距） */}
          <mesh geometry={geos.post} material={standMat} position={[0, postCenterY, -2.05]} castShadow receiveShadow />
          {/* 立杆与背板之间的连接柱（两端分别嵌接入立杆与框背，前帽位于背板后方 0.03cm） */}
          {[-1, 1].map((sx) =>
            [-6, 6].map((dy) => (
              <mesh
                key={`${sx}:${dy}`}
                geometry={geos.boss}
                material={standMat}
                position={[sx * 1.2, frameCenterY + dy, -1.635]}
              />
            )),
          )}

          {/* 画框本体（底边恒在 y = 8.5） */}
          <group position={[0, frameCenterY, 0]}>
            <mesh geometry={geos.frame} material={frameMat} castShadow receiveShadow />
            <mesh geometry={geos.back} material={backMat} position={[0, 0, -0.9]} receiveShadow />
            {/* 微卷曲艺术纸画芯（中心 z = -0.48，前后空气层均 > 0.2cm） */}
            <mesh
              geometry={paperGeos[idx]}
              material={paperMats[idx]}
              position={[0, 0, -0.48]}
              renderOrder={1}
              receiveShadow
            />
            {/* 45° 斜切露白卡纸衬边（group 0 纸面 / group 1 斜切内芯，z ∈ [-0.17, +0.01]） */}
            <mesh
              geometry={geos.mat}
              material={matBoardMaterials}
              position={[0, 0, -0.08]}
              castShadow
              receiveShadow
            />
            {/* 框壁锚定金属内衬环（z ∈ [+0.30, +0.62]，高于卡纸 0.29cm） */}
            <mesh geometry={geos.lip} material={lipMat} position={[0, 0, 0.46]} />
            {/* 低反亚克力覆面（z = +0.86，高于内衬环 0.24cm、低于框前 0.24cm） */}
            {glazing && (
              <mesh
                geometry={geos.glass}
                material={glazingMat}
                position={[0, 0, 0.86]}
                renderOrder={5}
              />
            )}
          </group>
        </group>
      ))}
    </group>
  );
}

const TRIPTYCH_PARAMS: ParamSpec[] = [
  {
    key: 'frameFinish',
    label: '画框材质',
    type: 'select',
    default: 'black',
    group: '画框',
    options: [
      { value: 'black', label: '哑黑铝框' },
      { value: 'silver', label: '拉丝银铝' },
      { value: 'champagne', label: '香槟金铝' },
      { value: 'oak', label: '原木橡木' },
      { value: 'walnut', label: '胡桃木' },
    ],
  },
  {
    key: 'frameWidth',
    label: '框条面宽',
    type: 'slider',
    default: 1.2,
    min: 0.6,
    max: 2.8,
    step: 0.1,
    unit: 'cm',
    group: '画框',
  },
  {
    key: 'matWidth',
    label: '卡纸衬边',
    type: 'slider',
    default: 1.8,
    min: 0.6,
    max: 4.5,
    step: 0.1,
    unit: 'cm',
    group: '装裱',
  },
  {
    key: 'matColor',
    label: '卡纸颜色',
    type: 'color',
    default: '#f4f1ea',
    group: '装裱',
  },
  {
    key: 'glazing',
    label: '亚克力覆面',
    type: 'toggle',
    default: true,
    group: '装裱',
  },
  {
    key: 'gap',
    label: '联间净距',
    type: 'slider',
    default: 4.5,
    min: 1.5,
    max: 16,
    step: 0.5,
    unit: 'cm',
    group: '陈列',
  },
  {
    key: 'arc',
    label: '扇形内扣',
    type: 'slider',
    default: 0,
    min: 0,
    max: 18,
    step: 1,
    unit: '°',
    group: '陈列',
  },
  {
    key: 'paperCurl',
    label: '纸张微卷',
    type: 'slider',
    default: 0.25,
    min: 0,
    max: 1,
    step: 0.05,
    group: '纸质',
  },
];

export const POSTER_TRIPTYCH_MODEL: ModelDefinition = {
  id: 'print-poster-triptych',
  name: 'Gallery Poster Triptych',
  nameZh: '三联装裱海报',
  category: 'print',
  tags: ['三联', '海报', '画廊', '装裱', '卡纸', '画框', '系列海报', '展览'],
  blurb: '三幅 45° 榫接画框与斜切露白卡纸依次排开，可一字展开也可扇形内扣成一组展陈。',
  defaultTransform: {
    position: [0, 0.04, 0],
    rotation: [0, -8, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 172,
  slots: [
    { id: 'left', label: '左联画面', accept: 'image', aspect: ART_ASPECT, roughness: 0.56 },
    { id: 'center', label: '中联画面', accept: 'image', aspect: ART_ASPECT, roughness: 0.56 },
    { id: 'right', label: '右联画面', accept: 'image', aspect: ART_ASPECT, roughness: 0.56 },
  ],
  params: TRIPTYCH_PARAMS,
  Component: PosterTriptych,
};
