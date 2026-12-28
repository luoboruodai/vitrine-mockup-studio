/**
 * S11 `ui-panels` — 关键帧缓动曲线选择浮层（带 SVG 曲线预览）
 */

import { useEffect, useRef } from 'react';
import type React from 'react';
import { Trash } from 'lucide-react';
import type { EasingId } from '@/types/scene';
import { EASING_LABELS } from '@/anim';
import { EASING_FALLBACK_LABELS } from '../constants';
import { easingCurvePath } from '../animUtils';

const ALL_EASINGS = Object.keys(EASING_FALLBACK_LABELS) as EasingId[];

function labelOf(id: EasingId): string {
  const dict = EASING_LABELS as Partial<Record<EasingId, string>> | undefined;
  return dict?.[id] ?? EASING_FALLBACK_LABELS[id];
}

export function EasingPicker({
  value,
  title,
  onChange,
  onDelete,
  onClose,
}: {
  value: EasingId;
  title: string;
  onChange: (next: EasingId) => void;
  onDelete?: () => void;
  onClose: () => void;
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="af-panel"
      role="dialog"
      aria-label="选择缓动曲线"
      style={{
        position: 'absolute',
        bottom: 'calc(100% + 10px)',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 40,
        width: 280,
        padding: 10,
        borderRadius: 'var(--af-radius-lg)',
        border: '1px solid var(--af-line-strong)',
        background: 'var(--af-surface)',
        boxShadow: 'var(--af-shadow-hud)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
          gap: 8,
        }}
      >
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            color: 'var(--af-text)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {title}
        </span>
        {onDelete && (
          <button
            type="button"
            className="af-pill"
            onClick={onDelete}
            style={{
              fontSize: 10.5,
              color: 'var(--af-danger)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Trash size={11} />
            删除
          </button>
        )}
      </div>

      <div className="af-grid-3" style={{ gap: 4 }}>
        {ALL_EASINGS.map((id) => {
          const active = id === value;
          return (
            <button
              key={id}
              type="button"
              className={active ? 'af-card af-card--selected' : 'af-card'}
              onClick={() => {
                onChange(id);
                onClose();
              }}
              title={labelOf(id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 3,
                padding: '5px 3px',
                cursor: 'pointer',
                border: active ? '1px solid var(--af-accent)' : '1px solid var(--af-line)',
                background: active ? 'rgba(216,255,74,0.08)' : 'var(--af-surface-2)',
              }}
            >
              <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden>
                <path
                  d="M1 23 L23 1"
                  stroke="var(--af-line-strong)"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                  fill="none"
                />
                <path
                  d={easingCurvePath(id)}
                  stroke={active ? 'var(--af-accent)' : 'var(--af-warm)'}
                  strokeWidth="1.6"
                  fill="none"
                  strokeLinecap="round"
                />
              </svg>
              <span
                style={{
                  fontSize: 9.5,
                  color: active ? 'var(--af-accent)' : 'var(--af-text-dim)',
                  whiteSpace: 'nowrap',
                }}
              >
                {labelOf(id)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
