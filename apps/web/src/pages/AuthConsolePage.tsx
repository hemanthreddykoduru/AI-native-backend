import { useCallback, useEffect, useState } from 'react';
import { Button } from '@heroui/react';
import { EmptyState, StatusPill } from '@repo/ui';

interface UserRow {
  id: string;
  email: string;
  createdAt: string | null;
  confirmedAt: string | null;
}

interface AuthSettings {
  external: { email: boolean; phone: boolean; anonymous: boolean; saml: boolean };
  disable_signup: boolean;
  mailer_autoconfirm: boolean;
  jwt_expiry: number;
  refresh_token_rotation: boolean;
}

type AuthTab = 'users' | 'providers' | 'settings';

export interface AuthConsolePageProps {
  orgId: string | null;
  project: { id: string; name: string; ref?: string } | null;
}

export function AuthConsolePage({ orgId, project }: AuthConsolePageProps) {
  const [tab, setTab] = useState<AuthTab>('users');
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [settings, setSettings] = useState<AuthSettings | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const base = orgId && project ? `/api/orgs/${orgId}/projects/${project.id}` : null;

  const loadUsers = useCallback(async () => {
    if (!base) {
      setUsers([]);
      return;
    }
    try {
      const res = await fetch(`${base}/users`);
      if (!res.ok) {
        setError('Could not load project users.');
        return;
      }
      const data = (await res.json()) as { users: UserRow[] };
      setUsers(data.users);
    } catch {
      setError('Could not reach the API server.');
    }
  }, [base]);

  const loadSettings = useCallback(async () => {
    if (!base) {
      setSettings(null);
      return;
    }
    try {
      const res = await fetch(`${base}/auth/settings`);
      if (!res.ok) return;
      setSettings((await res.json()) as AuthSettings);
    } catch {
      setError('Could not reach the API server.');
    }
  }, [base]);

  useEffect(() => {
    void loadUsers();
    void loadSettings();
  }, [loadUsers, loadSettings]);

  async function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    if (!base) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${base}/users`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: newEmail, password: newPassword }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(body?.message ?? 'Failed to create the user.');
        return;
      }
      setNewEmail('');
      setNewPassword('');
      setShowAdd(false);
      await loadUsers();
    } catch {
      setError('Could not reach the API server.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteUser(userId: string) {
    if (!base) return;
    setError(null);
    try {
      const res = await fetch(`${base}/users/${userId}`, { method: 'DELETE' });
      if (!res.ok) {
        setError('Could not delete the user.');
        return;
      }
      await loadUsers();
    } catch {
      setError('Could not delete the user.');
    }
  }

  if (!orgId || !project) {
    return (
      <EmptyState
        title="Select a project"
        description="Authentication is configured per project. Create or select one in the sidebar."
      />
    );
  }

  const filtered = users.filter((u) => u.email.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="flex gap-2 border-b border-[var(--border-default)] pb-2">
        {(['users', 'providers', 'settings'] as AuthTab[]).map((entry) => (
          <button
            key={entry}
            type="button"
            onClick={() => { setTab(entry); }}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
              tab === entry
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {entry}
          </button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="text-xs text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}

      {tab === 'users' ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              placeholder="Search by email..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); }}
              className="w-full max-w-xs rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
            />
            <div className="flex items-center gap-2">
              <StatusPill status="healthy" label={`${String(users.length)} users`} />
              <Button size="sm" onPress={() => { setShowAdd((prev) => !prev); }}>
                {showAdd ? 'Cancel' : 'Add user'}
              </Button>
            </div>
          </div>

          {showAdd ? (
            <form
              onSubmit={(e) => void handleAddUser(e)}
              className="grid gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 md:grid-cols-3"
            >
              <input
                type="email"
                required
                placeholder="user@example.com"
                value={newEmail}
                onChange={(e) => { setNewEmail(e.target.value); }}
                className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Password (min 8 chars)"
                value={newPassword}
                onChange={(e) => { setNewPassword(e.target.value); }}
                className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
              />
              <Button type="submit" size="sm" isDisabled={busy}>
                {busy ? 'Creating...' : 'Create user'}
              </Button>
            </form>
          ) : null}

          <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">UID</th>
                  <th className="px-4 py-2.5 font-medium">Email</th>
                  <th className="px-4 py-2.5 font-medium">Created</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                      No users yet. Click &ldquo;Add user&rdquo; to create the first project user.
                    </td>
                  </tr>
                ) : (
                  filtered.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-2.5 font-mono text-xs text-[var(--text-muted)]">
                        {u.id.slice(0, 12)}…
                      </td>
                      <td className="px-4 py-2.5">{u.email}</td>
                      <td className="px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusPill
                          status={u.confirmedAt ? 'healthy' : 'pending'}
                          label={u.confirmedAt ? 'Verified' : 'Unconfirmed'}
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          className="text-xs text-[var(--status-danger)] underline"
                          onClick={() => void handleDeleteUser(u.id)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : tab === 'providers' ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[
            { id: 'email', label: 'Email', enabled: settings?.external.email ?? true },
            { id: 'phone', label: 'Phone', enabled: settings?.external.phone ?? false },
            { id: 'google', label: 'Google', enabled: false },
            { id: 'github', label: 'GitHub', enabled: false },
            { id: 'saml', label: 'SAML SSO', enabled: settings?.external.saml ?? false },
            { id: 'anonymous', label: 'Anonymous sign-ins', enabled: settings?.external.anonymous ?? false },
          ].map((provider) => (
            <div
              key={provider.id}
              className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
            >
              <div>
                <strong className="text-sm font-semibold">{provider.label}</strong>
                <p className="text-xs text-[var(--text-secondary)]">
                  {provider.enabled ? 'Enabled for this project' : 'Not configured'}
                </p>
              </div>
              <StatusPill
                status={provider.enabled ? 'healthy' : 'pending'}
                label={provider.enabled ? 'Enabled' : 'Off'}
              />
            </div>
          ))}
        </div>
      ) : !settings ? (
        <p className="text-xs text-[var(--text-secondary)]">Loading auth settings...</p>
      ) : (
        <div className="max-w-2xl divide-y divide-[var(--border-default)] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
          {[
            {
              label: 'Email autoconfirm',
              value: settings.mailer_autoconfirm ? 'Enabled' : 'Disabled',
              hint: 'Users can sign in without confirming their email.',
            },
            {
              label: 'Allow new users to sign up',
              value: settings.disable_signup ? 'Disabled' : 'Enabled',
              hint: 'Controls the /auth/v1/signup endpoint.',
            },
            {
              label: 'JWT expiry',
              value: `${String(settings.jwt_expiry)} seconds`,
              hint: 'Access token lifetime for project users.',
            },
            {
              label: 'Refresh token rotation',
              value: settings.refresh_token_rotation ? 'Enabled' : 'Disabled',
              hint: 'Each refresh consumes the old token.',
            },
            {
              label: 'Email provider',
              value: settings.external.email ? 'Enabled' : 'Disabled',
              hint: 'Password sign-in and magic links.',
            },
          ].map((row) => (
            <div key={row.label} className="flex items-start justify-between gap-4 p-4">
              <div>
                <strong className="text-sm font-semibold">{row.label}</strong>
                <p className="text-xs text-[var(--text-secondary)]">{row.hint}</p>
              </div>
              <span className="whitespace-nowrap text-xs text-[var(--text-secondary)]">
                {row.value}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
