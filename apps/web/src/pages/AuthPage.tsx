import { useState } from 'react';
import { Button } from '@heroui/react';

export interface AuthPageProps {
  initialMode: 'signin' | 'signup';
  onSuccess: (email: string) => void;
  onBack: () => void;
}

export function AuthPage({ initialMode, onSuccess, onBack }: AuthPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const endpoint = mode === 'signin' ? '/api/auth/sign-in' : '/api/auth/sign-up';
    const payload =
      mode === 'signin' ? { email, password } : { email, password, name: name || 'Developer' };

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string };
        setError(err.message ?? 'Authentication failed.');
        return;
      }
      if (mode === 'signup') {
        const signInRes = await fetch('/api/auth/sign-in', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        if (!signInRes.ok) {
          setMode('signin');
          return;
        }
      }
      onSuccess(email);
    } catch {
      setError('Could not reach the API server. Start @repo/api on port 3001.');
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6">
      <div className="w-full max-w-sm rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-8">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">
          {mode === 'signin' ? 'Sign in to PROJECT_NAME' : 'Create your account'}
        </h1>
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="mt-5 grid gap-3"
        >
          {mode === 'signup' ? (
            <input
              type="text"
              placeholder="Name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
              }}
              className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          ) : null}
          <input
            type="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <input
            type="password"
            required
            placeholder="Password (min 8 chars)"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
            }}
            className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          {error ? (
            <p role="alert" className="text-xs text-[var(--status-danger)]">
              {error}
            </p>
          ) : null}
          <Button type="submit">{mode === 'signin' ? 'Sign in' : 'Create account'}</Button>
        </form>
        <div className="mt-4 flex justify-between text-xs text-[var(--text-secondary)]">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'signin' ? 'signup' : 'signin');
            }}
            className="cursor-pointer bg-transparent"
          >
            {mode === 'signin' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
          </button>
          <button type="button" onClick={onBack} className="cursor-pointer bg-transparent">
            Back
          </button>
        </div>
      </div>
    </div>
  );
}
