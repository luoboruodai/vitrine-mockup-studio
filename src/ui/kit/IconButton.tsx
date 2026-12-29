import type { JSX, ReactNode } from 'react';
import { clsx } from 'clsx';
import { Tooltip } from './Tooltip';

export type IconButtonVariant = 'ghost' | 'pill' | 'solid';

export interface IconButtonProps {
  title: string;
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  variant?: IconButtonVariant;
  className?: string;
  disabled?: boolean;
  /** 可选快捷键提示（如 `⌘Z`），悬停/聚焦时在 Tooltip 内以键帽展示 */
  shortcut?: string;
}

export function IconButton({
  title,
  active,
  onClick,
  children,
  variant = 'ghost',
  className,
  disabled = false,
  shortcut,
}: IconButtonProps): JSX.Element {
  return (
    <Tooltip content={title} shortcut={shortcut}>
      <button
        type="button"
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
    </Tooltip>
  );
}
