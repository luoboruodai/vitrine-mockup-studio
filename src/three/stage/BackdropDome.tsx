/**
 * 全屏背景球（S07 独占）
 *
 * 一颗始终跟随相机位置的大球（半径 400cm，远小于 far 平面），关闭深度测试与写入、
 * 以 renderOrder = -1000 最先绘制，等价于锁死在视口上的无限远背景板：
 * - mode 0：纯色（支持透明度）
 * - mode 1：线性渐变（任意数量色标，角度遵循 CSS linear-gradient 约定：0° 自下而上，180° 自上而下）
 * - mode 2：径向渐变（中心向四角扩散，按视口宽高比校正为正圆）
 * - mode 3：图片背景（cover 适配视口 + 13 抽样各向同性模糊 + 透明度）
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
    float r = uBlur * 0.045;
    vec2 aspectFix = vec2(1.0 / max(screenAspect, 1e-4), 1.0);
    vec3 acc = texture2D(uMap, clamp(base, 0.001, 0.999)).rgb * 4.0;
    float wSum = 4.0;

    // 内圈 8 抽样
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853981634;
      vec2 off = vec2(cos(a), sin(a)) * r * aspectFix;
      acc += texture2D(uMap, clamp(base + off, 0.001, 0.999)).rgb * 1.5;
      wSum += 1.5;
    }
    // 外圈 4 抽样（45° 偏移，填补内圈空隙）
    for (int j = 0; j < 4; j++) {
      float a = float(j) * 1.5707963268 + 0.7853981634;
      vec2 off = vec2(cos(a), sin(a)) * r * 2.0 * aspectFix;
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
      // 线性渐变：按 CSS 角度在宽高比校正后的平面上投影
      vec2 dir = vec2(sin(uAngle), cos(uAngle));
      vec2 p = (uv - 0.5) * vec2(screenAspect, 1.0);
      float maxProj = 0.5 * (abs(dir.x) * screenAspect + abs(dir.y));
      float t = clamp(dot(p, dir) / max(2.0 * maxProj, 1e-4) + 0.5, 0.0, 1.0);
      col = sampleGradient(t);
    } else if (uMode == 2) {
      // 径向渐变：中心到四角
      vec2 p = (uv - 0.5) * vec2(screenAspect, 1.0);
      float maxR = 0.5 * length(vec2(screenAspect, 1.0));
      float t = clamp(length(p) / max(maxR, 1e-4), 0.0, 1.0);
      col = sampleGradient(t);
    } else if (uMode == 3) {
      col = sampleImage(uv, screenAspect);
    }

    gl_FragColor = vec4(col, uOpacity);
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

/** BackdropState.blur 兼容 0..1 归一化与 0..20px 两种滑杆量程 */
function normalizeBlur(blur: number): number {
  if (!Number.isFinite(blur) || blur <= 0) return 0;
  return blur > 1 ? Math.min(blur / 20, 1) : Math.min(blur, 1);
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
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const meshRef = useRef<THREE.Mesh>(null);

  const material = useMemo(() => {
    const stops = normalizeStops(backdrop.gradientStops, backdrop.color);
    return new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      side: THREE.BackSide,
      // 必须为 false：Three.js 的 renderOrder 只在「不透明队列」与「透明队列」内部各自排序，
      // 若置 true 则背景球会被归入透明队列、排在所有不透明模型之后绘制，配合 depthTest:false
      // 会把整个场景盖死。置 false 后进入不透明队列，renderOrder = -1000 保证它最先绘制，
      // NoBlending 直接把 (col, uOpacity) 写入帧缓冲（透明导出同样正确）。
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

  // 动画驱动：backdrop.opacity 关键帧直接写 uniform（S09 在 EvaluatedPose 中以可选字段补齐）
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

  // 分辨率跟随绘图缓冲（物理像素，与 gl_FragCoord 对齐）
  useEffect(() => {
    const buf = new THREE.Vector2();
    gl.getDrawingBufferSize(buf);
    (material.uniforms.uResolution.value as THREE.Vector2).copy(buf);
  }, [gl, material, size.width, size.height, dpr]);

  // 背景球始终跟随相机，保证任何机位下都完整铺满视口
  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.position.copy(camera.position);
  });

  return (
    <mesh
      ref={meshRef}
      material={material}
      renderOrder={-1000}
      frustumCulled={false}
      raycast={() => null}
    >
      <sphereGeometry args={[400, 48, 32]} />
    </mesh>
  );
}
