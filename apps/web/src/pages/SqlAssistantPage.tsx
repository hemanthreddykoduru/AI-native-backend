import { useState } from 'react';
import { Button } from '@heroui/react';
import { EmptyState, RiskBadge, StatusPill, type RiskLevel } from '@repo/ui';

interface ChangePlan {
  id: string;
  sql: string;
  summary?: string;
  analysis?: { overallRisk?: string };
}

export interface SqlAssistantPageProps {
  orgId: string | null;
  project: { id: string; name: string; ref?: string } | null;
}

function riskLevel(overall: string | undefined): RiskLevel {
  switch (overall) {
    case 'review':
      return 'medium';
    case 'destructive':
      return 'high';
    case 'blocked':
      return 'critical';
    default:
      return 'low';
  }
}

export function SqlAssistantPage({ orgId, project }: SqlAssistantPageProps) {
  const [prompt, setPrompt] = useState('');
  const [plan, setPlan] = useState<ChangePlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState(false);

  async function handlePropose(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || !orgId || !project) return;
    setBusy(true);
    setError(null);
    setPlan(null);
    setApplied(false);
    try {
      const res = await fetch(`/api/orgs/${orgId}/projects/${project.id}/ai/propose`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(body?.message ?? 'Could not propose a change.');
        return;
      }
      const data = (await res.json()) as { plan: ChangePlan };
      setPlan(data.plan);
    } catch {
      setError('Could not reach the API server.');
    } finally {
      setBusy(false);
    }
  }

  async function handleApply() {
    if (!project?.ref || !plan) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/${project.ref}/db/sql`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sql: plan.sql }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(body?.message ?? 'Could not apply the change.');
        return;
      }
      setApplied(true);
    } catch {
      setError('Could not reach the API server.');
    } finally {
      setBusy(false);
    }
  }

  if (!orgId || !project) {
    return (
      <EmptyState
        title="Select a project"
        description="Create or select a project in the sidebar to propose schema changes."
      />
    );
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          void handlePropose(e);
        }}
        className="space-y-3"
      >
        <textarea
          rows={3}
          placeholder="Describe a table, column, or RLS policy..."
          value={prompt}
          onChange={(e) => {
            setPrompt(e.target.value);
          }}
          className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-sm"
        />
        <div className="flex items-center gap-3">
          <Button type="submit" isDisabled={busy}>
            {busy ? 'Working...' : 'Propose SQL change'}
          </Button>
          <span className="text-xs text-[var(--text-muted)]">Target: {project.name}</span>
        </div>
      </form>

      {error ? (
        <p role="alert" className="text-xs text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}

      {plan ? (
        <div className="space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between gap-3">
            <strong className="text-sm font-semibold">
              {plan.summary ?? 'Change Plan Preview'}
            </strong>
            <RiskBadge level={riskLevel(plan.analysis?.overallRisk)} />
          </div>
          <pre className="overflow-x-auto rounded-md bg-[var(--bg-elevated)] p-3 font-mono text-xs">
            {plan.sql}
          </pre>
          <div className="flex items-center gap-3">
            <Button
              onPress={() => {
                void handleApply();
              }}
              isDisabled={busy || !project.ref}
            >
              {applied ? 'Applied' : 'Apply to project database'}
            </Button>
            {applied ? <StatusPill status="healthy" label="Schema updated" /> : null}
          </div>
          {!project.ref ? (
            <p className="text-xs text-[var(--text-muted)]">
              This project has no data-plane ref. Recreate the project to provision one.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
