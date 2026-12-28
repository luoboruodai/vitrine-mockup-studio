/**
 * 屏幕自发光材质（手机 / 平板 / 笔记本 / 显示器 / 手表 / 悬浮 UI 卡片共用）
 *
 * 设计取向：
 * - 有贴图时：贴图同时作为漫反射 `map` 与 `emissiveMap`，在暗光画廊环境下依然通透鲜艳，
 *   表层覆盖 `clearcoat: 1` + 极低 `roughness`，呈现真实玻璃盖板的高光反射。
 * - 无贴图时：呈现深邃熄屏黑 `#050506`（非死灰），保留玻璃镜面微反射，像真实 OLED 熄屏。
 */

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/** 熄屏深邃黑（避免纯 #000 无层次或 #222 死灰） */
export const SCREEN_OFF_COLOR = '#050506';

/** 默认自发光强度（兼顾 ACES 色调映射下的亮部细节与暗场可读性） */
export const DEFAULT_SCREEN_EMISSIVE_INTENSITY = 0.9;

/**
 * 创建屏幕材质（调用方负责 dispose，或使用 `useScreenMaterial` 自动管理生命周期）。
 *
 * @param map 屏幕内容贴图（图片或视频纹理），传 null 表示熄屏态
 * @param emissiveIntensity 自发光强度，默认 0.9（无贴图时自动归零以防白屏）
 */
export function createScreenMaterial(
  map: THREE.Texture | null,
  emissiveIntensity: number = DEFAULT_SCREEN_EMISSIVE_INTENSITY,
): THREE.MeshPhysicalMaterial {
  const hasMap = map !== null;

  const material = new THREE.MeshPhysicalMaterial({
    name: 'vitrine:screen',
    color: hasMap ? new THREE.Color('#ffffff') : new THREE.Color(SCREEN_OFF_COLOR),
    metalness: hasMap ? 0.0 : 0.06,
    roughness: 0.08,
    map: map ?? null,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: map ?? null,
    emissiveIntensity: hasMap ? emissiveIntensity : 0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    ior: 1.52,
    reflectivity: 0.55,
    specularIntensity: 1.0,
    envMapIntensity: hasMap ? 1.05 : 1.3,
  });

  return material;
}

/**
 * React Hook 版本：按 `map` 与 `emissiveIntensity` 记忆化创建屏幕材质，卸载时自动 `dispose`。
 * 注意：不会 dispose 传入的 `map`（纹理由 media 席位统一管理）。
 */
export function useScreenMaterial(
  map: THREE.Texture | null,
  emissiveIntensity: number = DEFAULT_SCREEN_EMISSIVE_INTENSITY,
): THREE.MeshPhysicalMaterial {
  const material = useMemo(
    () => createScreenMaterial(map, emissiveIntensity),
    [map, emissiveIntensity],
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return material;
}
