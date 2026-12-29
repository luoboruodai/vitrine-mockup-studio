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

export function TimelineDock(): React.JSX.Element {
  const hudHidden = useSceneStore((s) => s.hudHidden);
  const expanded = useSceneStore((s) => s.timelineExpanded);
  const sidebarOpen = useSceneStore((s) => s.sidebarOpen);
  const inspectorOpen = useSceneStore((s) => s.inspectorOpen);
  const objects = useSceneStore((s) => s.objects);
  const textLayers = useSceneStore((s) => s.textLayers);
  const setUI = useSceneStore((s) => s.setUI);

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
  };

  const timelineOpen = expanded && !hudHidden;
  const layerStyle = {
    '--af-timeline-left-space': sidebarOpen ? 'var(--af-sidebar-w)' : '0px',
    '--af-timeline-right-space': inspectorOpen ? 'var(--af-inspector-w)' : '0px',
  } as React.CSSProperties;

  return (
    <>
      <div className="af-timeline-layer" style={layerStyle}>
        <section
          className="af-timeline"
          data-open={timelineOpen}
          aria-hidden={!timelineOpen}
          inert={!timelineOpen}
          aria-label="高级时间轴"
        >
          <TimelineToolbar animatable={animatable} kfPath={kfPath} onChangePath={setKfPath} />
          <TimelineTracks />
        </section>
      </div>

      <div className="af-hud-bottom-shell" data-open={!hudHidden} inert={hudHidden}>
        <PlaybackCapsule
          expanded={expanded}
          motionPresets={motionPresets}
          onApplyMotion={applyMotionPreset}
          onToggleExpand={() => setUI({ timelineExpanded: !expanded })}
        />
      </div>
    </>
  );
}
