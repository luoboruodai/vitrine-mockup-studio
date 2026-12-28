/**
 * pack-pouch-bag — 自立袋 / 咖啡豆袋（宽 13cm × 高 20cm，鼓胀深度随 fullness 变化）
 *
 * 参数化曲面同时刻画：底部自立撑开的 W 型折边、侧面内折风琴褶、
 * 顶部热封平边与自封骨条、两侧易撕口三角缺口、背部单向排气阀。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { useDisposable } from './shared/hooks';
import { glassMaterial, metalMaterial, mixHex, paperMaterial, plasticMaterial, slotSurfaceMaterial } from './shared/materials';
import { boolParam, clamp, lerp, numParam, readSlot, smoothstep, strParam } from './shared/params';
import { Profile, latheGeometry, offsetAlongNormals, parametricSurfaceGeometry, type SurfaceFn } from './shared/profile';
import { getCrinkleNormalTexture } from './shared/textures';

const BAG_H = 20;
const BAG_HW = 6.5;
const NOTCH_Y = 19.15;
const ZIP_Y1 = 18.32;
const ZIP_Y2 = 18.58;

function halfWidthAt(v: number): number {
  return BAG_HW - 0.05 + 0.2 * Math.sin(v * Math.PI);
}

function halfDepthAt(v: number, fullness: number): number {
  const maxD = 1.0 + 2.6 * fullness;
  let hd: number;
  if (v < 0.15) {
    // 底部自立折边：底面略收，向上迅速撑开
    hd = lerp(maxD * 0.62, maxD, smoothstep(0, 1, v / 0.15));
  } else if (v < 0.78) {
    // 袋腹微鼓
    hd = maxD * (1 + 0.04 * Math.sin(((v - 0.15) / 0.63) * Math.PI));
  } else {
    // 顶部收拢至热封平边
    const t = (v - 0.78) / 0.22;
    hd = lerp(maxD, 0.13, Math.pow(smoothstep(0, 1, t), 0.85));
  }
  // 底部自立袋标志性的弧形折痕
  hd *= 1 - 0.13 * Math.exp(-Math.pow((v - 0.075) / 0.036, 2));
  return hd;
}

/** 自立袋参数化曲面：u 环绕（0.5 为正面 +Z，接缝在背面），v 沿高度 0..1 */
function makePouchSurface(fullness: number): SurfaceFn {
  const maxD = 1.0 + 2.6 * fullness;
  return (u: number, v: number, target: THREE.Vector3): void => {
    const theta = (u - 0.5) * Math.PI * 2;
    const sx = Math.sin(theta);
    const cz = Math.cos(theta);
    const s = Math.abs(sx);
    const y = v * BAG_H;

    // 侧面风琴褶：在 |sin θ| → 1 的两侧向内折入
    const gussetEnv =
      (0.85 + 0.55 * (1 - fullness)) * smoothstep(0.0, 0.16, v) * (1 - smoothstep(0.72, 0.9, v)) +
      0.34 * (1 - smoothstep(0.0, 0.12, v));
    const fold = gussetEnv * Math.pow(smoothstep(0.42, 1.0, s), 1.5) * Math.min(1.05, maxD * 0.46);

    // 两侧易撕口三角缺口
    const notch = 0.34 * Math.max(0, 1 - Math.abs(y - NOTCH_Y) / 0.17) * Math.pow(s, 4);

    const hw = halfWidthAt(v);
    const hd = halfDepthAt(v, fullness);
    const p = lerp(0.72, 0.55, smoothstep(0.75, 0.95, v));

    const x = Math.sign(sx) * Math.max(0.25, hw - fold - notch);
    let z = Math.sign(cz) * hd * Math.pow(Math.abs(cz), p);
    // 顶部热封压纹细波
    if (v > 0.955) z += Math.sign(cz) * 0.022 * Math.sin(y * 34);

    target.set(x, y, z);
  };
}

/** 单向排气阀（同心阶梯圆片） */
function buildValveProfile(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 0)
    .lineTo(0.4, 0)
    .quadTo(0.44, 0.0, 0.45, 0.055, 4)
    .lineTo(0.7, 0.055)
    .quadTo(0.74, 0.055, 0.75, 0.11, 4)
    .lineTo(1.0, 0.11)
    .quadTo(1.06, 0.11, 1.06, 0.02, 4)
    .lineTo(1.06, 0)
    .lineTo(0, 0)
    .points();
}

