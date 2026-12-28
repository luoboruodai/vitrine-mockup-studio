import { useId, type JSX } from 'react';
import { clsx } from 'clsx';

export interface TextFieldProps {
  label?: string;
  value: string;
  placeholder?: string;
  multiline?: boolean;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
}

export function TextField({
  label,
  value,
  placeholder,
  multiline = false,
  onChange,
  disabled = false,
  className,
}: TextFieldProps): JSX.Element {
  const id = useId();

  const control = multiline ? (
    <textarea
      id={label ? id : undefined}
      className={clsx('af-input', !label && className)}
      rows={3}
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={label ? undefined : placeholder ?? '文本输入'}
      onChange={(e) => onChange(e.target.value)}
    />
  ) : (
    <input
      id={label ? id : undefined}
      type="text"
      className={clsx('af-input', !label && className)}
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={label ? undefined : placeholder ?? '文本输入'}
      onChange={(e) => onChange(e.target.value)}
    />
  );

  if (!label) return control;

  return (
    <div className={clsx('af-textfield', className)}>
      <label className="af-label" htmlFor={id}>
        {label}
      </label>
      {control}
    </div>
  );
}
