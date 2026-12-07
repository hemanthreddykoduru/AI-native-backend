export interface AuditEventItem {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string;
  rowHash: string;
  createdAt: string;
}

export interface AuditLogPageProps {
  events: AuditEventItem[];
}

export function AuditLogPage({ events }: AuditLogPageProps) {
  return (
    <div className="space-y-2">
      {events.map((ev) => (
        <div
          key={ev.id}
          className="flex items-center justify-between rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-sm"
        >
          <span>
            <strong>{ev.action}</strong> — {ev.resourceType}:{ev.resourceId}
          </span>
          <code className="font-mono text-xs text-[var(--text-muted)]">
            {ev.rowHash.slice(0, 12)}…
          </code>
        </div>
      ))}
    </div>
  );
}
