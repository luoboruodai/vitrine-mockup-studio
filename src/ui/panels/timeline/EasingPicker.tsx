/**
 * S11 `ui-panels` — 关键帧缓动曲线选择浮层
 *
 * - createPortal 挂到 document.body：脱离关键帧 rotate(45deg) 祖先与时间轴 overflow 裁切
 * - 按触发器 getBoundingClientRect 定位：offset 8px、上下 flip、视口边缘 shift（留白 16px），避开顶栏与底部胶囊
 * - 曲线可视化：放大曲线预览（含过冲/蓄力区间）+ 带起止参考线的实时运动演示 + 中文短标签
 * - 动效：从贴近触发器的边与角展开（scale 0.96→1，开 150ms / 关 120ms），reduced-motion 仅保留淡入淡出
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type React from 'react';
import { Trash, X } from 'lucide-react';
import type { EasingId } from '@/types/scene';
import { EASING_IDS, EASINGS, EASING_META } from '@/anim';
import { clamp } from '../animUtils';

const PICKER_WIDTH = 296;
const GRID_COLS = 3;
const OFFSET = 8;
const VIEWPORT_PAD = 16;
const TOP_SAFE = 68;
const BOTTOM_SAFE_OFFSET = 68;
const EXIT_MS = 120;

/** 卡片上的简短中文名（完整名与说明在上方预览面板展示） */
const SHORT_LABELS: Record<EasingId, string> = {
  linear: '线性',
  easeInOut: '缓入缓出',
  easeOut: '缓出',
  easeIn: '缓入',
  expoOut: '指数急停',
  expoInOut: '指数对称',
  backOut: '回弹',
  anticipate: '蓄力',
  overshoot: '过冲',
  bouncy: '弹跳',
  smoothStep: '平滑',
};

/** 平实中文说明（替换带营销腔的文案） */
const DESCRIPTIONS: Record<EasingId, string> = {
  linear: '全程匀速，适合持续旋转或循环位移',
  easeInOut: '两端慢、中间快，适合镜头推拉与往返',
  easeOut: '起步快、收尾慢，适合入场落位',
  easeIn: '起步慢、逐渐加速，适合退场离开',
  expoOut: '瞬间起步后长尾收尾，适合界面元素入场',
  expoInOut: '起止极缓、中段利落，适合大幅度运镜',
  backOut: '越过终点约 10% 再收回，轻快落定',
  anticipate: '先反向回拉再冲出，有预备动作感',
  overshoot: '越过终点约 22% 再回落，强调戏剧性',
  bouncy: '到达后多次递减回弹，模拟落地碰撞',
  smoothStep: '两端零速度平滑过渡，比标准缓入缓出更柔和',
};

