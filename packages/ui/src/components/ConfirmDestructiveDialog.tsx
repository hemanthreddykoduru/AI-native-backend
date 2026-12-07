import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '../utils.js';

export interface ConfirmDestructiveDialogProps {
  open: boolean;
  title: string;
  description: string;
  resourceName: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  className?: string;
}

export function ConfirmDestructiveDialog({
  open,
  title,
  description,
  resourceName,
  confirmLabel = 'Delete resource',
  onConfirm,
  onCancel,
  className,
}: ConfirmDestructiveDialogProps) {
  const [typed, setTyped] = useState('');

  if (!open) return null;

  const canConfirm = typed === resourceName;

  return (
    <div role="dialog" aria-modal="true" className={cn('fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-canvas)] p-4', className)}>
      <div className="w-full max-w-md rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6">
        <div className="flex items-center gap-2 text-[var(--status-danger)]">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
        </div>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">{description}</p>
        <label className="mt-4 block text-xs font-medium text-[var(--text-secondary)]">
          Type <span className="font-mono text-[var(--text-primary)]">{resourceName}</span> to confirm
          <input
            type="text"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
            }}
            className="mt-1.5 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
          />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-[var(--border-default)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={onConfirm}
            className="rounded-md bg-[var(--status-danger)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] disabled:opacity-40"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
