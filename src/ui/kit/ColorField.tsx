import { useEffect, useId, useState, type JSX } from 'react';
import { clsx } from 'clsx';

export interface SwatchPreset {
  name: string;
  value: string;
}

/** Vitrine 范样橱窗预设色板：骨白 / 陶土米 / 鼠尾草 / 酸柠 / 钴蓝 / 砖红 / 墨黑 / 暖灰 */
export const VITRINE_SWATCHES: readonly SwatchPreset[] = [
  { name: '骨白', value: '#f2efe9' },
  { name: '陶土米', value: '#e0ccb2' },
  { name: '鼠尾草', value: '#9cae8c' },
  { name: '酸柠', value: '#d8ff4a' },
  { name: '钴蓝', value: '#3555d8' },
  { name: '砖红', value: '#b8543c' },
  { name: '墨黑', value: '#141416' },
  { name: '暖灰', value: '#9b978f' },
] as const;

export const DEFAULT_COLOR_PRESETS: readonly string[] = VITRINE_SWATCHES.map((s) => s.value);

export interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  presets?: string[];
  disabled?: boolean;
  className?: string;
}

/** 归一化 #rgb / rgb / #rrggbb / rrggbb → #rrggbb（小写），非法返回 null */
function normalizeHex(input: string): string | null {
  const raw = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    const [r, g, b] = raw;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toLowerCase()}`;
  return null;
}

/** 原生 <input type="color"> 只接受 7 位 #rrggbb */
function toNativeColor(v: string): string {
  return normalizeHex(v) ?? '#000000';
}

function swatchName(hex: string): string {
  const hit = VITRINE_SWATCHES.find((s) => s.value === hex.toLowerCase());
  return hit ? `${hit.name} ${hex.toUpperCase()}` : hex.toUpperCase();
}

export function ColorField({
  label,
  value,
  onChange,
  presets = [...DEFAULT_COLOR_PRESETS],
  disabled = false,
  className,
}: ColorFieldProps): JSX.Element {
  const labelId = useId();
  const normalized = normalizeHex(value) ?? value;
  const [hexDraft, setHexDraft] = useState(value);
  const [hexFocused, setHexFocused] = useState(false);

  useEffect(() => {
    if (!hexFocused) setHexDraft(value);
  }, [value, hexFocused]);

  const commitHex = (): void => {
    const next = normalizeHex(hexDraft);
    if (next && next !== normalizeHex(value)) onChange(next);
    else setHexDraft(value);
  };

  return (
    <div
      className={clsx('af-colorfield', className)}
      data-disabled={disabled ? 'true' : 'false'}
    >
      <div className="af-row">
        <span className="af-label" id={labelId}>
          {label}
        </span>
        <div className="af-colorfield__controls">
          <span
            className="af-swatch"
            style={{ ['--af-swatch-color' as string]: normalized }}
            title={`${label}：${normalized}`}
          >
            <input
              type="color"
              className="af-colorfield__picker"
              aria-labelledby={labelId}
              disabled={disabled}
              value={toNativeColor(value)}
              onChange={(e) => onChange(e.target.value)}
            />
          </span>
          <input
            type="text"
            className="af-input af-colorfield__hex"
            aria-label={`${label} HEX 色值`}
            spellCheck={false}
            disabled={disabled}
            value={hexDraft}
            maxLength={9}
            onFocus={(e) => {
              setHexFocused(true);
              e.currentTarget.select();
            }}
            onBlur={() => {
              setHexFocused(false);
              commitHex();
            }}
            onChange={(e) => {
              setHexDraft(e.target.value);
              const next = normalizeHex(e.target.value);
              if (next && e.target.value.trim().replace(/^#/, '').length === 6) onChange(next);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitHex();
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setHexDraft(value);
                e.currentTarget.blur();
              }
            }}
          />
        </div>
      </div>
      {presets.length > 0 && (
        <div className="af-colorfield__presets" role="group" aria-label={`${label} 预设色板`}>
          {presets.map((p) => {
            const np = normalizeHex(p) ?? p;
            const active = np.toLowerCase() === normalized.toLowerCase();
            return (
              <button
                key={p}
                type="button"
                className={clsx('af-swatch', 'af-swatch--sm', active && 'af-swatch--active')}
                style={{ ['--af-swatch-color' as string]: np }}
                title={swatchName(np)}
                aria-label={swatchName(np)}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => onChange(np)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
