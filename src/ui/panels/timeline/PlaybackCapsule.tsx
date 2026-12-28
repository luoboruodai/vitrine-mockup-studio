/**
 * S11 `ui-panels` — 底部收起态胶囊：动画开关 / 运镜预设 / 起始结束 / 播放 / 时长 / 展开
 */

import { useEffect, useState } from 'react';
import type React from 'react';
import { ChevronDown, ChevronUp, Pause, Play, Repeat, RotateCcw, X } from 'lucide-react';
import type { MotionPreset } from '@/anim';
import { useSceneStore } from '@/store/sceneStore';
import { IconButton, SelectField } from '@/ui/kit';
import { clamp, formatSeconds } from '../animUtils';

const divider: React.CSSProperties = {
  width: 1,
  height: 18,
  background: 'var(--af-line)',
  margin: '0 4px',
  flexShrink: 0,
};

const dotStyle = (recorded: boolean): React.CSSProperties => ({
  width: 6,
  height: 6,
  borderRadius: '50%',
  background: recorded ? 'var(--af-accent)' : 'transparent',
  border: recorded ? 'none' : '1px solid var(--af-text-mute)',
  flexShrink: 0,
});

/** 独立订阅 playhead，避免高频刷新整个胶囊 */
function PlayheadReadout(): React.JSX.Element {
  const playhead = useSceneStore((s) => s.playhead);
  return (
    <span
      style={{
        fontFamily: 'var(--af-font-mono)',
        fontSize: 11.5,
        color: 'var(--af-accent)',
        minWidth: 52,
        textAlign: 'right',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {formatSeconds(playhead)}
    </span>
  );
}

function DurationField(): React.JSX.Element {
  const duration = useSceneStore((s) => s.timeline.duration);
  const patchTimeline = useSceneStore((s) => s.patchTimeline);
  const setPlayhead = useSceneStore((s) => s.setPlayhead);
  const [draft, setDraft] = useState(String(duration));

  useEffect(() => setDraft(String(duration)), [duration]);

  const commit = () => {
    const n = Number(draft);
    if (!Number.isFinite(n)) {
      setDraft(String(duration));
      return;
    }
    const next = clamp(Math.round(n * 10) / 10, 0.5, 30);
    patchTimeline({ duration: next });
    if (useSceneStore.getState().playhead > next) setPlayhead(next);
    setDraft(String(next));
  };

  return (
    <input
      className="af-input"
      type="number"
      min={0.5}
      max={30}
      step={0.5}
      value={draft}
      title="动画总时长（秒）"
      aria-label="动画总时长（秒）"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setDraft(String(duration));
      }}
      style={{
        width: 52,
        height: 24,
        padding: '0 6px',
        fontSize: 11.5,
        fontFamily: 'var(--af-font-mono)',
        textAlign: 'center',
      }}
    />
  );
}

export function PlaybackCapsule({
  expanded,
  motionPresets,
  onApplyMotion,
  onToggleExpand,
}: {
  expanded: boolean;
  motionPresets: MotionPreset[];
  onApplyMotion: (id: string) => void;
  onToggleExpand: () => void;
}): React.JSX.Element {
  const timeline = useSceneStore((s) => s.timeline);
  const setPlaying = useSceneStore((s) => s.setPlaying);
  const setPlayhead = useSceneStore((s) => s.setPlayhead);
  const patchTimeline = useSceneStore((s) => s.patchTimeline);
  const recordSimpleStart = useSceneStore((s) => s.recordSimpleStart);
  const recordSimpleEnd = useSceneStore((s) => s.recordSimpleEnd);
  const clearSimple = useSceneStore((s) => s.clearSimple);
  const toast = useSceneStore((s) => s.toast);

  const { simple } = timeline;
  const hasStart = Boolean(simple.startCamera);
  const hasEnd = Boolean(simple.endCamera);

  const enableSimpleIfOff = () => {
    if (!simple.enabled) {
      patchTimeline({ simple: { ...useSceneStore.getState().timeline.simple, enabled: true } });
    }
  };

  return (
    <footer className="af-hud-bottom">
      <div className="af-pill-group" style={{ gap: 4 }}>
        <button
          type="button"
          className={simple.enabled ? 'af-pill af-pill--active' : 'af-pill'}
          title="两点动画总开关"
          onClick={() => {
            const next = !simple.enabled;
            patchTimeline({ simple: { ...simple, enabled: next } });
            toast(next ? '两点动画已开启' : '两点动画已暂停（仅播放关键帧轨道）');
          }}
        >
          动画
        </button>

        {motionPresets.length > 0 && (
          <div style={{ width: 124 }} title="选择运镜预设，自动生成关键帧轨道">
            <SelectField
              value=""
              options={[
                { value: '', label: '运镜预设…' },
                ...motionPresets.map((p) => ({ value: p.id, label: p.nameZh })),
              ]}
              onChange={(id) => {
                if (id) onApplyMotion(id);
              }}
            />
          </div>
        )}

        <div style={divider} />

        <button
          type="button"
          className={hasStart ? 'af-pill af-pill--active' : 'af-pill'}
          title="记录当前相机与对象姿态为动画起始"
          onClick={() => {
            recordSimpleStart();
            enableSimpleIfOff();
            toast('已记录动画起始状态', 'success');
          }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <span style={dotStyle(hasStart)} />
          设为起始
        </button>
        <button
          type="button"
          className={hasEnd ? 'af-pill af-pill--active' : 'af-pill'}
          title="记录当前相机与对象姿态为动画结束"
          onClick={() => {
            recordSimpleEnd();
            enableSimpleIfOff();
            toast('已记录动画结束状态', 'success');
          }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <span style={dotStyle(hasEnd)} />
          设为结束
        </button>
        {(hasStart || hasEnd) && (
          <IconButton
            title="清除起始 / 结束记录"
            onClick={() => {
              clearSimple();
              toast('已清除两点动画记录');
            }}
          >
            <X size={13} />
          </IconButton>
        )}

        <div style={divider} />

        <IconButton
          title="回到起点"
          onClick={() => {
            setPlaying(false);
            setPlayhead(0);
          }}
        >
          <RotateCcw size={14} />
        </IconButton>
        <IconButton
          title={timeline.playing ? '暂停 (空格)' : '播放 (空格)'}
          variant="solid"
          active={timeline.playing}
          onClick={() => setPlaying(!timeline.playing)}
        >
          {timeline.playing ? <Pause size={15} /> : <Play size={15} />}
        </IconButton>
        <IconButton
          title={timeline.loop ? '循环播放：开' : '循环播放：关'}
          active={timeline.loop}
          onClick={() => patchTimeline({ loop: !timeline.loop })}
        >
          <Repeat size={14} />
        </IconButton>

        <div style={divider} />

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '0 2px' }}>
          <PlayheadReadout />
          <span style={{ color: 'var(--af-text-mute)', fontSize: 11 }}>/</span>
          <DurationField />
          <span style={{ color: 'var(--af-text-mute)', fontSize: 11 }}>s</span>
        </div>

        <div style={divider} />

        <IconButton
          title={expanded ? '收起高级时间轴' : '展开高级时间轴'}
          active={expanded}
          onClick={onToggleExpand}
        >
          {expanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </IconButton>
      </div>
    </footer>
  );
}
