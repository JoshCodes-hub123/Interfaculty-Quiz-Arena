import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Minus,
} from 'lucide-react';
import type { StatusTone } from '../lib/types';

export interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
  className?: string;
}

const TONE_STYLES: Record<StatusTone, string> = {
  neutral: 'bg-surface-elevated text-ink-secondary border-border-subtle',
  info: 'bg-info-subtle text-sky-300 border-info/30',
  success: 'bg-success-subtle text-emerald-300 border-success/30',
  warning: 'bg-warning-subtle text-amber-300 border-warning/30',
  danger: 'bg-danger-subtle text-red-300 border-danger/30',
};

const TONE_ICONS: Record<StatusTone, React.ComponentType<{ className?: string }>> = {
  neutral: Minus,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertCircle,
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone = 'neutral',
  className = '',
}) => {
  const Icon = TONE_ICONS[tone];

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0',
        TONE_STYLES[tone],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
