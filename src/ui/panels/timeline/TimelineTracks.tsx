/**
 * S11 `ui-panels` — 高级时间轴轨道区：轨道行、关键帧菱形（拖时间 / 点改缓动 / 右键或 Delete 删）
 */

import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { Trash } from 'lucide-react';
import { useSceneStore } from '@/store/sceneStore';
import { removeKeyframe } from '@/anim';
import { IconButton } from '@/ui/kit';
import { clamp, formatSeconds, removeTrack, updateKeyframe } from '../animUtils';
import { EasingPicker } from './EasingPicker';
import { LABEL_W, PlayheadCursor, TimelineRuler } from './TimelineRuler';

interface SelectedKf {
  trackId: string;
  kfId: string;
}

export function TimelineTracks(): React.JSX.Element {
  const tracks = useSceneStore((s) => s.timeline.tracks);
  const duration = useSceneStore((s) => s.timeline.duration);
  const fps = useSceneStore((s) => s.timeline.fps);
  const setPlayhead = useSceneStore((s) => s.setPlayhead);
  const setPlaying = useSceneStore((s) => s.setPlaying);
  const setTracks = useSceneStore((s) => s.setTracks);
  const toast = useSceneStore((s) => s.toast);

  const laneRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    trackId: string;
    kfId: string;
    startX: number;
    startTime: number;
    moved: boolean;
  } | null>(null);
  const [selected, setSelected] = useState<SelectedKf | null>(null);
  const [picker, setPicker] = useState<SelectedKf | null>(null);

  const scrub = (t: number) => {
    setPlaying(false);
    setPlayhead(clamp(t, 0, duration));
  };

  const scrubFromClientX = (clientX: number) => {
    const rect = laneRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    scrub(clamp((clientX - rect.left) / rect.width, 0, 1) * duration);
  };

  const deleteKf = (trackId: string, kfId: string) => {
    const st = useSceneStore.getState();
    st.setTracks(removeKeyframe(st.timeline.tracks, trackId, kfId));
    setSelected(null);
    setPicker(null);
    toast('已删除关键帧');
  };

  // 选中关键帧时按 Delete 删除关键帧（捕获阶段拦截，避免误删场景对象）
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const target = e.target;
      if (target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      e.preventDefault();
      e.stopPropagation();
      deleteKf(selected.trackId, selected.kfId);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [selected]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <TimelineRuler
        trackCount={tracks.length}
        duration={duration}
        laneRef={laneRef}
        onScrubClientX={scrubFromClientX}
      />

      <div style={{ position: 'relative', maxHeight: 196, overflowY: 'auto' }}>
        {tracks.length === 0 ? (
          <div className="af-empty" style={{ padding: '18px 10px' }}>
            还没有关键帧轨道：可在上方选择属性「打关键帧」，或从底部选择一个运镜预设
          </div>
        ) : (
          tracks.map((track) => (
            <div
              key={track.id}
              className="af-timeline__track"
              style={{
                display: 'flex',
                alignItems: 'stretch',
                minHeight: 30,
                borderBottom: '1px solid var(--af-line)',
              }}
            >
              <div
                style={{
                  width: LABEL_W,
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '0 6px 0 10px',
                  borderRight: '1px solid var(--af-line)',
                }}
              >
                <span
                  title={track.label}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 11,
                    color: 'var(--af-text-dim)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {track.label}
                </span>
                <IconButton
                  title="删除该轨道"
                  onClick={() => {
                    setTracks(removeTrack(useSceneStore.getState().timeline.tracks, track.id));
                    toast(`已删除轨道「${track.label}」`);
                  }}
                >
                  <Trash size={11} />
                </IconButton>
              </div>

              <div
                style={{ position: 'relative', flex: 1, minWidth: 0 }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  scrubFromClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                  const d = dragRef.current;
                  if (!d || d.trackId !== track.id) return;
                  const rect = laneRef.current?.getBoundingClientRect();
                  if (!rect || rect.width <= 0) return;
                  const dx = e.clientX - d.startX;
                  if (!d.moved && Math.abs(dx) < 3) return;
                  d.moved = true;
                  let next = clamp(d.startTime + (dx / rect.width) * duration, 0, duration);
                  if (!e.altKey) next = Math.round(next * fps) / fps;
                  next = Number(next.toFixed(3));
                  const cur = useSceneStore.getState().timeline.tracks;
                  setTracks(updateKeyframe(cur, d.trackId, d.kfId, { time: next }));
                  scrub(next);
                }}
                onPointerUp={(e) => {
                  const d = dragRef.current;
                  if (!d || d.trackId !== track.id) return;
                  dragRef.current = null;
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  if (!d.moved) setPicker({ trackId: d.trackId, kfId: d.kfId });
                }}
                onPointerCancel={() => {
                  dragRef.current = null;
                }}
              >
                {track.keyframes.map((kf) => {
                  const isSel = selected?.trackId === track.id && selected?.kfId === kf.id;
                  const isPicker = picker?.trackId === track.id && picker?.kfId === kf.id;
                  return (
                    <div
                      key={kf.id}
                      className="af-timeline__kf"
                      role="button"
                      tabIndex={0}
                      title={`${formatSeconds(kf.time)} · 点击改缓动 / 拖动改时间 / 右键删除`}
                      onPointerDown={(e) => {
                        if (e.button === 2) return;
                        e.stopPropagation();
                        (e.currentTarget.parentElement as HTMLElement | null)?.setPointerCapture(
                          e.pointerId,
                        );
                        dragRef.current = {
                          trackId: track.id,
                          kfId: kf.id,
                          startX: e.clientX,
                          startTime: kf.time,
                          moved: false,
                        };
                        setSelected({ trackId: track.id, kfId: kf.id });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        deleteKf(track.id, kf.id);
                      }}
                      style={{
                        position: 'absolute',
                        top: '50%',
                        left: `${duration > 0 ? clamp(kf.time / duration, 0, 1) * 100 : 0}%`,
                        width: 11,
                        height: 11,
                        transform: 'translate(-50%, -50%) rotate(45deg)',
                        background: isSel ? 'var(--af-accent)' : 'var(--af-warm)',
                        border: '1px solid var(--af-bg)',
                        boxShadow: isSel ? '0 0 0 2px rgba(216,255,74,0.35)' : undefined,
                        cursor: 'grab',
                        zIndex: isSel ? 8 : 5,
                        pointerEvents: 'auto',
                      }}
                    >
                      {isPicker && (
                        <div style={{ transform: 'rotate(-45deg)' }}>
                          <EasingPicker
                            value={kf.easing}
                            title={`${track.label} · ${formatSeconds(kf.time)}`}
                            onChange={(easing) => {
                              const cur = useSceneStore.getState().timeline.tracks;
                              setTracks(updateKeyframe(cur, track.id, kf.id, { easing }));
                            }}
                            onDelete={() => deleteKf(track.id, kf.id)}
                            onClose={() => setPicker(null)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}

        {/* 贯穿整条轨道区的播放头（水平偏移扣除左侧标签列） */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: LABEL_W,
            right: 0,
            pointerEvents: 'none',
          }}
        >
          <PlayheadCursor duration={duration} laneRef={laneRef} onScrub={scrub} />
        </div>
      </div>
    </div>
  );
}
