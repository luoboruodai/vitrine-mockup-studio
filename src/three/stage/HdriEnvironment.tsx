/**
 * 程序化环境光渲染组件（S07 独占）
 *
 * 用 `<Environment resolution={256} frames={1}>` 把当前预设的一组 `<Lightformer>`
 * 烘焙成一张 HDR 立方体贴图（零外部 HDR 文件）。
 *
 * 性能要点：
 * - Lightformer 子树按 `preset` 记忆化，调整强度 / 旋转 / 模糊时不会重新烘焙立方体贴图；
 * - drei 的 EnvironmentPortal 在 `children` 不变时不会重跑 `environmentIntensity` /
 *   `environmentRotation` / `backgroundBlurriness`，因此这里自行同步到 `scene`；
 * - 动画播放或逐帧导出时通过姿态总线直接改写 `scene.environmentRotation`，不触发 React 重渲染。
 */

import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import type { HdriPresetId } from '@/types/scene';
import { HDRI_LIGHTFORMERS } from './hdriPresets';
import { registerPoseApplier } from './canvasBridge';

export interface HdriEnvironmentProps {
  preset: HdriPresetId;
  /** 环境光强度，写入 scene.environmentIntensity */
  intensity: number;
  /** 水平旋转（度） */
  rotation: number;
  /** 是否把该环境同时作为场景背景 */
  background?: boolean;
  /** 背景模糊 0..1 */
  backgroundBlur?: number;
  /** 烘焙分辨率，默认 256 */
  resolution?: number;
}

export function HdriEnvironment({
  preset,
  intensity,
  rotation,
  background = false,
  backgroundBlur = 0,
  resolution = 256,
}: HdriEnvironmentProps) {
  const scene = useThree((s) => s.scene);

  const lightformers = useMemo(() => {
    const specs = HDRI_LIGHTFORMERS[preset] ?? HDRI_LIGHTFORMERS['studio-soft'];
    return (
      <>
        {specs.map((lf, i) => (
          <Lightformer
            key={`${preset}-${i}`}
            form={lf.form}
            color={lf.color}
            intensity={lf.intensity}
            position={lf.position}
            scale={lf.scale}
            target={lf.target ?? [0, 0, 0]}
          />
        ))}
      </>
    );
  }, [preset]);

  const rotRad = THREE.MathUtils.degToRad(rotation);
  const envRotation = useMemo<[number, number, number]>(() => [0, rotRad, 0], [rotRad]);

  // 同步强度 / 旋转 / 背景模糊（drei 在 children 记忆化后不会自动更新这些 scene 属性）
  useLayoutEffect(() => {
    scene.environmentIntensity = intensity;
    scene.backgroundIntensity = intensity;
    scene.environmentRotation.set(0, rotRad, 0);
    scene.backgroundRotation.set(0, rotRad, 0);
    if (background) scene.backgroundBlurriness = backgroundBlur;
  }, [scene, intensity, rotRad, background, backgroundBlur]);

  // 动画驱动：env.rotation 关键帧直接作用于 scene，不经过 React；
  // 无关键帧时回退到组件当前的 rotRad，保证导出结束后环境角完整还原
  useEffect(() => {
    return registerPoseApplier((pose) => {
      const rad = pose.envRotation !== undefined ? THREE.MathUtils.degToRad(pose.envRotation) : rotRad;
      scene.environmentRotation.set(0, rad, 0);
      scene.backgroundRotation.set(0, rad, 0);
    });
  }, [scene, rotRad]);

  return (
    <Environment
      resolution={resolution}
      frames={1}
      background={background}
      backgroundBlurriness={backgroundBlur}
      environmentIntensity={intensity}
      backgroundIntensity={intensity}
      environmentRotation={envRotation}
      backgroundRotation={envRotation}
    >
      {lightformers}
    </Environment>
  );
}
