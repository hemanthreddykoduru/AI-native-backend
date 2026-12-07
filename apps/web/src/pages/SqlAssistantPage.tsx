import { useState } from 'react';
import { Button } from '@heroui/react';
import { RiskBadge } from '@repo/ui';

export function SqlAssistantPage() {
  const [prompt, setPrompt] = useState('');
  const [proposal, setProposal] = useState<string | null>(null);

  function handlePropose(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setProposal(
      `-- Proposed for: ${prompt.trim()}\nCREATE TABLE IF NOT EXISTS items (\n  id uuid PRIMARY KEY DEFAULT uuidv7(),\n  organization_id uuid NOT NULL,\n  name text NOT NULL,\n  created_at timestamptz NOT NULL DEFAULT now()\n);\nALTER TABLE items ENABLE ROW LEVEL SECURITY;`,
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handlePropose} className="space-y-3">
        <textarea
          rows={3}
          placeholder="Describe a table, column, or RLS policy..."
          value={prompt}
          onChange={(e) => {
            setPrompt(e.target.value);
          }}
          className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-sm"
        />
        <Button type="submit">Propose SQL change</Button>
      </form>

      {proposal ? (
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <strong className="text-sm font-semibold">Change Plan Preview</strong>
            <RiskBadge level="low" />
          </div>
          <pre className="overflow-x-auto rounded-md bg-[var(--bg-elevated)] p-3 font-mono text-xs">
            {proposal}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
