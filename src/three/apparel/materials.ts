/**
 * S06 / 第 3 席 服饰与场景装置 — OC/Arnold 质感 PBR 材质工厂
 *
 * 所有织物、棉纸、陶土微表面均由 @/three/materials 的纯程序化 DataTexture
 * 生成法线贴图 + 粗糙度/AO 贴图，并在 MeshPhysicalMaterial 上配置
 * sheen / sheenColor / sheenRoughness / diffuseRoughness / normalScale。
 *
 * 显存释放：所有绑定到材质的克隆纹理与专属压凹贴图均通过 trackMaterialTextures
 * 登记，随 material.dispose() 自动释放；外部媒体槽位贴图（map / alphaMap）绝不 dispose。
 */

import * as THREE from 'three';
import {
  bindTextileMaterialMaps,
  createDebossedPaperMaps,
  createPresetMaterial,
  trackMaterialTextures,
  type DebossedPaperSpec,
  type MaterialOptions,
  type MaterialPresetId,
  type TextileKind,
  type TextileMaps,
} from '@/three/materials';

/** 各衣身织纹贴图的标准平铺次数（供印花补丁用 subRectUV 精确对齐织纹相位） */
export const HOODIE_TERRY_REPEAT: readonly [number, number] = [16, 6];
export const HOODIE_RIB_REPEAT: readonly [number, number] = [8.25, 2.5];
export const TEE_JERSEY_REPEAT: readonly [number, number] = [4, 5];
export const CAP_TWILL_REPEAT: readonly [number, number] = [9, 2];

function mixColorHex(a: string, b: string, t: number): THREE.Color {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

/**
 * 染色棉纤维绒光色：绒丝本身带染料色，不能给深色面料固定掺入高比例白绒。
 * 白绒掺比随底色线性亮度缩放（墨黑极低、骨白温和），避免柔雾 sheen 在亮柔光箱下把墨黑 torso 浮成灰布。
 */
function dyeSheenColor(color: string, minTint: number, maxTint: number): THREE.Color {
  const c = new THREE.Color(color);
  const lum = Math.min(1, Math.max(0, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b));
  return mixColorHex(color, '#fff6ea', minTint + (maxTint - minTint) * lum);
}

/** 取 S02 预设材质并窄化为 Physical（createPresetMaterial 恒返回 MeshPhysicalMaterial） */
export function presetMaterial(id: MaterialPresetId, opts?: MaterialOptions): THREE.MeshPhysicalMaterial {
  return createPresetMaterial(id, opts) as THREE.MeshPhysicalMaterial;
}

/**
 * 实时调节织物法线强度与绒感 sheen（仅改 uniform，不重建贴图、不触发着色器重编译）。
 * weight 用于保持罗纹/印花等子材质相对主面料的比例。
 */
export function tuneFabric(
  mat: THREE.MeshPhysicalMaterial,
  normalScale: number,
  sheen?: number,
  weight = 1,
): void {
  const ns = Math.max(0, normalScale * weight);
  mat.normalScale.set(ns, ns);
  if (sheen !== undefined) {
    mat.sheen = sheen;
  }
}

/** 卫衣毛圈布（French Terry）：粗针毛圈底 + 染色纤维柔雾绒感 sheen（棉感哑光，深墨黑不浮灰） */
export function fleeceMaterial(
  color: string,
  washMap: THREE.Texture | null,
  roughness: number,
  opts?: { normalScale?: number; sheen?: number; repeat?: readonly [number, number] },
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    map: washMap,
    metalness: 0,
    roughness,
    diffuseRoughness: 0.55,
    sheen: opts?.sheen ?? 0.4,
    sheenColor: dyeSheenColor(color, 0.012, 0.28),
    sheenRoughness: 0.86,
    specularIntensity: 0.2,
  });
  // 织纹平铺密度由衣身弧长 UV 按物理尺度烘进几何体（默认 repeat=[1,1]），保证毛圈不随参数曲面拉伸
  bindTextileMaterialMaps(mat, 'french-terry', {
    repeat: opts?.repeat ?? [1, 1],
    normalScale: opts?.normalScale ?? 0.65,
    aoMapIntensity: 0.42,
  });
  return mat;
}

/** 罗纹针织（袖口 / 下摆 / 领口 / 帽口）：竖向圈柱与下针凹槽，与衣身毛圈/平纹织法区分 */
export function ribMaterial(
  color: string,
  _legacyBump: THREE.Texture | null = null,
  washMap: THREE.Texture | null = null,
  opts?: { repeat?: readonly [number, number]; normalScale?: number; sheen?: number },
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    map: washMap,
    metalness: 0,
    roughness: 0.94,
    diffuseRoughness: 0.55,
    sheen: opts?.sheen ?? 0.45,
    sheenColor: dyeSheenColor(color, 0.015, 0.3),
    sheenRoughness: 0.84,
    specularIntensity: 0.22,
  });
  bindTextileMaterialMaps(mat, 'rib-knit', {
    repeat: opts?.repeat ?? HOODIE_RIB_REPEAT,
    normalScale: opts?.normalScale ?? 0.92,
    aoMapIntensity: 0.5,
  });
  return mat;
}

