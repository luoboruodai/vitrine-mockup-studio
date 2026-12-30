/**
 * 后期处理链（S07 独占）
 *
 * `<EffectComposer multisampling={4}>` 内依次挂载：
 * Bloom → DepthOfField（按 camera.dofEnabled）→ ChromaticAberration（>0 时）
 * → HueSaturation → ToneMapping（ACES Filmic，曝光读取 gl.toneMappingExposure）
 * → StudioFinish（sRGB 感知域：对比度 + 长宽比校正柔暗角 + 三角分布微颗粒）
 *
 * 根因修复要点：
 * 1. 旧版在 ToneMapping 前的线性 HDR 空间跑 OVERLAY Noise 和 Vignette，颗粒在暗部/亮部强度不一、
 *    暗角非线性过猛；现移到 ACES 之后的 sRGB 显示域处理，暗角按屏幕宽高比校正且曲线平滑。
 * 2. 颗粒改为固定像素哈希的三角分布噪声（无时间项）：画面不闪烁、视频导出帧间不跳动；
 *    默认 grain=0.008 时振幅约 ±0.65/255，只消除渐变断层（色带）不产生可见沙粒噪点。
 * 3. StudioFinish 常驻挂载、uniform 原地更新：拖动暗角/颗粒/对比度滑杆不再增删 Effect，
 *    避免每次跨 0 阈值触发 EffectPass 重建与整链着色器重编译卡顿。
 * 4. `gl.setClearAlpha(0)` 与 StageRig 保持一致，保证 ContactShadows 离屏 alpha 正确；
 *    所有效果保留 inputColor.a，透明导出 alpha 通道不被后期破坏。
 * 5. composer 实例注册到 canvasBridge，导出逐帧渲染与实时预览走同一条后期链。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import {
  Bloom,
  ChromaticAberration,
  DepthOfField,
  EffectComposer,
  HueSaturation,
  ToneMapping,
  wrapEffect,
} from '@react-three/postprocessing';
import {
  BlendFunction,
  Effect,
  ToneMappingMode,
  type EffectComposer as EffectComposerImpl,
} from 'postprocessing';
import * as THREE from 'three';
import { useSceneStore } from '@/store/sceneStore';
import { registerComposer } from './canvasBridge';

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));
}

const STUDIO_FINISH_FRAG = /* glsl */ `
  uniform float uVignette;
  uniform float uGrain;
  uniform float uContrast;

  float finishHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 c = max(inputColor.rgb, vec3(0.0));

    // 感知域对比度：uContrast = 1 时严格恒等
    if (abs(uContrast - 1.0) > 1e-4) {
      c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);
    }

    // 柔和镜头暗角：按屏幕宽高比校正为椭圆自然视场，边缘平滑过渡，无 smoothstep 反序问题
    if (uVignette > 0.0005 && inputColor.a > 0.001) {
      vec2 q = (uv - 0.5) * vec2(aspect, 1.0);
      float r = length(q) / max(0.5 * length(vec2(aspect, 1.0)), 1e-4);
      float falloff = smoothstep(0.32, 1.18, r);
      c *= 1.0 - uVignette * 0.55 * falloff * inputColor.a;
    }

    // 细腻三角分布颗粒：静态空间图案不闪烁，极弱量程下去除背景色带
    if (uGrain > 0.0002 && inputColor.a > 0.001) {
      vec2 px = floor(uv * resolution);
      float n = finishHash(px) + finishHash(px + vec2(17.13, 41.7)) - 1.0;
      float amp = uGrain * 0.32;
      c = clamp(c + n * amp, 0.0, 1.0);
    }

    outputColor = vec4(c, inputColor.a);
  }
`;

