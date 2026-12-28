/**
 * S11 `ui-panels` — 时间轴标尺与可拖拽播放头
 */

import type React from 'react';
import { useSceneStore } from '@/store/sceneStore';
import { clamp } from '../animUtils';

export const LABEL_W = 152;

/** 独立订阅 playhead，避免高频播放时重渲染整个轨道列表 */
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
  const pct = duration > 0 ? clamp(playhead / duration, 0, 1) * 100 : 0;

  return (
    <div
      className="af-timeline__playhead"
      title="拖动调整播放头"
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const rect = laneRef.current?.getBoundingClientRect();
        if (!rect || rect.width <= 0) return;
        onScrub(clamp((e.clientX - rect.left) / rect.width, 0, 1) * duration);
      }}
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: `${pct}%`,
        width: 1,
        background: 'var(--af-accent)',
        pointerEvents: 'auto',
        cursor: 'ew-resize',
        zIndex: 12,
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: -5,
          width: 11,
          height: 11,
          borderRadius: '2px 2px 6px 6px',
          background: 'var(--af-accent)',
        }}
      />
    </div>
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
  const ticks: number[] = [];
  const step = duration <= 2 ? 0.25 : duration <= 6 ? 0.5 : 1;
  for (let t = 0; t <= duration + 1e-6; t += step) ticks.push(Number(t.toFixed(3)));

  return (
    <div style={{ display: 'flex', alignItems: 'stretch', height: 22 }}>
      <div
        style={{
          width: LABEL_W,
          flexShrink: 0,
          borderRight: '1px solid var(--af-line)',
          borderBottom: '1px solid var(--af-line)',
          display: 'flex',
          alignItems: 'center',
          padding: '0 10px',
          fontSize: 10,
          fontFamily: 'var(--af-font-mono)',
          color: 'var(--af-text-mute)',
        }}
      >
        {trackCount} 条轨道
      </div>
      <div
        ref={laneRef}
        className="af-timeline__ruler"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          onScrubClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          onScrubClientX(e.clientX);
        }}
        style={{
          position: 'relative',
          flex: 1,
          minWidth: 0,
          cursor: 'ew-resize',
          borderBottom: '1px solid var(--af-line)',
          userSelect: 'none',
        }}
      >
        {ticks.map((t) => {
          const major = Math.abs(t - Math.round(t)) < 1e-6;
          return (
            <div
              key={t}
              style={{
                position: 'absolute',
                bottom: 0,
                left: `${duration > 0 ? (t / duration) * 100 : 0}%`,
                height: major ? 8 : 4,
                width: 1,
                background: major ? 'var(--af-line-strong)' : 'var(--af-line)',
              }}
            >
              {major && (
                <span
                  style={{
                    position: 'absolute',
                    bottom: 8,
                    left: 3,
                    fontSize: 9,
                    fontFamily: 'var(--af-font-mono)',
                    color: 'var(--af-text-mute)',
                  }}
                >
                  {t}s
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
