import { useState } from 'react';
import { Button } from '@heroui/react';
import { StatusPill } from '@repo/ui';

export interface ProjectItem {
  id: string;
  name: string;
  slug: string;
  organizationId?: string;
  ref?: string;
}

export interface ProjectsPageProps {
  projects: ProjectItem[];
  onCreateProject: (name: string) => Promise<void>;
}

export function ProjectsPage({ projects, onCreateProject }: ProjectsPageProps) {
  const [name, setName] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateProject(name.trim());
    setName('');
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="flex max-w-md gap-2"
      >
        <input
          type="text"
          placeholder="New project name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
          className="flex-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
        />
        <Button type="submit">Create project</Button>
      </form>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {projects.map((p) => (
          <div
            key={p.id}
            className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
          >
            <div className="flex items-center justify-between">
              <strong className="text-sm font-semibold">{p.name}</strong>
              <StatusPill status="healthy" label="Active" />
            </div>
            <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">{p.slug}</p>
            {p.ref ? (
              <p className="mt-2 truncate font-mono text-[11px] text-[var(--text-muted)]">
                /api/v1/{p.ref}
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
