import { useMemo, type JSX } from 'react';
import { clsx } from 'clsx';
import type { ParamBag, ParamSpec, ParamValue } from '@/types/scene';
import { Section } from './Section';
import { Slider } from './Slider';
import { ColorField } from './ColorField';
import { Toggle } from './Toggle';
import { SelectField } from './SelectField';
import { TextField } from './TextField';

export interface ParamControlsProps {
  specs: ParamSpec[];
  values: ParamBag;
  onChange: (key: string, value: ParamValue) => void;
  disabled?: boolean;
  className?: string;
}

const FALLBACK_GROUP = '基础参数';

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
      case 'select':
        return (
          <SelectField
            key={spec.key}
            label={spec.label}
            value={typeof raw === 'string' ? raw : spec.default}
            options={spec.options}
            disabled={disabled}
            onChange={(v) => onChange(spec.key, v)}
          />
        );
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
