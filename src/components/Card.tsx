import React from 'react';

export interface CardProps {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  className?: string;
  children: React.ReactNode;
}

const PADDING_CLASSES: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-8',
};

export const Card: React.FC<CardProps> = ({
  title,
  description,
  action,
  footer,
  padding = 'md',
  className = '',
  children,
}) => {
  const hasHeader = Boolean(title || description || action);

  return (
    <section
      className={[
        'rounded-2xl bg-surface',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {hasHeader && (
        <div className="flex items-start justify-between gap-4 border-b border-border-subtle px-6 py-5">
          <div className="min-w-0">
            {title && (
              <h2 className="text-base font-semibold text-ink-primary">
                {title}
              </h2>
            )}
            {description && (
              <p className="mt-1 text-sm text-ink-secondary">{description}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}

      <div className={PADDING_CLASSES[padding]}>{children}</div>

      {footer && (
        <div className="border-t border-border-subtle px-6 py-4">{footer}</div>
      )}
    </section>
  );
};
