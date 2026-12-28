/**
 * S11 `ui-panels` — 展开态时间轴工具栏：属性打点 / 缓动 / 帧率 / 自动关键帧 / 清空轨道
 */

import type React from 'react';
import { Diamond, Trash } from 'lucide-react';
import type { AnimatablePath, EasingId } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { EASING_LABELS, upsertKeyframe } from '@/anim';
import { Button, IconButton, SelectField, Toggle } from '@/ui/kit';
import { EASING_FALLBACK_LABELS } from '../constants';
import { clamp, formatSeconds, readPathValue } from '../animUtils';
import type { AnimatableOption } from '../animUtils';

const EASING_OPTIONS = (Object.keys(EASING_FALLBACK_LABELS) as EasingId[]).map((id) => {
  const dict = EASING_LABELS as Partial<Record<EasingId, string>> | undefined;
  return { value: id, label: dict?.[id] ?? EASING_FALLBACK_LABELS[id] };
});

const FPS_OPTIONS = [
  { value: '24', label: '24 fps' },
  { value: '30', label: '30 fps' },
  { value: '60', label: '60 fps' },
];

export function TimelineToolbar({
  animatable,
  kfPath,
  onChangePath,
}: {
  animatable: AnimatableOption[];
  kfPath: string;
  onChangePath: (path: string) => void;
}): React.JSX.Element {
  const timeline = useSceneStore((s) => s.timeline);
  const patchTimeline = useSceneStore((s) => s.patchTimeline);
  const setTracks = useSceneStore((s) => s.setTracks);
  const toast = useSceneStore((s) => s.toast);
  const { simple } = timeline;

  const handleAddKeyframe = () => {
    const st = useSceneStore.getState();
    const opt = animatable.find((o) => o.path === kfPath) ?? animatable[0];
    if (!opt) {
      toast('当前没有可打关键帧的属性', 'error');
      return;
    }
    const value = readPathValue(st, opt.path);
    if (value === null) {
      toast('无法读取该属性的当前值', 'error');
      return;
    }
    const time = clamp(st.playhead, 0, st.timeline.duration);
    const next = upsertKeyframe(st.timeline.tracks, opt.path, opt.label, {
      time,
      value,
      easing: st.timeline.simple.easing,
    });
    setTracks(next);
    toast(`已在 ${formatSeconds(time)} 为「${opt.label}」打关键帧`, 'success');
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
        padding: '8px 10px',
        borderBottom: '1px solid var(--af-line)',
      }}
    >
      <div style={{ width: 190 }}>
        <SelectField
          value={animatable.some((o) => o.path === kfPath) ? kfPath : animatable[0]?.path ?? ''}
          options={animatable.map((o) => ({ value: o.path, label: `${o.group} · ${o.label}` }))}
          onChange={(v) => onChangePath(v)}
        />
      </div>
      <Button size="sm" variant="primary" onClick={handleAddKeyframe}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Diamond size={12} />
          在当前时间打关键帧
        </span>
      </Button>

      <div style={{ width: 1, height: 18, background: 'var(--af-line)', margin: '0 2px' }} />

      <div style={{ width: 128 }}>
        <SelectField
          value={simple.easing}
          options={EASING_OPTIONS}
          onChange={(v) => patchTimeline({ simple: { ...simple, easing: v as EasingId } })}
        />
      </div>
      <div style={{ width: 76 }}>
        <SelectField
          value={String(timeline.fps)}
          options={FPS_OPTIONS}
          onChange={(v) => patchTimeline({ fps: Number(v) })}
        />
      </div>

      <Toggle
        label="自动关键帧"
        checked={timeline.autoKeyframe}
        onChange={(autoKeyframe) => {
          patchTimeline({ autoKeyframe });
          toast(autoKeyframe ? '自动关键帧已开启' : '自动关键帧已关闭');
        }}
      />

      {timeline.tracks.length > 0 && (
        <div style={{ marginLeft: 'auto' }}>
          <IconButton
            title="清空全部轨道"
            onClick={() => {
              setTracks([]);
              toast('已清空全部关键帧轨道');
            }}
          >
            <Trash size={14} />
          </IconButton>
        </div>
      )}
    </div>
  );
}

export type { AnimatablePath };
