/**
 * 全屏无缝背景球（S07 独占）
 *
 * 一颗始终跟随相机位置的大球，关闭深度测试与写入、以 renderOrder = -1000 最先绘制，
 * 锁死在视口上作为无限远无缝背景板：
 * - mode 0：纯色（支持透明度与关键帧动画）
 * - mode 1：线性渐变（任意色标，角度遵循 CSS linear-gradient 约定：0° 自下而上）
 * - mode 2：径向渐变（中心向最远角扩散，按视口宽高比校正为圆，对应 CSS radial-gradient circle）
 * - mode 3：图片背景（cover 适配视口 + 双环 17 抽样柔和模糊 + 透明度）
 *
 * 色彩管线根因修复：
 * PostFX 链尾使用 ACES Filmic 对全画面做色调映射，普通 ShaderMaterial 输出的线性色会被
 * ACES 再次压暗/偏色，导致背景 hex 色标与 CSS 预览条不一致（#e4e1da 被压成灰米色）。
 * 这里先算出目标显示色（含 uOpacity 预乘），再经 ACES 解析逆变换写回 HDR 线性值，
 * 经 PostFX ACES + sRGB 编码后精确还原用户选择的色标颜色。
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { BackdropState, GradientStop } from '@/types/scene';
import { registerPoseApplier } from './canvasBridge';

const MAX_STOPS = 8;

const VERTEX_SHADER = /* glsl */ `
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform int uMode;
  uniform vec3 uColor;
  uniform vec2 uResolution;
  uniform float uAngle;
  uniform int uStopCount;
  uniform vec3 uStopColors[${MAX_STOPS}];
  uniform float uStopPositions[${MAX_STOPS}];
  uniform float uOpacity;
  uniform sampler2D uMap;
  uniform float uImageAspect;
  uniform float uBlur;
  uniform float uExposure;
  uniform mat3 uAcesInputInv;
  uniform mat3 uAcesOutputInv;

  vec3 linearToSrgb(vec3 c) {
    c = max(c, vec3(0.0));
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  vec3 srgbToLinear(vec3 c) {
    c = max(c, vec3(0.0));
    vec3 lo = c / 12.92;
    vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
    return mix(lo, hi, step(vec3(0.04045), c));
  }

  // 与 Three.js ACESFilmicToneMapping 中 RRTAndODTFit 对应的逐通道解析逆函数
  vec3 rrtOdtFitInverse(vec3 y) {
    y = clamp(y, vec3(0.0005), vec3(0.995));
    vec3 a = vec3(1.0) - 0.983729 * y;
    vec3 b = 0.0245786 - 0.432951 * y;
    vec3 c = -0.000090537 - 0.238081 * y;
    vec3 disc = max(b * b - 4.0 * a * c, vec3(0.0));
    return (-b + sqrt(disc)) / (2.0 * a);
  }

  vec3 inverseAcesFilmic(vec3 targetLinear) {
    vec3 y1 = uAcesOutputInv * max(targetLinear, vec3(0.0));
    vec3 v = rrtOdtFitInverse(y1);
    vec3 x = uAcesInputInv * v;
    return clamp(max(x, vec3(0.0)) * (0.6 / max(uExposure, 1e-3)), vec3(0.0), vec3(64.0));
  }

  vec3 sampleGradient(float t) {
    if (uStopCount <= 1) return uStopColors[0];
    if (t <= uStopPositions[0]) return uStopColors[0];

    vec3 result = uStopColors[uStopCount - 1];
    for (int i = 0; i < ${MAX_STOPS - 1}; i++) {
      if (i >= uStopCount - 1) break;
      float p0 = uStopPositions[i];
      float p1 = uStopPositions[i + 1];
      if (t >= p0 && t <= p1) {
        float k = (p1 - p0) < 1e-5 ? 0.0 : (t - p0) / (p1 - p0);
        result = mix(uStopColors[i], uStopColors[i + 1], k);
        break;
      }
    }
    return result;
  }

  vec2 coverUv(vec2 uv, float screenAspect, float imgAspect) {
    vec2 s = screenAspect > imgAspect
      ? vec2(1.0, imgAspect / max(screenAspect, 1e-4))
      : vec2(screenAspect / max(imgAspect, 1e-4), 1.0);
    return (uv - 0.5) * s + 0.5;
  }

  vec3 sampleImage(vec2 uv, float screenAspect) {
    vec2 base = coverUv(uv, screenAspect, uImageAspect);
    if (uBlur <= 0.0005) {
      return texture2D(uMap, clamp(base, 0.001, 0.999)).rgb;
    }
    float r = uBlur * 0.055;
    vec2 aspectFix = vec2(1.0 / max(screenAspect, 1e-4), 1.0);
    vec3 acc = texture2D(uMap, clamp(base, 0.001, 0.999)).rgb * 2.0;
    float wSum = 2.0;

    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853981634;
      vec2 off = vec2(cos(a), sin(a)) * r * 0.45 * aspectFix;
      acc += texture2D(uMap, clamp(base + off, 0.001, 0.999)).rgb * 1.5;
      wSum += 1.5;
    }
    for (int j = 0; j < 8; j++) {
      float a = float(j) * 0.7853981634 + 0.3926990817;
      vec2 off = vec2(cos(a), sin(a)) * r * aspectFix;
      acc += texture2D(uMap, clamp(base + off, 0.001, 0.999)).rgb;
      wSum += 1.0;
    }
    return acc / wSum;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
    float screenAspect = uResolution.x / max(uResolution.y, 1.0);

    vec3 col = uColor;
    if (uMode == 1) {
      vec2 dir = vec2(sin(uAngle), cos(uAngle));
      vec2 p = (uv - 0.5) * vec2(screenAspect, 1.0);
      float maxProj = 0.5 * (abs(dir.x) * screenAspect + abs(dir.y));
      float t = clamp(dot(p, dir) / max(2.0 * maxProj, 1e-4) + 0.5, 0.0, 1.0);
      col = sampleGradient(t);
    } else if (uMode == 2) {
      vec2 p = (uv - 0.5) * vec2(screenAspect, 1.0);
      float maxR = 0.5 * length(vec2(screenAspect, 1.0));
      float t = clamp(length(p) / max(maxR, 1e-4), 0.0, 1.0);
      col = sampleGradient(t);
    } else if (uMode == 3) {
      col = sampleImage(uv, screenAspect);
    }

    // 先在显示 sRGB 域应用不透明度（premultipliedAlpha 画布要求预乘值），再转线性做 ACES 逆变换
    vec3 outSrgb = linearToSrgb(col) * uOpacity;
    vec3 outLinear = srgbToLinear(outSrgb);
    gl_FragColor = vec4(inverseAcesFilmic(outLinear), uOpacity);
  }
`;

