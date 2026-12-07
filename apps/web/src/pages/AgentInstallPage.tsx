import { CopyField } from '@repo/ui';

const AGENTS = ['Claude Code', 'Codex', 'Antigravity', 'Cursor'];

export function AgentInstallPage() {
  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3">
        <h2 className="text-sm font-semibold">CLI Quickstart</h2>
        <CopyField label="Link workspace" value="npx project-name init" />
        <CopyField label="Health check (JSON)" value="npx project-name doctor --json" />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {AGENTS.map((agent) => (
          <div
            key={agent}
            className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 flex items-center justify-between"
          >
            <strong className="text-sm font-medium">{agent}</strong>
            <code className="font-mono text-xs text-[var(--text-muted)]">MCP + SKILL.md</code>
          </div>
        ))}
      </div>
    </div>
  );
}
