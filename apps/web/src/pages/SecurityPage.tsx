import { RiskBadge, StatusPill } from '@repo/ui';

export function SecurityPage() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div>
          <strong className="text-sm font-semibold">Tenant RLS isolation</strong>
          <p className="text-xs text-[var(--text-secondary)]">
            All tenant-owned control-plane tables enforce `organization_id` RLS policies.
          </p>
        </div>
        <StatusPill status="healthy" label="Enforced" />
      </div>
      <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div>
          <strong className="text-sm font-semibold">Audit log immutability</strong>
          <p className="text-xs text-[var(--text-secondary)]">
            `app_user` role has zero UPDATE/DELETE grants on `audit_events`.
          </p>
        </div>
        <RiskBadge level="low" />
      </div>
    </div>
  );
}