/** 精梳棉平纹单面针织（T 恤）：细密 V 形套圈织纹 + 柔和绒毛边缘光 sheen */
export function jerseyMaterial(
  color: string,
  opts?: { roughness?: number; normalScale?: number; sheen?: number; repeat?: readonly [number, number] },
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: opts?.roughness ?? 0.92,
    diffuseRoughness: 0.52,
    sheen: opts?.sheen ?? 0.8,
    sheenColor: mixColorHex(color, '#ffffff', 0.48),
    sheenRoughness: 0.72,
    specularIntensity: 0.3,
  });
  bindTextileMaterialMaps(mat, 'jersey', {
    repeat: opts?.repeat ?? TEE_JERSEY_REPEAT,
    normalScale: opts?.normalScale ?? 0.6,
    aoMapIntensity: 0.36,
  });
  return mat;
}

/** 斜纹棉（棒球帽帽冠 / 帽里 / 织唛等）：3/1 斜向纹路 */
export function twillMaterial(
  color: string,
  opts?: { repeat?: readonly [number, number]; roughness?: number; normalScale?: number; sheen?: number },
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: opts?.roughness ?? 0.88,
    diffuseRoughness: 0.46,
    sheen: opts?.sheen ?? 0.5,
    sheenColor: mixColorHex(color, '#ffffff', 0.42),
    sheenRoughness: 0.7,
    specularIntensity: 0.32,
  });
  bindTextileMaterialMaps(mat, 'twill', {
    repeat: opts?.repeat ?? CAP_TWILL_REPEAT,
    normalScale: opts?.normalScale ?? 0.7,
    aoMapIntensity: 0.38,
  });
  return mat;
}

/** 帽檐：斜纹棉基底 + 六道同心车线线迹（线迹段与针槽直接烘进法线与粗糙度） */
export function brimStitchMaterial(
  color: string,
  opts?: { normalScale?: number; sheen?: number },
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: 0.88,
    diffuseRoughness: 0.44,
    sheen: opts?.sheen ?? 0.46,
    sheenColor: mixColorHex(color, '#ffffff', 0.4),
    sheenRoughness: 0.68,
    specularIntensity: 0.34,
  });
  bindTextileMaterialMaps(mat, 'brim-stitch', {
    repeat: [1, 1],
    normalScale: opts?.normalScale ?? 0.84,
    aoMapIntensity: 0.48,
  });
  return mat;
}

/** 刺绣 / 缝纫线材质：捻股线或缎面针法法线 + 丝光 sheen（透气孔刺绣、包缝压线等） */
export function embroideryMaterial(
  color: string,
  kind: 'thread' | 'embroidery' = 'embroidery',
  opts?: { repeat?: readonly [number, number]; alphaMap?: THREE.Texture | null; normalScale?: number },
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: kind === 'embroidery' ? 0.46 : 0.42,
    diffuseRoughness: 0.3,
    sheen: 0.9,
    sheenColor: mixColorHex(color, '#ffffff', 0.5),
    sheenRoughness: 0.34,
    specularIntensity: 0.45,
    alphaMap: opts?.alphaMap ?? null,
    transparent: opts?.alphaMap != null,
    depthWrite: opts?.alphaMap == null,
  });
  bindTextileMaterialMaps(mat, kind, {
    repeat: opts?.repeat ?? [1, 1],
    normalScale: opts?.normalScale ?? 0.5,
    aoMapIntensity: 0.2,
  });
  return mat;
}

/** 素陶 / 建筑陶土：细微针孔气孔、熟料颗粒与哑光漫射（UV 需按 10cm/单位 物理尺度缩放） */
export function clayMaterial(color: string, roughness = 0.8): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: Math.max(roughness, 0.86),
    diffuseRoughness: 0.78,
    sheen: 0.16,
    sheenColor: mixColorHex(color, '#f8f1e4', 0.5),
    sheenRoughness: 0.92,
    specularIntensity: 0.28,
    ior: 1.5,
  });
  bindTextileMaterialMaps(mat, 'clay-pores', {
    repeat: [1, 1],
    normalScale: 0.42,
    aoMapIntensity: 0.3,
  });
  return mat;
}

