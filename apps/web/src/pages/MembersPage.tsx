import { useState } from 'react';
import { Button } from '@heroui/react';

export interface MembersPageProps {
  onInvite: (email: string) => Promise<void>;
}

export function MembersPage({ onInvite }: MembersPageProps) {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    await onInvite(email.trim());
    setStatus(`Invitation sent to ${email.trim()}`);
    setEmail('');
  }

  return (
    <div className="max-w-md space-y-4">
      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="flex gap-2"
      >
        <input
          type="email"
          required
          placeholder="teammate@example.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
          }}
          className="flex-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
        />
        <Button type="submit">Invite</Button>
      </form>
      {status ? <p className="text-sm text-[var(--status-success)]">{status}</p> : null}
    </div>
  );
}
