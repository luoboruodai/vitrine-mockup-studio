import { useMemo, type JSX } from 'react';
import { clsx } from 'clsx';
import type { ParamBag, ParamSpec, ParamValue } from '@/types/scene';
import { Section } from './Section';
import { Slider } from './Slider';
import { ColorField } from './ColorField';
import { Toggle } from './Toggle';
import { SelectField } from './SelectField';
import { Segmented } from './Segmented';
import { TextField } from './TextField';

export interface ParamControlsProps {
  specs: ParamSpec[];
  values: ParamBag;
  onChange: (key: string, value: ParamValue) => void;
  disabled?: boolean;
  className?: string;
}

const FALLBACK_GROUP = '基础参数';

/** 预估 11px 字阶下标签文本宽度（全角按 11.5px、半角按 6.5px） */
function estimateLabelWidth(label: string): number {
  let w = 0;
  for (const ch of label) {
    const cp = ch.codePointAt(0) ?? 0;
    w += cp > 0xff ? 11.5 : 6.5;
  }
  return w;
}

/**
 * kubai 020 §1c：2–5 个短选项用分段控件，其余保留原生 select。
 * 同时校验预估总宽能放进约 276px 检查器列宽，且 4–5 项标签不超过 4 个汉字宽。
 */
function canUseSegmented(options: { label: string }[]): boolean {
  const n = options.length;
  if (n < 2 || n > 5) return false;
  const widths = options.map((o) => estimateLabelWidth(o.label));
  const maxLabel = Math.max(...widths);
  const totalWidth = widths.reduce((sum, w) => sum + w + 12, 0) + 6;
  if (totalWidth > 272) return false;
  if (n <= 3) return maxLabel <= 96;
  return maxLabel <= 48;
}

/**
 * 声明式参数渲染器（契约 §3.6 核心复用组件）：
 * - 按 spec.group 自动分组成 <Section>（保持首次出现顺序）；全部无 group 时平铺渲染
 * - 按 spec.type 分派到 ColorField / Slider / Toggle / SelectField / TextField
 * - values 缺失或类型不符时回落到 spec.default
 */
export function ParamControls({
  specs,
  values,
  onChange,
  disabled = false,
  className,
}: ParamControlsProps): JSX.Element {
  const groups = useMemo(() => {
    const hasGroup = specs.some((s) => s.group !== undefined && s.group !== '');
    if (!hasGroup) return null;
    const map = new Map<string, ParamSpec[]>();
    for (const spec of specs) {
      const name = spec.group && spec.group.trim() !== '' ? spec.group : FALLBACK_GROUP;
      const list = map.get(name);
      if (list) list.push(spec);
      else map.set(name, [spec]);
    }
    return Array.from(map.entries());
  }, [specs]);

  const renderControl = (spec: ParamSpec): JSX.Element => {
    const raw = values[spec.key];
    switch (spec.type) {
      case 'color':
        return (
          <ColorField
            key={spec.key}
            label={spec.label}
            value={typeof raw === 'string' ? raw : spec.default}
            disabled={disabled}
            onChange={(v) => onChange(spec.key, v)}
          />
        );
      case 'slider':
        return (
          <Slider
            key={spec.key}
            label={spec.label}
            value={typeof raw === 'number' && Number.isFinite(raw) ? raw : spec.default}
            min={spec.min}
            max={spec.max}
            step={spec.step}
            unit={spec.unit}
            disabled={disabled}
            onChange={(v) => onChange(spec.key, v)}
          />
        );
      case 'toggle':
        return (
          <Toggle
            key={spec.key}
            label={spec.label}
            checked={typeof raw === 'boolean' ? raw : spec.default}
            disabled={disabled}
            onChange={(v) => onChange(spec.key, v)}
          />
        );
      case 'select': {
        const value = typeof raw === 'string' ? raw : spec.default;
        if (canUseSegmented(spec.options)) {
          return (
            <div className="af-field" key={spec.key}>
              <span className="af-label">{spec.label}</span>
              <Segmented
                size="sm"
                value={value}
                options={spec.options}
                onChange={(v) => onChange(spec.key, v)}
                disabled={disabled}
                ariaLabel={spec.label}
              />
            </div>
          );
        }
        return (
          <SelectField
            key={spec.key}
            label={spec.label}
            value={value}
            options={spec.options}
            disabled={disabled}
            onChange={(v) => onChange(spec.key, v)}
          />
        );
      }
      case 'text':
        return (
          <TextField
            key={spec.key}
            label={spec.label}
            value={typeof raw === 'string' ? raw : spec.default}
            placeholder={spec.placeholder}
            disabled={disabled}
            onChange={(v) => onChange(spec.key, v)}
          />
        );
      default: {
        const exhaustive: never = spec;
        void exhaustive;
        return <></>;
      }
    }
  };

  if (specs.length === 0) {
    return <div className={clsx('af-empty', className)}>此对象暂无可调参数</div>;
  }

  if (!groups) {
    return <div className={clsx('af-param-controls', 'af-param-controls--flat', className)}>{specs.map(renderControl)}</div>;
  }

  return (
    <div className={clsx('af-param-controls', className)}>
      {groups.map(([name, list]) => (
        <Section key={name} title={name} defaultOpen>
          {list.map(renderControl)}
        </Section>
      ))}
    </div>
  );
}
