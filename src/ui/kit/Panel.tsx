import type { JSX, ReactNode } from 'react';
import { clsx } from 'clsx';

export interface PanelProps {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Panel({ title, action, children, className }: PanelProps): JSX.Element {
  const hasHead = title !== undefined || action !== undefined;
  return (
    <div className={clsx('af-panel', className)}>
      {hasHead && (
        <div className="af-panel__head">
          {title !== undefined ? <h3 className="af-panel__title">{title}</h3> : <span />}
          {action !== undefined && <div className="af-panel__action">{action}</div>}
        </div>
      )}
      <div className="af-panel__body">{children}</div>
    </div>
  );
}
