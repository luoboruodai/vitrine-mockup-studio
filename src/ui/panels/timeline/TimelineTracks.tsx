/**
 * S11 `ui-panels` — 高级时间轴轨道区：轨道行、关键帧菱形（原生 button，拖时间 / 点击或 Enter 改缓动 / 右键或 Delete 删 / 方向键步进）
 *
 * - 关键帧语义与键盘等价：tabIndex 可达、onFocus 同步选中、Delete 只删选中关键帧且阻止冒泡误删画布样机
 * - 吸附提示：磁吸对齐其他关键帧 / 播放头 / 边界，否则对齐帧格（Alt 全程不吸附），拖动与键盘移动均显示参考线与读数
 * - EasingPicker 通过 portal 挂载到 document.body，脱离旋转祖先与 overflow 裁切
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { Magnet, Trash } from 'lucide-react';
import { useSceneStore } from '@/store/sceneStore';
import { EASING_META, removeKeyframe } from '@/anim';
import { IconButton } from '@/ui/kit';
import { clamp, formatSeconds, removeTrack, updateKeyframe } from '../animUtils';
import { isEditableTarget } from '../hooks';
import type { EasingId } from '@/types/scene';
import { EasingPicker } from './EasingPicker';
import { LABEL_W, PlayheadCursor, TimelineRuler } from './TimelineRuler';

interface SelectedKf {
  trackId: string;
  kfId: string;
}

type SnapKind = 'none' | 'frame' | 'keyframe' | 'playhead' | 'edge';

interface SnapFeedback {
  time: number;
  kind: SnapKind;
  targetLabel?: string;
}

function computeSnapTime(
  rawTime: number,
  ctx: { duration: number; fps: number; laneWidth: number; altKey: boolean; exclude: SelectedKf },
): SnapFeedback {
  const t = clamp(rawTime, 0, ctx.duration);
  if (ctx.altKey) return { time: Number(t.toFixed(4)), kind: 'none' };

  const st = useSceneStore.getState();
  const candidates: { t: number; kind: SnapKind; label?: string }[] = [
    { t: 0, kind: 'edge' },
    { t: ctx.duration, kind: 'edge' },
    { t: st.playhead, kind: 'playhead' },
  ];
  for (const tr of st.timeline.tracks) {
    for (const k of tr.keyframes) {
      if (tr.id === ctx.exclude.trackId && k.id === ctx.exclude.kfId) continue;
      candidates.push({ t: k.time, kind: 'keyframe', label: tr.label });
    }
  }

  const radiusSec = Math.min(0.3, (7 / Math.max(1, ctx.laneWidth)) * ctx.duration);
  let best: { t: number; kind: SnapKind; label?: string } | null = null;
  let bestDist = radiusSec + 1e-6;
  for (const c of candidates) {
    const d = Math.abs(c.t - t);
    if (d <= bestDist) {
      bestDist = d;
      best = c;
    }
  }

  if (best && bestDist <= radiusSec) {
    return {
      time: Number(clamp(best.t, 0, ctx.duration).toFixed(4)),
      kind: best.kind,
      targetLabel: best.label,
    };
  }

  const frameTime = Math.round(t * ctx.fps) / ctx.fps;
  return { time: Number(frameTime.toFixed(4)), kind: 'frame' };
}

function snapHintText(info: SnapFeedback): string {
  switch (info.kind) {
    case 'keyframe':
      return info.targetLabel ? `对齐「${info.targetLabel}」` : '对齐关键帧';
    case 'playhead':
      return '对齐播放头';
    case 'edge':
      return '对齐边界';
    case 'frame':
      return '帧格';
    default:
      return '自由微调';
  }
}

function escapeAttr(v: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(v) : v;
}

export function TimelineTracks(): React.JSX.Element {
  const tracks = useSceneStore((s) => s.timeline.tracks);
  const duration = useSceneStore((s) => s.timeline.duration);
  const fps = useSceneStore((s) => s.timeline.fps);
  const setPlayhead = useSceneStore((s) => s.setPlayhead);
  const setPlaying = useSceneStore((s) => s.setPlaying);
  const setTracks = useSceneStore((s) => s.setTracks);

  const laneRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    trackId: string;
    kfId: string;
    startX: number;
    startTime: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const kbdHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [selected, setSelected] = useState<SelectedKf | null>(null);
  const [picker, setPicker] = useState<(SelectedKf & { anchorEl: HTMLElement | null }) | null>(null);
  const [dragHint, setDragHint] = useState<SnapFeedback | null>(null);
  const [draggingKf, setDraggingKf] = useState<SelectedKf | null>(null);
  const [kbdHint, setKbdHint] = useState<SnapFeedback | null>(null);

  const scrub = useCallback(
    (t: number) => {
      setPlaying(false);
      setPlayhead(clamp(t, 0, duration));
    },
    [duration, setPlayhead, setPlaying],
  );

  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const rect = laneRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      scrub(clamp((clientX - rect.left) / rect.width, 0, 1) * duration);
    },
    [duration, laneRef, scrub],
  );

  const deleteKf = useCallback(
    (trackId: string, kfId: string, moveFocus: boolean) => {
      const st = useSceneStore.getState();
      const curTracks = st.timeline.tracks;
      const tIdx = curTracks.findIndex((t) => t.id === trackId);
      if (tIdx < 0) return;
      const track = curTracks[tIdx];
      const kIdx = track.keyframes.findIndex((k) => k.id === kfId);
      if (kIdx < 0) return;

      // 预先算好删除后的邻近关键帧，供键盘连续删除与焦点接续使用
      let nextSel: SelectedKf | null = null;
      const afterInTrack = track.keyframes.filter((k) => k.id !== kfId);
      const neighborInTrack = afterInTrack[Math.min(kIdx, afterInTrack.length - 1)] ?? null;
      if (neighborInTrack) {
        nextSel = { trackId, kfId: neighborInTrack.id };
      } else {
        for (const offset of [1, -1, 2, -2]) {
          const other = curTracks[tIdx + offset];
          if (other && other.keyframes.length > 0 && other.id !== trackId) {
            nextSel = { trackId: other.id, kfId: other.keyframes[0].id };
            break;
          }
        }
      }

      st.setTracks(removeKeyframe(curTracks, trackId, kfId));
      setSelected(nextSel);
      setPicker((prev) => (prev && prev.kfId === kfId ? null : prev));

      if (moveFocus && nextSel) {
        const targetId = nextSel.kfId;
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLButtonElement>(`button[data-kf-id="${escapeAttr(targetId)}"]`)
            ?.focus({ preventScroll: true });
        });
      }
    },
    [setTracks],
  );

  // 选中关键帧时按 Delete 删除关键帧（捕获阶段拦截并阻止冒泡，避免误删场景对象）
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (picker) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (isEditableTarget(e.target)) return;
      if (
        typeof document !== 'undefined' &&
        document.querySelector('[aria-modal="true"], dialog[open]')
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      deleteKf(selected.trackId, selected.kfId, true);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [selected, picker, deleteKf]);

  // 外部轨道变更（撤销 / 预设覆盖等）后清理失效选中态
  useEffect(() => {
    if (selected && !tracks.some((t) => t.id === selected.trackId && t.keyframes.some((k) => k.id === selected.kfId))) {
      setSelected(null);
    }
    if (picker && !tracks.some((t) => t.id === picker.trackId && t.keyframes.some((k) => k.id === picker.kfId))) {
      setPicker(null);
    }
  }, [tracks, selected, picker]);

  useEffect(() => {
    return () => {
      if (kbdHintTimerRef.current) clearTimeout(kbdHintTimerRef.current);
    };
  }, []);

  const showTransientHint = (info: SnapFeedback): void => {
    setKbdHint(info);
    if (kbdHintTimerRef.current) clearTimeout(kbdHintTimerRef.current);
    kbdHintTimerRef.current = setTimeout(() => setKbdHint(null), 900);
  };

  const moveKfByKeyboard = (
    trackId: string,
    kfId: string,
    dir: -1 | 1,
    altKey: boolean,
  ): void => {
    const st = useSceneStore.getState();
    const tr = st.timeline.tracks.find((t) => t.id === trackId);
    const cur = tr?.keyframes.find((k) => k.id === kfId);
    if (!cur) return;

    let next: number;
    let kind: SnapKind;
    if (altKey) {
      next = Number(clamp(cur.time + dir * 0.01, 0, duration).toFixed(4));
      kind = 'none';
    } else {
      const frameIdx = Math.round(cur.time * fps) + dir;
      next = Number(clamp(frameIdx / fps, 0, duration).toFixed(4));
      kind = 'frame';
    }
    st.setTracks(updateKeyframe(st.timeline.tracks, trackId, kfId, { time: next }));
    scrub(next);
    showTransientHint({ time: next, kind });
  };

  const activeHint = dragHint ?? kbdHint;
  const activeHintPct =
    activeHint && duration > 0 ? clamp(activeHint.time / duration, 0, 1) * 100 : 0;
  const activeHintShift = activeHintPct < 14 ? '0%' : activeHintPct > 82 ? '-100%' : '-50%';
  const pickerTrack = picker ? tracks.find((t) => t.id === picker.trackId) : undefined;
  const pickerKf = pickerTrack?.keyframes.find((k) => k.id === picker?.kfId);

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
          <div className="af-empty" style={{ padding: '16px 12px' }}>
            还没有关键帧轨道。在上方选择属性后点「打关键帧」，或在底部选择「运镜预设」自动生成。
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
                padding: 0,
                gap: 0,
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
                  padding: '0 4px 0 12px',
                  borderRight: '1px solid var(--af-line)',
                }}
              >
                <span
                  title={track.label}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 'var(--af-text-xs)',
                    color: 'var(--af-text-dim)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {track.label}
                </span>
                <IconButton
                  title={`删除轨道「${track.label}」（可按 ⌘Z 撤销）`}
                  onClick={() => {
                    setTracks(removeTrack(useSceneStore.getState().timeline.tracks, track.id));
                    useSceneStore
                      .getState()
                      .toast(`已删除轨道「${track.label}」（可按 ⌘Z 撤销）`);
                  }}
                >
                  <Trash size={11} />
                </IconButton>
              </div>

              <div
                style={{ position: 'relative', flex: 1, minWidth: 0 }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  setSelected(null);
                  setPicker(null);
                  scrubFromClientX(e.clientX);
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  scrubFromClientX(e.clientX);
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }}
                onPointerCancel={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }}
              >
                {track.keyframes.map((kf) => {
                  const isSel = selected?.trackId === track.id && selected?.kfId === kf.id;
                  const isDragging = draggingKf?.trackId === track.id && draggingKf?.kfId === kf.id;
                  const easingZh = EASING_META[kf.easing as EasingId]?.zh ?? kf.easing;

                  return (
                    <button
                      key={kf.id}
                      type="button"
                      data-kf-id={kf.id}
                      data-selected={isSel ? 'true' : 'false'}
                      data-dragging={isDragging ? 'true' : 'false'}
                      aria-pressed={isSel}
                      aria-label={`${track.label} 关键帧，${formatSeconds(kf.time)}，缓动 ${easingZh}。回车改缓动，方向键移动，Delete 删除`}
                      className="af-timeline__kf af-keyframe-marker"
                      onFocus={() => {
                        setSelected({ trackId: track.id, kfId: kf.id });
                      }}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        const curTracks = useSceneStore.getState().timeline.tracks;
                        const liveKf = curTracks
                          .find((t) => t.id === track.id)
                          ?.keyframes.find((k) => k.id === kf.id);
                        setSelected({ trackId: track.id, kfId: kf.id });
                        setPicker((prev) => (prev && prev.kfId !== kf.id ? null : prev));
                        e.currentTarget.focus({ preventScroll: true });
                        e.currentTarget.setPointerCapture(e.pointerId);
                        dragRef.current = {
                          trackId: track.id,
                          kfId: kf.id,
                          startX: e.clientX,
                          startTime: liveKf?.time ?? kf.time,
                          moved: false,
                        };
                      }}
                      onPointerMove={(e) => {
                        const d = dragRef.current;
                        if (!d || d.kfId !== kf.id || d.trackId !== track.id) return;
                        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                        const rect = laneRef.current?.getBoundingClientRect();
                        if (!rect || rect.width <= 0) return;
                        const dx = e.clientX - d.startX;
                        if (!d.moved && Math.abs(dx) < 3) return;
                        d.moved = true;

                        const raw = clamp(d.startTime + (dx / rect.width) * duration, 0, duration);
                        const snapped = computeSnapTime(raw, {
                          duration,
                          fps,
                          laneWidth: rect.width,
                          altKey: e.altKey,
                          exclude: { trackId: track.id, kfId: kf.id },
                        });
                        setDraggingKf({ trackId: track.id, kfId: kf.id });
                        setDragHint(snapped);

                        const curTracks = useSceneStore.getState().timeline.tracks;
                        setTracks(updateKeyframe(curTracks, d.trackId, d.kfId, { time: snapped.time }));
                        scrub(snapped.time);
                      }}
                      onPointerUp={(e) => {
                        const d = dragRef.current;
                        if (!d || d.kfId !== kf.id) return;
                        dragRef.current = null;
                        setDraggingKf(null);
                        setDragHint(null);
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                        if (d.moved) {
                          suppressClickRef.current = true;
                          setTimeout(() => {
                            suppressClickRef.current = false;
                          }, 0);
                        }
                      }}
                      onPointerCancel={(e) => {
                        if (dragRef.current?.kfId === kf.id) {
                          dragRef.current = null;
                          setDraggingKf(null);
                          setDragHint(null);
                        }
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                      }}
                      onClick={(e) => {
                        if (suppressClickRef.current) {
                          suppressClickRef.current = false;
                          return;
                        }
                        e.stopPropagation();
                        setSelected({ trackId: track.id, kfId: kf.id });
                        setPicker({ trackId: track.id, kfId: kf.id, anchorEl: e.currentTarget });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        deleteKf(track.id, kf.id, false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelected({ trackId: track.id, kfId: kf.id });
                          setPicker({ trackId: track.id, kfId: kf.id, anchorEl: e.currentTarget });
                        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                          e.preventDefault();
                          e.stopPropagation();
                          moveKfByKeyboard(track.id, kf.id, e.key === 'ArrowLeft' ? -1 : 1, e.altKey);
                        } else if (e.key === 'Escape' && picker) {
                          e.preventDefault();
                          e.stopPropagation();
                          setPicker(null);
                        }
                      }}
                      style={{
                        left: `${duration > 0 ? clamp(kf.time / duration, 0, 1) * 100 : 0}%`,
                        background: isSel ? 'var(--af-accent)' : 'var(--af-warm)',
                        boxShadow: isSel
                          ? '0 0 0 2px var(--af-surface), 0 0 0 3px var(--af-accent)'
                          : 'none',
                        cursor: isDragging ? 'grabbing' : 'grab',
                        zIndex: isDragging ? 9 : isSel ? 8 : 5,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          ))
        )}

        {/* 贯穿轨道区的播放头与吸附提示层（水平偏移扣除左侧标签列） */}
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
          {activeHint && (
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${activeHintPct}%`,
                width: 0,
                borderLeft:
                  activeHint.kind === 'none'
                    ? '1px solid var(--af-text-dim)'
                    : activeHint.kind === 'frame'
                      ? '1px solid rgba(216, 255, 74, 0.45)'
                      : '1px dashed var(--af-accent)',
                zIndex: 11,
                pointerEvents: 'none',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 2,
                  left: 0,
                  transform: `translateX(${activeHintShift})`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '2px 6px',
                  borderRadius: 'var(--af-radius-xs)',
                  background: 'var(--af-surface)',
                  border: '1px solid var(--af-line-strong)',
                  fontSize: 'var(--af-text-2xs)',
                  fontFamily: 'var(--af-font-mono)',
                  fontVariantNumeric: 'tabular-nums',
                  color: 'var(--af-text)',
                  whiteSpace: 'nowrap',
                  boxShadow: 'var(--af-shadow-pop)',
                }}
              >
                {activeHint.kind !== 'none' && activeHint.kind !== 'frame' && (
                  <Magnet size={10} color="var(--af-accent)" />
                )}
                <span style={{ color: 'var(--af-accent)' }}>{activeHint.time.toFixed(2)}s</span>
                <span style={{ color: 'var(--af-text-dim)', fontFamily: 'var(--af-font-sans)' }}>
                  {snapHintText(activeHint)}
                </span>
              </div>
            </div>
          )}

          <PlayheadCursor duration={duration} laneRef={laneRef} onScrub={scrub} />
        </div>
      </div>

      {picker && pickerKf && pickerTrack && (
        <EasingPicker
          key={`${picker.trackId}:${picker.kfId}`}
          anchorEl={picker.anchorEl}
          value={pickerKf.easing}
          title={`${pickerTrack.label} · ${formatSeconds(pickerKf.time)}`}
          onChange={(easing) => {
            const cur = useSceneStore.getState().timeline.tracks;
            setTracks(updateKeyframe(cur, picker.trackId, picker.kfId, { easing }));
          }}
          onDelete={() => deleteKf(picker.trackId, picker.kfId, false)}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}
