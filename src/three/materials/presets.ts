/**
 * Vitrine · 范样橱窗 PBR 材质预设库（three@0.187 MeshPhysicalMaterial）
 *
 * 覆盖全部契约预设：金属各向异性、透射/磨砂玻璃、素烧陶土与哑光白瓷、
 * 艺术纸与牛皮卡纸、重磅棉麻与丹宁、皮革、清水混凝土、洞石、黑胶唱片与塑料。
 * 所有表面微结构均来自本地 Canvas2D 程序化贴图，零外部资源依赖。
 */

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mixHex, shiftLightness } from './colorUtils';
import { normalFromHeight } from './normalFromHeight';
import {
  cloneTextureWithRepeat,
  getProceduralTexture,
  getVinylGrooveTexture,
} from './procedural';
import { bindTextileMaterialMaps } from './textiles';

export type MaterialPresetId =
  | 'aluminum'
  | 'titanium'
  | 'matte-plastic'
  | 'gloss-plastic'
  | 'glass'
  | 'frosted-glass'
  | 'ceramic'
  | 'clay'
  | 'paper'
  | 'kraft'
  | 'fabric'
  | 'denim'
  | 'leather'
  | 'brushed-metal'
  | 'gold'
  | 'concrete'
  | 'stone'
  | 'vinyl';

export interface MaterialOptions {
  color?: string;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  transmission?: number;
  ior?: number;
  thickness?: number;
  clearcoat?: number;
  sheen?: number;
  sheenColor?: string;
  sheenRoughness?: number;
  normalScale?: number;
  normalRepeat?: readonly [number, number];
  aoMapIntensity?: number;
  diffuseRoughness?: number;
  specularIntensity?: number;
  /** 带印花 map 时默认弱化绒毛 sheen/AO 并柔化织纹法线以保护印花清晰，设 false 可关闭 */
  preservePrint?: boolean;
  map?: THREE.Texture | null;
  emissiveMap?: THREE.Texture | null;
  emissiveIntensity?: number;
}

export interface MaterialPresetMeta {
  id: MaterialPresetId;
  label: string;
}

/** 全部材质预设清单（中文名称供 UI 材质选择器直接渲染） */
export const MATERIAL_PRESETS: MaterialPresetMeta[] = [
  { id: 'aluminum', label: '阳极氧化铝' },
  { id: 'titanium', label: '原色钛金属' },
  { id: 'brushed-metal', label: '拉丝不锈钢' },
  { id: 'gold', label: '缎面香槟金' },
  { id: 'glass', label: '清透光学玻璃' },
  { id: 'frosted-glass', label: '磨砂玻璃' },
  { id: 'ceramic', label: '哑光白瓷' },
  { id: 'clay', label: '素烧陶土' },
  { id: 'paper', label: '棉质艺术纸' },
  { id: 'kraft', label: '牛皮卡纸' },
  { id: 'fabric', label: '重磅棉麻' },
  { id: 'denim', label: '原色丹宁' },
  { id: 'leather', label: '细纹植鞣革' },
  { id: 'concrete', label: '清水混凝土' },
  { id: 'stone', label: '天然洞石' },
  { id: 'vinyl', label: '黑胶唱片' },
  { id: 'matte-plastic', label: '亲肤哑光塑料' },
  { id: 'gloss-plastic', label: '高光烤漆塑料' },
];

/**
 * 为单个材质登记专属克隆纹理：当材质触发 `dispose` 时同步释放克隆纹理句柄，
 * 既不泄漏 GPU 资源，也不会误销毁全局缓存纹理或外部传入的媒体贴图。
 */
function trackOwnedTextures(material: THREE.Material, textures: THREE.Texture[]): void {
  if (textures.length === 0) return;
  material.addEventListener('dispose', () => {
    for (const tex of textures) {
      tex.dispose();
    }
  });
}

