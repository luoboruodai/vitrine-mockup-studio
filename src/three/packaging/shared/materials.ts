/**
 * 包装样机共享：物理材质工厂
 *
 * 说明：CONTRACTS §3.1 的 MaterialOptions 未暴露 attenuationColor /
 * attenuationDistance / dispersion / sheenColor 等玻璃与纸张关键参数，
 * 因此包装席位在本地直接构造 MeshPhysicalMaterial，保证厚壁玻璃吸收色、
 * 液体折射与特种纸质感达到杂志级表现。
 */

import * as THREE from 'three';
import {
  getFiberPaperTexture,
  getPaperGrainTexture,
  getPaperRoughnessTexture,
  getWoodNormalTexture,
  getSpeckleTexture,
  getWoodTexture,
} from './textures';

/** 颜色线性插值（返回 hex 字符串），用于由主色推导高光色/暗部色 */
export function mixHex(a: string, b: string, t: number): string {
  const c = new THREE.Color(a).lerp(new THREE.Color(b), Math.min(1, Math.max(0, t)));
  return `#${c.getHexString()}`;
}

export interface GlassOptions {
  /** 表面微色调（建议接近白色，主要颜色交给 attenuationColor） */
  color?: string;
  /** Natural 吸收色：光穿过厚壁玻璃时按 Beer-Lambert 定律着色 */
  attenuationColor?: string;
  attenuationDistance?: number;
  roughness?: number;
  transmission?: number;
  ior?: number;
  thickness?: number;
  frosted?: boolean;
  dispersion?: number;
}

export function glassMaterial(opts: GlassOptions = {}): THREE.MeshPhysicalMaterial {
  const frosted = opts.frosted === true;
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(opts.color ?? '#ffffff'),
    metalness: 0,
    roughness: opts.roughness ?? (frosted ? 0.34 : 0.045),
    transmission: opts.transmission ?? (frosted ? 0.9 : 0.98),
    ior: opts.ior ?? 1.5,
    thickness: opts.thickness ?? 0.9,
    attenuationColor: new THREE.Color(opts.attenuationColor ?? '#ffffff'),
    attenuationDistance: opts.attenuationDistance ?? 6,
    clearcoat: frosted ? 0.18 : 0.55,
    clearcoatRoughness: frosted ? 0.42 : 0.04,
    specularIntensity: 1,
    envMapIntensity: 1.35,
    side: THREE.FrontSide,
  });
  if (!frosted && (opts.dispersion ?? 0) > 0) mat.dispersion = opts.dispersion ?? 0;
  return mat;
}

export interface LiquidOptions {
  color: string;
  attenuationDistance?: number;
  opacity?: number;
}

/** 瓶内液体：独立半透明旋转体，折射率接近水/精油 */
export function liquidMaterial(opts: LiquidOptions): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(opts.color),
    metalness: 0,
    roughness: 0.05,
    transmission: 0.86,
    ior: 1.36,
    thickness: 2.4,
    attenuationColor: new THREE.Color(opts.color),
    attenuationDistance: opts.attenuationDistance ?? 2.2,
    clearcoat: 0.4,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.1,
  });
}

export interface MetalOptions {
  color: string;
  roughness?: number;
  metalness?: number;
  anisotropy?: number;
  clearcoat?: number;
}

export function metalMaterial(opts: MetalOptions): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(opts.color),
    metalness: opts.metalness ?? 1,
    roughness: opts.roughness ?? 0.22,
    clearcoat: opts.clearcoat ?? 0.2,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.45,
  });
  if (opts.anisotropy) mat.anisotropy = opts.anisotropy;
  return mat;
}

export interface PlasticOptions {
  color: string;
  roughness?: number;
  clearcoat?: number;
  sheen?: number;
  pearl?: boolean;
  transmission?: number;
  thickness?: number;
  opacity?: number;
}

export function plasticMaterial(opts: PlasticOptions): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(opts.color),
    metalness: 0,
    roughness: opts.roughness ?? 0.45,
    clearcoat: opts.clearcoat ?? 0.1,
    clearcoatRoughness: 0.25,
    envMapIntensity: 1.05,
  });
  if (opts.sheen) {
    mat.sheen = opts.sheen;
    mat.sheenRoughness = 0.5;
    mat.sheenColor = new THREE.Color(opts.color).lerp(new THREE.Color('#ffffff'), 0.5);
  }
  if (opts.pearl) {
    mat.iridescence = 0.62;
    mat.iridescenceIOR = 1.32;
    mat.iridescenceThicknessMinimum = 180;
    mat.iridescenceThicknessMaximum = 460;
    mat.clearcoat = 0.65;
    mat.clearcoatRoughness = 0.14;
    mat.roughness = 0.28;
  }
  if (opts.transmission && opts.transmission > 0) {
    mat.transmission = opts.transmission;
    mat.thickness = opts.thickness ?? 0.2;
    mat.ior = 1.48;
  }
  if (typeof opts.opacity === 'number' && opts.opacity < 1) {
    mat.transparent = true;
    mat.opacity = opts.opacity;
  }
  return mat;
}

