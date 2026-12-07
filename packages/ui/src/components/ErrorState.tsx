import { AlertCircle, RefreshCw } from 'lucide-react';
import { cn } from '../utils.js';

export interface ErrorStateProps {
  title?: string;
  message: string;
  hint?: string;
  requestId?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  hint,
  requestId,
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div role="alert" className={cn('rounded-lg border border-[var(--status-danger)] bg-[var(--bg-surface)] p-6', className)}>
      <div className="flex items-start gap-3">
        <AlertCircle className="h-5 w-5 shrink-0 text-[var(--status-danger)]" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{message}</p>
          {hint ? <p className="mt-1 text-xs text-[var(--text-muted)]">{hint}</p> : null}
          {requestId ? (
            <p className="mt-2 font-mono text-xs text-[var(--text-muted)]">Request ID: {requestId}</p>
          ) : null}
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry request
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
