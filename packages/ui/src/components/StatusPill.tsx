import { Clock, XCircle } from 'lucide-react';
import { cn } from '../utils.js';

export type StatusKind = 'healthy' | 'pending' | 'failed';

const STATUS_META: Record<StatusKind, { classes: string; Icon?: typeof Clock }> = {
  healthy: {
    classes: 'bg-[var(--status-success-bg)] text-[var(--status-success)]',
  },
  pending: {
    classes: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
    Icon: Clock,
  },
  failed: {
    classes: 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]',
    Icon: XCircle,
  },
};

export interface StatusPillProps {
  status: StatusKind;
  label: string;
  className?: string;
}

export function StatusPill({ status, label, className }: StatusPillProps) {
  const { classes, Icon } = STATUS_META[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium', classes, className)}>
      {Icon ? (
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}
