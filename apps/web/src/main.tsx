import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@heroui/react';
import '@repo/ui/tokens.css';
import './index.css';
import { Moon, Sun } from 'lucide-react';
import { AppShell, AsyncBoundary, type AsyncState, PageHeader, StatusPill } from '@repo/ui';
import { LandingPage } from './pages/LandingPage.js';
import { AuthPage } from './pages/AuthPage.js';
import { ProjectsPage, type ProjectItem } from './pages/ProjectsPage.js';
import { DatabasePage } from './pages/DatabasePage.js';
import { AuthConsolePage } from './pages/AuthConsolePage.js';
import { StoragePage } from './pages/StoragePage.js';
import { SitesPage } from './pages/SitesPage.js';
import { AgentInstallPage } from './pages/AgentInstallPage.js';
import { DocsPage } from './pages/DocsPage.js';
import { SqlAssistantPage } from './pages/SqlAssistantPage.js';
import { SecurityPage } from './pages/SecurityPage.js';
import { MembersPage } from './pages/MembersPage.js';
import { AuditLogPage, type AuditEventItem } from './pages/AuditLogPage.js';
import { SettingsPage } from './pages/SettingsPage.js';

type View = 'landing' | 'auth' | 'dashboard';
type Tab =
  | 'projects'
  | 'database'
  | 'auth'
  | 'storage'
  | 'sites'
  | 'sql'
  | 'security'
  | 'agent'
  | 'docs'
  | 'members'
  | 'audit'
  | 'settings';

interface Org {
  id: string;
  name: string;
  slug: string;
}

const TAB_META: Record<Tab, { title: string; description: string }> = {
  projects: {
    title: 'Projects',
    description: 'Manage your organizations, Postgres databases, and audited schema changes.',
  },
  database: {
    title: 'Database & Branches',
    description: 'Inspect main and preview branches and connection endpoints.',
  },
  auth: {
    title: 'Authentication',
    description: 'Manage users, sessions, and Row-Level Security identity providers.',
  },
  storage: {
    title: 'Storage',
    description: 'Private project buckets, object uploads, downloads and signed URLs.',
  },
  sites: {
    title: 'Sites & Deploys',
    description: 'Connect your Git repo for subdomain hosting and pre-deploy security scans.',
  },
  sql: {
    title: 'AI SQL Assistant',
    description: 'Propose schema and RLS changes, preview diffs, and classify risk.',
  },
  security: {
    title: 'Security & Guardian',
    description: 'Review RLS enforcement and audit log immutability controls.',
  },
  agent: {
    title: 'Agent Install',
    description: 'Connect Claude Code, Codex, Antigravity, or Cursor via CLI & MCP.',
  },
  docs: {
    title: 'Docs & Library',
    description: 'Quickstart guides, drop-in UI blocks, and error code reference.',
  },
  members: {
    title: 'Members',
    description: 'Invite team members and manage organization roles.',
  },
  audit: {
    title: 'Audit log',
    description: 'Append-only, hash-chained security and change events.',
  },
  settings: {
    title: 'Settings',
    description: 'Project runtime, API keys and storage configuration.',
  },
};

