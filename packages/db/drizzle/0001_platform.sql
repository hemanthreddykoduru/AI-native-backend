-- Platform persistence: platform auth credentials, sessions, one-time tokens,
-- login throttling, project API keys, and organization invitations.

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" text NOT NULL DEFAULT '';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified" boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "sessions" (
  "id" text PRIMARY KEY,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "sessions_user_idx" ON "sessions" ("user_id");

CREATE TABLE IF NOT EXISTS "auth_tokens" (
  "token_hash" text PRIMARY KEY,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "used" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "auth_tokens_user_kind_idx" ON "auth_tokens" ("user_id", "kind");

CREATE TABLE IF NOT EXISTS "login_attempts" (
  "key" text PRIMARY KEY,
  "count" integer NOT NULL DEFAULT 0,
  "locked_until" timestamptz
);

ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "ref" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "jwt_secret" text NOT NULL DEFAULT '';
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "anon_key" text NOT NULL DEFAULT '';
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "service_key" text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS "projects_ref_idx" ON "projects" ("ref");

CREATE TABLE IF NOT EXISTS "invitations" (
  "id" uuid PRIMARY KEY,
  "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "email" text NOT NULL,
  "role" text NOT NULL,
  "token_hash" text NOT NULL UNIQUE,
  "expires_at" timestamptz NOT NULL,
  "used" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "invitations_org_idx" ON "invitations" ("organization_id");

CREATE INDEX IF NOT EXISTS "audit_events_org_created_idx"
  ON "audit_events" ("organization_id", "created_at");

GRANT SELECT, INSERT, UPDATE, DELETE ON "sessions", "auth_tokens", "login_attempts", "invitations"
  TO "app_user";
