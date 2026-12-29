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
  /** 无 label 时的可访问名称（说明选择什么，kubai 020 §2） */
  ariaLabel?: string;
  /** 直接附加到 <select> 上的类名 */
  controlClassName?: string;
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  disabled = false,
  className,
  ariaLabel,
  controlClassName,
}: SelectFieldProps): JSX.Element {
  const id = useId();
  const control = (
    <select
      id={label ? id : undefined}
      className={clsx('af-select', controlClassName)}
      value={value}
      disabled={disabled}
      aria-label={label ? undefined : ariaLabel ?? '选择'}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );

  if (!label) {
    return (
      <div className={clsx('af-selectfield', 'af-selectfield--bare', className)}>{control}</div>
    );
  }

  return (
    <div className={clsx('af-selectfield', 'af-selectfield--inline', className)}>
      <label className="af-label" htmlFor={id}>
        {label}
      </label>
      {control}
    </div>
  );
}
