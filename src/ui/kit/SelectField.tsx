import { useId, type JSX } from 'react';
import { clsx } from 'clsx';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFieldProps {
  label?: string;
  value: string;
  options: SelectOption[];
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  disabled = false,
  className,
}: SelectFieldProps): JSX.Element {
  const id = useId();
  const control = (
    <select
      id={label ? id : undefined}
      className={clsx('af-select', !label && className)}
      value={value}
      disabled={disabled}
      aria-label={label ? undefined : '选择'}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );

  if (!label) return control;

  return (
    <div className={clsx('af-selectfield', 'af-selectfield--inline', className)}>
      <label className="af-label" htmlFor={id}>
        {label}
      </label>
      {control}
    </div>
  );
}
