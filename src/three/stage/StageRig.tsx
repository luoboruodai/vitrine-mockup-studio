/**
 * 环境与舞台（S07 独占）
 *
 * 职责：
 * 1. 环境光：程序化无缝影棚环境 `<HdriEnvironment>`；`showAsBackground` 时同时作背景
 * 2. 背景：统一走 `BackdropDome`（color / gradient / image，支持透明度与色标精确还原）；
 *    transparent 或 envAsBackground 时关闭背景球，由 scene.background 或清屏透明度接管
 * 3. 地面：shadow（纯接触阴影无缝地台）/ reflective（平面镜面 + 接触阴影）/ clay（柔边哑光圆台）/ none
 *
 * 根因修复要点：
 * - drei ContactShadows 渲染离屏深度图时把 scene.background 置 null 却沿用渲染器 clearAlpha；
 *   此前全局 clearAlpha=1 会把整张 170×170 阴影平面清成 alpha=1，变成一块半透明黑灰底板，
 *   形成贯穿全屏的假地平线！这里统一 `gl.setClearAlpha(0)`，非透明画面由背景球/背景色写满 alpha，
 *   ContactShadows 只保留真实物体投影，接缝彻底消失。
 * - MeshReflectorMaterial 反射相机只看 layer 0（看不到 layer 2 背景球）且把反射乘在深色 floorColor 上，
 *   导致反射死黑、地板与地面断层。这里给镜面通道提供匹配的 scene.background 底色（主画面被背景球覆盖），
 *   并通过 onBeforeCompile 把平面反射按菲涅尔与距离衰减混合进出射光，而不是乘进 diffuseColor；
 *   反射材质 FBO 相关 props 保持常量、滑杆参数走 uniforms 原地更新，拖动滑杆不再重建/泄漏 RenderTarget。
 * - 主光/补光/轮廓光按预设配色并随 environment.intensity 与 environment.rotation（含关键帧）联动。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, MeshReflectorMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { useSceneStore } from '@/store/sceneStore';
import { HdriEnvironment } from './HdriEnvironment';
import { BackdropDome } from './BackdropDome';
import { HDRI_DIRECT } from './hdriPresets';
import { registerPoseApplier } from './canvasBridge';

export const STAGE_LAYER_UI = 1;
export const STAGE_LAYER_BACKDROP = 2;
/** 选中角标独占层：仅主相机渲染，绝不进入接触阴影与地面反射等离屏通道 */
export const STAGE_LAYER_CUE = 3;

const CLAY_RADIUS = 180;
const MIRROR_BLUR: [number, number] = [170, 170];

function clamp01(v: number, fallback = 0): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}

