import { useCallback, useEffect, useState } from 'react';
import { EmptyState, StatusPill } from '@repo/ui';

interface SchemaTable {
  schema: string;
  name: string;
  rlsEnabled: boolean;
}

interface Policy {
  schema: string;
  table: string;
  name: string;
  command: string;
  roles: string[];
}

interface ProjectSchema {
  tables: SchemaTable[];
  policies: Policy[];
  extensions: Array<{ name: string; schema: string; version: string }>;
  inspectedAt: string;
}

export interface SecurityPageProps {
  orgId: string | null;
  project: { id: string; name: string; ref?: string } | null;
}

export function SecurityPage({ orgId, project }: SecurityPageProps) {
  const [schema, setSchema] = useState<ProjectSchema | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!orgId || !project) {
      setSchema(null);
      return;
    }
    try {
      const res = await fetch(`/api/orgs/${orgId}/projects/${project.id}/schema`);
      if (!res.ok) {
        setError('Could not inspect project security settings.');
        return;
      }
      setSchema((await res.json()) as ProjectSchema);
    } catch {
      setError('Could not reach the API server.');
    }
  }, [orgId, project]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!orgId || !project) {
    return (
      <EmptyState
        title="Select a project"
        description="Row-Level Security and policies are reported per project database."
      />
    );
  }

  if (error) {
    return (
      <p role="alert" className="text-xs text-[var(--status-danger)]">
        {error}
      </p>
    );
  }

  if (!schema) {
    return <p className="text-xs text-[var(--text-secondary)]">Inspecting database security...</p>;
  }

  const rlsTables = schema.tables.filter((table) => table.rlsEnabled);
  const unprotected = schema.tables.filter((table) => !table.rlsEnabled);
  const policyCount = schema.policies.length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <div>
            <strong className="text-sm font-semibold">Tables with RLS</strong>
            <p className="text-xs text-[var(--text-secondary)]">
              {rlsTables.length} of {schema.tables.length} public tables
            </p>
          </div>
          <StatusPill
            status={unprotected.length === 0 ? 'healthy' : 'pending'}
            label={
              unprotected.length === 0 ? 'Enforced' : `${String(unprotected.length)} off`
            }
          />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <div>
            <strong className="text-sm font-semibold">Policies</strong>
            <p className="text-xs text-[var(--text-secondary)]">Defined on public tables</p>
          </div>
          <StatusPill status={policyCount > 0 ? 'healthy' : 'pending'} label={String(policyCount)} />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <div>
            <strong className="text-sm font-semibold">Extensions</strong>
            <p className="text-xs text-[var(--text-secondary)]">Installed in this database</p>
          </div>
          <StatusPill status="healthy" label={String(schema.extensions.length)} />
        </div>
      </div>

      {schema.tables.length === 0 ? (
        <EmptyState
          title="No tables yet"
          description="Create a table with the SQL Assistant to see its RLS state and policies here."
        />
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <h2 className="text-sm font-semibold">Table security</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Table</th>
                    <th className="py-2 pr-4 font-medium">RLS</th>
                    <th className="py-2 font-medium">Policies</th>
                  </tr>
                </thead>
                <tbody>
                  {schema.tables.map((table) => {
                    const policies = schema.policies.filter(
                      (policy) => policy.table === table.name && policy.schema === table.schema,
                    );
                    return (
                      <tr
                        key={`${table.schema}.${table.name}`}
                        className="border-t border-[var(--border-default)]"
                      >
                        <td className="py-2 pr-4 font-mono">
                          {table.schema}.{table.name}
                        </td>
                        <td className="py-2 pr-4">
                          <StatusPill
                            status={table.rlsEnabled ? 'healthy' : 'failed'}
                            label={table.rlsEnabled ? 'Enabled' : 'Disabled'}
                          />
                        </td>
                        <td className="py-2 text-[var(--text-secondary)]">
                          {policies.length === 0 ? 'None' : policies.length}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <h2 className="text-sm font-semibold">Policies</h2>
            {schema.policies.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                No policies defined. Tables with RLS enabled deny all access until a policy is
                added.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[var(--text-muted)]">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Table</th>
                      <th className="py-2 pr-4 font-medium">Policy</th>
                      <th className="py-2 pr-4 font-medium">Command</th>
                      <th className="py-2 font-medium">Roles</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schema.policies.map((policy) => (
                      <tr
                        key={`${policy.schema}.${policy.table}.${policy.name}`}
                        className="border-t border-[var(--border-default)]"
                      >
                        <td className="py-2 pr-4 font-mono">
                          {policy.schema}.{policy.table}
                        </td>
                        <td className="py-2 pr-4 font-mono">{policy.name}</td>
                        <td className="py-2 pr-4 text-[var(--text-secondary)]">{policy.command}</td>
                        <td className="py-2 text-[var(--text-secondary)]">
                          {policy.roles.join(', ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
