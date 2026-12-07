import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';
import { cn } from '../utils.js';

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center', className)}>
      <Inbox className="h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
      <h2 className="mt-3 text-base font-medium text-[var(--text-primary)]">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-[var(--text-secondary)]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
