import { useState } from 'react';
import { CopyField } from '@repo/ui';

type DocTab = 'quickstart' | 'blocks' | 'errors';

export function DocsPage() {
  const [tab, setTab] = useState<DocTab>('quickstart');

  return (
    <div className="space-y-6">
      <div className="flex gap-2 border-b border-[var(--border-default)] pb-2">
        {(['quickstart', 'blocks', 'errors'] as DocTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTab(t);
            }}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
              tab === t
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'quickstart' ? (
        <div className="space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-sm font-semibold">Developer &amp; Agent Quickstart</h2>
          <CopyField label="1. Initialize project" value="npx project-name init" />
          <CopyField label="2. Verify health (JSON)" value="npx project-name doctor --json" />
        </div>
      ) : tab === 'blocks' ? (
        <div className="grid gap-3 md:grid-cols-2">
          {['password-based-auth', 'dropzone (S3)', 'realtime-chat', 'mcp-server'].map((block) => (
            <div
              key={block}
              className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
            >
              <code className="font-mono text-xs font-semibold">{block}</code>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Drop-in React + TypeScript block backed by your project API.
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 text-xs text-[var(--text-secondary)]">
          All API and CLI errors return a single envelope: <code>code</code>,{' '}
          <code>message</code>, <code>hint</code>, <code>docs_url</code>, <code>request_id</code>,{' '}
          <code>retryable</code>.
        </div>
      )}
    </div>
  );
}
