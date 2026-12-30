import { useEffect, useId, useRef, useState, type ReactNode, type JSX } from 'react';
import { clsx } from 'clsx';
import { Tooltip } from './Tooltip';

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
  /** 行尾附加操作（如色标删除按钮），与色板/HEX 同组右对齐，不挤压标签宽度 */
  right?: ReactNode;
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

function isLabelTruncated(el: HTMLElement): boolean {
  return el.scrollWidth > el.clientWidth + 1;
}

export function ColorField({
  label,
  value,
  onChange,
  presets = [...DEFAULT_COLOR_PRESETS],
  disabled = false,
  className,
  right,
}: ColorFieldProps): JSX.Element {
  const labelId = useId();
  const normalized = normalizeHex(value) ?? value;
  const [hexDraft, setHexDraft] = useState(value);
  const [hexFocused, setHexFocused] = useState(false);

  // 通过 ref 读写最新草稿与原值，避免失焦提交时闭包读到旧草稿或重复提交
  const draftRef = useRef(hexDraft);
  const valueRef = useRef(value);
  valueRef.current = value;

  const updateDraft = (nextDraft: string): void => {
    draftRef.current = nextDraft;
    setHexDraft(nextDraft);
  };

  useEffect(() => {
    if (!hexFocused) updateDraft(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, hexFocused]);

  const commitHex = (): void => {
    const currentValue = valueRef.current;
    const next = normalizeHex(draftRef.current);
    if (!next) {
      updateDraft(currentValue);
      return;
    }
    updateDraft(next);
    if (next !== normalizeHex(currentValue)) {
      // 先同步 ref，保证 Enter 提交后紧跟的 blur 不会重复提交同一值
      valueRef.current = next;
      onChange(next);
    }
  };

  const draftColor = normalizeHex(hexDraft);
  const previewColor = draftColor ?? toNativeColor(value);

  return (
    <div
      className={clsx('af-colorfield', className)}
      data-disabled={disabled ? 'true' : 'false'}
    >
      <div className="af-row af-colorfield__row">
        <Tooltip content={label} isTruncated={isLabelTruncated}>
          <span className="af-label af-colorfield__label" id={labelId}>
            {label}
          </span>
        </Tooltip>
        <div className="af-colorfield__controls">
          <span
            className="af-swatch"
            style={{ ['--af-swatch-color' as string]: previewColor }}
            title={`${label}：${(draftColor ?? normalized).toUpperCase()}`}
          >
            <input
              type="color"
              className="af-colorfield__picker"
              aria-labelledby={labelId}
              disabled={disabled}
              value={toNativeColor(value)}
              onChange={(e) => {
                const next = normalizeHex(e.target.value) ?? e.target.value;
                updateDraft(next);
                onChange(next);
              }}
            />
          </span>
          <input
            type="text"
            className="af-input af-colorfield__hex"
            aria-label={`${label} HEX 色值`}
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            value={hexDraft}
            maxLength={7}
            onFocus={(e) => {
              setHexFocused(true);
              updateDraft(valueRef.current);
              e.currentTarget.select();
            }}
            onBlur={() => {
              setHexFocused(false);
              commitHex();
            }}
            onChange={(e) => {
              updateDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitHex();
              } else if (e.key === 'Escape') {
                // 还原草稿但不 blur，键盘焦点留在当前色值输入框
                e.preventDefault();
                e.stopPropagation();
                updateDraft(valueRef.current);
              }
            }}
          />
          {right}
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
                onClick={() => {
                  updateDraft(np);
                  onChange(np);
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
