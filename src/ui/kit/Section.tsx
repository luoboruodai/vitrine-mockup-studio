import { useId, useState, type JSX, type ReactNode } from 'react';
import { clsx } from 'clsx';

export interface SectionProps {
  title: string;
  defaultOpen?: boolean;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}

/**
 * 可折叠分组：旋转小三角 + grid-template-rows 高度过渡。
 * right 区域与折叠触发器并列（避免把按钮嵌进 button 里）。
 * 收起时通过原生 inert 阻断内部控件 Tab 聚焦与读屏触达（kubai 027 §2g、015）。
 */
export function Section({
  title,
  defaultOpen = true,
  right,
  children,
  className,
  disabled = false,
}: SectionProps): JSX.Element {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();

  return (
    <section className={clsx('af-section', className)} data-open={open ? 'true' : 'false'}>
      <div className="af-section__head">
        <button
          type="button"
          className="af-section__trigger"
          aria-expanded={open}
          aria-controls={bodyId}
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="af-section__caret" aria-hidden="true" />
          <span className="af-section__title">{title}</span>
        </button>
        {right !== undefined && right !== null && (
          <div className="af-section__right">{right}</div>
        )}
      </div>
      <div className="af-section__body" id={bodyId} inert={!open}>
        <div className="af-section__inner">
          <div className="af-section__content">{children}</div>
        </div>
      </div>
    </section>
  );
}
