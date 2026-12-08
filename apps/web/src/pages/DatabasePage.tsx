import { useCallback, useEffect, useState } from 'react';
import { AsyncBoundary, CopyField, EmptyState, StatusPill, type AsyncState } from '@repo/ui';

type DbSubTab = 'branches' | 'tables' | 'extensions';

interface SchemaColumn {
  name: string;
  dataType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
}

interface SchemaTable {
  schema: string;
  name: string;
  rlsEnabled: boolean;
  columns: SchemaColumn[];
}

interface SchemaExtension {
  name: string;
  schema: string;
  version: string;
}

export interface DatabasePageProps {
  orgId: string | null;
  project: { id: string; name: string; ref?: string } | null;
}

export function DatabasePage({ orgId, project }: DatabasePageProps) {
  const [subTab, setSubTab] = useState<DbSubTab>('branches');
  const [tables, setTables] = useState<SchemaTable[]>([]);
  const [extensions, setExtensions] = useState<SchemaExtension[]>([]);
  const [state, setState] = useState<AsyncState>('empty');
  const [error, setError] = useState('');

  const loadSchema = useCallback(async () => {
    if (!orgId || !project) {
      setTables([]);
      setState('empty');
      return;
    }
    setState('loading');
    try {
      const res = await fetch(`/api/orgs/${orgId}/projects/${project.id}/schema`);
      if (res.status === 403) {
        setState('permission-denied');
        return;
      }
      if (!res.ok) {
        setError('Failed to inspect the project database.');
        setState('error');
        return;
      }
      const data = (await res.json()) as {
        tables: SchemaTable[];
        extensions?: SchemaExtension[];
      };
      setTables(data.tables);
      setExtensions(data.extensions ?? []);
      setState(data.tables.length > 0 ? 'success' : 'empty');
    } catch {
      setError(navigator.onLine ? 'Could not reach the API server.' : 'You are offline.');
      setState(navigator.onLine ? 'error' : 'offline');
    }
  }, [orgId, project]);

  useEffect(() => {
    void loadSchema();
  }, [loadSchema]);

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
        project ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">{project.name}</h2>
                <StatusPill status="healthy" label="PostgreSQL" />
              </div>
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                Main branch for this project. Row-Level Security is enforced for every request made
                with the anon and authenticated roles.
              </p>
              <div className="mt-4 space-y-3">
                <CopyField label="Project ref" value={project.ref ?? 'not provisioned'} />
                {project.ref ? (
                  <CopyField label="Data API" value={`/api/v1/${project.ref}`} />
                ) : null}
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Auth</h2>
                <StatusPill status="healthy" label="JWT + RLS" />
              </div>
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                Project users sign in through <code className="font-mono">/auth/sign-up</code> and{' '}
                <code className="font-mono">/auth/sign-in</code>. Requests run as the{' '}
                <code className="font-mono">authenticated</code> role, and policies can use{' '}
                <code className="font-mono">auth.uid()</code>.
              </p>
            </div>
          </div>
        ) : (
          <EmptyState
            title="Select a project"
            description="Create or select a project in the sidebar to inspect its database."
          />
        )
      ) : subTab === 'tables' ? (
        <AsyncBoundary
          state={project ? state : 'empty'}
          emptyProps={{
            title: 'No tables yet',
            description:
              'Open the AI SQL Assistant, propose a change, and apply it to create your first table.',
          }}
          errorProps={{
            message: error,
            onRetry: () => {
              void loadSchema();
            },
          }}
        >
          <div className="space-y-4">
            {tables.map((table) => (
              <div
                key={`${table.schema}.${table.name}`}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-mono text-sm font-semibold">
                    {table.schema}.{table.name}
                  </h2>
                  <StatusPill
                    status={table.rlsEnabled ? 'healthy' : 'failed'}
                    label={table.rlsEnabled ? 'RLS enabled' : 'RLS off'}
                  />
                </div>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-[var(--text-muted)]">
                      <tr>
                        <th className="py-1.5 pr-4 font-medium">Column</th>
                        <th className="py-1.5 pr-4 font-medium">Type</th>
                        <th className="py-1.5 pr-4 font-medium">Nullable</th>
                        <th className="py-1.5 font-medium">Key</th>
                      </tr>
                    </thead>
                    <tbody>
                      {table.columns.map((column) => (
                        <tr key={column.name} className="border-t border-[var(--border-default)]">
                          <td className="py-1.5 pr-4 font-mono">{column.name}</td>
                          <td className="py-1.5 pr-4 font-mono text-[var(--text-secondary)]">
                            {column.dataType}
                          </td>
                          <td className="py-1.5 pr-4 text-[var(--text-secondary)]">
                            {column.isNullable ? 'yes' : 'no'}
                          </td>
                          <td className="py-1.5 text-[var(--text-secondary)]">
                            {column.isPrimaryKey ? 'PK' : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </AsyncBoundary>
      ) : extensions.length === 0 ? (
        <EmptyState
          title="No extensions reported"
          description="Select a project with a live database to list its installed PostgreSQL extensions."
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {extensions.map((ext) => (
            <div
              key={ext.name}
              className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
            >
              <div>
                <code className="font-mono text-xs font-semibold">{ext.name}</code>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {ext.schema} · v{ext.version}
                </p>
              </div>
              <StatusPill status="healthy" label="Installed" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
