import { useState } from 'react';
import { RiskBadge, StatusPill } from '@repo/ui';

type TemplateId = 'tenant-isolation' | 'owner-only' | 'public-read-auth-write';

const MATRIX_PREVIEW: Record<
  TemplateId,
  Array<{ identity: string; select: boolean; insert: boolean; update: boolean; del: boolean }>
> = {
  'tenant-isolation': [
    { identity: 'Org Member (same org)', select: true, insert: true, update: true, del: true },
    { identity: 'Other Org User', select: false, insert: false, update: false, del: false },
    { identity: 'Anonymous', select: false, insert: false, update: false, del: false },
  ],
  'owner-only': [
    { identity: 'Row Owner', select: true, insert: true, update: true, del: true },
    { identity: 'Other Org Member', select: false, insert: false, update: false, del: false },
    { identity: 'Anonymous', select: false, insert: false, update: false, del: false },
  ],
  'public-read-auth-write': [
    { identity: 'Authenticated User', select: true, insert: true, update: true, del: true },
    { identity: 'Anonymous', select: true, insert: false, update: false, del: false },
  ],
};

export function SecurityPage() {
  const [template, setTemplate] = useState<TemplateId>('tenant-isolation');
  const rows = MATRIX_PREVIEW[template];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <div>
            <strong className="text-sm font-semibold">Tenant RLS isolation</strong>
            <p className="text-xs text-[var(--text-secondary)]">
              All tenant-owned tables enforce Row-Level Security.
            </p>
          </div>
          <StatusPill status="healthy" label="Enforced" />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <div>
            <strong className="text-sm font-semibold">Audit log immutability</strong>
            <p className="text-xs text-[var(--text-secondary)]">
              Zero UPDATE/DELETE grants on append-only audit events.
            </p>
          </div>
          <RiskBadge level="low" />
        </div>
      </div>

      <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">RLS Policy Simulator</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Preview identity × operation access before applying a policy.
            </p>
          </div>
          <select
            aria-label="Select RLS policy template"
            value={template}
            onChange={(e) => {
              setTemplate(e.target.value as TemplateId);
            }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
          >
            <option value="tenant-isolation">tenant-isolation</option>
            <option value="owner-only">owner-only</option>
            <option value="public-read-auth-write">public-read-auth-write</option>
          </select>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--border-default)] text-[var(--text-muted)]">
            <tr>
              <th className="py-2 font-medium">Identity</th>
              <th className="py-2 font-medium">SELECT</th>
              <th className="py-2 font-medium">INSERT</th>
              <th className="py-2 font-medium">UPDATE</th>
              <th className="py-2 font-medium">DELETE</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-default)]">
            {rows.map((r) => (
              <tr key={r.identity}>
                <td className="py-2 font-medium">{r.identity}</td>
                <td className="py-2">{r.select ? 'Allow' : 'Deny'}</td>
                <td className="py-2">{r.insert ? 'Allow' : 'Deny'}</td>
                <td className="py-2">{r.update ? 'Allow' : 'Deny'}</td>
                <td className="py-2">{r.del ? 'Allow' : 'Deny'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
