/**
 * 后期处理链（S07 独占）
 *
 * `<EffectComposer multisampling={4}>` 内依次挂载：
 * Bloom → DepthOfField（按 camera.dofEnabled）→ ChromaticAberration（>0 时）
 * → Vignette（backdrop.vignette）→ Noise（backdrop.grain，OVERLAY）
 * → HueSaturation + BrightnessContrast → ToneMapping（ACES Filmic）
 *
 * 关键细节：
 * 1. EffectComposer 挂载时会把 `gl.toneMapping` 强制改为 `NoToneMapping`，
 *    因此必须在链尾补一个 ACES `ToneMapping` 效果，否则 `store.post.exposure`
 *    （写入 `gl.toneMappingExposure`）会完全失效、且高光直接硬裁切。
 * 2. postprocessing 的 saturation / contrast 量程为 -1..1（0 为原样），
 *    而 store 以 1 为原样，这里统一减 1 并夹紧，避免对比度趋近 1 时 shader 除零。
 * 3. 透明导出：上述效果的 shader 均保留 `inputColor.a`（DoF 使用
 *    `MULTIPLY_RGB_SET_ALPHA` 合成近远景散景，同样保 alpha），配合
 *    `gl.setClearAlpha(0)` 即可输出带透明通道的画面。
 * 4. composer 实例注册到 canvasBridge，使 `renderFrameAt` 逐帧导出与实时预览走同一条后期链。
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import {
  Bloom,
  BrightnessContrast,
  ChromaticAberration,
  DepthOfField,
  EffectComposer,
  HueSaturation,
  Noise,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode, type EffectComposer as EffectComposerImpl } from 'postprocessing';
import * as THREE from 'three';
import { useSceneStore } from '@/store/sceneStore';
import { registerComposer } from './canvasBridge';

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));
}

export function PostFX() {
  const post = useSceneStore((s) => s.post);
  const backdrop = useSceneStore((s) => s.backdrop);
  const camera = useSceneStore((s) => s.camera);
  const quality = useSceneStore((s) => s.quality);
  const exporting = useSceneStore((s) => s.exporting);
  const exportTransparent = useSceneStore((s) => s.exportSettings.transparent);

  const gl = useThree((s) => s.gl);
  const transparent = backdrop.mode === 'transparent' || (exporting && exportTransparent);

  // 透明模式确保清屏 alpha 为 0（StageRig 同样设置，这里保证 PostFX 单独使用时也正确）
  useEffect(() => {
    gl.setClearAlpha(transparent ? 0 : 1);
  }, [gl, transparent]);

  // 把 composer 注册到桥接层，供 renderFrameAt 调用
  const unregisterRef = useRef<(() => void) | null>(null);
  const handleComposerRef = useCallback((composer: EffectComposerImpl | null) => {
    unregisterRef.current?.();
    unregisterRef.current = composer ? registerComposer(composer) : null;
  }, []);
  useEffect(() => () => unregisterRef.current?.(), []);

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
  const showVignette = backdrop.vignette > 0.001;
  const showNoise = backdrop.grain > 0.001;

  return (
    <EffectComposer ref={handleComposerRef} multisampling={4}>
      {showBloom ? (
        <Bloom
          intensity={post.bloom}
          luminanceThreshold={post.bloomThreshold}
          luminanceSmoothing={0.25}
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

      {showVignette ? (
        <Vignette
          offset={0.3}
          darkness={clamp(backdrop.vignette * 0.95, 0, 1)}
          eskil={false}
        />
      ) : null}

      {showNoise ? (
        <Noise
          blendFunction={BlendFunction.OVERLAY}
          opacity={clamp(backdrop.grain * 1.4, 0, 1)}
        />
      ) : null}

      <HueSaturation hue={0} saturation={clamp(post.saturation - 1, -1, 1)} />
      <BrightnessContrast brightness={0} contrast={clamp(post.contrast - 1, -0.95, 0.95)} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