export function PouchBag({ params, slots }: ModelRenderProps): JSX.Element {
  const bagMaterial = strParam(params, 'bagMaterial', 'kraft');
  const bagColor = strParam(params, 'bagColor', '#c69c6d');
  const fullness = clamp(numParam(params, 'fullness', 0.7), 0, 1);
  const withValve = boolParam(params, 'withValve', true);

  const frontSlot = readSlot(slots.front ? { s: slots.front } : {}, 's');
  const backSlot = readSlot(slots.back ? { s: slots.back } : {}, 's');

  const bodyGeo = useDisposable(
    () => parametricSurfaceGeometry(makePouchSurface(fullness), 112, 72, { closedU: true }),
    [fullness],
  );

  const bottomGeo = useDisposable(() => {
    const fn = makePouchSurface(fullness);
    const ring = new THREE.Vector3();
    return parametricSurfaceGeometry(
      (u, v, target) => {
        fn(u, 0, ring);
        target.set(ring.x * v, 0.015, ring.z * v);
      },
      64,
      6,
    );
  }, [fullness]);

  const frontGeo = useDisposable(() => {
    const fn = makePouchSurface(fullness);
    return offsetAlongNormals(
      parametricSurfaceGeometry((u, v, target) => fn(lerp(0.365, 0.635, u), lerp(0.14, 0.84, v), target), 40, 44),
      0.022,
    );
  }, [fullness]);

  const backGeo = useDisposable(() => {
    const fn = makePouchSurface(fullness);
    return offsetAlongNormals(
      parametricSurfaceGeometry((u, v, target) => fn(lerp(-0.135, 0.135, u), lerp(0.14, 0.84, v), target), 40, 44),
      0.022,
    );
  }, [fullness]);

  const zipWidth = (halfWidthAt(ZIP_Y1 / BAG_H) - 0.18) * 2;
  const zipDepth = halfDepthAt(ZIP_Y1 / BAG_H, fullness);
  const valveDepth = halfDepthAt(15.4 / BAG_H, fullness);

  const zipGeo = useDisposable(() => new THREE.CylinderGeometry(0.085, 0.085, zipWidth, 12), [zipWidth]);
  const valveGeo = useDisposable(() => latheGeometry(buildValveProfile(), 48), []);

  const bagMat = useDisposable(() => {
    switch (bagMaterial) {
      case 'matte':
        return plasticMaterial({ color: bagColor, roughness: 0.58, clearcoat: 0.1, sheen: 0.24 });
      case 'foil': {
        const mat = metalMaterial({ color: bagColor, roughness: 0.24, metalness: 0.92, clearcoat: 0.28 });
        mat.normalMap = getCrinkleNormalTexture();
        mat.normalScale = new THREE.Vector2(0.32, 0.32);
        return mat;
      }
      case 'clear':
        return glassMaterial({
          color: mixHex(bagColor, '#ffffff', 0.72),
          roughness: 0.12,
          transmission: 0.9,
          ior: 1.47,
          thickness: 0.14,
        });
      case 'kraft':
      default:
        return paperMaterial({
          color: bagColor,
          fiberHex: mixHex(bagColor, '#3d2812', 0.55),
          roughness: 0.9,
          bumpScale: 0.02,
        });
    }
  }, [bagMaterial, bagColor]);

  const zipMat = useDisposable(
    () =>
      plasticMaterial({
        color: mixHex(bagColor, '#ffffff', 0.35),
        roughness: 0.26,
        clearcoat: 0.55,
        transmission: 0.22,
        thickness: 0.1,
      }),
    [bagColor],
  );

  const valveMat = useDisposable(
    () => plasticMaterial({ color: mixHex(bagColor, '#2a2420', 0.35), roughness: 0.48, clearcoat: 0.2 }),
    [bagColor],
  );

  const labelRoughness = bagMaterial === 'foil' ? 0.26 : bagMaterial === 'kraft' ? 0.78 : 0.45;
  const labelMetalness = bagMaterial === 'foil' ? 0.75 : 0;

  const frontMat = useDisposable(
    () =>
      slotSurfaceMaterial({
        texture: frontSlot.texture,
        roughness: frontSlot.texture ? frontSlot.roughness : labelRoughness,
        metalness: labelMetalness,
        emissive: frontSlot.emissive,
        opacity: frontSlot.opacity,
        fallbackColor: mixHex(bagColor, '#ffffff', 0.08),
        fallbackRoughness: labelRoughness,
      }),
    [frontSlot.texture, frontSlot.roughness, frontSlot.emissive, frontSlot.opacity, bagColor, labelRoughness, labelMetalness],
  );

  const backMat = useDisposable(
    () =>
      slotSurfaceMaterial({
        texture: backSlot.texture,
        roughness: backSlot.texture ? backSlot.roughness : labelRoughness,
        metalness: labelMetalness,
        emissive: backSlot.emissive,
        opacity: backSlot.opacity,
        fallbackColor: mixHex(bagColor, '#ffffff', 0.08),
        fallbackRoughness: labelRoughness,
      }),
    [backSlot.texture, backSlot.roughness, backSlot.emissive, backSlot.opacity, bagColor, labelRoughness, labelMetalness],
  );

  return (
    <group>
      {/* 袋身（含侧面风琴褶、顶部热封边、易撕口） */}
      <mesh geometry={bodyGeo} material={bagMat} castShadow receiveShadow />
      {/* 底部封口 */}
      <mesh geometry={bottomGeo} material={bagMat} receiveShadow />

      {/* 正背面贴合印刷区 */}
      <mesh geometry={frontGeo} material={frontMat} receiveShadow />
      <mesh geometry={backGeo} material={backMat} receiveShadow />

      {/* 顶部自封骨条（前后双道凹凸骨） */}
      <mesh
        geometry={zipGeo}
        material={zipMat}
        position={[0, ZIP_Y1, zipDepth + 0.05]}
        rotation={[0, 0, Math.PI / 2]}
        scale={[1, 1, 0.65]}
      />
      <mesh
        geometry={zipGeo}
        material={zipMat}
        position={[0, ZIP_Y2, zipDepth + 0.04]}
        rotation={[0, 0, Math.PI / 2]}
        scale={[1, 1, 0.55]}
      />
      <mesh
        geometry={zipGeo}
        material={zipMat}
        position={[0, ZIP_Y1, -(zipDepth + 0.05)]}
        rotation={[0, 0, Math.PI / 2]}
        scale={[1, 1, 0.65]}
      />
      <mesh
        geometry={zipGeo}
        material={zipMat}
        position={[0, ZIP_Y2, -(zipDepth + 0.04)]}
        rotation={[0, 0, Math.PI / 2]}
        scale={[1, 1, 0.55]}
      />

      {/* 背部单向排气阀 */}
      {withValve && (
        <mesh
          geometry={valveGeo}
          material={valveMat}
          position={[0, 15.4, -(valveDepth + 0.02)]}
          rotation={[-Math.PI / 2, 0, 0]}
          castShadow
        />
      )}
    </group>
  );
}

