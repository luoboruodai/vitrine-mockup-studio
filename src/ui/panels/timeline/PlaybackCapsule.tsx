/**
 * S11 `ui-panels` — 底部收起态胶囊：动画开关 / 运镜预设菜单 / 起始结束 / 播放 / 时长 / 展开
 *
 * - Silent success：开关、设为起始/结束等画布可见的状态切换不再弹 toast
 * - 点击执行类按钮后主动 blur，避免随后按空格误重复打点（#8）
 * - 「运镜预设」是动作菜单而非值下拉：按钮名恒定，已有轨道时先给替换确认（可 ⌘Z 撤销）
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type React from 'react';
import { ChevronDown, ChevronUp, Pause, Play, Repeat, RotateCcw, X } from 'lucide-react';
import type { MotionPreset } from '@/anim';
import { useSceneStore } from '@/store/sceneStore';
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
        fontSize: 'var(--af-text-xs)',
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
        e.stopPropagation();
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setDraft(String(duration));
          (e.target as HTMLInputElement).blur();
        }
      }}
      style={{
        width: 52,
        height: 24,
        padding: '0 6px',
        fontSize: 'var(--af-text-xs)',
        fontFamily: 'var(--af-font-mono)',
        textAlign: 'center',
      }}
    />
  );
}

function MotionPresetMenu({
  motionPresets,
  onApplyMotion,
}: {
  motionPresets: MotionPreset[];
  onApplyMotion: (id: string) => void;
}): React.JSX.Element {
  const trackCount = useSceneStore((s) => s.timeline.tracks.length);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<MotionPreset | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; placement: 'top' | 'bottom' } | null>(
    null,
  );

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  const cancelConfirmRef = useRef<HTMLButtonElement>(null);
  const focusIndexOnOpenRef = useRef<number>(0);

  const closeMenu = (restoreFocus: boolean): void => {
    setOpen(false);
    setPending(null);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  };

  const openMenu = (focusIdx: number): void => {
    focusIndexOnOpenRef.current = focusIdx;
    setPending(null);
    setOpen(true);
  };

  const applyNow = (preset: MotionPreset): void => {
    onApplyMotion(preset.id);
    closeMenu(false);
    // 应用完运镜后释放按钮焦点，紧接着按空格即可预览刚生成的运镜
    triggerRef.current?.blur();
  };

  const handlePickPreset = (preset: MotionPreset): void => {
    const curCount = useSceneStore.getState().timeline.tracks.length;
    if (curCount > 0) setPending(preset);
    else applyNow(preset);
  };

  // 定位（菜单向上弹出，避免贴底被视口裁切；空间不足时向下翻转）
  useLayoutEffect(() => {
    if (!open) return;
    const update = (): void => {
      const trigger = triggerRef.current;
      const pop = popRef.current;
      if (!trigger || !pop) return;
      const tr = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = Math.min(248, vw - 32);
      const naturalH = pop.offsetHeight || 320;
      const aboveRoom = tr.top - 8 - 64;
      const belowRoom = vh - 16 - (tr.bottom + 8);
      const placement: 'top' | 'bottom' =
        aboveRoom >= naturalH ? 'top' : belowRoom >= naturalH ? 'bottom' : aboveRoom >= belowRoom ? 'top' : 'bottom';
      const roomH = Math.max(140, placement === 'top' ? aboveRoom : belowRoom);
      const usedH = Math.min(naturalH, roomH);
      const top = placement === 'top' ? tr.top - 8 - usedH : tr.bottom + 8;
      const left = clamp(tr.left, 16, Math.max(16, vw - w - 16));
      setPos((prev) =>
        prev && prev.left === left && prev.top === top && prev.placement === placement
          ? prev
          : { left, top, placement },
      );
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro && popRef.current) ro.observe(popRef.current);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, pending]);

  // 打开后聚焦对应菜单项 / 确认按钮
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      if (pending) {
        cancelConfirmRef.current?.focus({ preventScroll: true });
      } else {
        const idx = Math.min(Math.max(0, focusIndexOnOpenRef.current), motionPresets.length - 1);
        itemRefs.current[idx]?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [open, pending, motionPresets.length]);

  // 外部点击与 Esc
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent): void => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      closeMenu(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (pending) setPending(null);
      else closeMenu(true);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, pending]);

  const onMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Tab') {
      e.preventDefault();
      closeMenu(true);
      return;
    }
    if (pending) return;
    const cur = itemRefs.current.findIndex((b) => b === document.activeElement);
    let next: number | null = null;
    if (e.key === 'ArrowDown') next = cur < 0 ? 0 : (cur + 1) % motionPresets.length;
    else if (e.key === 'ArrowUp') next = cur < 0 ? motionPresets.length - 1 : (cur - 1 + motionPresets.length) % motionPresets.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = motionPresets.length - 1;
    else return;
    e.preventDefault();
    itemRefs.current[next]?.focus({ preventScroll: true });
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="af-pill af-playback-pill"
        aria-haspopup="menu"
        aria-expanded={open}
        title="选择运镜预设生成关键帧轨道（会替换现有轨道）"
        onClick={(e) => {
          if (open) closeMenu(false);
          else openMenu(0);
          if (e.detail === 0) e.currentTarget.focus({ preventScroll: true });
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            openMenu(e.key === 'ArrowDown' ? 0 : Math.max(0, motionPresets.length - 1));
          }
        }}
      >
        运镜预设
        <ChevronDown size={12} style={{ transition: 'transform 140ms cubic-bezier(0, 0, 0.58, 1)', transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            role="menu"
            aria-label="运镜预设"
            className="af-motion-popover"
            onKeyDown={onMenuKeyDown}
            style={{
              left: pos?.left ?? 16,
              top: pos?.top ?? 80,
              transformOrigin: `left ${pos?.placement === 'bottom' ? 'top' : 'bottom'}`,
              visibility: pos ? 'visible' : 'hidden',
            }}
          >
            {pending ? (
              <div style={{ padding: 'var(--af-space-2)', display: 'flex', flexDirection: 'column', gap: 'var(--af-space-2)' }}>
                <div style={{ fontSize: 'var(--af-text-sm)', color: 'var(--af-text)', lineHeight: 1.5 }}>
                  用「{pending.nameZh}」替换现有 {trackCount} 条关键帧轨道？
                </div>
                <div style={{ fontSize: 'var(--af-text-xs)', color: 'var(--af-text-dim)' }}>
                  替换后可按 ⌘Z 撤销恢复
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--af-space-2)', marginTop: 4 }}>
                  <button
                    ref={cancelConfirmRef}
                    type="button"
                    className="af-btn af-btn--ghost af-btn--sm"
                    onClick={() => {
                      setPending(null);
                      itemRefs.current[0]?.focus({ preventScroll: true });
                    }}
                  >
                    取消
                  </button>
                  <button
                    ref={confirmBtnRef}
                    type="button"
                    className="af-btn af-btn--primary af-btn--sm"
                    onClick={() => applyNow(pending)}
                  >
                    替换并应用
                  </button>
                </div>
              </div>
            ) : (
              motionPresets.map((p, idx) => (
                <button
                  key={p.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="menuitem"
                  className="af-motion-item"
                  onClick={() => handlePickPreset(p)}
                >
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 'var(--af-text-sm)', color: 'var(--af-text)' }}>{p.nameZh}</span>
                    <span
                      style={{
                        fontFamily: 'var(--af-font-mono)',
                        fontVariantNumeric: 'tabular-nums',
                        fontSize: 'var(--af-text-2xs)',
                        color: 'var(--af-text-dim)',
                      }}
                    >
                      {p.duration.toFixed(1)}s
                    </span>
                  </span>
                  {p.blurb && (
                    <span
                      style={{
                        fontSize: 'var(--af-text-xs)',
                        color: 'var(--af-text-dim)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {p.blurb}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>,
          document.body,
        )}
    </>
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
          className={simple.enabled ? 'af-pill af-pill--active af-playback-pill' : 'af-pill af-playback-pill'}
          aria-pressed={simple.enabled}
          title="两点动画总开关"
          onClick={(e) => {
            patchTimeline({ simple: { ...simple, enabled: !simple.enabled } });
            e.currentTarget.blur();
          }}
        >
          动画
        </button>

        {motionPresets.length > 0 && (
          <MotionPresetMenu motionPresets={motionPresets} onApplyMotion={onApplyMotion} />
        )}

        <div style={divider} />

        <button
          type="button"
          className={
            hasStart
              ? 'af-pill af-pill--active af-playback-pill af-playback-pill--point'
              : 'af-pill af-playback-pill af-playback-pill--point'
          }
          aria-pressed={hasStart}
          title="记录当前相机与对象姿态为动画起始"
          onClick={(e) => {
            recordSimpleStart();
            enableSimpleIfOff();
            e.currentTarget.blur();
          }}
        >
          <span style={dotStyle(hasStart)} />
          设为起始
        </button>
        <button
          type="button"
          className={
            hasEnd
              ? 'af-pill af-pill--active af-playback-pill af-playback-pill--point'
              : 'af-pill af-playback-pill af-playback-pill--point'
          }
          aria-pressed={hasEnd}
          title="记录当前相机与对象姿态为动画结束"
          onClick={(e) => {
            recordSimpleEnd();
            enableSimpleIfOff();
            e.currentTarget.blur();
          }}
        >
          <span style={dotStyle(hasEnd)} />
          设为结束
        </button>
        {(hasStart || hasEnd) && (
          <button
            type="button"
            className="af-icon-btn"
            title="清除起始 / 结束记录"
            aria-label="清除起始 / 结束记录"
            onClick={(e) => {
              clearSimple();
              e.currentTarget.blur();
            }}
          >
            <X size={13} />
          </button>
        )}

        <div style={divider} />

        <button
          type="button"
          className="af-icon-btn"
          title="回到起点"
          aria-label="回到起点"
          onClick={(e) => {
            setPlaying(false);
            setPlayhead(0);
            e.currentTarget.blur();
          }}
        >
          <RotateCcw size={14} />
        </button>
        <button
          type="button"
          className={timeline.playing ? 'af-icon-btn af-icon-btn--solid af-icon-btn--active' : 'af-icon-btn af-icon-btn--solid'}
          title={timeline.playing ? '暂停 (空格)' : '播放 (空格)'}
          aria-label={timeline.playing ? '暂停动画' : '播放动画'}
          aria-pressed={timeline.playing}
          onClick={(e) => {
            setPlaying(!timeline.playing);
            e.currentTarget.blur();
          }}
        >
          {timeline.playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button
          type="button"
          className={timeline.loop ? 'af-icon-btn af-icon-btn--active' : 'af-icon-btn'}
          title={timeline.loop ? '循环播放：开' : '循环播放：关'}
          aria-label="循环播放"
          aria-pressed={timeline.loop}
          onClick={(e) => {
            patchTimeline({ loop: !timeline.loop });
            e.currentTarget.blur();
          }}
        >
          <Repeat size={14} />
        </button>

        <div style={divider} />

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '0 2px' }}>
          <PlayheadReadout />
          <span style={{ color: 'var(--af-text-mute)', fontSize: 'var(--af-text-xs)' }}>/</span>
          <DurationField />
          <span style={{ color: 'var(--af-text-mute)', fontSize: 'var(--af-text-xs)' }}>s</span>
        </div>

        <div style={divider} />

        <button
          type="button"
          className={expanded ? 'af-icon-btn af-icon-btn--active' : 'af-icon-btn'}
          title={expanded ? '收起高级时间轴' : '展开高级时间轴'}
          aria-label={expanded ? '收起高级时间轴' : '展开高级时间轴'}
          aria-pressed={expanded}
          onClick={(e) => {
            onToggleExpand();
            e.currentTarget.blur();
          }}
        >
          {expanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
      </div>
    </footer>
  );
}
