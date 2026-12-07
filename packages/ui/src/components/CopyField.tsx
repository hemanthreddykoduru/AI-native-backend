import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '../utils.js';

export interface CopyFieldProps {
  label: string;
  value: string;
  secret?: boolean;
  className?: string;
}

export function CopyField({ label, value, secret = false, className }: CopyFieldProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (typeof navigator !== 'undefined') {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, 1500);
    }
  }

  return (
    <div className={cn('space-y-1', className)}>
      <span className="block text-xs font-medium text-[var(--text-secondary)]">{label}</span>
      <div className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2">
        <code className="truncate font-mono text-xs text-[var(--text-primary)]">
          {secret ? '••••••••••••••••' : value}
        </code>
        <button
          type="button"
          onClick={() => {
            void handleCopy();
          }}
          aria-label={`Copy ${label}`}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
        >
          {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
    </div>
  );
}
