import type { JSX, ReactNode } from 'react';
import { clsx } from 'clsx';

export type ButtonVariant = 'primary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps {
  children: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  className?: string;
}

export function Button({
  children,
  onClick,
  variant = 'ghost',
  size = 'md',
  disabled = false,
  className,
}: ButtonProps): JSX.Element {
  return (
    <button
      type="button"
      className={clsx('af-btn', `af-btn--${variant}`, `af-btn--${size}`, className)}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