export const pouchBagModel: ModelDefinition = {
  id: 'pack-pouch-bag',
  name: 'Stand-up Coffee Pouch',
  nameZh: '自立咖啡豆袋',
  category: 'packaging',
  tags: ['自立袋', '咖啡袋', '铝箔袋', '牛皮纸袋', '食品包装', '排气阀'],
  blurb: '风琴褶撑开一袋新烘的咖啡豆，排气阀正悄悄吐出烘焙香。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 52,
  slots: [
    { id: 'front', label: '袋身正面', accept: 'image', aspect: 0.7, roughness: 0.5 },
    { id: 'back', label: '袋身背面', accept: 'image', aspect: 0.7, roughness: 0.5 },
  ],
  params: [
    {
      key: 'bagMaterial',
      label: '袋身材质',
      type: 'select',
      default: 'kraft',
      group: '材质',
      options: [
        { value: 'kraft', label: '牛皮纸' },
        { value: 'matte', label: '哑光膜' },
        { value: 'foil', label: '铝箔' },
        { value: 'clear', label: '透明' },
      ],
    },
    { key: 'bagColor', label: '袋身颜色', type: 'color', default: '#c69c6d', group: '材质' },
    {
      key: 'fullness',
      label: '填充饱满度',
      type: 'slider',
      default: 0.7,
      min: 0,
      max: 1,
      step: 0.05,
      group: '造型',
    },
    { key: 'withValve', label: '单向排气阀', type: 'toggle', default: true, group: '造型' },
  ],
  Component: PouchBag,
};
