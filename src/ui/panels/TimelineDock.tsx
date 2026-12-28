/**
 * S11 `ui-panels` — 底部胶囊 HUD + 可展开高级时间轴（编排层）
 *
 * 收起态见 `timeline/PlaybackCapsule.tsx`；
 * 展开态工具栏见 `timeline/TimelineToolbar.tsx`，轨道区见 `timeline/TimelineTracks.tsx`。
 */

import { useMemo, useState } from 'react';
import type React from 'react';
import { useSceneStore } from '@/store/sceneStore';
import { MOTION_PRESETS } from '@/anim';
import { listAnimatablePaths } from './animUtils';
import { PlaybackCapsule } from './timeline/PlaybackCapsule';
import { TimelineToolbar } from './timeline/TimelineToolbar';
import { TimelineTracks } from './timeline/TimelineTracks';

export function TimelineDock(): React.JSX.Element | null {
  const hudHidden = useSceneStore((s) => s.hudHidden);
  const expanded = useSceneStore((s) => s.timelineExpanded);
  const objects = useSceneStore((s) => s.objects);
  const textLayers = useSceneStore((s) => s.textLayers);
  const setUI = useSceneStore((s) => s.setUI);
  const toast = useSceneStore((s) => s.toast);

  const [kfPath, setKfPath] = useState<string>('camera.position');

  const motionPresets = useMemo(
    () => (Array.isArray(MOTION_PRESETS) ? MOTION_PRESETS : []),
    [],
  );

  const animatable = useMemo(
    () => listAnimatablePaths(useSceneStore.getState()),
    // objects / textLayers / expanded 变化时刷新可选属性列表
    [objects, textLayers, expanded],
  );

  if (hudHidden) return null;

  const applyMotionPreset = (id: string) => {
    const preset = motionPresets.find((p) => p.id === id);
    if (!preset) return;
    const st = useSceneStore.getState();
    const built = preset.build(st);
    st.setTracks(built);
    st.patchTimeline({
      duration: preset.duration,
      simple: { ...st.timeline.simple, enabled: false },
    });
    st.setPlayhead(0);
    const kfCount = built.reduce((n, t) => n + t.keyframes.length, 0);
    toast(`已应用运镜「${preset.nameZh}」：${built.length} 条轨道 / ${kfCount} 个关键帧`, 'success');
  };

  return (
    <>
      {expanded && (
        <section
          className="af-timeline"
          aria-label="高级时间轴"
          style={{
            position: 'fixed',
            left: '50%',
            transform: 'translateX(-50%)',
            bottom: 62,
            width: 'min(880px, calc(100vw - 32px))',
            zIndex: 30,
            borderRadius: 'var(--af-radius-lg)',
            border: '1px solid var(--af-line-strong)',
            background: 'var(--af-surface)',
            boxShadow: 'var(--af-shadow-hud)',
            overflow: 'hidden',
          }}
        >
          <TimelineToolbar animatable={animatable} kfPath={kfPath} onChangePath={setKfPath} />
          <TimelineTracks />
        </section>
      )}

      <PlaybackCapsule
        expanded={expanded}
        motionPresets={motionPresets}
        onApplyMotion={applyMotionPreset}
        onToggleExpand={() => setUI({ timelineExpanded: !expanded })}
      />
    </>
  );
}