export interface CeramicOptions {
  color: string;
  roughness?: number;
  speckle?: boolean;
  glaze?: number;
  /** 素烧陶土：无釉、高漫反射粗糙度与更明显的手作颗粒感 */
  clay?: boolean;
}

export function ceramicMaterial(opts: CeramicOptions): THREE.MeshPhysicalMaterial {
  const isClay = opts.clay === true;
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(opts.speckle ? '#ffffff' : opts.color),
    metalness: 0,
    roughness: opts.roughness ?? (isClay ? 0.82 : 0.58),
    clearcoat: isClay ? (opts.glaze ?? 0.04) : (opts.glaze ?? 0.22),
    clearcoatRoughness: isClay ? 0.7 : 0.35,
    envMapIntensity: isClay ? 0.8 : 0.95,
  });
  if (isClay) {
    // r187 物理材质支持 Oren-Nayar 漫反射粗糙度，素陶的干涩粉感正来自这里
    mat.diffuseRoughness = 0.85;
    mat.sheen = 0.16;
    mat.sheenRoughness = 0.9;
    mat.sheenColor = new THREE.Color(mixHex(opts.color, '#ffffff', 0.3));
  }
  if (opts.speckle) {
    mat.map = getSpeckleTexture(opts.color);
    mat.bumpMap = getPaperGrainTexture(256);
    mat.bumpScale = isClay ? 0.024 : 0.012;
  }
  return mat;
}

export interface PaperOptions {
  color: string;
  roughness?: number;
  bumpScale?: number;
  fiberHex?: string;
  grain?: boolean;
}

export function paperMaterial(opts: PaperOptions): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    roughnessMap: getPaperRoughnessTexture(256),
    color: new THREE.Color(opts.fiberHex ? '#ffffff' : opts.color),
    metalness: 0,
    roughness: Math.min(1, (opts.roughness ?? 0.86) / (240 / 255)),
    envMapIntensity: 0.7,
    sheen: 0.12,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color('#ffffff'),
  });
  if (opts.fiberHex) {
    mat.map = getFiberPaperTexture(opts.color, opts.fiberHex);
  }
  if (opts.grain !== false) {
    mat.bumpMap = getPaperGrainTexture(512);
    mat.bumpScale = opts.bumpScale ?? 0.015;
  }
  return mat;
}

export function woodMaterial(baseHex: string, grainHex: string, roughness = 0.48): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    map: getWoodTexture(baseHex, grainHex),
    metalness: 0,
    roughness,
    normalMap: getWoodNormalTexture(baseHex + grainHex),
    normalScale: new THREE.Vector2(0.22, 0.22),
    clearcoat: 0.2,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.9,
  });
}

export interface SlotSurfaceOptions {
  texture: THREE.Texture | null;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  emissive?: boolean;
  opacity?: number;
  alphaMap?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  normalScale?: number;
  roughnessMap?: THREE.Texture | null;
  /** 未放置素材时的底纸/底膜颜色 */
  fallbackColor?: string;
  fallbackRoughness?: number;
  side?: THREE.Side;
  polygonOffset?: boolean;
}

/** 媒体槽位表面材质：有贴图时显示画面，无贴图时呈现真实的空白标签/印刷底材 */
export function slotSurfaceMaterial(opts: SlotSurfaceOptions): THREE.MeshPhysicalMaterial {
  const opacity = opts.opacity ?? 1;
  const transparent = opacity < 0.999 || Boolean(opts.alphaMap);
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(opts.texture ? '#ffffff' : (opts.fallbackColor ?? '#f4f1ea')),
    map: opts.texture,
    metalness: opts.metalness ?? 0,
    roughness: opts.texture ? (opts.roughness ?? 0.42) : (opts.fallbackRoughness ?? 0.62),
    clearcoat: opts.clearcoat ?? 0.08,
    clearcoatRoughness: 0.28,
    envMapIntensity: 1.0,
    transparent,
    opacity,
    alphaMap: opts.alphaMap ?? null,
    side: opts.side ?? THREE.FrontSide,
  });
  if (!opts.texture) {
    mat.bumpMap = getPaperGrainTexture(256);
    mat.bumpScale = 0.008;
  }
  if (opts.emissive && opts.texture) {
    mat.emissive = new THREE.Color('#ffffff');
    mat.emissiveMap = opts.texture;
    mat.emissiveIntensity = 0.35;
  }
  if (opts.normalMap) {
    mat.normalMap = opts.normalMap;
    const s = opts.normalScale ?? 1;
    mat.normalScale = new THREE.Vector2(s, s);
  }
  if (opts.roughnessMap) mat.roughnessMap = opts.roughnessMap;
  if (opts.polygonOffset !== false) {
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
    mat.polygonOffsetUnits = -2;
  }
  if (transparent && opts.alphaMap) mat.depthWrite = false;
  return mat;
}
