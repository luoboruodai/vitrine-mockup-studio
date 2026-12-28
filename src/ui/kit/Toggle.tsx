import { useId, type JSX } from 'react';
import { clsx } from 'clsx';

export interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
  className,
}: ToggleProps): JSX.Element {
  const labelId = useId();
  const flip = (): void => {
    if (!disabled) onChange(!checked);
  };

  return (
    <div className={clsx('af-row', className)}>
      <span className="af-label" id={labelId} onClick={flip}>
        {label}
      </span>
      <button
        type="button"
        role="switch"
        className="af-toggle"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={flip}
      />
    </div>
  );
}
