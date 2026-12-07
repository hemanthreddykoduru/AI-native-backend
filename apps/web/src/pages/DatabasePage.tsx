import { CopyField, StatusPill } from '@repo/ui';

export function DatabasePage() {
  return (
    <div className="space-y-6">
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
    </div>
  );
}