export function App() {
  const [view, setView] = useState<View>('landing');
  const [tab, setTab] = useState<Tab>('projects');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('theme') !== 'light';
  });
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [userEmail, setUserEmail] = useState<string | null>(null);

  const [orgs, setOrgs] = useState<Org[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [dataState, setDataState] = useState<AsyncState>('success');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [newOrgName, setNewOrgName] = useState('');

  const loadOrgs = useCallback(async () => {
    setDataState('loading');
    try {
      const res = await fetch('/api/orgs');
      if (res.status === 401) {
        setView('auth');
        return;
      }
      if (!res.ok) {
        setDataState('error');
        setErrorMsg('Failed to load organizations.');
        return;
      }
      const data = (await res.json()) as { organizations: Org[] };
      setOrgs(data.organizations);
      if (data.organizations.length === 0) {
        setSelectedOrgId(null);
        setDataState('empty');
      } else if (!selectedOrgId && data.organizations[0]) {
        setSelectedOrgId(data.organizations[0].id);
      }
    } catch {
      setDataState(navigator.onLine ? 'error' : 'offline');
      setErrorMsg('Could not reach API server.');
    }
  }, [selectedOrgId]);

  const loadOrgData = useCallback(
    async (orgId: string) => {
      setDataState('loading');
      try {
        const [projRes, auditRes] = await Promise.all([
          fetch(`/api/orgs/${orgId}/projects`),
          fetch(`/api/orgs/${orgId}/audit`),
        ]);
        if (projRes.status === 403 || auditRes.status === 403) {
          setDataState('permission-denied');
          return;
        }
        if (!projRes.ok || !auditRes.ok) {
          setDataState('error');
          setErrorMsg('Failed to load organization data.');
          return;
        }
        const projData = (await projRes.json()) as { projects: ProjectItem[] };
        const auditData = (await auditRes.json()) as { events: AuditEventItem[] };
        setProjects(projData.projects);
        setAuditEvents(auditData.events);
        setDataState(projData.projects.length === 0 && tab === 'projects' ? 'empty' : 'success');
      } catch {
        setDataState(navigator.onLine ? 'error' : 'offline');
        setErrorMsg('Could not reach API server.');
      }
    },
    [tab],
  );

  useEffect(() => {
    if (view === 'dashboard' && userEmail) {
      void loadOrgs();
    }
  }, [view, userEmail, loadOrgs]);

  useEffect(() => {
    if (view === 'dashboard' && selectedOrgId) {
      void loadOrgData(selectedOrgId);
    }
  }, [view, selectedOrgId, loadOrgData]);

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  useEffect(() => {
    if (projects.length === 0) {
      if (selectedProjectId !== null) setSelectedProjectId(null);
      return;
    }
    if (!projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0]?.id ?? null);
    }
  }, [projects, selectedProjectId]);

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    const slug = newOrgName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const res = await fetch('/api/orgs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: newOrgName.trim(), slug }),
    });
    if (res.ok) {
      const { organization } = (await res.json()) as { organization: Org };
      setNewOrgName('');
      setOrgs((prev) => [...prev, organization]);
      setSelectedOrgId(organization.id);
    }
  }

  async function handleCreateProject(name: string) {
    if (!selectedOrgId) return;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const res = await fetch(`/api/orgs/${selectedOrgId}/projects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, slug }),
    });
    if (res.ok) {
      await loadOrgData(selectedOrgId);
    }
  }

  async function handleInvite(email: string) {
    if (!selectedOrgId) return;
    await fetch(`/api/orgs/${selectedOrgId}/invitations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, role: 'developer' }),
    });
  }

  async function handleSignOut() {
    await fetch('/api/auth/sign-out', { method: 'POST' });
    setUserEmail(null);
    setOrgs([]);
    setSelectedOrgId(null);
    setView('landing');
  }

  if (view === 'landing') {
    return (
      <LandingPage
        onSignIn={() => {
          setAuthMode('signin');
          setView('auth');
        }}
        onGetStarted={() => {
          setAuthMode('signup');
          setView('auth');
        }}
        onOpenConsole={() => {
          setView('dashboard');
        }}
      />
    );
  }

  if (view === 'auth') {
    return (
      <AuthPage
        initialMode={authMode}
        onSuccess={(email) => {
          setUserEmail(email);
          setView('dashboard');
        }}
        onBack={() => {
          setView('landing');
        }}
      />
    );
  }

  const meta = TAB_META[tab];

  return (
    <div className={darkMode ? 'dark' : ''}>
    <AppShell
      sidebar={
        <nav className="grid gap-1 p-4">
          <strong className="mb-3 block px-2 text-sm font-semibold">Vibe Push</strong>
          {orgs.length > 0 ? (
            <select
              aria-label="Select organization"
              value={selectedOrgId ?? ''}
              onChange={(e) => {
                setSelectedOrgId(e.target.value);
                setSelectedProjectId(null);
              }}
              className="mb-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs"
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : null}
          {projects.length > 0 ? (
            <select
              aria-label="Select project"
              value={selectedProjectId ?? ''}
              onChange={(e) => {
                setSelectedProjectId(e.target.value);
              }}
              className="mb-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : null}
          {(Object.keys(TAB_META) as Tab[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
              }}
              className={`cursor-pointer rounded-md px-2.5 py-1.5 text-left text-sm ${
                tab === key
                  ? 'bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              {TAB_META[key].title}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setView('landing');
            }}
            className="mt-4 cursor-pointer rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
          >
            Back to landing
          </button>
        </nav>
      }
      header={
        <div className="flex w-full items-center justify-between">
          <span className="text-sm text-[var(--text-secondary)]">
            {userEmail ? `Signed in as ${userEmail}` : 'Preview mode'}
          </span>
          <div className="flex items-center gap-3">
            <Button
              size="sm"
              variant="secondary"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              onPress={() => {
                setDarkMode((prev) => {
                  const next = !prev;
                  window.localStorage.setItem('theme', next ? 'dark' : 'light');
                  return next;
                });
              }}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <StatusPill status="healthy" label="API connected" />
            {userEmail ? (
              <Button
                size="sm"
                variant="secondary"
                onPress={() => {
                  void handleSignOut();
                }}
              >
                Sign out
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      <PageHeader title={meta.title} description={meta.description} />

      {!selectedOrgId && userEmail ? (
        <form
          onSubmit={(e) => {
            void handleCreateOrg(e);
          }}
          className="mt-6 flex max-w-md gap-2"
        >
          <input
            type="text"
            placeholder="New organization name"
            value={newOrgName}
            onChange={(e) => {
              setNewOrgName(e.target.value);
            }}
            className="flex-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
          />
          <Button type="submit">Create organization</Button>
        </form>
      ) : null}

      <div className="mt-6">
        <AsyncBoundary
          state={tab === 'projects' || tab === 'audit' ? dataState : 'success'}
          emptyProps={{
            title: tab === 'projects' ? 'No projects yet' : 'No items yet',
            description:
              'Create your first project to provision a Postgres database and start proposing schema changes.',
          }}
          errorProps={{
            message: errorMsg,
            onRetry: () => {
              if (selectedOrgId) void loadOrgData(selectedOrgId);
            },
          }}
        >
          {tab === 'projects' ? (
            <ProjectsPage projects={projects} onCreateProject={handleCreateProject} />
          ) : tab === 'database' ? (
            <DatabasePage orgId={selectedOrgId} project={selectedProject} />
          ) : tab === 'auth' ? (
            <AuthConsolePage orgId={selectedOrgId} project={selectedProject} />
          ) : tab === 'storage' ? (
            <StoragePage orgId={selectedOrgId} project={selectedProject} />
          ) : tab === 'sites' ? (
            <SitesPage orgId={selectedOrgId} project={selectedProject} />
          ) : tab === 'sql' ? (
            <SqlAssistantPage orgId={selectedOrgId} project={selectedProject} />
          ) : tab === 'security' ? (
            <SecurityPage orgId={selectedOrgId} project={selectedProject} />
          ) : tab === 'agent' ? (
            <AgentInstallPage />
          ) : tab === 'docs' ? (
            <DocsPage />
          ) : tab === 'members' ? (
            <MembersPage onInvite={handleInvite} />
          ) : tab === 'audit' ? (
            <AuditLogPage events={auditEvents} />
          ) : (
            <SettingsPage orgId={selectedOrgId} project={selectedProject} />
          )}
        </AsyncBoundary>
      </div>
    </AppShell>
    </div>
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