function repeatedClone<T extends THREE.Texture>(
  source: T,
  repeat: number,
  owned: THREE.Texture[],
  repeatY = repeat,
): T {
  const tex = cloneTextureWithRepeat(source, repeat, repeatY);
  owned.push(tex);
  return tex;
}

interface PresetRecipe {
  material: THREE.MeshPhysicalMaterial;
  /** 基色变化时是否联动调整 sheenColor（织物/陶土/纸张等） */
  sheenTintMix?: number;
  /** 基色变化时是否联动调整玻璃吸收色 */
  attenuationTintMix?: number;
}

function buildBaseRecipe(id: MaterialPresetId): PresetRecipe {
  const owned: THREE.Texture[] = [];

  switch (id) {
    case 'aluminum': {
      const bump = repeatedClone(getProceduralTexture('noise', 512), 6, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#d8dade',
        metalness: 0.96,
        roughness: 0.32,
        anisotropy: 0.45,
        anisotropyRotation: 0,
        bumpMap: bump,
        bumpScale: 0.012,
        envMapIntensity: 1.15,
      });
      trackOwnedTextures(material, owned);
      return { material };
    }

    case 'titanium': {
      const bump = repeatedClone(getProceduralTexture('brushed', 512), 4, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#a39f99',
        metalness: 0.94,
        roughness: 0.38,
        anisotropy: 0.35,
        anisotropyRotation: 0,
        bumpMap: bump,
        bumpScale: 0.016,
        envMapIntensity: 1.1,
      });
      trackOwnedTextures(material, owned);
      return { material };
    }

    case 'brushed-metal': {
      const bump = repeatedClone(getProceduralTexture('brushed', 512), 3, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#c6c9cd',
        metalness: 0.98,
        roughness: 0.28,
        anisotropy: 0.85,
        anisotropyRotation: 0,
        bumpMap: bump,
        bumpScale: 0.032,
        envMapIntensity: 1.2,
      });
      trackOwnedTextures(material, owned);
      return { material };
    }

    case 'gold': {
      const bump = repeatedClone(getProceduralTexture('brushed', 512), 5, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#e6c278',
        metalness: 1.0,
        roughness: 0.22,
        anisotropy: 0.3,
        anisotropyRotation: 0,
        clearcoat: 0.15,
        clearcoatRoughness: 0.2,
        bumpMap: bump,
        bumpScale: 0.008,
        envMapIntensity: 1.25,
      });
      trackOwnedTextures(material, owned);
      return { material };
    }

    case 'glass': {
      const material = new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        metalness: 0.0,
        roughness: 0.04,
        transmission: 0.96,
        ior: 1.52,
        thickness: 0.6,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        specularIntensity: 1.0,
        attenuationColor: new THREE.Color('#eef6f3'),
        attenuationDistance: 12,
        envMapIntensity: 1.2,
      });
      return { material, attenuationTintMix: 0.9 };
    }

    case 'frosted-glass': {
      const bump = repeatedClone(getProceduralTexture('noise', 512), 10, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#f5f6f8',
        metalness: 0.0,
        roughness: 0.48,
        transmission: 0.88,
        ior: 1.52,
        thickness: 0.85,
        clearcoat: 0.25,
        clearcoatRoughness: 0.45,
        specularIntensity: 0.9,
        attenuationColor: new THREE.Color('#e3e7ed'),
        attenuationDistance: 4.5,
        bumpMap: bump,
        bumpScale: 0.008,
        envMapIntensity: 1.05,
      });
      trackOwnedTextures(material, owned);
      return { material, attenuationTintMix: 0.82 };
    }

    case 'ceramic': {
      const bump = repeatedClone(getProceduralTexture('noise', 512), 6, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#f4f1ea',
        metalness: 0.0,
        roughness: 0.42,
        ior: 1.5,
        clearcoat: 0.35,
        clearcoatRoughness: 0.32,
        sheen: 0.12,
        sheenColor: new THREE.Color('#ffffff'),
        sheenRoughness: 0.6,
        bumpMap: bump,
        bumpScale: 0.01,
        envMapIntensity: 1.0,
      });
      trackOwnedTextures(material, owned);
      return { material, sheenTintMix: 0.75 };
    }

    case 'clay': {
      const material = new THREE.MeshPhysicalMaterial({
        color: '#efeae1',
        metalness: 0.0,
        roughness: 0.96,
        diffuseRoughness: 0.78,
        sheen: 0.16,
        sheenColor: new THREE.Color('#f7f2e8'),
        sheenRoughness: 0.92,
        specularIntensity: 0.28,
        ior: 1.5,
        envMapIntensity: 0.9,
      });
      bindTextileMaterialMaps(material, 'clay-pores', {
        repeat: [2.5, 2.5],
        normalScale: 0.42,
        aoMapIntensity: 0.3,
      });
      return { material, sheenTintMix: 0.55 };
    }

    case 'paper': {
      const material = new THREE.MeshPhysicalMaterial({
        color: '#f6f3ec',
        metalness: 0.0,
        roughness: 0.92,
        diffuseRoughness: 0.5,
        sheen: 0.14,
        sheenColor: new THREE.Color('#ffffff'),
        sheenRoughness: 0.9,
        specularIntensity: 0.28,
        envMapIntensity: 0.92,
      });
      bindTextileMaterialMaps(material, 'cotton-paper', {
        repeat: [3.5, 3.5],
        normalScale: 0.36,
        aoMapIntensity: 0.2,
      });
      return { material, sheenTintMix: 0.65 };
    }

    case 'kraft': {
      const material = new THREE.MeshPhysicalMaterial({
        color: '#c9a882',
        metalness: 0.0,
        roughness: 0.95,
        diffuseRoughness: 0.58,
        sheen: 0.12,
        sheenColor: new THREE.Color('#dfc5a4'),
        sheenRoughness: 0.94,
        specularIntensity: 0.24,
        envMapIntensity: 0.9,
      });
      bindTextileMaterialMaps(material, 'cotton-paper', {
        repeat: [3, 3],
        normalScale: 0.48,
        aoMapIntensity: 0.24,
      });
      return { material, sheenTintMix: 0.45 };
    }

    case 'fabric': {
      const material = new THREE.MeshPhysicalMaterial({
        color: '#ece7dc',
        metalness: 0.0,
        roughness: 0.92,
        diffuseRoughness: 0.55,
        sheen: 0.55,
        sheenColor: new THREE.Color('#faf6ee'),
        sheenRoughness: 0.8,
        specularIntensity: 0.3,
        envMapIntensity: 0.95,
      });
      // 粗支帆布经纬交织（粗纱冠、捻纹与竹节，明显 over/under 起伏）
      bindTextileMaterialMaps(material, 'canvas', {
        repeat: [3, 3],
        normalScale: 0.85,
        aoMapIntensity: 0.45,
      });
      return { material, sheenTintMix: 0.55 };
    }

    case 'denim': {
      const material = new THREE.MeshPhysicalMaterial({
        color: '#2f4260',
        metalness: 0.0,
        roughness: 0.88,
        diffuseRoughness: 0.5,
        sheen: 0.6,
        sheenColor: new THREE.Color('#8ea4c8'),
        sheenRoughness: 0.8,
        specularIntensity: 0.28,
        envMapIntensity: 0.95,
      });
      // 丹宁本为 3/1 斜纹，斜向纹路比平纹更贴近真实牛仔布
      bindTextileMaterialMaps(material, 'twill', {
        repeat: [6, 6],
        normalScale: 0.7,
        aoMapIntensity: 0.4,
      });
      return { material, sheenTintMix: 0.5 };
    }

    case 'leather': {
      const heightTex = getProceduralTexture('noise', 512);
      const normal = repeatedClone(normalFromHeight(heightTex, 2.6), 12, owned);
      const bump = repeatedClone(getProceduralTexture('paper', 512), 8, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#4a3428',
        metalness: 0.0,
        roughness: 0.58,
        clearcoat: 0.18,
        clearcoatRoughness: 0.48,
        sheen: 0.22,
        sheenColor: new THREE.Color('#7a5c48'),
        sheenRoughness: 0.7,
        normalMap: normal,
        normalScale: new THREE.Vector2(0.48, 0.48),
        bumpMap: bump,
        bumpScale: 0.02,
        envMapIntensity: 1.0,
      });
      trackOwnedTextures(material, owned);
      return { material, sheenTintMix: 0.35 };
    }

    case 'concrete': {
      const heightTex = getProceduralTexture('concrete', 512);
      const normal = repeatedClone(normalFromHeight(heightTex, 2.4), 2, owned);
      const bump = repeatedClone(heightTex, 2, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#b4b0a8',
        metalness: 0.0,
        roughness: 0.92,
        diffuseRoughness: 0.55,
        specularIntensity: 0.28,
        normalMap: normal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        bumpMap: bump,
        bumpScale: 0.045,
        envMapIntensity: 0.9,
      });
      trackOwnedTextures(material, owned);
      return { material };
    }

    case 'stone': {
      const heightTex = getProceduralTexture('concrete', 512);
      const normal = repeatedClone(normalFromHeight(heightTex, 1.75), 1.5, owned);
      const bump = repeatedClone(getProceduralTexture('noise', 512), 2.5, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#d6cec1',
        metalness: 0.0,
        roughness: 0.78,
        diffuseRoughness: 0.45,
        sheen: 0.12,
        sheenColor: new THREE.Color('#ebe4d8'),
        sheenRoughness: 0.85,
        specularIntensity: 0.38,
        normalMap: normal,
        normalScale: new THREE.Vector2(0.5, 0.5),
        bumpMap: bump,
        bumpScale: 0.028,
        envMapIntensity: 0.95,
      });
      trackOwnedTextures(material, owned);
      return { material, sheenTintMix: 0.5 };
    }

    case 'vinyl': {
      const grooveTex = getVinylGrooveTexture(512);
      const normal = repeatedClone(normalFromHeight(grooveTex, 1.9), 1, owned);
      const bump = repeatedClone(grooveTex, 1, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#0b0b0d',
        metalness: 0.15,
        roughness: 0.24,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
        anisotropy: 0.75,
        anisotropyRotation: 0,
        normalMap: normal,
        normalScale: new THREE.Vector2(0.42, 0.42),
        bumpMap: bump,
        bumpScale: 0.028,
        envMapIntensity: 1.2,
      });
      trackOwnedTextures(material, owned);
      return { material };
    }

    case 'matte-plastic': {
      const bump = repeatedClone(getProceduralTexture('noise', 512), 8, owned);
      const material = new THREE.MeshPhysicalMaterial({
        color: '#eae7e1',
        metalness: 0.0,
        roughness: 0.68,
        ior: 1.46,
        sheen: 0.12,
        sheenColor: new THREE.Color('#ffffff'),
        sheenRoughness: 0.75,
        specularIntensity: 0.45,
        bumpMap: bump,
        bumpScale: 0.012,
        envMapIntensity: 1.0,
      });
      trackOwnedTextures(material, owned);
      return { material, sheenTintMix: 0.7 };
    }

    case 'gloss-plastic': {
      const material = new THREE.MeshPhysicalMaterial({
        color: '#f2f0ec',
        metalness: 0.0,
        roughness: 0.14,
        ior: 1.49,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        specularIntensity: 1.0,
        envMapIntensity: 1.15,
      });
      return { material };
    }

    default: {
      const exhaustive: never = id;
      throw new Error(`[materials] 未支持的材质预设: ${String(exhaustive)}`);
    }
  }
}

