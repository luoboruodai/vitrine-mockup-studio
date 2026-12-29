/**
 * S11 `ui-panels` — 展开态时间轴工具栏：属性打点 / 默认缓动（带曲线缩略） / 帧率 / 自动关键帧 / 清空轨道
 */

import { useMemo } from 'react';
import type React from 'react';
import { Diamond, Trash } from 'lucide-react';
import type { AnimatablePath, EasingId } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { EASING_IDS, EASING_META, EASINGS, upsertKeyframe } from '@/anim';
import { Toggle } from '@/ui/kit';
import { clamp, readPathValue } from '../animUtils';
import type { AnimatableOption } from '../animUtils';

const EASING_OPTIONS: { value: EasingId; label: string }[] = EASING_IDS.map((id) => ({
  value: id,
  label: EASING_META[id]?.zh ?? id,
}));

const FPS_OPTIONS = [
  { value: '24', label: '24 fps' },
  { value: '30', label: '30 fps' },
  { value: '60', label: '60 fps' },
];

/** 工具栏内联小曲线图标（含过冲安全边距，随缓动选择即时变化） */
function EasingSparkline({ id }: { id: EasingId }): React.JSX.Element {
  const d = useMemo(() => {
    const fn = EASINGS[id];
    const pts: string[] = [];
    for (let i = 0; i <= 32; i++) {
      const t = i / 32;
      const x = 1 + t * 18;
      const y = 14 - fn(t) * 11;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${Math.min(17, Math.max(1, y)).toFixed(2)}`);
    }
    return pts.join(' ');
  }, [id]);

  return (
    <svg width={20} height={16} viewBox="0 0 20 16" aria-hidden style={{ flexShrink: 0 }}>
      <line x1={1} y1={14} x2={19} y2={14} stroke="var(--af-line)" strokeWidth={1} />
      <line x1={1} y1={3} x2={19} y2={3} stroke="var(--af-line)" strokeWidth={1} />
      <path d={d} stroke="var(--af-accent)" strokeWidth={1.5} fill="none" strokeLinecap="round" />
    </svg>
  );
}

const SELECT_STYLE: React.CSSProperties = {
  height: 24,
  fontSize: 'var(--af-text-xs)',
};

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
    // Silent success：轨道区已立即出现关键帧菱形，不再弹 success toast
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 'var(--af-space-2)',
        padding: 'var(--af-space-2) var(--af-space-3)',
        borderBottom: '1px solid var(--af-line)',
      }}
    >
      <div style={{ width: 188 }}>
        <select
          className="af-select"
          aria-label="关键帧属性"
          value={animatable.some((o) => o.path === kfPath) ? kfPath : animatable[0]?.path ?? ''}
          style={SELECT_STYLE}
          onChange={(e) => onChangePath(e.target.value)}
        >
          {animatable.map((o) => (
            <option key={o.path} value={o.path}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        className="af-btn af-btn--primary af-btn--sm"
        disabled={animatable.length === 0}
        title="在当前播放头时间记录所选属性的关键帧"
        onClick={(e) => {
          handleAddKeyframe();
          e.currentTarget.blur();
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Diamond size={12} />
          打关键帧
        </span>
      </button>

      <div style={{ width: 1, height: 18, background: 'var(--af-line)', margin: '0 4px' }} />

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <span className="af-label" style={{ whiteSpace: 'nowrap' }}>缓动</span>
        <EasingSparkline id={simple.easing} />
        <div style={{ width: 104 }}>
          <select
            className="af-select"
            aria-label="默认缓动曲线"
            value={simple.easing}
            style={SELECT_STYLE}
            onChange={(e) =>
              patchTimeline({
                simple: { ...useSceneStore.getState().timeline.simple, easing: e.target.value as EasingId },
              })
            }
          >
            {EASING_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <span className="af-label" style={{ whiteSpace: 'nowrap' }}>帧率</span>
        <div style={{ width: 80 }}>
          <select
            className="af-select"
            aria-label="时间轴帧率"
            value={String(timeline.fps)}
            style={SELECT_STYLE}
            onChange={(e) => patchTimeline({ fps: Number(e.target.value) })}
          >
            {FPS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <Toggle
        label="自动关键帧"
        checked={timeline.autoKeyframe}
        onChange={(autoKeyframe) => patchTimeline({ autoKeyframe })}
      />

      {timeline.tracks.length > 0 && (
        <div style={{ marginLeft: 'auto' }}>
          <button
            type="button"
            className="af-icon-btn"
            title="清空全部轨道（可按 ⌘Z 撤销）"
            aria-label="清空全部轨道"
            onClick={(e) => {
              setTracks([]);
              e.currentTarget.blur();
              toast('已清空全部轨道（可按 ⌘Z 撤销）');
            }}
          >
            <Trash size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export type { AnimatablePath };