function normalizeStops(stops: GradientStop[], fallback: string): { colors: THREE.Color[]; positions: number[]; count: number } {
  const sorted = [...stops]
    .filter((s) => typeof s.color === 'string')
    .sort((a, b) => a.position - b.position)
    .slice(0, MAX_STOPS);

  if (sorted.length === 0) {
    sorted.push({ id: 'fallback-0', color: fallback, position: 0 });
  }

  const colors: THREE.Color[] = [];
  const positions: number[] = [];
  for (let i = 0; i < MAX_STOPS; i++) {
    const s = sorted[Math.min(i, sorted.length - 1)];
    colors.push(new THREE.Color(s.color));
    positions.push(THREE.MathUtils.clamp(s.position, 0, 1));
  }
  return { colors, positions, count: sorted.length };
}

/** BackdropState.blur 兼容 0..1 归一化与 0..40px 滑杆量程（SceneBackdropSection max=40） */
function normalizeBlur(blur: number): number {
  if (!Number.isFinite(blur) || blur <= 0) return 0;
  return blur > 1 ? Math.min(blur / 40, 1) : Math.min(blur, 1);
}

export interface BackdropDomeProps {
  backdrop: BackdropState;
  /** mode 0 = 纯色（带透明度），1 = 线性渐变，2 = 径向渐变，3 = 图片 */
  shaderMode: 0 | 1 | 2 | 3;
  texture?: THREE.Texture | null;
  imageAspect?: number;
  /** 渲染图层（用于把背景球排除在接触阴影与地面反射之外） */
  layer?: number;
}