function applyMaterialOptions(
  recipe: PresetRecipe,
  opts?: MaterialOptions,
  id?: MaterialPresetId,
): THREE.MeshPhysicalMaterial {
  const mat = recipe.material;
  if (!opts) return mat;

  if (opts.color !== undefined) {
    mat.color.set(opts.color);
    if (recipe.sheenTintMix !== undefined && mat.sheen > 0) {
      mat.sheenColor.set(mixHex(opts.color, '#ffffff', recipe.sheenTintMix));
    }
    if (recipe.attenuationTintMix !== undefined) {
      mat.attenuationColor.set(mixHex(opts.color, '#ffffff', recipe.attenuationTintMix));
    }
  }

  if (opts.roughness !== undefined) mat.roughness = opts.roughness;
  if (opts.metalness !== undefined) mat.metalness = opts.metalness;
  if (opts.transmission !== undefined) mat.transmission = opts.transmission;
  if (opts.ior !== undefined) mat.ior = opts.ior;
  if (opts.thickness !== undefined) mat.thickness = opts.thickness;
  if (opts.clearcoat !== undefined) mat.clearcoat = opts.clearcoat;
  if (opts.sheen !== undefined) {
    mat.sheen = opts.sheen;
    if (opts.sheen > 0 && mat.sheenColor.getHex() === 0x000000) {
      mat.sheenColor.set(shiftLightness(`#${mat.color.getHexString()}`, 0.5));
    }
  }

  if (opts.opacity !== undefined) {
    mat.opacity = opts.opacity;
    if (opts.opacity < 1) {
      mat.transparent = true;
      mat.depthWrite = opts.opacity > 0.85;
    }
  }

  if (opts.map !== undefined) {
    mat.map = opts.map;
  }

  if (opts.emissiveMap !== undefined) {
    mat.emissiveMap = opts.emissiveMap;
    if (opts.emissiveMap !== null && mat.emissive.getHex() === 0x000000) {
      mat.emissive.set(0xffffff);
    }
  }

  if (opts.emissiveIntensity !== undefined) {
    mat.emissiveIntensity = opts.emissiveIntensity;
  }

  if (opts.sheenRoughness !== undefined) mat.sheenRoughness = opts.sheenRoughness;
  if (opts.aoMapIntensity !== undefined) mat.aoMapIntensity = opts.aoMapIntensity;
  if (opts.diffuseRoughness !== undefined) mat.diffuseRoughness = opts.diffuseRoughness;
  if (opts.specularIntensity !== undefined) mat.specularIntensity = opts.specularIntensity;

  // 印花保护：当织物/纸张表面承载外部印花贴图时，油墨填充纱沟使微起伏变柔，
  // 同时降低绒毛边缘光与纱沟 AO 对印花的覆盖，保证图案清晰且仍随织物起伏。
  const isFabricPreset = id === 'fabric' || id === 'denim';
  const isPaperPreset = id === 'paper' || id === 'kraft';
  if (opts.preservePrint !== false && opts.map != null && (isFabricPreset || isPaperPreset)) {
    if (isFabricPreset) {
      mat.normalScale.multiplyScalar(0.52);
      mat.sheen *= 0.4;
      mat.sheenRoughness = Math.max(mat.sheenRoughness, 0.82);
      mat.aoMapIntensity *= 0.28;
    } else {
      mat.normalScale.multiplyScalar(0.72);
      mat.sheen *= 0.55;
      mat.aoMapIntensity *= 0.4;
    }

    // 帆布手提袋印花补丁 UV 覆盖袋身 UV 子区间 u∈[0.16,0.84]、v∈[0.08,0.86]：
    // 将贴花织纹 UV 映射回同一子区间，使印花处织纹与袋身同相位连续。
    if (id === 'fabric' && mat.normalMap) {
      const baseRx = mat.normalMap.repeat.x;
      const baseRy = mat.normalMap.repeat.y;
      const maps = new Set<THREE.Texture>();
      for (const tex of [mat.normalMap, mat.roughnessMap, mat.aoMap]) {
        if (tex) maps.add(tex);
      }
      for (const tex of maps) {
        tex.repeat.set(baseRx * 0.68, baseRy * 0.78);
        tex.offset.set(0.16 * baseRx, 0.08 * baseRy);
      }
    }
  }

  if (opts.sheenColor !== undefined) mat.sheenColor.set(opts.sheenColor);
  if (opts.normalScale !== undefined) mat.normalScale.set(opts.normalScale, opts.normalScale);
  if (opts.normalRepeat !== undefined) {
    const maps = new Set<THREE.Texture>();
    for (const tex of [mat.normalMap, mat.roughnessMap, mat.aoMap]) {
      if (tex) maps.add(tex);
    }
    for (const tex of maps) tex.repeat.set(opts.normalRepeat[0], opts.normalRepeat[1]);
  }

  mat.needsUpdate = true;
  return mat;
}

