/**
 * 程序化环境光与环境背景组件（第 1 席 · 环境光照独占）
 *
 * 1. IBL：`<Environment resolution={...} frames={1}>` 把「无缝影棚天穹球 + 扩散布柔光箱 + 黑旗负补光 + 轮廓条光」
 *    烘焙为 HDR 立方体贴图写入 `scene.environment`。
 * 2. 环境作背景：不依赖 drei `<Environment background>` 的 `scene.background` 写入/cleanup 时序，
 *    也不依赖 `WebGLBackground` 对 `backgroundBlurriness` 的 PMREM 分支切换；而是由 `StageRig` 统一接管
 *    `scene.background`，本组件额外挂载一颗主场景层背景穹顶（`EnvBackgroundDome`）：
 *    - 直接读取 `<Environment>` 烘焙好的 `scene.environment`（灯光已验证同源），经自有 `PMREMGenerator`
 *      生成 GGX 预滤波 PMREM（mip 0 为锐利环境，最高 mip 为积分柔光）；
 *    - 背景模糊通过着色器 `textureLod` 对 LOD 连续插值（`uBlur` 0→1 对应 `0→uMaxLod`），拖动零重烘焙、逐帧平滑；
 *    - 负补光黑旗与扩散布高光渐变与金属/玻璃反射同源，背景与光影完全一致。
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import type { HdriPresetId } from '@/types/scene';
import { HDRI_CYC, HDRI_LIGHTFORMERS, type LightformerSpec } from './hdriPresets';
import {
  getServerStageRestoreEpoch,
  getStageRestoreEpoch,
  isStageContextLost,
  registerPoseApplier,
  subscribeStageContext,
} from './canvasBridge';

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
  uniform vec3 uGlowColor;
  uniform vec3 uGlowDir;
  uniform float uGlowStrength;
  uniform float uGlowSharpness;
  uniform float uAzimuth;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    vec3 upper = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.82, max(y, 0.0)), 1.1));
    vec3 col = mix(upper, uNadir, smoothstep(0.02, 0.82, max(-y, 0.0)));
    // 水平方位明暗偏向：主光侧略亮、负补光侧略暗，消除均匀灰底
    float az = 1.0 + uAzimuth * dot(normalize(vec2(d.x, d.z) + vec2(1e-5)), vec2(-0.82, 0.57));
    col *= az;
    // 背墙柔光池（影棚背景灯打出的径向光晕）：作为环境背景时层次自然，同时参与金属反射
    float pool = pow(max(dot(d, normalize(uGlowDir)), 0.0), max(uGlowSharpness, 1.0));
    col += uGlowColor * (pool * uGlowStrength);
    gl_FragColor = vec4(max(col * uIntensity, vec3(0.0)), 1.0);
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
  uniform float uFalloff;
  uniform int uProfile;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float soft = clamp(uSoftness, 0.03, 0.98);
    float mask = 0.0;
    if (uProfile == 3) {
      // 负补光黑旗：植绒面均匀吸光，边缘干净仅留窄羽化
      float feather = min(soft, 0.35);
      float wx = 1.0 - smoothstep(1.0 - feather, 1.0, abs(p.x));
      float wy = 1.0 - smoothstep(1.0 - feather, 1.0, abs(p.y));
      mask = wx * wy;
    } else if (uProfile == 2) {
      // 圆形柔光箱：径向扩散衰减 + 外圈羽化
      float r = length(p);
      float edge = 1.0 - smoothstep(1.0 - soft, 1.0, r);
      float fall = mix(1.0, pow(max(1.0 - r * r * 0.92, 0.0), 1.5), uFalloff);
      mask = edge * fall;
    } else if (uProfile == 1) {
      // 条形柔光箱：横向高光脊线中心亮、两侧扩散布滚降，纵向两端收软
      float wx = 1.0 - smoothstep(1.0 - soft, 1.0, abs(p.x));
      float wy = 1.0 - smoothstep(0.82, 1.0, abs(p.y));
      float ridge = mix(1.0, pow(max(1.0 - p.x * p.x, 0.0), 1.35), uFalloff);
      mask = wx * wy * ridge;
    } else {
      // 矩形柔光箱扩散布：二维羽化 + 中心灯管亮斑向四角渐降
      float dx = 1.0 - smoothstep(1.0 - soft, 1.0, abs(p.x));
      float dy = 1.0 - smoothstep(1.0 - soft, 1.0, abs(p.y));
      float r2 = min(dot(p, p) * 0.5, 1.0);
      float diffusion = mix(1.0, pow(max(1.0 - r2 * 0.88, 0.0), 1.45), uFalloff);
      mask = dx * dy * diffusion;
    }
    gl_FragColor = vec4(uColor * uIntensity, clamp(mask * uOpacity, 0.0, 1.0));
  }
`;

const ENV_BG_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ENV_BG_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform samplerCube uEnvMap;
  uniform float uBlur;
  uniform float uMaxLod;
  uniform float uRawMode;
  uniform float uIntensity;
  uniform mat3 uRotMatrix;
  varying vec3 vWorldPos;

  void main() {
    vec3 d = normalize(vWorldPos - cameraPosition);
    vec3 dir = normalize(uRotMatrix * d);
    float b = clamp(uBlur, 0.0, 1.0);
    vec3 col = vec3(0.0);
    if (uRawMode > 0.5) {
      // 兜底路径（未生成 PMREM 时直接采样原始立方体贴图 + 切平面螺旋多抽样渐进模糊）
      float radius = b * b * 0.55;
      if (radius <= 0.0005) {
        col = textureCube(uEnvMap, dir).rgb;
      } else {
        vec3 up = abs(dir.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 tx = normalize(cross(up, dir));
        vec3 ty = cross(dir, tx);
        vec3 acc = vec3(0.0);
        for (int i = 0; i < 16; i++) {
          float fi = float(i);
          float r = sqrt((fi + 0.5) / 16.0) * radius;
          float a = fi * 2.39996323;
          vec3 sampleDir = normalize(dir + (tx * cos(a) + ty * sin(a)) * r);
          acc += textureCube(uEnvMap, sampleDir).rgb;
        }
        col = acc / 16.0;
      }
    } else {
      // PMREM 连续 mip 插值：0% 完全锐利，100% 对应粗糙度 1 的积分柔光
      col = textureLod(uEnvMap, dir, uMaxLod * b).rgb;
    }
    gl_FragColor = vec4(max(col * uIntensity, vec3(0.0)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function profileIndex(spec: LightformerSpec): number {
  if (spec.profile === 'flag') return 3;
  if (spec.profile === 'radial' || (spec.profile !== 'box' && spec.profile !== 'strip' && spec.form === 'circle')) return 2;
  return spec.profile === 'strip' ? 1 : 0;
}

function defaultFalloff(spec: LightformerSpec): number {
  if (spec.falloff !== undefined) return THREE.MathUtils.clamp(spec.falloff, 0, 1);
  if (spec.profile === 'flag') return 0;
  if (spec.profile === 'strip') return 0.55;
  if (spec.profile === 'radial') return 0.5;
  return 0.55;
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
      uFalloff: { value: defaultFalloff(spec) },
      uProfile: { value: profileIndex(spec) },
    },
  });
}

interface EnvBackgroundDomeProps {
  cubeTexture: THREE.Texture;
  pmremVersion: number;
  blur: number;
  rotation: number;
  layer?: number;
  intensity: number;
}

/** 环境作背景专用穹顶：不透明队列最先绘制、不写深度，只进入主相机图层，不污染接触阴影与镜面反射通道 */
function EnvBackgroundDome({
  cubeTexture,
  pmremVersion,
  blur,
  rotation,
  layer,
  intensity,
}: EnvBackgroundDomeProps) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const restoreEpoch = useSyncExternalStore(
    subscribeStageContext,
    getStageRestoreEpoch,
    getServerStageRestoreEpoch,
  );
  const meshRef = useRef<THREE.Mesh>(null);
  const pmremGenRef = useRef<THREE.PMREMGenerator | null>(null);
  const pmremGenEpochRef = useRef<number>(-1);
  const pmremTargetRef = useRef<THREE.WebGLCubeRenderTarget | null>(null);
  const baseRotRadRef = useRef(THREE.MathUtils.degToRad(rotation));
  baseRotRadRef.current = THREE.MathUtils.degToRad(rotation);

  const material = useMemo(() => {
    const m = new THREE.Matrix3();
    return new THREE.ShaderMaterial({
      vertexShader: ENV_BG_VERTEX,
      fragmentShader: ENV_BG_FRAGMENT,
      side: THREE.BackSide,
      transparent: false,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
      uniforms: {
        uEnvMap: { value: null },
        uBlur: { value: 0 },
        uMaxLod: { value: 0 },
        uRawMode: { value: 0 },
        uIntensity: { value: 1 },
        uRotMatrix: { value: m },
      },
    });
  }, []);

  useEffect(() => {
    return () => {
      material.dispose();
      pmremTargetRef.current?.dispose();
      pmremTargetRef.current = null;
      pmremGenRef.current?.dispose();
      pmremGenRef.current = null;
    };
  }, [material]);

  useLayoutEffect(() => {
    if (layer !== undefined && meshRef.current) {
      meshRef.current.layers.set(layer);
    }
    meshRef.current?.position.copy(camera.position);
  }, [layer, camera]);

  // 从 <Environment> 已烘焙的立方体贴图生成 GGX PMREM（与灯光同源）；仅在贴图或烘焙版本变化时重算
  useLayoutEffect(() => {
    const u = material.uniforms;
    // 上下文丢失期间禁止烘焙：否则 fromCubemap 内的 renderer.render 被 Three 跳过，
    // 却生成空 RenderTarget 并替换掉最后一张有效 PMREM，恢复后背景永久死黑
    if (isStageContextLost(gl)) return;
    try {
      // 上下文恢复后旧 PMREMGenerator 内部缓存的 _sourceTarget 已失效，连同材质一并释放重建
      if (pmremGenRef.current && pmremGenEpochRef.current !== restoreEpoch) {
        pmremGenRef.current.dispose();
        pmremGenRef.current = null;
      }
      if (!pmremGenRef.current) {
        pmremGenRef.current = new THREE.PMREMGenerator(gl);
        pmremGenEpochRef.current = restoreEpoch;
      }
      const nextTarget = pmremGenRef.current.fromCubemap(cubeTexture as THREE.CubeTexture);
      // 新目标生成成功后再释放上一份目标，避免切换途中闪空
      pmremTargetRef.current?.dispose();
      pmremTargetRef.current = nextTarget;
      u.uEnvMap.value = nextTarget.texture;
      u.uMaxLod.value = Math.max(0, (nextTarget.texture.mipmaps?.length ?? 1) - 1);
      u.uRawMode.value = 0;
    } catch {
      pmremTargetRef.current?.dispose();
      pmremTargetRef.current = null;
      u.uEnvMap.value = cubeTexture;
      u.uMaxLod.value = 0;
      u.uRawMode.value = 1;
    }
  }, [gl, material, cubeTexture, pmremVersion, restoreEpoch]);

  useLayoutEffect(() => {
    material.uniforms.uBlur.value = THREE.MathUtils.clamp(blur, 0, 1);
  }, [material, blur]);

  useLayoutEffect(() => {
    material.uniforms.uIntensity.value = Number.isFinite(intensity) ? intensity : 1;
  }, [material, intensity]);

  useEffect(() => {
    const applyRot = (rad: number) => {
      const mat4 = new THREE.Matrix4().makeRotationY(rad);
      (material.uniforms.uRotMatrix.value as THREE.Matrix3).setFromMatrix4(mat4).transpose();
    };
    applyRot(baseRotRadRef.current);
    return registerPoseApplier((pose) => {
      const rad = pose.envRotation !== undefined ? THREE.MathUtils.degToRad(pose.envRotation) : baseRotRadRef.current;
      applyRot(rad);
    });
  }, [material, rotation]);

  useFrame(() => {
    if (meshRef.current) meshRef.current.position.copy(camera.position);
  });

  return (
    <mesh
      ref={meshRef}
      material={material}
      renderOrder={-1000}
      frustumCulled={false}
      raycast={() => null}
    >
      <sphereGeometry args={[10, 32, 16]} />
    </mesh>
  );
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
  /** 环境背景球所在渲染图层（排除接触阴影与镜面反射通道） */
  layer?: number;
}

