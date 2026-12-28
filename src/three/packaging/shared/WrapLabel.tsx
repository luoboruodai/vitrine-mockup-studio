/**
 * 包装样机共享：环绕曲面标签
 *
 * 两种模式：
 *   1. 传入 profile + yMin/yMax —— 从瓶身旋转剖面截取一段，标签完全贴合瓶肩/锥面，
 *      UV 按弧长归一化，不拉伸；
 *   2. 传入 radius + height + y —— 等直径圆柱环绕标签。
 * 接缝统一落在背面（theta = ±π），正面居中，画面从左到右不镜像。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import type { ResolvedSlot } from '@/types/scene';
import { useDisposable } from './hooks';
import { slotSurfaceMaterial } from './materials';
import { readSlot } from './params';
import { cylinderLabelGeometry, latheBandGeometry } from './profile';

export interface WrapLabelProps {
  slot: ResolvedSlot | undefined;
  /** 模式 1：贴合旋转剖面 */
  profile?: THREE.Vector2[];
  yMin?: number;
  yMax?: number;
  /** 模式 2：等半径圆柱 */
  radius?: number;
  height?: number;
  y?: number;
  wrapDeg?: number;
  offset?: number;
  segments?: number;
  fallbackColor?: string;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  normalMap?: THREE.Texture | null;
  normalScale?: number;
  roughnessMap?: THREE.Texture | null;
}

export function WrapLabel({
  slot,
  profile,
  yMin = 0,
  yMax = 1,
  radius = 1,
  height = 1,
  y = 0,
  wrapDeg = 360,
  offset = 0.016,
  segments = 96,
  fallbackColor,
  roughness,
  metalness,
  clearcoat,
  normalMap = null,
  normalScale = 1,
  roughnessMap = null,
}: WrapLabelProps): JSX.Element {
  const view = readSlot(slot ? { s: slot } : {}, 's');

  const geometry = useDisposable(() => {
    if (profile) {
      return latheBandGeometry(
        profile,
        yMin,
        yMax,
        THREE.MathUtils.degToRad(wrapDeg),
        offset,
        segments,
        28,
      );
    }
    const geo = cylinderLabelGeometry(radius + offset, height, wrapDeg, segments);
    geo.translate(0, y, 0);
    return geo;
  }, [profile, yMin, yMax, radius, height, y, wrapDeg, offset, segments]);

  const material = useDisposable(
    () =>
      slotSurfaceMaterial({
        texture: view.texture,
        roughness: roughness ?? view.roughness,
        metalness,
        clearcoat,
        emissive: view.emissive,
        opacity: view.opacity,
        fallbackColor,
        normalMap,
        normalScale,
        roughnessMap,
      }),
    [
      view.texture,
      view.roughness,
      view.emissive,
      view.opacity,
      fallbackColor,
      roughness,
      metalness,
      clearcoat,
      normalMap,
      normalScale,
      roughnessMap,
    ],
  );

  return <mesh geometry={geometry} material={material} receiveShadow />;
}