/**
 * 按预设创建 PBR 材质（调用方负责 `dispose`，或使用 `usePresetMaterial` 自动管理）。
 * 当材质被 `dispose` 时，内部克隆的程序化纹理也会一并释放。
 */
export function createPresetMaterial(
  id: MaterialPresetId,
  opts?: MaterialOptions,
): THREE.Material {
  const recipe = buildBaseRecipe(id);
  const material = applyMaterialOptions(recipe, opts, id);
  material.name = `vitrine:preset:${id}`;
  return material;
}

/**
 * React Hook 版本：按预设 ID 与参数记忆化创建材质，并在参数变更或组件卸载时自动 `dispose`。
 */
export function usePresetMaterial(
  id: MaterialPresetId,
  opts?: MaterialOptions,
): THREE.Material {
  const color = opts?.color;
  const roughness = opts?.roughness;
  const metalness = opts?.metalness;
  const opacity = opts?.opacity;
  const transmission = opts?.transmission;
  const ior = opts?.ior;
  const thickness = opts?.thickness;
  const clearcoat = opts?.clearcoat;
  const sheen = opts?.sheen;
  const sheenColor = opts?.sheenColor;
  const sheenRoughness = opts?.sheenRoughness;
  const normalScale = opts?.normalScale;
  const normalRepeatX = opts?.normalRepeat?.[0];
  const normalRepeatY = opts?.normalRepeat?.[1];
  const aoMapIntensity = opts?.aoMapIntensity;
  const diffuseRoughness = opts?.diffuseRoughness;
  const specularIntensity = opts?.specularIntensity;
  const preservePrint = opts?.preservePrint;
  const map = opts?.map;
  const emissiveMap = opts?.emissiveMap;
  const emissiveIntensity = opts?.emissiveIntensity;

  const material = useMemo(
    () =>
      createPresetMaterial(id, {
        color,
        roughness,
        metalness,
        opacity,
        transmission,
        ior,
        thickness,
        clearcoat,
        sheen,
        sheenColor,
        sheenRoughness,
        normalScale,
        normalRepeat: normalRepeatX !== undefined && normalRepeatY !== undefined ? [normalRepeatX, normalRepeatY] : undefined,
        aoMapIntensity,
        diffuseRoughness,
        specularIntensity,
        preservePrint,
        map,
        emissiveMap,
        emissiveIntensity,
      }),
    [
      id,
      color,
      roughness,
      metalness,
      opacity,
      transmission,
      ior,
      thickness,
      clearcoat,
      sheen,
      sheenColor,
      sheenRoughness,
      normalScale,
      normalRepeatX,
      normalRepeatY,
      aoMapIntensity,
      diffuseRoughness,
      specularIntensity,
      preservePrint,
      map,
      emissiveMap,
      emissiveIntensity,
    ],
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return material;
}