export function BackdropDome({
  backdrop,
  shaderMode,
  texture = null,
  imageAspect = 16 / 9,
  layer,
}: BackdropDomeProps) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const meshRef = useRef<THREE.Mesh>(null);
  const scratchBuf = useMemo(() => new THREE.Vector2(), []);

  const material = useMemo(() => {
    // GLSL mat3 与 Matrix3.fromArray 均为列主序，与 Three 内置 ACES 矩阵字面量一致
    const acesInInv = new THREE.Matrix3()
      .fromArray([0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777])
      .invert();
    const acesOutInv = new THREE.Matrix3()
      .fromArray([1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602])
      .invert();
    const stops = normalizeStops(backdrop.gradientStops, backdrop.color);
    return new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      side: THREE.BackSide,
      // 保持不透明队列：renderOrder = -1000 最先绘制，NoBlending 直接写入颜色与 alpha
      transparent: false,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uMode: { value: shaderMode },
        uColor: { value: new THREE.Color(backdrop.color) },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uAngle: { value: 0 },
        uStopCount: { value: stops.count },
        uStopColors: { value: stops.colors },
        uStopPositions: { value: stops.positions },
        uOpacity: { value: 1 },
        uMap: { value: null },
        uImageAspect: { value: 16 / 9 },
        uBlur: { value: 0 },
        uExposure: { value: 1 },
        uAcesInputInv: { value: acesInInv },
        uAcesOutputInv: { value: acesOutInv },
      },
    });
    // 材质实例只创建一次，后续全部通过 uniforms 增量更新
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => material.dispose(), [material]);

  useLayoutEffect(() => {
    if (layer !== undefined && meshRef.current) {
      meshRef.current.layers.set(layer);
    }
  }, [layer]);

  // 动画驱动：backdrop.opacity 关键帧直接写 uniform
  const baseOpacityRef = useRef(backdrop.opacity);
  baseOpacityRef.current = backdrop.opacity;
  useEffect(() => {
    return registerPoseApplier((pose) => {
      const next = THREE.MathUtils.clamp(pose.backdropOpacity ?? baseOpacityRef.current, 0, 1);
      if (material.uniforms.uOpacity.value !== next) {
        material.uniforms.uOpacity.value = next;
      }
    });
  }, [material]);

  // 同步背景参数到 uniforms
  useEffect(() => {
    const u = material.uniforms;
    u.uMode.value = shaderMode;
    (u.uColor.value as THREE.Color).set(backdrop.color);
    u.uAngle.value = THREE.MathUtils.degToRad(backdrop.gradientAngle);
    u.uOpacity.value = THREE.MathUtils.clamp(backdrop.opacity, 0, 1);

    const stops = normalizeStops(backdrop.gradientStops, backdrop.color);
    u.uStopCount.value = stops.count;
    const colorArr = u.uStopColors.value as THREE.Color[];
    const posArr = u.uStopPositions.value as number[];
    for (let i = 0; i < MAX_STOPS; i++) {
      colorArr[i].copy(stops.colors[i]);
      posArr[i] = stops.positions[i];
    }

    u.uMap.value = texture;
    u.uImageAspect.value = imageAspect > 0 ? imageAspect : 16 / 9;
    u.uBlur.value = normalizeBlur(backdrop.blur);
  }, [material, backdrop, shaderMode, texture, imageAspect]);

  // 背景球跟随相机；分辨率与曝光每帧从渲染器读取，保证导出改 DPR / 改曝光时即时精确对齐
  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.position.copy(camera.position);
    gl.getDrawingBufferSize(scratchBuf);
    const res = material.uniforms.uResolution.value as THREE.Vector2;
    if (res.x !== scratchBuf.x || res.y !== scratchBuf.y) res.copy(scratchBuf);
    material.uniforms.uExposure.value = gl.toneMappingExposure;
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
