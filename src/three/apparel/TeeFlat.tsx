/**
 * wear-tee-flat — 平铺 / 微悬浮重磅 T 恤
 *
 * 由前后两片参数化曲面按 T 恤廓形映射并缝合边缘构成：
 * 平铺模式压扁贴地、带低频正弦布料起伏；悬浮模式隐形胸腔撑起、领口与下摆自然垂坠。
 * 配罗纹圆领包边、双针下摆折边与可选卷袖。
 */

import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { cavityMaterial, presetMaterial, printDecalMaterial, ribMaterial } from './materials';
import { fabricBumpTexture, ribKnitBumpTexture } from './textures';
import {
  applyPlacementOpacity,
  boolParam,
  buildParametricSurface,
  clamp,
  DEG,
  fbm2,
  lerp,
  numParam,
  shadeHex,
  smoothstep,
  slotPlacementOpacity,
  slotTexture,
  strParam,
  useDisposable,
} from './utils';

const TEE_LEN = 70;

interface TeeShape {
  floating: boolean;
  wrinkle: number;
  sleeveFold: boolean;
}

/** T 恤廓形半宽：衣身 → 袖下 → 袖口 → 袖顶 → 肩线 → 领口 */
function halfWidth(t: number, fold: boolean): number {
  const sleeveOut = fold ? 36.5 : 43.5;
  const sleeveTop = fold ? 35.0 : 42.0;
  if (t < 0.56) return 27.5;
  if (t < 0.665) return lerp(27.5, sleeveOut, smoothstep(0.56, 0.665, t));
  if (t < 0.795) return lerp(sleeveOut, sleeveTop, (t - 0.665) / 0.13);
  if (t < 0.865) return lerp(sleeveTop, 26.8, smoothstep(0.795, 0.865, t));
  return lerp(26.8, 10.6, smoothstep(0.865, 1.0, t));
}

/** 前后片共用的平面坐标与布料起伏 */
function teeBase(u: number, v: number, shape: TeeShape, front: boolean, out: THREE.Vector3): THREE.Vector3 {
  const s = u * 2 - 1; // -1 左 → +1 右
  const t = v;
  const hw = halfWidth(t, shape.sleeveFold);
  const x = s * hw;

  // 袖子随外伸自然下垂一点
  let y = t * TEE_LEN - Math.max(0, Math.abs(x) - 27.5) * 0.3;

  // 圆领挖弧：前片深、后片浅
  const neckMask = smoothstep(0.88, 1.0, t) * Math.max(0, 1 - Math.pow(Math.abs(s) / 0.36, 2));
  y -= neckMask * (front ? 4.4 : 1.2);

  // 低频正弦褶皱 + 分形噪声
  const w = shape.wrinkle;
  const wave =
    Math.sin(s * 4.1 + t * 2.3) * 0.85 +
    Math.sin(t * 7.2 - s * 1.9 + 0.7) * 0.55 +
    Math.sin((s + t) * 9.5) * 0.22;
  const organic = fbm2(s * 2.3 + 4.1, t * 2.7 - 1.9, 3) * 1.15;
  const edgeDamp = 0.35 + 0.65 * Math.sin(t * Math.PI) * (1 - Math.pow(Math.abs(s), 4));
  const zWave = (wave + organic) * w * (shape.floating ? 1.35 : 0.85) * edgeDamp;

  out.set(x, y, zWave);
  return out;
}

/** 半厚：平铺极薄，悬浮时胸腔与袖筒鼓起 */
function halfThick(u: number, v: number, shape: TeeShape): number {
  const s = u * 2 - 1;
  const t = v;
  const edgeTaper = 1 - Math.pow(Math.abs(s), 8);
  const endTaper = smoothstep(0, 0.03, t) * (1 - smoothstep(0.985, 1.0, t) * 0.55);
  // 下摆双针折边微厚
  const hemRidge = Math.exp(-Math.pow((t - 0.028) / 0.014, 2)) * 0.18;
  if (!shape.floating) {
    return (0.42 + 0.3 * (1 - s * s) * Math.sin(t * Math.PI)) * (0.35 + 0.65 * edgeTaper) + hemRidge;
  }
  const torso = 6.4 * Math.pow(Math.max(0, Math.cos(s * Math.PI * 0.5)), 0.65) * Math.pow(Math.sin(t * Math.PI), 0.55);
  const sleeve = 3.4 * smoothstep(0.54, 0.66, t) * (1 - smoothstep(0.8, 0.88, t));
  return (1.0 + Math.max(torso, sleeve)) * (0.22 + 0.78 * edgeTaper) * (0.4 + 0.6 * endTaper) + hemRidge;
}

function teeSheetPoint(u: number, v: number, shape: TeeShape, front: boolean, out: THREE.Vector3): THREE.Vector3 {
  teeBase(u, v, shape, front, out);
  const hz = halfThick(u, v, shape);
  out.z += front ? hz : -hz;
  return out;
}

