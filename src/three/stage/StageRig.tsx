/**
 * 环境与舞台（S07 独占）
 *
 * 职责：
 * 1. 环境光：渲染程序化 `<HdriEnvironment>`；`showAsBackground` 时把环境同时作为背景并应用模糊
 * 2. 背景：color（纯色 / 半透明）/ gradient（线性·径向多色标 shader）/ image（cover + 模糊）/ transparent
 * 3. 地面：shadow（ContactShadows）/ reflective（MeshReflectorMaterial）/ clay（哑光陶土圆盘）/ none
 *
 * 图层约定：
 * - layer 0：常规场景对象
 * - layer 1：选中指示环（不进入接触阴影与地面反射）
 * - layer 2：背景球（不进入接触阴影与地面反射，避免反射相机下 UV 尺度错位）
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { ContactShadows, MeshReflectorMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { useSceneStore } from '@/store/sceneStore';
import { HdriEnvironment } from './HdriEnvironment';
import { BackdropDome } from './BackdropDome';

export const STAGE_LAYER_UI = 1;
export const STAGE_LAYER_BACKDROP = 2;

export function StageRig() {
  const environment = useSceneStore((s) => s.environment);
  const backdrop = useSceneStore((s) => s.backdrop);
  const stage = useSceneStore((s) => s.stage);
  const assets = useSceneStore((s) => s.assets);
  const quality = useSceneStore((s) => s.quality);
  const exporting = useSceneStore((s) => s.exporting);
  const exportTransparent = useSceneStore((s) => s.exportSettings.transparent);
  const tracks = useSceneStore((s) => s.timeline.tracks);

  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  const transparent = backdrop.mode === 'transparent' || (exporting && exportTransparent);
  const envAsBackground = environment.showAsBackground && !transparent;

  // ── 背景图片加载 ──
  const imageAsset = useMemo(() => {
    if (backdrop.mode !== 'image' || !backdrop.imageAssetId) return null;
    return assets.find((a) => a.id === backdrop.imageAssetId && a.kind === 'image') ?? null;
  }, [backdrop.mode, backdrop.imageAssetId, assets]);

  const [bgTexture, setBgTexture] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!imageAsset) {
      setBgTexture(null);
      return;
    }
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    loader.load(
      imageAsset.url,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        setBgTexture((prev) => {
          if (prev && prev !== tex) prev.dispose();
          return tex;
        });
      },
      undefined,
      () => {
        if (!cancelled) setBgTexture(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [imageAsset]);

  useEffect(() => {
    return () => {
      setBgTexture((prev) => {
        prev?.dispose();
        return null;
      });
    };
  }, []);

  // 存在 backdrop.opacity 关键帧时，纯色模式也必须走背景球，否则透明度动画不可见
  const hasOpacityTrack = useMemo(
    () => tracks.some((t) => t.path === 'backdrop.opacity' && t.keyframes.length > 0),
    [tracks],
  );

  // ── 背景模式裁决 ──
  // null 表示不使用背景球（要么由 scene.background / Environment 负责，要么全透明）
  const domeMode: 0 | 1 | 2 | 3 | null = useMemo(() => {
    if (transparent || envAsBackground) return null;
    if (backdrop.mode === 'color') {
      // 不透明且无透明度动画的纯色走 scene.background 快路径；其余交给 shader 混合
      return backdrop.opacity >= 0.999 && !hasOpacityTrack ? null : 0;
    }
    if (backdrop.mode === 'gradient') {
      return backdrop.gradientType === 'radial' ? 2 : 1;
    }
    if (backdrop.mode === 'image') {
      // 图片尚未就绪时退回纯色底，避免黑屏闪烁
      return bgTexture ? 3 : 0;
    }
    return null;
  }, [
    transparent,
    envAsBackground,
    backdrop.mode,
    backdrop.opacity,
    backdrop.gradientType,
    hasOpacityTrack,
    bgTexture,
  ]);

  const bgColorRef = useRef(new THREE.Color());
  useLayoutEffect(() => {
    if (transparent) {
      scene.background = null;
      gl.setClearAlpha(0);
      return;
    }
    gl.setClearAlpha(1);
    if (envAsBackground) {
      // 交给 <Environment background> 管理 scene.background
      return;
    }
    if (backdrop.mode === 'color' && domeMode === null) {
      bgColorRef.current.set(backdrop.color);
      scene.background = bgColorRef.current;
    } else {
      scene.background = null;
    }
  }, [scene, gl, transparent, envAsBackground, backdrop.mode, backdrop.color, domeMode]);

  // 卸载时还原背景与清屏透明度
  useEffect(() => {
    return () => {
      scene.background = null;
      gl.setClearAlpha(1);
    };
  }, [scene, gl]);

  const imageAspect = imageAsset && imageAsset.height > 0 ? imageAsset.width / imageAsset.height : 16 / 9;

  // ── 画质分级 ──
  const shadowResolution = quality === 'draft' ? 256 : quality === 'hd' ? 512 : 1024;
  const reflectorResolution = quality === 'draft' ? 512 : quality === 'hd' ? 1024 : 1536;
  const dirShadowMapSize = quality === 'draft' ? 512 : quality === 'hd' ? 1024 : 2048;

  // 透明模式下只保留接触阴影，关闭反射地面与陶土圆盘等实体地面
  const showSolidFloor = !transparent;

  return (
    <group name="stage-rig">
      <HdriEnvironment
        preset={environment.preset}
        intensity={environment.intensity}
        rotation={environment.rotation}
        background={envAsBackground}
        backgroundBlur={environment.backgroundBlur}
        resolution={256}
      />

      {/* 柔和主光：为物体自身提供细腻投影（地面阴影由 ContactShadows 负责） */}
      <directionalLight
        position={[42, 72, 46]}
        intensity={0.45 * environment.intensity}
        castShadow
        shadow-mapSize-width={dirShadowMapSize}
        shadow-mapSize-height={dirShadowMapSize}
        shadow-bias={-0.0004}
        shadow-normalBias={0.35}
        shadow-camera-left={-80}
        shadow-camera-right={80}
        shadow-camera-top={80}
        shadow-camera-bottom={-80}
        shadow-camera-near={1}
        shadow-camera-far={320}
      />

      {domeMode !== null && (
        <BackdropDome
          backdrop={backdrop}
          shaderMode={domeMode}
          texture={bgTexture}
          imageAspect={imageAspect}
          layer={STAGE_LAYER_BACKDROP}
        />
      )}

      {/* ── 地面 ── */}
      {stage.floor === 'shadow' && (
        <ContactShadows
          position={[0, stage.floorY + 0.02, 0]}
          opacity={stage.shadowOpacity}
          blur={stage.shadowBlur}
          scale={170}
          far={95}
          near={0}
          resolution={shadowResolution}
          color="#000000"
          frames={Infinity}
        />
      )}

      {stage.floor === 'reflective' && showSolidFloor && (
        <group name="stage-floor-reflective">
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, stage.floorY, 0]}
            receiveShadow
            raycast={() => null}
          >
            <planeGeometry args={[900, 900]} />
            <MeshReflectorMaterial
              resolution={reflectorResolution}
              blur={[200 + stage.reflectionRoughness * 420, 60 + stage.reflectionRoughness * 150]}
              mixBlur={0.4 + stage.reflectionRoughness * 4}
              mixStrength={0.6 + stage.reflectionStrength * 6}
              mirror={stage.reflectionStrength}
              roughness={stage.reflectionRoughness}
              metalness={0.45 + stage.reflectionStrength * 0.35}
              color={stage.floorColor}
              depthScale={1.1}
              minDepthThreshold={0.4}
              maxDepthThreshold={1.4}
            />
          </mesh>
          <ContactShadows
            position={[0, stage.floorY + 0.03, 0]}
            opacity={stage.shadowOpacity * 0.85}
            blur={stage.shadowBlur}
            scale={170}
            far={95}
            near={0}
            resolution={shadowResolution}
            color="#000000"
            frames={Infinity}
          />
        </group>
      )}

      {stage.floor === 'clay' && showSolidFloor && (
        <group name="stage-floor-clay">
          {/* 带 1.6cm 厚度的哑光陶土大圆盘，顶面齐平 floorY */}
          <mesh
            position={[0, stage.floorY - 0.8, 0]}
            receiveShadow
            raycast={() => null}
          >
            <cylinderGeometry args={[160, 158, 1.6, 96]} />
            <meshStandardMaterial
              color={stage.floorColor}
              roughness={0.94}
              metalness={0}
            />
          </mesh>
          <ContactShadows
            position={[0, stage.floorY + 0.03, 0]}
            opacity={stage.shadowOpacity}
            blur={stage.shadowBlur}
            scale={170}
            far={95}
            near={0}
            resolution={shadowResolution}
            color="#000000"
            frames={Infinity}
          />
        </group>
      )}
    </group>
  );
}
