import { useCallback, useEffect, useState } from 'react';
import { Button } from '@heroui/react';
import { EmptyState, StatusPill } from '@repo/ui';

interface Deployment {
  id: string;
  repoUrl: string;
  branch: string;
  subdomain: string;
  status: 'deployed' | 'blocked';
  findings: Array<{ rule: string; line: number }>;
  deployedAt: string;
}

export interface SitesPageProps {
  orgId: string | null;
  project: { id: string; name: string; ref?: string } | null;
}

export function SitesPage({ orgId, project }: SitesPageProps) {
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('main');
  const [subdomain, setSubdomain] = useState('my-app');
  const [sourceSample, setSourceSample] = useState('');
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const base = orgId && project ? `/api/orgs/${orgId}/projects/${project.id}/sites` : null;

  const load = useCallback(async () => {
    if (!base) {
      setDeployments([]);
      return;
    }
    try {
      const res = await fetch(base);
      if (!res.ok) {
        setError('Could not load deployments.');
        return;
      }
      const data = (await res.json()) as { deployments: Deployment[] };
      setDeployments(data.deployments);
    } catch {
      setError('Could not reach the API server.');
    }
  }, [base]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleDeploy(e: React.FormEvent) {
    e.preventDefault();
    if (!base || !repoUrl.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${base}/deploy`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          repoUrl: repoUrl.trim(),
          branch: branch.trim() || 'main',
          subdomain: subdomain.trim(),
          ...(sourceSample.trim() ? { sourceSample } : {}),
        }),
      });
      const body = (await res.json().catch(() => null)) as
        | { deployment?: Deployment; message?: string }
        | null;
      if (!res.ok) {
        setError(body?.message ?? 'Deployment failed.');
        return;
      }
      await load();
    } catch {
      setError('Could not deploy the site.');
    } finally {
      setBusy(false);
    }
  }

  if (!orgId || !project) {
    return (
      <EmptyState
        title="Select a project"
        description="Site deployments are scoped to a project. Create or select one in the sidebar."
      />
    );
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => void handleDeploy(e)}
        className="space-y-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5"
      >
        <h2 className="text-sm font-semibold">Connect Git repository</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <input
            type="url"
            required
            placeholder="https://github.com/org/repo"
            value={repoUrl}
            onChange={(e) => { setRepoUrl(e.target.value); }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm md:col-span-2"
          />
          <input
            type="text"
            placeholder="Branch"
            value={branch}
            onChange={(e) => { setBranch(e.target.value); }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <input
            type="text"
            placeholder="Subdomain slug"
            value={subdomain}
            onChange={(e) => { setSubdomain(e.target.value); }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <textarea
            rows={2}
            placeholder="Optional: paste source to scan for leaked secrets before deploy"
            value={sourceSample}
            onChange={(e) => { setSourceSample(e.target.value); }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm md:col-span-2"
          />
        </div>
        <Button type="submit" isDisabled={busy}>
          {busy ? 'Deploying...' : 'Deploy'}
        </Button>
      </form>

      {error ? (
        <p role="alert" className="text-xs text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}

      {deployments.length === 0 ? (
        <EmptyState
          title="No deployments yet"
          description="Deploy a repository to run the secret-leak scan and create a preview deployment."
        />
      ) : (
        <div className="space-y-3">
          {deployments.map((deployment) => (
            <div
              key={deployment.id}
              className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <strong className="font-mono text-sm">{deployment.subdomain}</strong>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {deployment.repoUrl} · {deployment.branch}
                  </p>
                </div>
                <StatusPill
                  status={deployment.status === 'deployed' ? 'healthy' : 'failed'}
                  label={deployment.status === 'deployed' ? 'Deployed' : 'Blocked'}
                />
              </div>
              {deployment.findings.length > 0 ? (
                <ul className="mt-3 space-y-1 text-xs text-[var(--status-danger)]">
                  {deployment.findings.map((finding, index) => (
                    <li key={`${finding.rule}-${String(index)}`}>
                      {finding.rule} at line {finding.line} — deployment blocked until removed.
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  Secret scan passed. Deployed {new Date(deployment.deployedAt).toLocaleString()}.
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