/** 领口罗纹包边曲线（绕领窝一圈） */
function collarCurve(shape: TeeShape): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  const steps = 26;
  // 前片领弧：从左肩点 u=0.32 到右肩点 u=0.68
  for (let i = 0; i <= steps; i++) {
    const u = lerp(0.32, 0.68, i / steps);
    const p = teeSheetPoint(u, 1.0, shape, true, new THREE.Vector3());
    p.z += 0.25;
    pts.push(p);
  }
  // 后片领弧：从右肩点回到左肩点
  for (let i = 0; i <= steps; i++) {
    const u = lerp(0.68, 0.32, i / steps);
    const p = teeSheetPoint(u, 1.0, shape, false, new THREE.Vector3());
    p.z -= 0.25;
    pts.push(p);
  }
  return new THREE.CatmullRomCurve3(pts, true);
}

/** 卷袖滚边（沿袖口外侧边一圈） */
function sleeveRollCurve(side: -1 | 1, shape: TeeShape): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  const u = side < 0 ? 0 : 1;
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const v = lerp(0.665, 0.795, i / steps);
    pts.push(teeSheetPoint(u, v, shape, true, new THREE.Vector3()));
  }
  for (let i = steps; i >= 0; i--) {
    const v = lerp(0.665, 0.795, i / steps);
    pts.push(teeSheetPoint(u, v, shape, false, new THREE.Vector3()));
  }
  return new THREE.CatmullRomCurve3(pts, true);
}