class StudioFinishEffectImpl extends Effect {
  constructor() {
    super('StudioFinishEffect', STUDIO_FINISH_FRAG, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ['uVignette', new THREE.Uniform(0)],
        ['uGrain', new THREE.Uniform(0)],
        ['uContrast', new THREE.Uniform(1)],
      ]),
    });
    // 声明在 sRGB 感知域处理：EffectPass 自动在前后插入 OETF / 逆变换
    this.inputColorSpace = THREE.SRGBColorSpace;
  }
}

const StudioFinish = wrapEffect(StudioFinishEffectImpl);

export function PostFX() {
  const post = useSceneStore((s) => s.post);
  const backdrop = useSceneStore((s) => s.backdrop);
  const camera = useSceneStore((s) => s.camera);
  const quality = useSceneStore((s) => s.quality);

  const gl = useThree((s) => s.gl);

  // 与 StageRig 统一 clearAlpha = 0（非透明背景由背景球或背景色写 alpha=1）
  useEffect(() => {
    gl.setClearColor(0x000000, 0);
    gl.setClearAlpha(0);
  }, [gl]);

  // 把 composer 注册到桥接层，供 renderFrameAt 调用
  const unregisterRef = useRef<(() => void) | null>(null);
  const handleComposerRef = useCallback((composer: EffectComposerImpl | null) => {
    unregisterRef.current?.();
    unregisterRef.current = composer ? registerComposer(composer) : null;
  }, []);
  useEffect(() => () => unregisterRef.current?.(), []);

  // 常驻收尾效果的 uniforms 原地更新（不重建 EffectPass、不重编译 shader）
  const finishRef = useRef<StudioFinishEffectImpl | null>(null);
  const vignette = clamp(backdrop.vignette, 0, 1);
  const grain = clamp(backdrop.grain, 0, 0.4);
  const contrastFactor = clamp(post.contrast, 0.5, 1.8);

  useLayoutEffect(() => {
    const effect = finishRef.current;
    if (!effect) return;
    effect.uniforms.get('uVignette')!.value = vignette;
    effect.uniforms.get('uGrain')!.value = grain;
    effect.uniforms.get('uContrast')!.value = contrastFactor;
  }, [vignette, grain, contrastFactor]);

  // 景深参数：光圈越小（f 值越低）景深越浅
  const focusDistance = Math.max(
    1,
    camera.focusDistance > 0
      ? camera.focusDistance
      : new THREE.Vector3(...camera.position).distanceTo(new THREE.Vector3(...camera.target)),
  );
  const aperture = clamp(camera.aperture, 0.7, 22);
  const focusRange = Math.max(4, focusDistance * 0.35 * (aperture / 2.8));
  const bokehScale = clamp(camera.bokehScale * (2.8 / aperture), 0.4, 12);
  const dofResolutionScale = quality === 'draft' ? 0.5 : quality === 'hd' ? 0.75 : 1;

  const caAmount = Math.max(0, post.chromaticAberration);
  const caOffset = useMemo(
    () => new THREE.Vector2(caAmount * 0.003, caAmount * 0.0015),
    [caAmount],
  );

  const showBloom = post.bloom > 0.001;
  const showChromatic = caAmount > 0.0001;

  return (
    <EffectComposer ref={handleComposerRef} multisampling={4}>
      {showBloom ? (
        <Bloom
          intensity={post.bloom}
          luminanceThreshold={post.bloomThreshold}
          luminanceSmoothing={0.28}
          mipmapBlur
          radius={0.72}
        />
      ) : null}

      {camera.dofEnabled ? (
        <DepthOfField
          focusDistance={focusDistance}
          focusRange={focusRange}
          bokehScale={bokehScale}
          resolutionScale={dofResolutionScale}
        />
      ) : null}

      {showChromatic ? (
        <ChromaticAberration
          offset={caOffset}
          radialModulation={false}
          modulationOffset={0}
        />
      ) : null}

      <HueSaturation hue={0} saturation={clamp(post.saturation - 1, -1, 1)} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <StudioFinish ref={finishRef} />
    </EffectComposer>
  );
}
