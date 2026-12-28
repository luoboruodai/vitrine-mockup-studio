import type { JSX, ReactNode } from 'react';
import { clsx } from 'clsx';

export type IconButtonVariant = 'ghost' | 'pill' | 'solid';

export interface IconButtonProps {
  title: string;
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  variant?: IconButtonVariant;
  className?: string;
  disabled?: boolean;
}

export function IconButton({
  title,
  active,
  onClick,
  children,
  variant = 'ghost',
  className,
  disabled = false,
}: IconButtonProps): JSX.Element {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active !== undefined ? active : undefined}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'af-icon-btn',
        variant === 'pill' && 'af-icon-btn--pill',
        variant === 'solid' && 'af-icon-btn--solid',
        active === true && 'af-icon-btn--active',
        className,
      )}
    >
      {children}
    </button>
  );
}
