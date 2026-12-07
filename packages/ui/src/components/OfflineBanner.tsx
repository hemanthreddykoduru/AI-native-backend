import { WifiOff } from 'lucide-react';
import { cn } from '../utils.js';

export interface OfflineBannerProps {
  className?: string;
}

export function OfflineBanner({ className }: OfflineBannerProps) {
  return (
    <div role="status" className={cn('flex items-center gap-2 rounded-md border border-[var(--status-warning)] bg-[var(--status-warning-bg)] px-4 py-2 text-xs font-medium text-[var(--status-warning)]', className)}>
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>You are offline. Changes cannot be saved until your connection returns.</span>
    </div>
  );
}