/** 接触阴影包装：统一放在 layer 1（主相机可见），避免进入镜面反射相机与其它阴影相机造成重影 */
function ContactShadowPlane({
  floorY,
  opacity,
  blur,
  resolution,
}: {
  floorY: number;
  opacity: number;
  blur: number;
  resolution: number;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useLayoutEffect(() => {
    groupRef.current?.traverse((o) => o.layers.set(STAGE_LAYER_UI));
  }, []);

  return (
    <group ref={groupRef}>
      <ContactShadows
        position={[0, floorY + 0.02, 0]}
        opacity={clamp01(opacity, 0.55)}
        blur={Number.isFinite(blur) ? Math.max(0.1, blur) : 2.6}
        scale={170}
        far={34}
        near={0}
        resolution={resolution}
        color="#000000"
        frames={Infinity}
      />
    </group>
  );
}

/** 给 MeshReflectorMaterial 注入影棚式反射混合（只执行一次，uniforms 由 drei 自身绑定） */
function patchReflectorShader(mat: THREE.MeshStandardMaterial) {
  if (mat.userData.__studioReflectorPatched) return;
  mat.userData.__studioReflectorPatched = true;
  const baseCompile = mat.onBeforeCompile;

  mat.onBeforeCompile = function (shader, renderer) {
    baseCompile.call(this, shader, renderer);

    shader.vertexShader = `varying vec3 vStageWorldPos;\n${shader.vertexShader}`.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vStageWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
    );

    shader.fragmentShader = `varying vec3 vStageWorldPos;\n${shader.fragmentShader}`
      .replace(
        'diffuseColor.rgb = diffuseColor.rgb * ((1.0 - min(1.0, mirror)) + newMerge.rgb * mixStrength);',
        'vec3 studioPlanarRefl = newMerge.rgb;',
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 sReflDir = normalize(vViewPosition);
          float sNdv = clamp(dot(normal, sReflDir), 0.0, 1.0);
          float sFres = 0.14 + 0.86 * pow(1.0 - sNdv, 4.0);
          float sFade = 1.0 - smoothstep(80.0, 260.0, length(vStageWorldPos.xz));
          float sWeight = clamp(mirror * mixStrength * sFres * sFade, 0.0, 0.85);
          vec3 sTint = mix(vec3(1.0), diffuseColor.rgb * 2.2 + vec3(0.05), 0.22);
          outgoingLight = mix(outgoingLight, studioPlanarRefl * sTint, sWeight);
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'vitrine-studio-reflector-v1';
  mat.needsUpdate = true;
}

export function StageRig() {
  const environment = useSceneStore((s) => s.environment);
  const backdrop = useSceneStore((s) => s.backdrop);
  const stage = useSceneStore((s) => s.stage);
  const assets = useSceneStore((s) => s.assets);
  const quality = useSceneStore((s) => s.quality);
  const exporting = useSceneStore((s) => s.exporting);
  const exportSettings = useSceneStore((s) => s.exportSettings);

  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  // 只有真正支持 alpha 的导出格式（PNG/WebP 静帧、WebM 视频）才隐藏影棚背景与地面；
  // JPEG 与 MP4/GIF 不支持透明，按界面提示忽略该选项，避免导出成片丢失影棚背景。
  const exportSupportsAlpha =
    exportSettings.kind === 'image'
      ? exportSettings.imageFormat !== 'jpeg'
      : exportSettings.videoFormat === 'webm';
  const transparent =
    backdrop.mode === 'transparent' ||
    (exporting && exportSettings.transparent && exportSupportsAlpha);
  const envAsBackground = environment.showAsBackground && !transparent;
  const floorY = Number.isFinite(stage.floorY) ? stage.floorY : 0;

  // ── 背景图片加载 ──
  const imageAsset = useMemo(() => {
    if (backdrop.mode !== 'image' || !backdrop.imageAssetId) return null;
    return assets.find((a) => a.id === backdrop.imageAssetId && a.kind === 'image') ?? null;
  }, [backdrop.mode, backdrop.imageAssetId, assets]);

  const [bgTexture, setBgTexture] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!imageAsset) {
      setBgTexture((prev) => {
        prev?.dispose();
        return null;
      });
      return;
    }
    let cancelled = false;
    let loaded: THREE.Texture | null = null;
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
        loaded = tex;
        setBgTexture(tex);
      },
      undefined,
      () => {
        if (!cancelled) setBgTexture(null);
      },
    );
    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, [imageAsset]);

  // ── 背景模式裁决：非透明、非环境作背景时统一走背景球，避免 scene.background 与背景球叠层冲突 ──
  const domeMode: 0 | 1 | 2 | 3 | null = useMemo(() => {
    if (transparent || envAsBackground) return null;
    if (backdrop.mode === 'color') return 0;
    if (backdrop.mode === 'gradient') return backdrop.gradientType === 'radial' ? 2 : 1;
    if (backdrop.mode === 'image') return bgTexture ? 3 : 0;
    return null;
  }, [transparent, envAsBackground, backdrop.mode, backdrop.gradientType, bgTexture]);

  // 镜面地面反射相机只看 layer 0（看不到背景球），给它一个与渐变底色协调的清屏色；
  // 主相机画面会被不透明的 BackdropDome 完整覆盖，不会看到这个底色。
  const mirrorBgColor = useMemo(() => new THREE.Color(), []);
  if (backdrop.mode === 'gradient' && backdrop.gradientStops.length > 0) {
    const sorted = [...backdrop.gradientStops].sort((a, b) => a.position - b.position);
    const c0 = new THREE.Color(sorted[0].color);
    const c1 = new THREE.Color(sorted[sorted.length - 1].color);
    mirrorBgColor.copy(c0).lerp(c1, 0.62);
  } else if (backdrop.mode === 'image') {
    mirrorBgColor.set('#9a9894');
  } else {
    mirrorBgColor.set(backdrop.color);
  }

  const useReflectiveMirrorBg = domeMode !== null && stage.floor === 'reflective' && !transparent;
  const desiredSceneBg = useReflectiveMirrorBg ? mirrorBgColor : null;
  const desiredBgRef = useRef<THREE.Color | null>(null);
  desiredBgRef.current = desiredSceneBg;
  const envAsBgRef = useRef(envAsBackground);
  envAsBgRef.current = envAsBackground;

  useLayoutEffect(() => {
    // clearAlpha 必须为 0：保证 ContactShadows 离屏渲染的非几何区域 alpha 为 0
    gl.setClearColor(0x000000, 0);
    gl.setClearAlpha(0);
    if (!envAsBackground) scene.background = desiredBgRef.current;
  }, [scene, gl, envAsBackground, desiredSceneBg, domeMode, transparent, stage.floor]);

  useFrame(() => {
    // 防止 <Environment background> 切换时其 cleanup 把旧 scene.background 还回来造成残留
    if (!envAsBgRef.current && scene.background !== desiredBgRef.current) {
      scene.background = desiredBgRef.current;
    }
    if (gl.getClearAlpha() !== 0) gl.setClearAlpha(0);
  });

  useEffect(() => {
    return () => {
      scene.background = null;
      gl.setClearAlpha(1);
    };
  }, [scene, gl]);

  const imageAspect = imageAsset && imageAsset.height > 0 ? imageAsset.width / imageAsset.height : 16 / 9;

  // ── 画质分级 ──
  const shadowResolution = quality === 'draft' ? 256 : quality === 'hd' ? 512 : 1024;
  const envResolution = quality === 'draft' ? 256 : 512;
  const dirShadowMapSize = quality === 'hd' ? 1024 : 2048;
  const showSolidFloor = !transparent;

  // ── 直接灯光编排（随预设与环境旋转联动） ──
  const direct = HDRI_DIRECT[environment.preset] ?? HDRI_DIRECT['studio-soft'];
  const lightsRef = useRef<THREE.Group>(null);
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rotRad = THREE.MathUtils.degToRad(environment.rotation);
  const baseRotRadRef = useRef(rotRad);
  baseRotRadRef.current = rotRad;

  useLayoutEffect(() => {
    if (lightsRef.current) lightsRef.current.rotation.y = rotRad;
  }, [rotRad]);

  useEffect(() => {
    return registerPoseApplier((pose) => {
      if (!lightsRef.current) return;
      lightsRef.current.rotation.y =
        pose.envRotation !== undefined ? THREE.MathUtils.degToRad(pose.envRotation) : baseRotRadRef.current;
    });
  }, []);

  useEffect(() => {
    const key = keyLightRef.current;
    if (key && key.shadow.map) {
      key.shadow.map.dispose();
      key.shadow.map = null;
    }
  }, [dirShadowMapSize]);

  // ── 陶土圆台材质：径向 alpha 柔边融入背景，消除硬圆盘外沿与地平线 ──
  const clayMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      color: stage.floorColor,
      roughness: 0.94,
      metalness: 0,
      transparent: true,
      depthWrite: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = `varying vec2 vDiscLocal;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vDiscLocal = position.xy;',
      );
      shader.fragmentShader = `varying vec2 vDiscLocal;\n${shader.fragmentShader}`.replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
         diffuseColor.a *= (1.0 - smoothstep(0.42, 1.0, length(vDiscLocal) / ${CLAY_RADIUS.toFixed(1)}));`,
      );
    };
    mat.customProgramCacheKey = () => 'vitrine-studio-clay-fade-v1';
    return mat;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => clayMaterial.dispose(), [clayMaterial]);

  useLayoutEffect(() => {
    clayMaterial.color.set(stage.floorColor);
  }, [clayMaterial, stage.floorColor]);

  const clayGeometry = useMemo(() => new THREE.CircleGeometry(CLAY_RADIUS, 96), []);
  useEffect(() => () => clayGeometry.dispose(), [clayGeometry]);

  // ── 镜面地面材质：FBO 相关 props 全部常量，仅原地改 uniforms，杜绝滑杆拖动泄漏 RT ──
  const reflectorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const handleReflectorRef = useCallback((mat: THREE.MeshStandardMaterial | null) => {
    if (mat) patchReflectorShader(mat);
    reflectorMatRef.current = mat;
  }, []);

  const reflStrength = clamp01(stage.reflectionStrength, 0.35);
  const reflRough = clamp01(stage.reflectionRoughness, 0.35);

  useLayoutEffect(() => {
    const mat = reflectorMatRef.current;
    if (!mat) return;
    const impl = mat as unknown as {
      mirror: number;
      mixBlur: number;
      mixStrength: number;
    };
    impl.mirror = Math.min(1, reflStrength * 1.3);
    impl.mixStrength = 1;
    impl.mixBlur = 0.6 + reflRough * 1.2;
    mat.roughness = Math.max(0.04, reflRough * 0.85);
    mat.color.set(stage.floorColor);
  }, [reflStrength, reflRough, stage.floorColor, stage.floor]);

  const lightScale = Number.isFinite(environment.intensity) ? Math.max(0, environment.intensity) : 1;
  const keyShadowEnabled = quality !== 'draft' && direct.castKeyShadow;

  return (
    <group name="stage-rig">
      <HdriEnvironment
        preset={environment.preset}
        intensity={environment.intensity}
        rotation={environment.rotation}
        background={envAsBackground}
        backgroundBlur={environment.backgroundBlur}
        resolution={envResolution}
      />

      <group ref={lightsRef} name="studio-direct-lights">
        {/* 主柔光：塑造体积与柔和落影 */}
        <directionalLight
          ref={keyLightRef}
          position={direct.key.position}
          color={direct.key.color}
          intensity={direct.key.intensity * lightScale}
          castShadow={keyShadowEnabled}
          shadow-mapSize-width={dirShadowMapSize}
          shadow-mapSize-height={dirShadowMapSize}
          shadow-bias={-0.0002}
          shadow-normalBias={0.04}
          shadow-radius={4}
          shadow-camera-left={-90}
          shadow-camera-right={90}
          shadow-camera-top={90}
          shadow-camera-bottom={-90}
          shadow-camera-near={1}
          shadow-camera-far={360}
        />
        {/* 前侧柔补：提亮暗部、避免金属与屏幕死黑 */}
        <directionalLight
          position={direct.fill.position}
          color={direct.fill.color}
          intensity={direct.fill.intensity * lightScale}
        />
        {/* 双侧轮廓光：勾勒金属边缘与产品剪影 */}
        <directionalLight
          position={direct.rimA.position}
          color={direct.rimA.color}
          intensity={direct.rimA.intensity * lightScale}
        />
        <directionalLight
          position={direct.rimB.position}
          color={direct.rimB.color}
          intensity={direct.rimB.intensity * lightScale}
        />
      </group>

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
        <ContactShadowPlane
          floorY={floorY}
          opacity={stage.shadowOpacity}
          blur={stage.shadowBlur}
          resolution={shadowResolution}
        />
      )}

      {stage.floor === 'reflective' && showSolidFloor && (
        <group name="stage-floor-reflective">
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, floorY, 0]}
            receiveShadow
            raycast={() => null}
          >
            <planeGeometry args={[900, 900]} />
            <MeshReflectorMaterial
              ref={handleReflectorRef}
              resolution={1024}
              blur={MIRROR_BLUR}
              mixBlur={1}
              mixStrength={1}
              mirror={0.5}
              roughness={0.3}
              metalness={0}
              color={stage.floorColor}
              depthScale={0}
              minDepthThreshold={1}
              maxDepthThreshold={1}
            />
          </mesh>
          <ContactShadowPlane
            floorY={floorY}
            opacity={stage.shadowOpacity * 0.72}
            blur={stage.shadowBlur}
            resolution={shadowResolution}
          />
        </group>
      )}

      {stage.floor === 'clay' && showSolidFloor && (
        <group name="stage-floor-clay">
          <mesh
            geometry={clayGeometry}
            material={clayMaterial}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, floorY, 0]}
            receiveShadow
            renderOrder={-1}
            raycast={() => null}
          />
          <ContactShadowPlane
            floorY={floorY}
            opacity={stage.shadowOpacity}
            blur={stage.shadowBlur}
            resolution={shadowResolution}
          />
        </group>
      )}
    </group>
  );
}
