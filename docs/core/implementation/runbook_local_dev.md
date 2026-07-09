# Local Development Runbook

Status: Accepted synthesis
Owner: Developer experience maintainers
Last Updated: 2026-07-06
Applies To: Local PersonaMemory development and UI migration validation
Depends On: `../architecture/techstack/12-local-runtime-commands.md`
Blocks: Local smoke and handoff
Decision State: Accepted

## 1. Required Commands

```bash
git status --short --branch
node -v
pnpm -v
npx -y pnpm@9.15.4 local:test:restart
```

Expected local services:

- Web: `http://127.0.0.1:3000`
- Product API: `http://127.0.0.1:8787`
- Postgres, Redis, MinIO, Qdrant through Docker Compose (`qdrant` added by
  ADR-018 for chat memory RAG).

## 2. Health Checks

```bash
curl -sS http://127.0.0.1:8787/api/system/health
curl -sS http://127.0.0.1:8787/api/system/ready
curl -sS http://127.0.0.1:8787/openapi.json
```

## 3. Validation

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check
```

## 4. Provider Gate

Before provider-backed work, inspect `.env.local` key presence without printing
secrets and run:

```bash
npx -y pnpm@9.15.4 local:provider:check
```

At minimum verify `TEXT_BASE_URL` / `TEXT_ENDPOINT_ID` / `TEXT_API_KEY`. Since
chat E4 (ADR-018 Addendum), RAG-backed work additionally requires the
`EMBEDDING_BASE_URL` / `EMBEDDING_ENDPOINT_ID` / `EMBEDDING_API_KEY` Byte Ark
endpoint and a reachable local Qdrant; use minimal health requests, not full
runs (see `../architecture/modules/chat/CLAUDE.md` cost constraints).

Pause implementation if the provider is missing, unauthorized, unhealthy, or
unreachable.

## 5. Browser Validation

Prefer the in-app browser when available. Use Playwright/browser scripts for
repeatable localhost checks. Verify browser page, Next proxy, and Product API
for visible `HTTP_404`, `HTTP_500`, or `API_*` errors.
