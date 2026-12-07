import type { ReactNode } from 'react';
import { EmptyState, type EmptyStateProps } from './EmptyState.js';
import { ErrorState, type ErrorStateProps } from './ErrorState.js';
import { OfflineBanner } from './OfflineBanner.js';
import { PermissionDenied } from './PermissionDenied.js';

export type AsyncState =
  | 'loading'
  | 'empty'
  | 'error'
  | 'permission-denied'
  | 'offline'
  | 'partial-failure'
  | 'success';

export interface AsyncBoundaryProps {
  state: AsyncState;
  children: ReactNode;
  emptyProps?: EmptyStateProps;
  errorProps?: ErrorStateProps;
  permissionMessage?: string;
}

export function AsyncBoundary({
  state,
  children,
  emptyProps,
  errorProps,
  permissionMessage,
}: AsyncBoundaryProps) {
  if (state === 'loading') {
    return (
      <div aria-busy="true" aria-label="Loading" className="space-y-3">
        <div className="h-6 w-1/3 rounded bg-[var(--bg-elevated)]" />
        <div className="h-24 w-full rounded bg-[var(--bg-elevated)]" />
      </div>
    );
  }

  if (state === 'permission-denied') {
    return <PermissionDenied {...(permissionMessage ? { message: permissionMessage } : {})} />;
  }

  if (state === 'error') {
    return (
      <ErrorState
        {...errorProps}
        message={errorProps?.message ?? 'Failed to load data.'}
      />
    );
  }

  if (state === 'empty') {
    return (
      <EmptyState
        title={emptyProps?.title ?? 'Nothing here yet'}
        description={emptyProps?.description ?? 'Create an item to get started.'}
        action={emptyProps?.action}
      />
    );
  }

  if (state === 'offline') {
    return (
      <div className="space-y-4">
        <OfflineBanner />
        {children}
      </div>
    );
  }

  if (state === 'partial-failure') {
    return (
      <div className="space-y-4">
        <ErrorState
          {...errorProps}
          title="Partial failure"
          message={errorProps?.message ?? 'Some items could not be loaded.'}
        />
        {children}
      </div>
    );
  }

  return <>{children}</>;
}
