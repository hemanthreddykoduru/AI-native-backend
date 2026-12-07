import { useState } from 'react';
import { Button } from '@heroui/react';
import { Moon, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import { CopyField, StatusPill } from '@repo/ui';

export interface LandingPageProps {
  onSignIn: () => void;
  onGetStarted: () => void;
  onOpenConsole: () => void;
}

type LandingViewProps = LandingPageProps;

export function LandingPage({ onSignIn, onGetStarted, onOpenConsole }: LandingViewProps) {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('theme') !== 'light';
  });

  function toggleTheme() {
    setDarkMode((prev) => {
      const next = !prev;
      window.localStorage.setItem('theme', next ? 'dark' : 'light');
      return next;
    });
  }

  return (
    <div
      className={`${darkMode ? 'dark ' : ''}min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-300`}
    >
      <header className="sticky top-0 z-40 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-8 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-8">
            <strong className="text-lg font-semibold tracking-tight">PROJECT_NAME</strong>
            <nav className="hidden gap-6 text-sm text-[var(--text-secondary)] md:flex">
              <a href="#features" className="transition-colors hover:text-[var(--text-primary)]">
                Features
              </a>
              <a href="#workflow" className="transition-colors hover:text-[var(--text-primary)]">
                Workflow
              </a>
              <a href="#dx" className="transition-colors hover:text-[var(--text-primary)]">
                Developers
              </a>
              <a href="#security" className="transition-colors hover:text-[var(--text-primary)]">
                Security
              </a>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <motion.div whileTap={{ scale: 0.92 }} whileHover={{ scale: 1.05 }}>
              <Button
                variant="secondary"
                size="sm"
                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                onPress={toggleTheme}
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            </motion.div>
            <Button variant="secondary" size="sm" onPress={onSignIn}>
              Sign in
            </Button>
            <Button size="sm" onPress={onGetStarted}>
              Start your project
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-8 py-20 space-y-28">
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="mx-auto max-w-3xl text-center"
        >
          <h1 className="text-5xl font-bold tracking-tight leading-tight md:text-6xl">
            Connect your repo.
            <br />
            <span className="text-[var(--text-secondary)]">Ship an audited BaaS &amp; site.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-[var(--text-secondary)]">
            PROJECT_NAME combines an AI-native Postgres backend with instant subdomain hosting.
            Connect your Git repository — every push auto-deploys, scans for vulnerabilities and
            leaked keys, and validates schema changes on a preview branch.
          </p>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.15 }}
            className="mt-10 flex flex-wrap justify-center gap-4"
          >
            <Button size="lg" onPress={onGetStarted}>
              Start your project
            </Button>
            <Button size="lg" variant="secondary" onPress={onOpenConsole}>
              Open console
            </Button>
          </motion.div>
        </motion.section>

        <section id="features" className="space-y-6">
          <div className="grid items-stretch gap-4 md:grid-cols-4">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35 }}
              className="md:col-span-2 flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6"
            >
              <div>
                <div className="text-sm font-semibold">Postgres Database</div>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Every project is a full Postgres database with isolated preview branches and
                  audited migrations.
                </p>
              </div>
              <ul className="mt-6 space-y-1.5 text-xs text-[var(--text-secondary)]">
                <li>✓ 100% portable</li>
                <li>✓ Built-in Auth with RLS</li>
                <li>✓ Preview-first migrations</li>
              </ul>
              <div className="mt-5 flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs">
                <motion.span
                  animate={{ opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 2, repeat: Infinity }}
                  className="h-2 w-2 rounded-full bg-[var(--status-success)]"
                />
                <span>main</span>
                <motion.span
                  animate={{ x: [0, 4, 0] }}
                  transition={{ duration: 1.5, repeat: Infinity }}
                  className="text-[var(--text-muted)]"
                >
                  →
                </motion.span>
                <span className="text-[var(--text-secondary)]">preview</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: 0.08 }}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6"
            >
              <div>
                <div className="text-sm font-semibold">Authentication</div>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Add user sign ups and logins, securing your data with Row-Level Security.
                </p>
              </div>
              <div className="mt-6 space-y-2">
                <div className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-muted)]">
                  Session: HttpOnly + SameSite
                </div>
                <StatusPill status="healthy" label="Sessions & RBAC" />
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: 0.16 }}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6"
            >
              <div>
                <div className="text-sm font-semibold">Edge Functions</div>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Write custom backend logic without deploying or scaling servers.
                </p>
              </div>
              <div className="mt-6 space-y-3">
                <svg viewBox="0 0 180 70" className="h-16 w-full text-[var(--border-strong)]" aria-hidden="true">
                  <ellipse cx="90" cy="55" rx="72" ry="26" fill="none" stroke="currentColor" strokeWidth="1" />
                  <ellipse cx="90" cy="55" rx="48" ry="18" fill="none" stroke="currentColor" strokeWidth="1" />
                  <motion.circle
                    cx="55"
                    cy="42"
                    r="3"
                    fill="var(--status-success)"
                    animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.3, 0.8] }}
                    transition={{ duration: 2, repeat: Infinity }}
                  />
                  <motion.circle
                    cx="125"
                    cy="46"
                    r="3"
                    fill="var(--status-success)"
                    animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.3, 0.8] }}
                    transition={{ duration: 2, delay: 0.7, repeat: Infinity }}
                  />
                </svg>
                <CopyField label="CLI" value="npx project-name init" />
              </div>
            </motion.div>
          </div>

          <div className="grid items-stretch gap-4 md:grid-cols-4">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: 0.05 }}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6"
            >
              <div>
                <div className="text-sm font-semibold">Storage</div>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Store, organize, and serve large files with private-by-default buckets.
                </p>
              </div>
              <div className="mt-5 grid grid-cols-4 gap-1.5">
                {[0, 1, 2, 3].map((i) => (
                  <motion.div
                    key={i}
                    animate={{ opacity: [0.4, 0.9, 0.4] }}
                    transition={{ duration: 2.2, delay: i * 0.25, repeat: Infinity }}
                    className="h-8 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)]"
                  />
                ))}
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: 0.1 }}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6"
            >
              <div>
                <div className="text-sm font-semibold">Realtime</div>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Build multiplayer experiences with real-time data synchronization.
                </p>
              </div>
              <div className="mt-6 space-y-3">
                <div className="relative flex h-16 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                  <span className="rounded-full border border-[var(--border-strong)] px-3 py-1 font-mono text-xs">
                    •••
                  </span>
                  <motion.div
                    animate={{ x: [-18, 18, -18], y: [-6, 6, -6] }}
                    transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute left-6 top-3 h-2.5 w-2.5 rotate-45 border-l-2 border-t-2 border-[var(--status-success)]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <motion.span
                    animate={{ scale: [1, 1.25, 1] }}
                    transition={{ duration: 2, repeat: Infinity }}
                    className="h-2 w-2 rounded-full bg-[var(--status-success)]"
                  />
                  <span className="font-mono text-xs text-[var(--text-secondary)]">
                    Live sync active
                  </span>
                </div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: 0.15 }}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6"
            >
              <div>
                <div className="text-sm font-semibold">Vector</div>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Integrate ML models to store, index, and search vector embeddings.
                </p>
              </div>
              <div className="mt-5 flex flex-col items-center gap-2">
                <motion.svg
                  viewBox="0 0 80 60"
                  className="h-14 w-20 text-[var(--border-strong)]"
                  animate={{ rotateY: [0, 18, 0] }}
                  transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
                  aria-hidden="true"
                >
                  <polygon points="40,6 68,20 40,34 12,20" fill="none" stroke="currentColor" strokeWidth="1.2" />
                  <polygon points="12,20 40,34 40,56 12,42" fill="none" stroke="currentColor" strokeWidth="1.2" />
                  <polygon points="68,20 40,34 40,56 68,42" fill="none" stroke="currentColor" strokeWidth="1.2" />
                  <circle cx="40" cy="20" r="2.2" fill="var(--status-success)" />
                </motion.svg>
                <div className="flex items-center gap-2 font-mono text-xs text-[var(--text-muted)]">
                  <span>pgvector</span>
                  <span>•</span>
                  <span>1536 dims</span>
                </div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: 0.2 }}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6"
            >
              <div>
                <div className="text-sm font-semibold">Data APIs</div>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Instant ready-to-use REST APIs with OpenAPI schemas generated from Zod.
                </p>
              </div>
              <div className="mt-4 space-y-1.5 font-mono text-xs text-[var(--text-muted)]">
                {['/v1/projects', '/v1/auth', '/v1/storage'].map((ep, idx) => (
                  <motion.div
                    key={ep}
                    animate={{ opacity: [0.5, 1, 0.5] }}
                    transition={{ duration: 2.4, delay: idx * 0.4, repeat: Infinity }}
                    className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1"
                  >
                    GET {ep}
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>

          <p className="pt-2 text-center text-sm text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">Use one or all.</strong> Best of breed
            products. Integrated as a platform.
          </p>
        </section>

        <section id="workflow" className="space-y-8">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.35 }}
            className="text-center"
          >
            <h2 className="text-3xl font-bold tracking-tight">
              AI proposes. The platform validates.
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Never apply unreviewed AI-generated SQL directly to production.
            </p>
          </motion.div>
          <div className="grid items-stretch gap-6 md:grid-cols-3">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: 0.05 }}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6"
            >
              <span className="font-mono text-xs text-[var(--text-muted)]">01 / PROPOSE</span>
              <h3 className="mt-2 text-base font-semibold">Describe your schema</h3>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Propose tables, indexes, and access rules from natural language without exposing
                production data.
              </p>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: 0.12 }}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6"
            >
              <span className="font-mono text-xs text-[var(--text-muted)]">02 / VALIDATE</span>
              <h3 className="mt-2 text-base font-semibold">Test on preview branch</h3>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Run migrations on an isolated preview branch and verify access rules before you
                review.
              </p>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -4 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: 0.19 }}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6"
            >
              <span className="font-mono text-xs text-[var(--text-muted)]">03 / APPROVE</span>
              <h3 className="mt-2 text-base font-semibold">Audited apply</h3>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Approvals are cryptographically bound to the exact change payload and recorded in
                an immutable audit trail.
              </p>
            </motion.div>
          </div>
        </section>

        <motion.section
          id="dx"
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8"
        >
          <div className="grid items-center gap-8 md:grid-cols-2">
            <div>
              <div className="text-sm font-semibold text-[var(--text-secondary)]">
                Developer &amp; Agent Experience
              </div>
              <h2 className="mt-3 text-2xl font-bold tracking-tight">
                Built for humans and coding agents.
              </h2>
              <p className="mt-3 text-sm text-[var(--text-secondary)]">
                Every CLI command supports structured JSON output, stable error codes, and
                actionable hints so your coding agent never gets stuck.
              </p>
            </div>
            <div className="grid gap-3">
              <CopyField label="Health check" value="npx project-name doctor --json" />
              <CopyField label="Link workspace" value="npx project-name init" />
            </div>
          </div>
        </motion.section>

        <motion.section
          id="security"
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8"
        >
          <div className="grid items-center gap-8 md:grid-cols-2">
            <div>
              <StatusPill status="healthy" label="Security by default" />
              <h2 className="mt-4 text-2xl font-bold tracking-tight">
                Enterprise-grade guardrails built in.
              </h2>
              <p className="mt-3 text-sm text-[var(--text-secondary)]">
                Role-based access control, encrypted credentials, and tamper-evident audit logs are
                enforced automatically across every project.
              </p>
            </div>
            <div className="grid gap-3">
              <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-3 text-sm">
                <span>Subdomain Hosting &amp; Git Auto-Deploy</span>
                <StatusPill status="healthy" label="Enabled" />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-3 text-sm">
                <span>Vulnerability &amp; Key-Leak Scanner</span>
                <StatusPill status="healthy" label="Active" />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-3 text-sm">
                <span>Row-Level Security &amp; Audit Trail</span>
                <StatusPill status="healthy" label="Enforced" />
              </div>
            </div>
          </div>
        </motion.section>

        <section className="py-8 text-center">
          <h2 className="text-3xl font-bold tracking-tight">Ready to build?</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-[var(--text-secondary)]">
            Start a project in seconds with dedicated Postgres 18, preview branches, and audited
            AI workflows.
          </p>
          <div className="mt-6 flex justify-center gap-4">
            <Button size="lg" onPress={onGetStarted}>
              Start your project
            </Button>
            <Button size="lg" variant="secondary" onPress={onOpenConsole}>
              Open console
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] px-8 py-8 text-center text-xs text-[var(--text-muted)]">
        PROJECT_NAME — AI-native backend platform. Built with Postgres 18, React, and HeroUI.
      </footer>
    </div>
  );
}