export function HdriEnvironment({
  preset,
  intensity,
  rotation,
  background = false,
  backgroundBlur = 0.35,
  resolution = 512,
  layer,
}: HdriEnvironmentProps) {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const restoreEpoch = useSyncExternalStore(
    subscribeStageContext,
    getStageRestoreEpoch,
    getServerStageRestoreEpoch,
  );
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
        uGlowColor: { value: new THREE.Color(spec.glowColor ?? '#ffffff') },
        uGlowDir: { value: new THREE.Vector3(...(spec.glowDir ?? [0, 0.15, -1])) },
        uGlowStrength: { value: spec.glowStrength ?? 0 },
        uGlowSharpness: { value: spec.glowSharpness ?? 5 },
        uAzimuth: { value: spec.azimuth ?? 0.06 },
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

  // <Environment> 的 useLayoutEffect（子组件优先）先把烘焙结果写入 scene.environment，这里再捕获贴图引用供背景穹顶使用。
  // 依赖包含 preset / resolution / restoreEpoch：既覆盖预设与分辨率切换，也覆盖上下文恢复后的强制重烘焙，
  // 保证背景穹顶与 IBL 读取的始终是同一次新烘焙结果，绝不引用已释放的旧 FBO 贴图。
  const [envBake, setEnvBake] = useState<{
    tex: THREE.Texture;
    version: number;
    preset: HdriPresetId;
    resolution: number;
    restoreEpoch: number;
  } | null>(null);
  useLayoutEffect(() => {
    if (isStageContextLost(gl)) return;
    const env = scene.environment;
    if (env && (env as THREE.Texture).isTexture) {
      const tex = env as THREE.Texture;
      const version = tex.pmremVersion ?? 0;
      setEnvBake((prev) =>
        prev &&
        prev.tex === tex &&
        prev.version === version &&
        prev.preset === preset &&
        prev.resolution === resolution &&
        prev.restoreEpoch === restoreEpoch
          ? prev
          : { tex, version, preset, resolution, restoreEpoch },
      );
    }
  }, [scene, gl, preset, resolution, background, restoreEpoch]);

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
    <>
      {/* key 绑定 preset + resolution + restoreEpoch：
          1) 每次切预设都使用全新的 WebGLCubeRenderTarget 与全新 PMREM（避开 drei EnvironmentPortal 复用 fbo
             导致 Three WebGLEnvironments 复用旧 renderTarget / 旧 mipmaps 长度、以及重烘焙分支缓存命中问题），
             旧 fbo 随卸载 cleanup 执行 fbo.dispose()，并通过 dispose 事件连带释放 Three 缓存的 PMREM RenderTarget；
          2) 上下文恢复（restoreEpoch 变化）必定重新执行 CubeCamera.update 烘焙，修复 frames={1} 恢复后不补烘焙的黑环境；
          3) 不触碰外层 <Canvas> 与主画布 DOM，纯虚拟空间重挂载，主画面无清屏黑闪。 */}
      <Environment
        key={`${preset}:${resolution}:${restoreEpoch}`}
        resolution={resolution}
        frames={1}
        background={background}
        backgroundBlurriness={blur}
        backgroundIntensity={bgIntensity}
        environmentIntensity={safeIntensity}
        environmentRotation={envRotation}
        backgroundRotation={envRotation}
      >
        {envChildren}
      </Environment>
      {background && envBake && (
        <EnvBackgroundDome
          cubeTexture={envBake.tex}
          pmremVersion={envBake.version}
          blur={blur}
          rotation={rotation}
          layer={layer}
          intensity={bgIntensity}
        />
      )}
    </>
  );
}
