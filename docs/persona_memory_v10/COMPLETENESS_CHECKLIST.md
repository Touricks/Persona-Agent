# Delivery Completeness Checklist

This checklist is included because this PRD set is meant to be actionable for Codex and implementation agents. It verifies that DTO, PostgreSQL, Redis, and worker surfaces are not left implicit.

| Area | File | Required content | Status |
|---|---|---|---|
| Technology stack | `product/PRD_v10.md`, `architecture/00-system-overview.md`, `architecture/11-technical-stack-and-preflight.md` | TypeScript, Next.js/React/MUI, Fastify, PostgreSQL/Drizzle, Redis/BullMQ, Pino, MinIO-compatible ArtifactStore, Zod, DeepAgent, Vitest/Playwright. | Present |
| Codex preflight | `architecture/10-codex-implementation-playbook.md`, `architecture/11-technical-stack-and-preflight.md` | Dependency install, runtime version confirmation, Docker services, env key presence, provider health, DB migration readiness, baseline checks. | Present |
| Fastify API decision | `product/PRD_v10.md`, `architecture/11-technical-stack-and-preflight.md` | Fastify is P0 Product API default; | Present |
| Object storage | `product/PRD_v10.md`, `architecture/11-technical-stack-and-preflight.md` | MinIO-compatible storage through `ArtifactStore`; local adapter for dev; DB metadata authoritative. | Present |
| DTO contracts | `architecture/01-contracts-dto.md` | TypeScript DTO definitions, LLM-facing width gate, DTO inventory, producer/consumer table, field ownership matrices, deprecated DTO mapping. | Present |
| LLM-facing DTO rule | `architecture/01-contracts-dto.md` | `model-authored string fields <= 3`; `top-level fields <= 8`; no backend ids, commit ids, validation status, lifecycle, profile read model fields. | Present |
| Reply status toolcall | `architecture/01-contracts-dto.md`, `architecture/04-deepagent-toolcall-runtime.md` | `PersonaReplyStatus` is created by `assess_persona_reply_status` tool call and locked before final message generation. | Present |
| PostgreSQL tables | `architecture/02-persistence-postgres.md` | Explicit table inventory, SQL DDL, comments, constraints, ownership, purge behavior. | Present |
| PostgreSQL versioning | `architecture/02-persistence-postgres.md`, `architecture/06-versioning-retention-restore.md` | `persona_version_commits`, `persona_documents`, `persona_heads`, `persona_head_move_audits`; no product `persona_snapshots` table required. | Present |
| Redis key design | `architecture/03-redis-worker-runtime.md` | Key patterns, TTL, source of truth, invalidation, staleness and purge rules. | Present |
| Worker queue design | `architecture/03-redis-worker-runtime.md` | Queue names, payloads, producers, workers, idempotency keys, DB writes, retry semantics. | Present |
| Worker persistence tables | `architecture/02-persistence-postgres.md`, `architecture/03-redis-worker-runtime.md` | `queue_outbox`, `worker_runs`, `workflow_tool_calls`, `profile_build_steps`, `persona_chat_tool_calls`. | Present |
| Profile build workflow | `architecture/05-profile-build-workflow.md` | Import → speaker binding → role classification → extraction → merge → persona version → active head; workflow tools are controlled. | Present |
| `/test` removal | `product/PRD_v10.md`, `architecture/07-trace-console-local-workspaces.md` | Trace Console is read-only/data-backed; no manual DTO builder route. | Present |
| Source retention | `product/PRD_v10.md`, `architecture/06-versioning-retention-restore.md` | Default `discard_after_successful_merge`; PersonaDocument remains product truth. | Present |
| Agent Chat import | `product/PRD_v10.md`, `architecture/05-profile-build-workflow.md` | Chat transcript can update only user's own profile or user-owned RelationshipMemory. | Present |
| Trace Console implementation evidence | `architecture/07-trace-console-local-workspaces.md`, `adr/ADR-007-trace-console-read-only.md`, `docs/logs/task_summary/019-trace-console-readonly-ui-api.md` | GET-only API routes, read-only DB repository, MUI overview route, reply-status audit visibility, no `/test`, no manual DTO builder. | Implemented |
| Release quality evidence | `architecture/09-testing-quality-gates.md`, `architecture/11-technical-stack-and-preflight.md`, `docs/logs/task_summary/020-quality-gates-release-scans.md` | Package checks, baseline commands, provider health, Docker health, DTO/deprecated scans, BullMQ ownership scan, queue/outbox scan. | Passed |
| ADR synchronization | `adr/ADR-001-persona-agent-not-profile-report.md` through `adr/ADR-007-trace-console-read-only.md` | ADR set covers product framing, role policy, update policy, version snapshot, reply status, DeepAgent truth boundary, and Trace Console boundary. | Present |

## Recommended local checks before handing to Codex

```bash
rg -n "Technical stack|Fastify|ArtifactStore|pnpm install|docker compose" persona_memory_v10_techstack_docset
rg -n "PersonaReplyStatus|assess_persona_reply_status|ReplyStatusDecision" persona_memory_v10_techstack_docset
rg -n "CREATE TABLE|COMMENT ON TABLE|queue_outbox|worker_runs|workflow_tool_calls" persona_memory_v10_techstack_docset/architecture/02-persistence-postgres.md persona_memory_v10_techstack_docset/architecture/03-redis-worker-runtime.md
rg -n "PersonaSnapshot|EvidenceGap\[\]|direct \| applied \| bounded \| no_answer|/test" persona_memory_v10_techstack_docset
```

Expected interpretation:

- `PersonaSnapshot`, `EvidenceGap[]`, and old answer modes may appear only in deprecated mapping / removed concepts, not as P0 product contracts.
- `/test` may appear only as an explicitly removed route/surface.
