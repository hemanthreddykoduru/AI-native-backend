import type { ReactNode } from 'react';
import { cn } from '../utils.js';

export interface AppShellProps {
  sidebar: ReactNode;
  header?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function AppShell({ sidebar, header, children, className }: AppShellProps) {
  return (
    <div className={cn('min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]', className)}>
      <aside className="w-64 shrink-0 border-r border-[var(--border-default)] bg-[var(--bg-surface)]">
        {sidebar}
      </aside>
      <div className="flex-1 flex flex-col min-w-0">
        {header ? (
          <header className="h-14 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-6 flex items-center justify-between">
            {header}
          </header>
        ) : null}
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
