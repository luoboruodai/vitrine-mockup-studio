/**
 * S11 `ui-panels` — 场景检查器「后期调色」区（辉光/色差/曝光/对比/饱和 + 暗角/颗粒）
 */

import type React from 'react';
import { useSceneStore } from '@/store/sceneStore';
import { Section, Slider } from '@/ui/kit';

export function ScenePostSection(): React.JSX.Element {
  const post = useSceneStore((s) => s.post);
  const backdrop = useSceneStore((s) => s.backdrop);
  const patchPost = useSceneStore((s) => s.patchPost);
  const patchBackdrop = useSceneStore((s) => s.patchBackdrop);

  return (
    <Section title="后期调色" defaultOpen={false}>
      <Slider
        label="辉光"
        value={post.bloom}
        min={0}
        max={2}
        step={0.01}
        format={(v) => v.toFixed(2)}
        onChange={(bloom) => patchPost({ bloom })}
      />
      <div
        title={post.bloom <= 0.001 ? '辉光大于 0 后可调阈值' : undefined}
        style={{ display: 'flex', flexDirection: 'column' }}
      >
        <Slider
          label="辉光阈值"
          value={post.bloomThreshold}
          min={0}
          max={1}
          step={0.01}
          disabled={post.bloom <= 0.001}
          format={(v) => v.toFixed(2)}
          onChange={(bloomThreshold) => patchPost({ bloomThreshold })}
        />
      </div>
      <Slider
        label="色差"
        value={post.chromaticAberration}
        min={0}
        max={0.02}
        step={0.0005}
        format={(v) => v.toFixed(4)}
        onChange={(chromaticAberration) => patchPost({ chromaticAberration })}
      />
      <Slider
        label="曝光"
        value={post.exposure}
        min={0.2}
        max={2.5}
        step={0.01}
        format={(v) => v.toFixed(2)}
        onChange={(exposure) => patchPost({ exposure })}
      />
      <Slider
        label="对比度"
        value={post.contrast}
        min={0.5}
        max={1.8}
        step={0.01}
        format={(v) => v.toFixed(2)}
        onChange={(contrast) => patchPost({ contrast })}
      />
      <Slider
        label="饱和度"
        value={post.saturation}
        min={0}
        max={2}
        step={0.01}
        format={(v) => v.toFixed(2)}
        onChange={(saturation) => patchPost({ saturation })}
      />
      <Slider
        label="暗角"
        value={backdrop.vignette}
        min={0}
        max={1}
        step={0.01}
        editScale={100}
        format={(v) => `${Math.round(v * 100)}%`}
        onChange={(vignette) => patchBackdrop({ vignette })}
      />
      <Slider
        label="胶片颗粒"
        value={backdrop.grain}
        min={0}
        max={0.4}
        step={0.005}
        editScale={250}
        format={(v) => `${Math.round((v / 0.4) * 100)}%`}
        onChange={(grain) => patchBackdrop({ grain })}
      />
    </Section>
  );
}
