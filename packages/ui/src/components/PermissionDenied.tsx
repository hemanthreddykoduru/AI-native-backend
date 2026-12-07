import { ShieldAlert } from 'lucide-react';
import { cn } from '../utils.js';

export interface PermissionDeniedProps {
  message?: string;
  className?: string;
}

export function PermissionDenied({
  message = 'You do not have permission to view this resource.',
  className,
}: PermissionDeniedProps) {
  return (
    <div role="alert" className={cn('flex items-center gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-6', className)}>
      <ShieldAlert className="h-5 w-5 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Permission denied</h2>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{message}</p>
      </div>
    </div>
  );
}
