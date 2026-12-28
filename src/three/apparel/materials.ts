/**
 * S06 服饰与场景装置 — 材质工厂
 *
 * 基础 PBR 预设统一委托给 S02 的 @/three/materials（契约 §3.1），
 * 这里只负责叠加本席位专属的程序化贴图与印花贴片材质。
 */

import * as THREE from 'three';
import { createPresetMaterial, type MaterialOptions, type MaterialPresetId } from '@/three/materials';
import { fabricBumpTexture, cardstockBumpTexture, clayBumpTexture } from './textures';

/** 取 S02 预设材质并窄化为 Standard/Physical（两者共享全部标准 PBR 字段） */
export function presetMaterial(id: MaterialPresetId, opts?: MaterialOptions): THREE.MeshStandardMaterial {
  return createPresetMaterial(id, opts) as THREE.MeshStandardMaterial;
}

/** 抓绒卫衣面料 */
export function fleeceMaterial(color: string, washMap: THREE.Texture, roughness: number): THREE.MeshStandardMaterial {
  const mat = presetMaterial('fabric', {
    color,
    roughness,
    metalness: 0,
    sheen: 0.35,
    map: washMap,
  });
  mat.bumpMap = fabricBumpTexture();
  mat.bumpScale = 0.045;
  return mat;
}

/** 罗纹针织（袖口 / 下摆 / 领口） */
export function ribMaterial(color: string, bump: THREE.Texture, washMap: THREE.Texture | null): THREE.MeshStandardMaterial {
  const mat = presetMaterial('fabric', {
    color,
    roughness: 0.93,
    metalness: 0,
    sheen: 0.2,
    map: washMap,
  });
  mat.bumpMap = bump;
  mat.bumpScale = 0.09;
  return mat;
}

/** 素陶 / 建筑陶土 */
export function clayMaterial(color: string, roughness = 0.8): THREE.MeshStandardMaterial {
  const mat = presetMaterial('clay', { color, roughness, metalness: 0 });
  mat.bumpMap = clayBumpTexture();
  mat.bumpScale = 0.03;
  return mat;
}

/** 厚卡纸（吊牌） */
export function cardstockMaterial(color: string): THREE.MeshStandardMaterial {
  const mat = presetMaterial('paper', { color, roughness: 0.86, metalness: 0 });
  mat.bumpMap = cardstockBumpTexture();
  mat.bumpScale = 0.02;
  return mat;
}

/**
 * 印花贴片材质：贴合在随褶皱起伏的曲面补丁上。
 * 外部贴图生命周期归 media 席位，这里绝不 dispose 贴图本身。
 */
export function printDecalMaterial(
  texture: THREE.Texture | null,
  opts?: { roughness?: number; sheen?: number; side?: THREE.Side },
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    color: '#ffffff',
    roughness: opts?.roughness ?? 0.84,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    side: opts?.side ?? THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  return mat;
}

/** 内衬 / 腔体暗部（袖口内、下摆内、帽内衬） */
export function cavityMaterial(color: string, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial {
  const mat = presetMaterial('fabric', { color, roughness: 0.96, metalness: 0 });
  mat.side = side;
  return mat;
}
