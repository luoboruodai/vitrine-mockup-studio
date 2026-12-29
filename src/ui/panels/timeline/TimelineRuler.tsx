/**
 * S11 `ui-panels` — 时间轴标尺与可拖拽播放头
 *
 * - 只画按 duration 计算的真实刻度（刻度槽背景与尺寸统一由 panels.css 的 .af-timeline__ruler / .af-ruler-lane 声明）
 * - 播放头视觉线 1px + 16px 透明拖拽热区（.af-playhead-strip / .af-playhead-line，不用 CSS 伪元素双帽叠加）
 * - 拖动/悬停反馈：实时时间气泡（秒 + 帧号，tabular-nums）、顶部手柄态变化，手势跟手 1:1 无缓动
 */

import { useRef, useState } from 'react';
import type React from 'react';
import { useSceneStore } from '@/store/sceneStore';
import { clamp } from '../animUtils';

export const LABEL_W = 152;

function PlayheadBubble({
  playhead,
  fps,
  pct,
}: {
  playhead: number;
  fps: number;
  pct: number;
}): React.JSX.Element {
  const shift = pct < 8 ? '0%' : pct > 92 ? '-100%' : '-50%';
  return (
    <div
      style={{
        position: 'absolute',
        top: 2,
        left: `${pct}%`,
        transform: `translateX(${shift})`,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '2px 6px',
        borderRadius: 'var(--af-radius-xs)',
        background: 'var(--af-surface)',
        border: '1px solid var(--af-accent-line)',
        fontFamily: 'var(--af-font-mono)',
        fontVariantNumeric: 'tabular-nums',
        fontSize: 'var(--af-text-2xs)',
        color: 'var(--af-text)',
        whiteSpace: 'nowrap',
        pointerEvents: 'none',
        zIndex: 14,
      }}
    >
      <span style={{ color: 'var(--af-accent)' }}>{playhead.toFixed(2)}s</span>
      <span style={{ color: 'var(--af-text-dim)' }}>{Math.round(playhead * fps)} 帧</span>
    </div>
  );
}

/** 标尺内的播放头线与顶部手柄（独立订阅 playhead，避免标尺刻度重渲染） */
function RulerPlayhead({
  duration,
  active,
}: {
  duration: number;
  active: boolean;
}): React.JSX.Element {
  const playhead = useSceneStore((s) => s.playhead);
  const pct = duration > 0 ? clamp(playhead / duration, 0, 1) * 100 : 0;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 10 }}>
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: `${pct}%`,
          width: active ? 2 : 1,
          marginLeft: active ? -1 : 0,
          background: 'var(--af-accent)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: `${pct}%`,
          transform: 'translateX(-50%)',
          width: active ? 16 : 13,
          height: 13,
          borderRadius: '0 0 4px 4px',
          background: 'var(--af-accent)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
          transition: 'width 120ms cubic-bezier(0, 0, 0.58, 1)',
        }}
      >
        <span style={{ width: 1, height: 6, background: 'var(--af-accent-ink)' }} />
        <span style={{ width: 1, height: 6, background: 'var(--af-accent-ink)' }} />
      </div>
    </div>
  );
}

/**
 * 贯穿轨道区的播放头拖拽层（供 TimelineTracks 使用）
 * 保持原有 props 签名：{ duration, laneRef, onScrub }
 */
export function PlayheadCursor({
  duration,
  laneRef,
  onScrub,
}: {
  duration: number;
  laneRef: React.RefObject<HTMLDivElement | null>;
  onScrub: (t: number) => void;
}): React.JSX.Element {
  const playhead = useSceneStore((s) => s.playhead);
  const fps = useSceneStore((s) => s.timeline.fps);
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  const pct = duration > 0 ? clamp(playhead / duration, 0, 1) * 100 : 0;

  const timeFromClientX = (clientX: number): number => {
    const rect = laneRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return clamp((clientX - rect.left) / rect.width, 0, 1) * duration;
  };

  return (
    <>
      <div
        role="slider"
        tabIndex={0}
        aria-label="播放头位置（拖动调整时间）"
        aria-valuemin={0}
        aria-valuemax={Number(duration.toFixed(2))}
        aria-valuenow={Number(playhead.toFixed(2))}
        aria-valuetext={`${playhead.toFixed(2)} 秒`}
        className="af-playhead-strip"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          draggingRef.current = true;
          setDragging(true);
          e.currentTarget.focus({ preventScroll: true });
          e.currentTarget.setPointerCapture(e.pointerId);
          onScrub(timeFromClientX(e.clientX));
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          onScrub(timeFromClientX(e.clientX));
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          setDragging(false);
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
          setDragging(false);
        }}
        onKeyDown={(e) => {
          const step = 1 / Math.max(1, fps);
          let next: number | null = null;
          if (e.key === 'ArrowLeft') next = clamp(playhead - step, 0, duration);
          else if (e.key === 'ArrowRight') next = clamp(playhead + step, 0, duration);
          else if (e.key === 'Home') next = 0;
          else if (e.key === 'End') next = duration;
          else return;
          e.preventDefault();
          e.stopPropagation();
          onScrub(next);
        }}
        style={{ left: `${pct}%` }}
      >
        <div
          className="af-playhead-line"
          style={{
            width: dragging ? 2 : 1,
            marginLeft: dragging ? -1 : 0,
          }}
        />
      </div>
      {dragging && <PlayheadBubble playhead={playhead} fps={fps} pct={pct} />}
    </>
  );
}

