import { useState } from 'react';
import { Button } from '@heroui/react';
import { StatusPill } from '@repo/ui';

export function SitesPage() {
  const [repoUrl, setRepoUrl] = useState('');
  const [subdomain, setSubdomain] = useState('my-app');
  const [connected, setConnected] = useState(false);

  function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    if (!repoUrl.trim()) return;
    setConnected(true);
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleConnect}
        className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <h2 className="text-sm font-semibold">Connect Git Repository</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <input
            type="url"
            required
            placeholder="https://github.com/org/repo"
            value={repoUrl}
            onChange={(e) => {
              setRepoUrl(e.target.value);
            }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Subdomain slug"
            value={subdomain}
            onChange={(e) => {
              setSubdomain(e.target.value);
            }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
        </div>
        <Button type="submit">Connect &amp; enable auto-deploy</Button>
      </form>

      {connected ? (
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <strong className="font-mono text-sm">{subdomain}.your-domain</strong>
            <StatusPill status="healthy" label="Auto-deploy active" />
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Pre-deploy checks enabled: secret/key-leak scan, dependency audit, and SQL/RLS
            validation.
          </p>
        </div>
      ) : null}
    </div>
  );
}
