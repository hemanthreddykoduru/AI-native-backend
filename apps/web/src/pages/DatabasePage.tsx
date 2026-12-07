import { useState } from 'react';
import { CopyField, StatusPill } from '@repo/ui';

type DbSubTab = 'branches' | 'tables' | 'extensions';

export function DatabasePage() {
  const [subTab, setSubTab] = useState<DbSubTab>('branches');

  return (
    <div className="space-y-6">
      <div className="flex gap-2 border-b border-[var(--border-default)] pb-2">
        {(['branches', 'tables', 'extensions'] as DbSubTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setSubTab(t);
            }}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
              subTab === t
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {subTab === 'branches' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">main</h2>
              <StatusPill status="healthy" label="PostgreSQL 18" />
            </div>
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              Production control-plane &amp; project branch. Protected by preview-first migrations.
            </p>
            <div className="mt-4">
              <CopyField label="Region" value="ap-southeast-2" />
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">preview</h2>
              <StatusPill status="pending" label="Ephemeral" />
            </div>
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              Isolated branch used to validate AI-proposed SQL and RLS policies before approval.
            </p>
          </div>
        </div>
      ) : subTab === 'tables' ? (
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 text-xs text-[var(--text-secondary)]">
          Read-only Table Browser (`GET /api/orgs/:orgId/projects/:projectId/schema`). Connect a
          project database to inspect tables, columns, and RLS status.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {['pgvector', 'uuid-ossp', 'pg_cron'].map((ext) => (
            <div
              key={ext}
              className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
            >
              <code className="font-mono text-xs font-semibold">{ext}</code>
              <StatusPill status="healthy" label="Available" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