export function TimelineRuler({
  trackCount,
  duration,
  laneRef,
  onScrubClientX,
}: {
  trackCount: number;
  duration: number;
  laneRef: React.RefObject<HTMLDivElement | null>;
  onScrubClientX: (clientX: number) => void;
}): React.JSX.Element {
  const [scrubbing, setScrubbing] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);

  const step = duration <= 2 ? 0.25 : duration <= 5 ? 0.5 : duration <= 12 ? 1 : duration <= 30 ? 2 : 5;
  const minorStep = step / 2;
  const ticks: { t: number; major: boolean }[] = [];
  for (let t = 0; t <= duration + 1e-6; t += minorStep) {
    const rounded = Number(t.toFixed(4));
    ticks.push({ t: rounded, major: Math.abs(rounded / step - Math.round(rounded / step)) < 1e-4 });
  }

  const tickLabel = (t: number): string =>
    step < 1 ? `${Number(t.toFixed(2))}s` : `${Math.round(t)}s`;

  return (
    <div style={{ display: 'flex', alignItems: 'stretch', height: 24, flexShrink: 0 }}>
      <div
        style={{
          width: LABEL_W,
          flexShrink: 0,
          borderRight: '1px solid var(--af-line)',
          borderBottom: '1px solid var(--af-line)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 var(--af-space-3)',
          fontSize: 'var(--af-text-2xs)',
          fontFamily: 'var(--af-font-mono)',
          fontVariantNumeric: 'tabular-nums',
          color: 'var(--af-text-dim)',
        }}
      >
        <span>{trackCount} 条轨道</span>
        <span
          style={{
            minWidth: '5ch',
            textAlign: 'right',
            color: hoverTime !== null ? 'var(--af-text)' : 'var(--af-text-dim)',
          }}
        >
          {hoverTime !== null ? `${hoverTime.toFixed(2)}s` : ''}
        </span>
      </div>

      <div
        ref={laneRef}
        className="af-timeline__ruler af-ruler-lane"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          setScrubbing(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          onScrubClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width > 0) {
            setHoverTime(clamp((e.clientX - rect.left) / rect.width, 0, 1) * duration);
          }
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          onScrubClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          setScrubbing(false);
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={() => setScrubbing(false)}
        onPointerLeave={() => setHoverTime(null)}
      >
        {ticks.map(({ t, major }) => {
          const pct = duration > 0 ? (t / duration) * 100 : 0;
          return (
            <div
              key={t}
              style={{
                position: 'absolute',
                bottom: 0,
                left: `${pct}%`,
                height: major ? 6 : 3,
                width: 1,
                background: major ? 'var(--af-line-strong)' : 'var(--af-line)',
                pointerEvents: 'none',
              }}
            >
              {major && (
                <span
                  style={{
                    position: 'absolute',
                    top: -13,
                    left: pct > 97 ? -4 : 3,
                    transform: pct > 97 ? 'translateX(-100%)' : 'none',
                    fontSize: 'var(--af-text-2xs)',
                    fontFamily: 'var(--af-font-mono)',
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1.2,
                    color: 'var(--af-text-dim)',
                    whiteSpace: 'nowrap',
                    pointerEvents: 'none',
                  }}
                >
                  {tickLabel(t)}
                </span>
              )}
            </div>
          );
        })}

        <RulerPlayhead duration={duration} active={scrubbing} />
      </div>
    </div>
  );
}
