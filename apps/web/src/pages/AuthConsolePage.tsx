import { useState } from 'react';
import { Button } from '@heroui/react';
import { StatusPill } from '@repo/ui';

interface UserRow {
  id: string;
  name: string;
  email: string;
  provider: string;
  verified: boolean;
}

export function AuthConsolePage() {
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch('/api/auth/sign-up', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: newEmail,
          password: newPassword,
          name: newName || 'User',
        }),
      });
      if (!res.ok) {
        const body = (await res.json()) as { message?: string };
        setError(body.message ?? 'Failed to create user.');
        return;
      }
      const { user } = (await res.json()) as {
        user: { id: string; email: string; name: string; emailVerified: boolean };
      };
      setUsers((prev) => [
        {
          id: user.id,
          name: user.name,
          email: user.email,
          provider: 'Email',
          verified: user.emailVerified,
        },
        ...prev,
      ]);
      setNewEmail('');
      setNewName('');
      setNewPassword('');
      setShowAdd(false);
    } catch {
      setError('Could not reach API server.');
    }
  }

  const filtered = users.filter(
    (u) =>
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      u.name.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          placeholder="Search by email or name..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          className="w-full max-w-xs rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
        />
        <Button
          size="sm"
          onPress={() => {
            setShowAdd((prev) => !prev);
          }}
        >
          {showAdd ? 'Cancel' : 'Add user'}
        </Button>
      </div>

      {showAdd ? (
        <form
          onSubmit={(e) => {
            void handleAddUser(e);
          }}
          className="grid gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 md:grid-cols-4"
        >
          <input
            type="text"
            placeholder="Display name"
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
            }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
          />
          <input
            type="email"
            required
            placeholder="user@example.com"
            value={newEmail}
            onChange={(e) => {
              setNewEmail(e.target.value);
            }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
          />
          <input
            type="password"
            required
            placeholder="Password (min 8 chars)"
            value={newPassword}
            onChange={(e) => {
              setNewPassword(e.target.value);
            }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
          />
          <Button type="submit" size="sm">
            Create user
          </Button>
          {error ? (
            <p className="md:col-span-4 text-xs text-[var(--status-danger)]">{error}</p>
          ) : null}
        </form>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
            <tr>
              <th className="px-4 py-2.5 font-medium">UID</th>
              <th className="px-4 py-2.5 font-medium">Display name</th>
              <th className="px-4 py-2.5 font-medium">Email</th>
              <th className="px-4 py-2.5 font-medium">Provider</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-default)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                  No users yet. Click &ldquo;Add user&rdquo; to create your first user.
                </td>
              </tr>
            ) : (
              filtered.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2.5 font-mono text-xs text-[var(--text-muted)]">
                    {u.id.slice(0, 12)}…
                  </td>
                  <td className="px-4 py-2.5">{u.name}</td>
                  <td className="px-4 py-2.5">{u.email}</td>
                  <td className="px-4 py-2.5 text-xs text-[var(--text-secondary)]">{u.provider}</td>
                  <td className="px-4 py-2.5">
                    <StatusPill
                      status={u.verified ? 'healthy' : 'pending'}
                      label={u.verified ? 'Verified' : 'Pending'}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
