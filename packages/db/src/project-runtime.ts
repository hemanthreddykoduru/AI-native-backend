import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import postgres from 'postgres';
import type { ProjectRecord } from './control-plane.js';
import { openPgliteEngine, openPostgresEngine, type DbEngine } from './engine.js';

const PROJECT_BOOTSTRAP_SQL = `
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  email text NOT NULL UNIQUE,
  encrypted_password text NOT NULL,
  email_confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS banned_until timestamptz;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS raw_app_meta_data jsonb NOT NULL
  DEFAULT '{"provider":"email","providers":["email"]}'::jsonb;

CREATE TABLE IF NOT EXISTS auth.one_time_tokens (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  token_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS auth_one_time_tokens_user_idx ON auth.one_time_tokens (user_id, token_type);

CREATE TABLE IF NOT EXISTS auth.refresh_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  revoked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_refresh_tokens_user_idx ON auth.refresh_tokens (user_id);

CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $fn$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$fn$;

CREATE OR REPLACE FUNCTION auth.role() RETURNS text
LANGUAGE sql STABLE AS $fn$
  SELECT NULLIF(current_setting('request.jwt.claim.role', true), '')
$fn$;

CREATE OR REPLACE FUNCTION auth.email() RETURNS text
LANGUAGE sql STABLE AS $fn$
  SELECT NULLIF(current_setting('request.jwt.claim.email', true), '')
$fn$;

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END
$roles$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON auth.users TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO anon, authenticated, service_role;
`;

export interface ProjectRuntimeOptions {
  dataDir: string;
  adminConnectionString?: string | undefined;
  inMemory?: boolean;
}

export class ProjectRuntime {
  private readonly engines = new Map<string, Promise<DbEngine>>();

  constructor(private readonly options: ProjectRuntimeOptions) {}

  public engineFor(project: Pick<ProjectRecord, 'ref'>): Promise<DbEngine> {
    const existing = this.engines.get(project.ref);
    if (existing) return existing;
    const created = this.createEngine(project.ref).catch((err: unknown) => {
      this.engines.delete(project.ref);
      throw err;
    });
    this.engines.set(project.ref, created);
    return created;
  }

  private async createEngine(ref: string): Promise<DbEngine> {
    if (!/^[a-z0-9]{6,32}$/.test(ref)) {
      throw new Error('Invalid project ref.');
    }

    let engine: DbEngine;
    if (this.options.adminConnectionString) {
      engine = openPostgresEngine(await this.ensureDatabase(ref));
    } else if (this.options.inMemory) {
      engine = await openPgliteEngine();
    } else {
      const dir = join(this.options.dataDir, 'projects', ref);
      await mkdir(dir, { recursive: true });
      engine = await openPgliteEngine(dir);
    }

    await engine.exec(PROJECT_BOOTSTRAP_SQL);
    return engine;
  }

  private async ensureDatabase(ref: string): Promise<string> {
    const adminUrl = this.options.adminConnectionString;
    if (!adminUrl) throw new Error('Admin connection string is required.');
    const dbName = `baas_${ref}`;
    if (!/^baas_[a-z0-9]{6,32}$/.test(dbName)) throw new Error('Invalid database name.');

    const adminTarget = new URL(adminUrl);
    adminTarget.pathname = '/postgres';
    const admin = postgres(adminTarget.toString(), { max: 1, onnotice: () => undefined });
    try {
      const existing = await admin.unsafe('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
      if (existing.length === 0) {
        await admin.unsafe(`CREATE DATABASE "${dbName}"`);
      }
    } finally {
      await admin.end({ timeout: 5 });
    }

    const projectTarget = new URL(adminUrl);
    projectTarget.pathname = `/${dbName}`;
    return projectTarget.toString();
  }

  public async close(): Promise<void> {
    const engines = await Promise.allSettled(this.engines.values());
    this.engines.clear();
    for (const result of engines) {
      if (result.status === 'fulfilled') {
        await result.value.close().catch(() => undefined);
      }
    }
  }
}
