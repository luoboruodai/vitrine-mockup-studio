import type { JSX, ReactNode } from 'react';
import { clsx } from 'clsx';
import { useDelayedFlag } from './utils';

export type ButtonVariant = 'primary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps {
  children: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  className?: string;
  /** 忙碌态：阻止重复点击但保持可聚焦与宽度不变；spinner 延迟 300ms 显示、至少驻留 500ms */
  loading?: boolean;
}

export function Button({
  children,
  onClick,
  variant = 'ghost',
  size = 'md',
  disabled = false,
  className,
  loading = false,
}: ButtonProps): JSX.Element {
  const showSpinner = useDelayedFlag(loading, 300, 500);

  return (
    <button
      type="button"
      className={clsx('af-btn', `af-btn--${variant}`, `af-btn--${size}`, className)}
      disabled={disabled}
      aria-busy={loading || undefined}
      data-loading={loading ? 'true' : undefined}
      data-spinner={showSpinner ? 'true' : undefined}
      onClick={() => {
        if (loading || disabled) return;
        onClick?.();
      }}
    >
      <span className="af-btn__label">{children}</span>
      {showSpinner && <span className="af-spinner" aria-hidden="true" />}
    </button>
  );
}