/** 将专属棉纸压凹贴图直接挂到独占它的材质上（不克隆，material.dispose 时一并释放） */
function attachOwnedDebossMaps(
  mat: THREE.MeshPhysicalMaterial,
  maps: TextileMaps,
  normalScale: number,
  aoIntensity: number,
): void {
  maps.normal.channel = 0;
  maps.orm.channel = 0;
  mat.normalMap = maps.normal;
  mat.normalScale.set(normalScale, normalScale);
  mat.roughnessMap = maps.orm;
  mat.aoMap = maps.orm;
  mat.aoMapIntensity = aoIntensity;
  mat.bumpMap = null;
  trackMaterialTextures(mat, [maps.normal, maps.orm]);
}

/** 厚卡纸 / 吊牌（cotton-paper 棉纸纤维；传 deboss 时叠加整张真实压凹边框） */
export function cardstockMaterial(
  color: string,
  opts?: { deboss?: DebossedPaperSpec; normalScale?: number; sheen?: number },
): THREE.MeshPhysicalMaterial {
  const normalScale = opts?.normalScale ?? 0.55;
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: 0.92,
    diffuseRoughness: 0.5,
    sheen: opts?.sheen ?? 0.2,
    sheenColor: mixColorHex(color, '#ffffff', 0.5),
    sheenRoughness: 0.9,
    specularIntensity: 0.28,
  });
  if (opts?.deboss) {
    attachOwnedDebossMaps(mat, createDebossedPaperMaps(opts.deboss), normalScale, 0.3);
  } else {
    bindTextileMaterialMaps(mat, 'cotton-paper', {
      repeat: [1, 1],
      normalScale,
      aoMapIntensity: 0.22,
    });
  }
  return mat;
}

/** 棉蜡绳（吊牌挂绳等）：斜向捻股纹与微蜡光 */
export function cordMaterial(color: string): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: 0.78,
    diffuseRoughness: 0.35,
    sheen: 0.35,
    sheenColor: mixColorHex(color, '#ffffff', 0.4),
    sheenRoughness: 0.65,
    specularIntensity: 0.38,
  });
  bindTextileMaterialMaps(mat, 'twill', {
    repeat: [0.5, 1],
    normalScale: 0.5,
    aoMapIntensity: 0.3,
  });
  return mat;
}

export interface PrintDecalOptions {
  roughness?: number;
  sheen?: number;
  side?: THREE.Side;
  /** 指定与衣身一致的织纹法线（配合 fabricRepeat/fabricOffset 相位锁定） */
  fabricKind?: TextileKind;
  fabricRepeat?: readonly [number, number];
  fabricOffset?: readonly [number, number];
  normalScale?: number;
  /** 吊牌棉纸纤维 + 压凹边（印花上同样保留压凹立体感） */
  deboss?: DebossedPaperSpec;
}

/**
 * 印花贴片材质：贴合在随褶皱起伏的曲面补丁上。
 * - 启用 MeshPhysicalMaterial，挂与衣身同相位织纹法线但低 normalScale（油墨填入纱沟、印花清晰不糊）；
 * - 不挂 AO 或低 AO，避免纱沟暗部污染印花颜色；sheen 克制，保留丝网印/烫画哑光墨感。
 * 外部贴图生命周期归 media 席位，这里绝不 dispose 贴图本身。
 */
export function printDecalMaterial(
  texture: THREE.Texture | null,
  opts?: PrintDecalOptions,
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    map: texture,
    color: '#ffffff',
    roughness: opts?.roughness ?? 0.86,
    metalness: 0,
    diffuseRoughness: 0.35,
    specularIntensity: 0.3,
    sheen: opts?.sheen ?? 0.14,
    sheenColor: new THREE.Color('#ffffff'),
    sheenRoughness: 0.82,
    transparent: true,
    depthWrite: false,
    side: opts?.side ?? THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  if (opts?.deboss) {
    attachOwnedDebossMaps(mat, createDebossedPaperMaps(opts.deboss), opts.normalScale ?? 0.46, 0.14);
  } else if (opts?.fabricKind) {
    const rep = opts.fabricRepeat ?? [1, 1];
    const off = opts.fabricOffset ?? [0, 0];
    bindTextileMaterialMaps(mat, opts.fabricKind, {
      repeat: rep,
      offset: off,
      normalScale: opts.normalScale ?? 0.2,
      aoMap: false,
      aoMapIntensity: 0,
    });
  }
  return mat;
}

/** 内衬 / 腔体暗部（袖口内、下摆内、帽内衬）：柔和棉针织面，避免塑料反光 */
export function cavityMaterial(color: string, side: THREE.Side = THREE.FrontSide): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: 0.96,
    diffuseRoughness: 0.65,
    sheen: 0.14,
    sheenColor: mixColorHex(color, '#ffffff', 0.3),
    sheenRoughness: 0.88,
    specularIntensity: 0.22,
    side,
  });
  bindTextileMaterialMaps(mat, 'jersey', {
    repeat: [6, 6],
    normalScale: 0.3,
    aoMapIntensity: 0.3,
  });
  return mat;
}
