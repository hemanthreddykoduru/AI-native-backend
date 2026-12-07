import { AlertOctagon, AlertTriangle } from 'lucide-react';
import { cn } from '../utils.js';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

const RISK_META: Record<RiskLevel, { label: string; classes: string; Icon?: typeof AlertTriangle }> = {
  low: {
    label: 'Low risk',
    classes: 'bg-[var(--status-success-bg)] text-[var(--status-success)]',
  },
  medium: {
    label: 'Medium risk',
    classes: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
    Icon: AlertTriangle,
  },
  high: {
    label: 'High risk',
    classes: 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]',
    Icon: AlertOctagon,
  },
  critical: {
    label: 'Critical risk',
    classes: 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]',
    Icon: AlertOctagon,
  },
};

export interface RiskBadgeProps {
  level: RiskLevel;
  className?: string;
}

export function RiskBadge({ level, className }: RiskBadgeProps) {
  const { label, classes, Icon } = RISK_META[level];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium', classes, className)}>
      {Icon ? (
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}
