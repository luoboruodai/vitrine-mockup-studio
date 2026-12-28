/**
 * 包装样机共享：平面媒体槽位（盒面、罐顶、纸箱印刷面）
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import type { ResolvedSlot, Vec3 } from '@/types/scene';
import { useDisposable } from './hooks';
import { slotSurfaceMaterial } from './materials';
import { readSlot } from './params';
import { getRoundedRectAlpha } from './textures';

export interface SlotPlaneProps {
  slot: ResolvedSlot | undefined;
  width: number;
  height: number;
  position?: Vec3;
  rotation?: Vec3;
  /** 圆形贴片（如罐顶、杯盖），此时 width 作为直径 */
  circle?: boolean;
  segments?: number;
  fallbackColor?: string;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
}

export function SlotPlane({
  slot,
  width,
  height,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  circle = false,
  segments = 64,
  fallbackColor,
  roughness,
  metalness,
  clearcoat,
}: SlotPlaneProps): JSX.Element {
  const view = readSlot(slot ? { s: slot } : {}, 's');
  const cornerRadius = circle ? 0 : view.cornerRadius;

  const geometry = useDisposable(
    () =>
      circle
        ? new THREE.CircleGeometry(width / 2, segments)
        : new THREE.PlaneGeometry(width, height, 1, 1),
    [circle, width, height, segments],
  );

  const alphaMap = cornerRadius > 0.001 ? getRoundedRectAlpha(cornerRadius, width / height) : null;

  const material = useDisposable(
    () =>
      slotSurfaceMaterial({
        texture: view.texture,
        roughness: roughness ?? view.roughness,
        metalness,
        clearcoat,
        emissive: view.emissive,
        opacity: view.opacity,
        alphaMap,
        fallbackColor,
      }),
    [view.texture, view.roughness, view.emissive, view.opacity, alphaMap, fallbackColor, roughness, metalness, clearcoat],
  );

  return (
    <mesh
      geometry={geometry}
      material={material}
      position={position}
      rotation={rotation}
      receiveShadow
    />
  );
}