function TeeFlatComponent({ params, slots }: ModelRenderProps) {
  const teeColor = strParam(params, 'teeColor', '#ece6da');
  const layout = strParam(params, 'layout', 'float');
  const wrinkle = clamp(numParam(params, 'wrinkle', 0.45), 0, 1);
  const sleeveFold = boolParam(params, 'sleeveFold', false);

  const floating = layout === 'float';
  const shape: TeeShape = { floating, wrinkle, sleeveFold };

  const frontTex = slotTexture(slots, 'frontPrint');
  const backTex = slotTexture(slots, 'backPrint');
  // placement.opacity 在材质侧消费；fit / offsetX / offsetY / zoom / rotation 已由 useSlotTexture 写入 UV
  const frontOpacity = slotPlacementOpacity(slots, 'frontPrint');
  const backOpacity = slotPlacementOpacity(slots, 'backPrint');

  const geo = useDisposable(
    () => {
      const slices = 52;
      const stacks = 46;
      const front = buildParametricSurface((u, v, out) => teeSheetPoint(u, v, shape, true, out), { slices, stacks });
      const back = buildParametricSurface((u, v, out) => teeSheetPoint(u, v, shape, false, out), {
        slices,
        stacks,
        flipWinding: true,
      });
      // 内部遮光层（防止从领口 / 下摆看穿）
      const inner = buildParametricSurface(
        (u, v, out) => {
          teeBase(u, v, shape, true, out);
          out.z *= 0.5;
        },
        { slices: 22, stacks: 18 },
      );

      // 边缘缝合条
      const seam = (
        fn: (a: number, b: number, out: THREE.Vector3) => void,
        s: number,
        flip: boolean,
      ) => buildParametricSurface(fn, { slices: s, stacks: 2, flipWinding: flip });

      const tmpA = new THREE.Vector3();
      const tmpB = new THREE.Vector3();
      const lerpFB = (u: number, v: number, k: number, out: THREE.Vector3) => {
        teeSheetPoint(u, v, shape, true, tmpA);
        teeSheetPoint(u, v, shape, false, tmpB);
        out.copy(tmpA).lerp(tmpB, k);
      };

      const bottom = seam((a, b, out) => lerpFB(a, 0, b, out), 44, true);
      const left = seam((a, b, out) => lerpFB(0, a, b, out), 40, false);
      const right = seam((a, b, out) => lerpFB(1, a, b, out), 40, true);
      const topL = seam((a, b, out) => lerpFB(a * 0.32, 1, b, out), 12, false);
      const topR = seam((a, b, out) => lerpFB(lerp(0.68, 1, a), 1, b, out), 12, false);
      const seams = [bottom, left, right, topL, topR];

      // 领口罗纹
      const collar = new THREE.TubeGeometry(collarCurve(shape), 64, 0.92, 8, true);

      // 卷袖滚边
      const rolls: THREE.BufferGeometry[] = [];
      if (sleeveFold) {
        rolls.push(new THREE.TubeGeometry(sleeveRollCurve(-1, shape), 36, 1.15, 8, true));
        rolls.push(new THREE.TubeGeometry(sleeveRollCurve(1, shape), 36, 1.15, 8, true));
      }

      // 前后印花贴片（贴合起伏曲面，3:4 约 24×32cm）
      const frontDecal = buildParametricSurface(
        (u, v, out) => {
          teeSheetPoint(lerp(0.28, 0.72, u), lerp(0.4, 0.86, v), shape, true, out);
          out.z += 0.12;
        },
        { slices: 18, stacks: 22 },
      );
      const backDecal = buildParametricSurface(
        (u, v, out) => {
          teeSheetPoint(lerp(0.72, 0.28, u), lerp(0.36, 0.86, v), shape, false, out);
          out.z -= 0.12;
        },
        { slices: 18, stacks: 22 },
      );

      // 计算包围盒，保证地面 y=0 不穿模
      front.computeBoundingBox();
      const box = front.boundingBox ?? new THREE.Box3();
      back.computeBoundingBox();
      if (back.boundingBox) box.union(back.boundingBox);

      const all = [front, back, inner, ...seams, collar, ...rolls, frontDecal, backDecal];
      return {
        front,
        back,
        inner,
        seams,
        collar,
        rolls,
        frontDecal,
        backDecal,
        minZ: box.min.z,
        minY: box.min.y,
        dispose: () => {
          for (const g of all) g.dispose();
        },
      };
    },
    [floating, wrinkle, sleeveFold],
  );

  const mats = useDisposable(
    () => {
      const jersey = presetMaterial('fabric', { color: teeColor, roughness: 0.9, metalness: 0, sheen: 0.28 });
      jersey.bumpMap = fabricBumpTexture();
      jersey.bumpScale = 0.035;
      const rib = ribMaterial(shadeHex(teeColor, -0.04), ribKnitBumpTexture(), null);
      const dark = cavityMaterial(shadeHex(teeColor, -0.32), THREE.DoubleSide);
      const frontPrint = printDecalMaterial(frontTex, { roughness: 0.88 });
      const backPrint = printDecalMaterial(backTex, { roughness: 0.88 });
      applyPlacementOpacity(frontPrint, frontOpacity);
      applyPlacementOpacity(backPrint, backOpacity);
      const all = [jersey, rib, dark, frontPrint, backPrint];
      return {
        jersey,
        rib,
        dark,
        frontPrint,
        backPrint,
        dispose: () => {
          for (const m of all) m.dispose();
        },
      };
    },
    [teeColor, frontTex, backTex, frontOpacity, backOpacity],
  );

  // 平铺：绕 X 转 -90°，前片朝 +Y，衣长沿 -Z 展开并居中，底面贴 y=0.15
  // 悬浮：微仰 8°，前片朝 +Z，下摆离地约 9cm
  const groupProps = floating
    ? {
        position: [0, 9 - geo.minY, 0] as [number, number, number],
        rotation: [DEG(-8), 0, 0] as [number, number, number],
      }
    : {
        position: [0, 0.15 - geo.minZ, TEE_LEN / 2 - 4] as [number, number, number],
        rotation: [DEG(-90), 0, 0] as [number, number, number],
      };

  return (
    <group position={groupProps.position} rotation={groupProps.rotation}>
      <mesh geometry={geo.inner} material={mats.dark} />
      <mesh geometry={geo.front} material={mats.jersey} castShadow receiveShadow />
      <mesh geometry={geo.back} material={mats.jersey} castShadow receiveShadow />
      {geo.seams.map((s, i) => (
        <mesh key={i} geometry={s} material={mats.jersey} castShadow receiveShadow />
      ))}
      <mesh geometry={geo.collar} material={mats.rib} castShadow receiveShadow />
      {geo.rolls.map((r, i) => (
        <mesh key={i} geometry={r} material={mats.rib} castShadow receiveShadow />
      ))}
      {frontTex && <mesh geometry={geo.frontDecal} material={mats.frontPrint} />}
      {backTex && <mesh geometry={geo.backDecal} material={mats.backPrint} />}
    </group>
  );
}

export const TEE_FLAT_MODEL: ModelDefinition = {
  id: 'wear-tee-flat',
  name: 'Heavyweight Tee',
  nameZh: '重磅平铺 T 恤',
  category: 'apparel',
  tags: ['T恤', '短袖', '平铺', '悬浮', '重磅', '街头'],
  blurb: '240g 的骨架撑得住任何一句标语，摊平是静物，浮起是态度。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 120,
  slots: [
    { id: 'frontPrint', label: '正面印花', accept: 'both', aspect: 3 / 4, roughness: 0.88 },
    { id: 'backPrint', label: '背面印花', accept: 'both', aspect: 3 / 4, roughness: 0.88 },
  ],
  params: [
    { key: 'teeColor', label: 'T 恤颜色', type: 'color', default: '#ece6da', group: '面料' },
    {
      key: 'layout',
      label: '摆放方式',
      type: 'select',
      default: 'float',
      group: '造型',
      options: [
        { value: 'float', label: '立体悬浮' },
        { value: 'flat', label: '平铺俯视' },
      ],
    },
    { key: 'wrinkle', label: '褶皱强度', type: 'slider', default: 0.45, min: 0, max: 1, step: 0.01, group: '造型' },
    { key: 'sleeveFold', label: '卷袖', type: 'toggle', default: false, group: '造型' },
  ],
  Component: TeeFlatComponent,
};