function curvePathInBox(id: EasingId, w: number, h: number, padX: number, baseY: number, scaleY: number): string {
  const fn = EASINGS[id];
  const travel = w - padX * 2;
  const pts: string[] = [];
  const count = 64;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const x = padX + t * travel;
    const y = baseY - fn(t) * scaleY;
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${clamp(y, 0, h).toFixed(2)}`);
  }
  return pts.join(' ');
}

function MiniCurveIcon({ id, active }: { id: EasingId; active: boolean }): React.JSX.Element {
  const d = useMemo(() => curvePathInBox(id, 44, 32, 3, 25, 17), [id]);
  return (
    <svg viewBox="0 0 44 32" width={40} height={28} aria-hidden>
      <line x1={3} y1={25} x2={41} y2={25} stroke="var(--af-line)" strokeWidth={1} />
      <line x1={3} y1={8} x2={41} y2={8} stroke="var(--af-line)" strokeWidth={1} />
      <line
        x1={3}
        y1={25}
        x2={41}
        y2={8}
        stroke="var(--af-line-strong)"
        strokeWidth={1}
        strokeDasharray="2 2"
      />
      <path
        d={d}
        stroke={active ? 'var(--af-accent)' : 'var(--af-warm)'}
        strokeWidth={1.8}
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EasingPicker({
  value,
  title,
  onChange,
  onDelete,
  onClose,
  anchorEl,
}: {
  value: EasingId;
  title: string;
  onChange: (next: EasingId) => void;
  onDelete?: () => void;
  onClose: () => void;
  anchorEl?: HTMLElement | null;
}): React.JSX.Element | null {
  const ref = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);
  const optRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onCloseRef = useRef(onClose);
  const anchorRef = useRef(anchorEl ?? null);
  onCloseRef.current = onClose;
  anchorRef.current = anchorEl ?? null;

  const [phase, setPhase] = useState<'enter' | 'open' | 'exit'>('enter');
  const closingRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [pos, setPos] = useState<{
    left: number;
    top: number;
    placement: 'top' | 'bottom';
    originX: number;
    maxH: number;
    ready: boolean;
  }>({
    left: 0,
    top: 0,
    placement: 'top',
    originX: PICKER_WIDTH / 2,
    maxH: 600,
    ready: false,
  });

  const naturalHRef = useRef<number | null>(null);
  const [previewId, setPreviewId] = useState<EasingId>(value);
  const [trackMetrics, setTrackMetrics] = useState({ left: 30, travel: 170 });
  const replayRef = useRef<() => void>(() => {});

  useEffect(() => setPreviewId(value), [value]);

  const requestClose = useCallback((restoreFocus: boolean) => {
    if (closingRef.current) return;
    closingRef.current = true;
    setPhase('exit');
    closeTimerRef.current = setTimeout(() => {
      const anchor = anchorRef.current;
      if (restoreFocus && anchor?.isConnected) {
        anchor.focus({ preventScroll: true });
      }
      onCloseRef.current();
    }, EXIT_MS);
  }, []);

  // 定位：open / resize / scroll / 自身尺寸变化时更新（autoUpdate）
  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    const el = ref.current;
    if (!el) return;
    if (!anchor || !anchor.isConnected) {
      if (!closingRef.current) {
        closingRef.current = true;
        onCloseRef.current();
      }
      return;
    }

    const anchorRect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bottomSafe = vh - BOTTOM_SAFE_OFFSET;
    const w = Math.min(PICKER_WIDTH, vw - VIEWPORT_PAD * 2);
    if (naturalHRef.current == null) naturalHRef.current = el.offsetHeight || 420;
    const naturalH = naturalHRef.current;

    const aboveRoom = anchorRect.top - OFFSET - TOP_SAFE;
    const belowRoom = bottomSafe - (anchorRect.bottom + OFFSET);

    let placement: 'top' | 'bottom' = 'top';
    if (aboveRoom >= naturalH) placement = 'top';
    else if (belowRoom >= naturalH) placement = 'bottom';
    else placement = aboveRoom >= belowRoom ? 'top' : 'bottom';

    const roomH = Math.max(120, placement === 'top' ? aboveRoom : belowRoom);
    const usedH = Math.min(naturalH, roomH);

    let top = placement === 'top' ? anchorRect.top - OFFSET - usedH : anchorRect.bottom + OFFSET;
    top = clamp(top, VIEWPORT_PAD, Math.max(VIEWPORT_PAD, bottomSafe - usedH));

    const anchorCenterX = anchorRect.left + anchorRect.width / 2;
    const left = clamp(anchorCenterX - w / 2, VIEWPORT_PAD, Math.max(VIEWPORT_PAD, vw - w - VIEWPORT_PAD));
    const originX = clamp(anchorCenterX - left, 12, w - 12);

    setPos((prev) =>
      prev.left === left &&
      prev.top === top &&
      prev.placement === placement &&
      prev.originX === originX &&
      prev.maxH === roomH &&
      prev.ready
        ? prev
        : { left, top, placement, originX, maxH: roomH, ready: true },
    );
  }, []);

  useLayoutEffect(() => {
    updatePosition();
    const el = ref.current;
    if (el) {
      void el.offsetHeight;
      setPhase('open');
      const activeBtn =
        el.querySelector<HTMLButtonElement>('.af-easing-option[aria-pressed="true"]') ??
        el.querySelector<HTMLButtonElement>('.af-easing-option');
      activeBtn?.focus({ preventScroll: true });
      activeBtn?.scrollIntoView({ block: 'nearest' });
    }

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updatePosition) : null;
    if (ro && el) ro.observe(el);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [updatePosition]);

  // 外部点击 / Esc 关闭
  useEffect(() => {
    const onDown = (e: PointerEvent): void => {
      const target = e.target as Node | null;
      if (!target) return;
      if (ref.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      requestClose(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      requestClose(true);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, [requestClose]);

  // 实时运动演示：直接按缓动函数采样写 transform，起点与终点参考线标出真实 0 与 1 位置
  useEffect(() => {
    const track = trackRef.current;
    const dot = dotRef.current;
    if (!track || !dot) return;

    const computeMetrics = (): { left: number; travel: number } => {
      const w = track.clientWidth || 240;
      const inner = w - 12;
      return { left: 6 + inner * 0.14, travel: inner * 0.7 };
    };

    let metrics = computeMetrics();
    setTrackMetrics(metrics);

    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      dot.style.transform = `translateX(${(metrics.left + metrics.travel - dot.offsetWidth).toFixed(1)}px)`;
      return;
    }

    let raf = 0;
    let startAt = performance.now();
    const fn = EASINGS[previewId];
    const cycleMs = 1650;
    const moveMs = 1250;

    const tick = (now: number): void => {
      const elapsed = (now - startAt) % cycleMs;
      const t = Math.min(1, elapsed / moveMs);
      const v = fn(t);
      const x = metrics.left + v * metrics.travel - dot.offsetWidth / 2;
      dot.style.transform = `translateX(${x.toFixed(1)}px)`;
      raf = requestAnimationFrame(tick);
    };

    replayRef.current = () => {
      startAt = performance.now();
    };
    raf = requestAnimationFrame(tick);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            metrics = computeMetrics();
            setTrackMetrics(metrics);
          })
        : null;
    ro?.observe(track);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [previewId]);

  const onGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const currentIdx = optRefs.current.findIndex((b) => b === document.activeElement);
    if (currentIdx < 0) return;
    let next = currentIdx;
    if (e.key === 'ArrowRight') next = (currentIdx + 1) % EASING_IDS.length;
    else if (e.key === 'ArrowLeft') next = (currentIdx - 1 + EASING_IDS.length) % EASING_IDS.length;
    else if (e.key === 'ArrowDown') next = Math.min(EASING_IDS.length - 1, currentIdx + GRID_COLS);
    else if (e.key === 'ArrowUp') next = Math.max(0, currentIdx - GRID_COLS);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = EASING_IDS.length - 1;
    else return;
    e.preventDefault();
    e.stopPropagation();
    const id = EASING_IDS[next];
    optRefs.current[next]?.focus({ preventScroll: true });
    setPreviewId(id);
  };

  if (typeof document === 'undefined') return null;

  const largePath = curvePathInBox(previewId, 120, 74, 8, 55, 40);
  const meta = EASING_META[previewId];

  return createPortal(
    <div
      ref={ref}
      className="af-easing-popover"
      role="dialog"
      aria-label="选择缓动曲线"
      data-phase={phase}
      style={{
        left: pos.left,
        top: pos.top,
        maxHeight: pos.maxH,
        transformOrigin: `${pos.originX}px ${pos.placement === 'top' ? 'bottom' : 'top'}`,
        transform:
          phase === 'open'
            ? 'translateY(0) scale(1)'
            : phase === 'enter'
              ? `translateY(${pos.placement === 'top' ? 6 : -6}px) scale(0.96)`
              : `translateY(${pos.placement === 'top' ? 4 : -4}px) scale(0.98)`,
        opacity: phase === 'open' ? 1 : 0,
        visibility: pos.ready ? 'visible' : 'hidden',
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span
          title={title}
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 'var(--af-text-sm)',
            fontWeight: 600,
            color: 'var(--af-text)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {title}
        </span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {onDelete && (
            <button
              type="button"
              onClick={() => {
                closingRef.current = true;
                if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
                onDelete();
                onCloseRef.current();
              }}
              style={{
                height: 24,
                padding: '0 6px',
                borderRadius: 'var(--af-radius-xs)',
                fontSize: 'var(--af-text-xs)',
                color: 'var(--af-danger)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                cursor: 'pointer',
              }}
            >
              <Trash size={12} />
              删除
            </button>
          )}
          <button
            type="button"
            aria-label="关闭缓动选择"
            title="关闭（Esc）"
            onClick={() => requestClose(true)}
            className="af-icon-btn af-icon-btn--sm"
            style={{ width: 24, height: 24 }}
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {/* 放大曲线与运动预览 */}
      <div
        style={{
          display: 'flex',
          gap: 'var(--af-space-2)',
          padding: 'var(--af-space-2)',
          borderRadius: 'var(--af-radius-md)',
          background: 'var(--af-surface-2)',
          border: '1px solid var(--af-line)',
          alignItems: 'center',
        }}
      >
        <svg
          viewBox="0 0 120 74"
          width={110}
          height={68}
          aria-label={`${meta.zh} 曲线预览`}
          style={{ flexShrink: 0 }}
        >
          <line x1={8} y1={55} x2={112} y2={55} stroke="var(--af-line-strong)" strokeWidth={1} />
          <line x1={8} y1={15} x2={112} y2={15} stroke="var(--af-line-strong)" strokeWidth={1} />
          <line x1={60} y1={6} x2={60} y2={64} stroke="var(--af-line)" strokeWidth={1} />
          <line
            x1={8}
            y1={55}
            x2={112}
            y2={15}
            stroke="var(--af-line-strong)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <path
            d={largePath}
            stroke="var(--af-accent)"
            strokeWidth={2.2}
            fill="none"
            strokeLinecap="round"
          />
          <circle cx={8} cy={55} r={2.5} fill="var(--af-warm)" />
          <circle cx={112} cy={15} r={2.5} fill="var(--af-warm)" />
        </svg>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 'var(--af-text-sm)', fontWeight: 600, color: 'var(--af-text)' }}>
              {meta.zh}
            </span>
            <span
              style={{
                fontSize: 'var(--af-text-2xs)',
                fontFamily: 'var(--af-font-mono)',
                color: 'var(--af-text-dim)',
              }}
            >
              {meta.en}
            </span>
          </div>
          <div
            style={{
              marginTop: 4,
              fontSize: 'var(--af-text-xs)',
              color: 'var(--af-text-dim)',
              lineHeight: 1.45,
            }}
          >
            {DESCRIPTIONS[previewId]}
          </div>
        </div>
      </div>

      {/* 运动演示条：两条竖线分别标出 0 起点与 1 终点，过冲/蓄力会越过对应参考线 */}
      <div
        ref={trackRef}
        onClick={() => replayRef.current()}
        title="点击重新播放运动预览"
        style={{
          position: 'relative',
          height: 20,
          borderRadius: 'var(--af-radius-xs)',
          background: 'var(--af-surface-2)',
          border: '1px solid var(--af-line)',
          overflow: 'hidden',
          cursor: 'pointer',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: trackMetrics.left,
            width: 1,
            background: 'var(--af-line-strong)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: trackMetrics.left + trackMetrics.travel,
            width: 1,
            background: 'var(--af-text-dim)',
          }}
        />
        <div
          ref={dotRef}
          style={{
            position: 'absolute',
            top: 4,
            left: 0,
            width: 10,
            height: 10,
            borderRadius: 2,
            background: 'var(--af-accent)',
            willChange: 'transform',
          }}
        />
      </div>

      <div ref={gridRef} className="af-easing-grid" role="group" aria-label="缓动曲线列表" onKeyDown={onGridKeyDown}>
        {EASING_IDS.map((id, idx) => {
          const active = id === value;
          return (
            <button
              key={id}
              ref={(el) => {
                optRefs.current[idx] = el;
              }}
              type="button"
              className="af-easing-option"
              aria-pressed={active}
              title={`${EASING_META[id].zh}（${EASING_META[id].en}）：${DESCRIPTIONS[id]}`}
              onMouseEnter={() => setPreviewId(id)}
              onFocus={() => setPreviewId(id)}
              onClick={() => {
                onChange(id);
                requestClose(true);
              }}
            >
              <MiniCurveIcon id={id} active={active} />
              <span style={{ fontSize: 'var(--af-text-2xs)', whiteSpace: 'nowrap' }}>
                {SHORT_LABELS[id]}
              </span>
            </button>
          );
        })}
      </div>

      <div style={{ fontSize: 'var(--af-text-2xs)', color: 'var(--af-text-dim)', paddingLeft: 2 }}>
        方向键切换 · Enter 应用 · Esc 关闭
      </div>
    </div>,
    document.body,
  );
}
