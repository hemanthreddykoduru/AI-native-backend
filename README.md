# PROJECT_NAME

AI-native backend platform monorepo.

## Prerequisites

- Node.js >= 22
- pnpm >= 10
- Docker (for local PostgreSQL 18)

## Setup

1. Install dependencies:
   ```bash
   pnpm install
   ```

2. Copy environment variables:
   ```bash
   cp .env.example .env
   ```

3. Start local PostgreSQL 18:
   ```bash
   docker compose -f infra/docker-compose.yml up -d
   ```

4. Run quality gates:
   ```bash
   pnpm lint
   pnpm typecheck
   pnpm test
   ```

5. Start the API server and verify `/health`:
   ```bash
   pnpm --filter @repo/api dev
   curl http://localhost:3001/health
   ```
