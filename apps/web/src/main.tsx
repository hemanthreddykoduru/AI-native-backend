import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@repo/ui/tokens.css';
import {
  AppShell,
  AsyncBoundary,
  CopyField,
  PageHeader,
  RiskBadge,
  StatusPill,
} from '@repo/ui';

type View = 'landing' | 'auth' | 'dashboard';

export function App() {
  const [view, setView] = useState<View>('landing');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authError, setAuthError] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const endpoint = authMode === 'signin' ? '/api/auth/sign-in' : '/api/auth/sign-up';
    const payload =
      authMode === 'signin' ? { email, password } : { email, password, name: name || 'Developer' };

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string };
        setAuthError(err.message ?? 'Authentication failed.');
        return;
      }
      setUserEmail(email);
      setView('dashboard');
    } catch {
      setAuthError('Could not reach the API server. Start @repo/api on port 3001.');
    }
  }

  if (view === 'landing') {
    return (
      <div style={{ fontFamily: 'var(--font-sans)', background: 'var(--bg-canvas)', color: 'var(--text-primary)', minHeight: '100vh' }}>
        <header style={{ borderBottom: '1px solid var(--border-default)', padding: '1rem 2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-surface)' }}>
          <strong style={{ fontSize: '1.125rem' }}>PROJECT_NAME</strong>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button type="button" onClick={() => { setAuthMode('signin'); setView('auth'); }} style={{ padding: '0.5rem 1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-default)', background: 'var(--bg-surface)', cursor: 'pointer' }}>
              Sign in
            </button>
            <button type="button" onClick={() => { setAuthMode('signup'); setView('auth'); }} style={{ padding: '0.5rem 1rem', borderRadius: 'var(--radius-md)', border: 'none', background: 'var(--accent-primary)', color: 'var(--accent-primary-fg)', cursor: 'pointer' }}>
              Get started
            </button>
          </div>
        </header>

        <main style={{ maxWidth: '56rem', margin: '0 auto', padding: '4rem 2rem' }}>
          <StatusPill status="healthy" label="Control plane ready" />
          <h1 style={{ fontSize: '2.5rem', fontWeight: 700, marginTop: '1rem', lineHeight: 1.15 }}>
            AI-native Postgres backend, with you in control.
          </h1>
          <p style={{ marginTop: '1rem', fontSize: '1.125rem', color: 'var(--text-secondary)', maxWidth: '42rem' }}>
            Describe your app. PROJECT_NAME proposes a Postgres schema, RLS policies, and config, validates them on a preview branch, and applies only approved changes through audited workflows.
          </p>

          <div style={{ marginTop: '2rem', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => { setAuthMode('signup'); setView('auth'); }} style={{ padding: '0.75rem 1.5rem', borderRadius: 'var(--radius-md)', border: 'none', background: 'var(--accent-primary)', color: 'var(--accent-primary-fg)', fontWeight: 600, cursor: 'pointer' }}>
              Create your first project
            </button>
            <button type="button" onClick={() => { setView('dashboard'); }} style={{ padding: '0.75rem 1.5rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-default)', background: 'var(--bg-surface)', fontWeight: 500, cursor: 'pointer' }}>
              Preview console
            </button>
          </div>

          <section style={{ marginTop: '3.5rem', display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(16rem, 1fr))' }}>
            <div style={{ padding: '1.25rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-default)', background: 'var(--bg-surface)' }}>
              <RiskBadge level="low" />
              <h2 style={{ marginTop: '0.75rem', fontSize: '1rem', fontWeight: 600 }}>Preview-first migrations</h2>
              <p style={{ marginTop: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                Every SQL change is parsed, risk-classified, and tested on a preview branch before approval.
              </p>
            </div>
            <div style={{ padding: '1.25rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-default)', background: 'var(--bg-surface)' }}>
              <StatusPill status="healthy" label="RLS enforced" />
              <h2 style={{ marginTop: '0.75rem', fontSize: '1rem', fontWeight: 600 }}>Hash-chained audit log</h2>
              <p style={{ marginTop: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                Append-only audit trail with SHA-256 chaining and zero UPDATE/DELETE grants.
              </p>
            </div>
            <div style={{ padding: '1.25rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-default)', background: 'var(--bg-surface)' }}>
              <CopyField label="CLI Quickstart" value="npx project-name init" />
            </div>
          </section>
        </main>
      </div>
    );
  }

  if (view === 'auth') {
    return (
      <div style={{ fontFamily: 'var(--font-sans)', background: 'var(--bg-canvas)', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
        <div style={{ width: '100%', maxWidth: '24rem', padding: '2rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-default)', background: 'var(--bg-surface)' }}>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 600 }}>
            {authMode === 'signin' ? 'Sign in to PROJECT_NAME' : 'Create your account'}
          </h1>
          <form onSubmit={(e) => { void handleAuthSubmit(e); }} style={{ marginTop: '1.25rem', display: 'grid', gap: '0.75rem' }}>
            {authMode === 'signup' ? (
              <input
                type="text"
                placeholder="Name"
                value={name}
                onChange={(e) => { setName(e.target.value); }}
                style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-default)' }}
              />
            ) : null}
            <input
              type="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => { setEmail(e.target.value); }}
              style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-default)' }}
            />
            <input
              type="password"
              required
              placeholder="Password (min 8 chars)"
              value={password}
              onChange={(e) => { setPassword(e.target.value); }}
              style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-default)' }}
            />
            {authError ? (
              <p role="alert" style={{ fontSize: '0.8125rem', color: 'var(--status-danger)' }}>{authError}</p>
            ) : null}
            <button type="submit" style={{ padding: '0.625rem 1rem', borderRadius: 'var(--radius-md)', border: 'none', background: 'var(--accent-primary)', color: 'var(--accent-primary-fg)', fontWeight: 600, cursor: 'pointer' }}>
              {authMode === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          </form>
          <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem' }}>
            <button type="button" onClick={() => { setAuthMode(authMode === 'signin' ? 'signup' : 'signin'); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>
              {authMode === 'signin' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
            </button>
            <button type="button" onClick={() => { setView('landing'); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>
              Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AppShell
      sidebar={
        <nav style={{ padding: '1.25rem', display: 'grid', gap: '0.5rem' }}>
          <strong style={{ marginBottom: '0.75rem', display: 'block' }}>PROJECT_NAME</strong>
          <button type="button" onClick={() => { setView('dashboard'); }} style={{ textAlign: 'left', padding: '0.5rem', borderRadius: 'var(--radius-md)', border: 'none', background: 'var(--bg-elevated)', cursor: 'pointer' }}>
            Projects
          </button>
          <button type="button" onClick={() => { setView('landing'); }} style={{ textAlign: 'left', padding: '0.5rem', borderRadius: 'var(--radius-md)', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-secondary)' }}>
            Landing page
          </button>
        </nav>
      }
      header={
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
          <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
            {userEmail ? `Signed in as ${userEmail}` : 'Preview mode'}
          </span>
          <StatusPill status="healthy" label="API connected" />
        </div>
      }
    >
      <PageHeader
        title="Projects"
        description="Manage your organizations, Postgres databases, and audited schema changes."
      />
      <div style={{ marginTop: '1.5rem' }}>
        <AsyncBoundary
          state="empty"
          emptyProps={{
            title: 'No projects yet',
            description: 'Create your first project to provision a Postgres database and start proposing schema changes.',
          }}
        >
          <div />
        </AsyncBoundary>
      </div>
    </AppShell>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
