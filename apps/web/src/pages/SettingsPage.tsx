import { useCallback, useEffect, useState } from 'react';
import { CopyField, EmptyState, StatusPill } from '@repo/ui';

type SettingsSubTab = 'general' | 'api-keys' | 'infrastructure';

interface ProjectKeys {
  ref: string;
  apiUrl: string;
  anonKey: string;
  serviceKey?: string;
}

export interface SettingsPageProps {
  orgId: string | null;
  project: { id: string; name: string; ref?: string } | null;
}

export function SettingsPage({ orgId, project }: SettingsPageProps) {
  const [subTab, setSubTab] = useState<SettingsSubTab>('general');
  const [keys, setKeys] = useState<ProjectKeys | null>(null);
  const [keysError, setKeysError] = useState<string | null>(null);

  const loadKeys = useCallback(async () => {
    if (!orgId || !project) {
      setKeys(null);
      return;
    }
    try {
      const res = await fetch(`/api/orgs/${orgId}/projects/${project.id}/keys`);
      if (!res.ok) {
        setKeysError('Could not load project keys.');
        return;
      }
      setKeys((await res.json()) as ProjectKeys);
    } catch {
      setKeysError('Could not reach the API server.');
    }
  }, [orgId, project]);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  return (
    <div className="space-y-6">
      <div className="flex gap-2 border-b border-[var(--border-default)] pb-2">
        {(['general', 'api-keys', 'infrastructure'] as SettingsSubTab[]).map((t) => (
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
            {t.replace('-', ' ')}
          </button>
        ))}
      </div>

      {subTab === 'general' ? (
        <div className="max-w-lg space-y-6">
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <h2 className="text-sm font-semibold">Organization</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {orgId ? 'Manage the selected organization from the sidebar.' : 'No organization selected.'}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <h2 className="text-sm font-semibold">Audit retention</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Audit events are append-only, and organizations with recorded activity cannot be
              deleted. This protects the hash-chained audit trail.
            </p>
          </div>
        </div>
      ) : subTab === 'api-keys' ? (
        !project ? (
          <EmptyState
            title="Select a project"
            description="Project API keys are issued per project. Create or select one in the sidebar."
          />
        ) : keys ? (
          <div className="max-w-2xl space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
              <div>
                <h2 className="text-sm font-semibold">{project.name}</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Send the apikey header on every data API request.
                </p>
              </div>
              <StatusPill status="healthy" label="Active" />
            </div>
            <CopyField label="Project ref" value={keys.ref} />
            <CopyField label="Anon key (public)" value={keys.anonKey} />
            {keys.serviceKey ? (
              <CopyField label="Service role key (secret)" value={keys.serviceKey} secret />
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                The service_role key is only shown to organization owners and admins.
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            {keysError ?? 'Loading project keys...'}
          </p>
        )
      ) : !project || !keys ? (
        <p className="text-xs text-[var(--text-secondary)]">
          {project ? (keysError ?? 'Loading project configuration...') : 'Select a project to see its API configuration.'}
        </p>
      ) : (
        <div className="max-w-lg space-y-4">
          <CopyField label="Data API base URL" value={keys.apiUrl} />
          <CopyField label="Runtime" value="PostgreSQL (RLS enforced) + Hono gateway" />
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-secondary)]">
            Storage objects live under the project ref in the local object store. Set{' '}
            <code className="font-mono">DATABASE_URL</code> to use an external PostgreSQL server
            instead of the embedded one.
          </div>
        </div>
      )}
    </div>
  );
}
