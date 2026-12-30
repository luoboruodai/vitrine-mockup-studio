/**
 * 程序化环境光渲染组件（S07 独占）
 *
 * 用 `<Environment resolution={...} frames={1}>` 把「无缝影棚天穹球 + 羽化面光源/黑旗」
 * 烘焙成一张 HDR 立方体贴图（零外部 HDR 文件）。
 *
 * 根因修复要点：
 * - 旧版只放几块纯色 Lightformer 在纯黑虚空里，金属反射到虚空成死黑、熄屏玻璃把
 *   面光源边界映成硬地平线。这里用 BackSide 连续渐变天穹球铺满虚拟空间（无纯黑区），
 *   Lightformer 使用自定义羽化 ShaderMaterial 以 alpha 渐变混入天穹，消除硬切边与黑晕；
 * - Lightformer 子树按 `preset` 记忆化：调强度/旋转/模糊不会重烘焙立方体贴图；
 * - drei `EnvironmentPortal` 在 children 不变时不重跑 `setEnvProps`，这里自行同步
 *   `environmentIntensity` / `backgroundIntensity` / 旋转 / 模糊，避免亮度与模糊参数失灵。
 */

import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import type { HdriPresetId } from '@/types/scene';
import { HDRI_CYC, HDRI_LIGHTFORMERS, type LightformerSpec } from './hdriPresets';
import { registerPoseApplier } from './canvasBridge';

const CYC_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CYC_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uNadir;
  uniform float uIntensity;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    vec3 upper = mix(uHorizon, uZenith, smoothstep(0.0, 0.85, max(y, 0.0)));
    vec3 col = mix(upper, uNadir, smoothstep(0.02, 0.78, max(-y, 0.0)));
    // 极缓的水平方位亮度差（模拟真实影棚一侧亮一侧柔暗），平滑无界线
    float az = 0.94 + 0.06 * dot(normalize(vec2(d.x, d.z) + vec2(1e-5)), vec2(-0.35, 0.94));
    gl_FragColor = vec4(col * (az * uIntensity), 1.0);
  }
`;

const LF_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LF_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uOpacity;
  uniform float uSoftness;
  uniform int uProfile;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float soft = clamp(uSoftness, 0.04, 0.98);
    float mask = 0.0;
    if (uProfile == 2) {
      // 圆形柔光：径向羽化
      mask = 1.0 - smoothstep(1.0 - soft, 1.0, length(p));
    } else if (uProfile == 1) {
      // 条形灯：横向柔和过渡，纵向保持长条高亮并在两端圆角式收软
      float wx = 1.0 - smoothstep(1.0 - soft, 1.0, abs(p.x));
      float wy = 1.0 - smoothstep(0.86, 1.0, abs(p.y));
      mask = wx * wy;
    } else {
      // 柔光箱：二维羽化，中心大面均匀发光
      float dx = 1.0 - smoothstep(1.0 - soft, 1.0, abs(p.x));
      float dy = 1.0 - smoothstep(1.0 - soft, 1.0, abs(p.y));
      mask = dx * dy;
    }
    gl_FragColor = vec4(uColor * uIntensity, clamp(mask * uOpacity, 0.0, 1.0));
  }
`;

function profileIndex(spec: LightformerSpec): number {
  if (spec.profile === 'radial' || (spec.profile !== 'box' && spec.profile !== 'strip' && spec.form === 'circle')) return 2;
  return spec.profile === 'strip' ? 1 : 0;
}

function createLightformerMaterial(spec: LightformerSpec): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: LF_VERTEX,
    fragmentShader: LF_FRAGMENT,
    // alpha 羽化混入背后的天穹球：边缘落到天穹色而不是黑色，杜绝光晕黑圈与硬地平线
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color(spec.color) },
      uIntensity: { value: spec.intensity },
      uOpacity: { value: spec.opacity ?? 1 },
      uSoftness: { value: spec.feather ?? 0.45 },
      uProfile: { value: profileIndex(spec) },
    },
  });
}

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
  /** 烘焙分辨率，默认 512 */
  resolution?: number;
}

export function HdriEnvironment({
  preset,
  intensity,
  rotation,
  background = false,
  backgroundBlur = 0,
  resolution = 512,
}: HdriEnvironmentProps) {
  const scene = useThree((s) => s.scene);
  const safeIntensity = Number.isFinite(intensity) ? Math.max(0, intensity) : 1;
  const blur = background ? THREE.MathUtils.clamp(backgroundBlur, 0, 1) : 0;
  const bgIntensity = background ? 1 : safeIntensity;

  const cycMaterial = useMemo(() => {
    const spec = HDRI_CYC[preset] ?? HDRI_CYC['studio-soft'];
    return new THREE.ShaderMaterial({
      vertexShader: CYC_VERTEX,
      fragmentShader: CYC_FRAGMENT,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uZenith: { value: new THREE.Color(spec.zenith) },
        uHorizon: { value: new THREE.Color(spec.horizon) },
        uNadir: { value: new THREE.Color(spec.nadir) },
        uIntensity: { value: spec.intensity },
      },
    });
  }, [preset]);

  useEffect(() => () => cycMaterial.dispose(), [cycMaterial]);

  const materials = useMemo(() => {
    const specs = HDRI_LIGHTFORMERS[preset] ?? HDRI_LIGHTFORMERS['studio-soft'];
    return specs.map(createLightformerMaterial);
  }, [preset]);

  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);

  // 整棵子树（含外层 Fragment）按 preset 记忆化：调强度/旋转/模糊时 children 引用不变，
  // 避免触发 EnvironmentPortal 的 [children] effect 重复烘焙立方体贴图与 PMREM。
  const envChildren = useMemo(() => {
    const specs = HDRI_LIGHTFORMERS[preset] ?? HDRI_LIGHTFORMERS['studio-soft'];
    return (
      <>
        <mesh renderOrder={-100} frustumCulled={false} raycast={() => null}>
          <sphereGeometry args={[40, 48, 32]} />
          <primitive object={cycMaterial} attach="material" />
        </mesh>
        {specs.map((lf, i) => (
          <Lightformer
            key={`${preset}-${i}`}
            form={lf.form}
            position={lf.position}
            scale={lf.scale}
            target={lf.target ?? [0, 0, 0]}
            renderOrder={i}
          >
            <primitive object={materials[i]} attach="material" />
          </Lightformer>
        ))}
      </>
    );
  }, [preset, cycMaterial, materials]);

  const rotRad = THREE.MathUtils.degToRad(rotation);
  const envRotation = useMemo<[number, number, number]>(() => [0, rotRad, 0], [rotRad]);

  // 同步强度 / 旋转 / 背景模糊（drei 在 children 记忆化后不会自动更新这些 scene 属性）
  useLayoutEffect(() => {
    scene.environmentIntensity = safeIntensity;
    scene.backgroundIntensity = bgIntensity;
    scene.environmentRotation.set(0, rotRad, 0);
    scene.backgroundRotation.set(0, rotRad, 0);
    scene.backgroundBlurriness = blur;
  }, [scene, safeIntensity, bgIntensity, rotRad, blur, background, preset, resolution]);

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
      backgroundBlurriness={blur}
      blur={blur}
      backgroundIntensity={bgIntensity}
      environmentIntensity={safeIntensity}
      environmentRotation={envRotation}
      backgroundRotation={envRotation}
    >
      {envChildren}
    </Environment>
  );
}
