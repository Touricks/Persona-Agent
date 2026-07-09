# Architecture 09: Testing and Quality Gates

Status: current (audited 2026-07-06) — target standard

## 1. Release rule

P0 is not complete until product, technology-stack, preflight, DTO, persistence, queue, worker, DeepAgent, tool, trace, and retention gates pass.

## 2. Technology stack and preflight gates

| Gate | Required result |
|---|---|
| Dependency install | Codex runs repository-approved install, preferably `corepack enable && pnpm install --frozen-lockfile`, before implementation. |
| Runtime version confirmation | Node.js and pnpm versions are read from live repository toolchain files and command output; mismatches are blockers. |
| Fastify API boundary | New Product API routes use Fastify |
| Next.js boundary | Next.js owns web/BFF-lite; it does not own long-running profile build or worker workflows. |
| Postgres/Drizzle boundary | New durable product state has Drizzle schema, migration, comments, indexes, and repository methods. |
| Redis/BullMQ boundary | Redis is queue/runtime/cache only; BullMQ is not called cache and cannot own product truth. |
| ArtifactStore boundary | Object storage uses `ArtifactStore`; DB metadata remains authoritative. |
| Environment confirmation | Required env keys are reported present/missing without printing secret values. |
| Docker runtime | Postgres, Redis, and MinIO/object-store are started or blockers are reported for tasks that need them. |
| Baseline checks | `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` are run or blockers are reported. |

## 3. Workspace / role gates

| Gate | Test |
|---|---|
| Multi-source role registry | Fixture source1=A/B and source2=B/C yields roles A/B/C. |
| Per-source binding | Binding source1.B and source2.B to same role works; source-local labels remain separate. |
| Role class enforcement | target creates document; context only counterpart; other excluded. |
| Role class not identity | RoleProfileClass does not appear in identity facts or model output. |
| Context promotion boundary | Promotion to target requires retained source or re-upload if source discarded. |

## 4. DTO gates

### 4.1 DTO width scan

```bash
pnpm test -- --run dto-width
rg -n "confidence|stability|timeScope|free dimension|PersonaAnswerMode" packages/contracts packages/ai
```

Required assertions:

- LLM-facing DTOs have `<= 3` model-authored string fields.
- LLM-facing DTOs have `<= 8` top-level fields.
- LLM-facing DTOs do not include ids, role ids, workspace ids, source ids, commit ids, validation status, lifecycle, role class, or profile read model fields.
- Backend-owned DTOs have field ownership documentation.

### 4.2 Deprecated DTO scan

Deprecated in P0 product contracts:

- `PersonaSnapshot`
- `EvidenceGap[]`
- `PersonaAnswerMode`
- `direct | applied | bounded | no_answer`
- `/test` manual DTO route

Allowed appearances: migration notes, deprecated mapping, or explicit “removed” references only.

## 5. Profile build gates

| Gate | Required result |
|---|---|
| End-to-end workflow | import -> binding -> role classification -> extraction -> merge -> version -> active head. |
| Provider output boundary | Provider output cannot directly create document, commit, head, DB row, or profile section. |
| Candidate quote validation | Mismatched quotes are rejected. |
| Role class policy | Context/other cannot become target-owned profile. |
| Merge transaction | Failure does not move head. |
| No delta run | Writes trace/report only; no commit. |
| Drift comparability | Repeated runs with same versions produce comparable trace summaries. |

## 6. Version and retention gates

| Gate | Required result |
|---|---|
| Single version trigger | Only `conversation_profile_merge` creates PersonaVersionCommit. |
| Restore pointer | Restore moves head to existing commit and writes audit. |
| No restore commit | Restore does not create PersonaVersionCommit. |
| Historical read | PersonaDocument by commit remains stable after head changes. |
| Source discard | Discarded source does not break PersonaDocument or Version History. |
| No Git UI | Product UI does not expose branch/rebase/cherry-pick/selective replay. |

## 7. DeepAgent / Persona Chat gates

| Gate | Required result |
|---|---|
| Tool orchestration | Persona Chat calls tools; no raw profile JSON prompt injection. |
| ProfileBlock contract | Tool returns string blocks, not raw DTO/DB rows. |
| Reply status toolcall | Every final reply has earlier `assess_persona_reply_status` call. |
| Status lock | Final response cannot overwrite tool-produced status. |
| Clarification fixture | Ambiguous role/topic returns `needs_clarification` and one question. |
| Insufficient fixture | Missing profile data returns `insufficient_profile` and no invented claim. |
| Answered fixture | Sufficient profile returns `answered` and uses retrieved profile blocks. |
| Trace coverage | ChatTrace records session, message, role ids, commit ids, profile block ids, tool ids, status. |
| DeepAgent memory boundary | DeepAgent filesystem/memory is not long-term product memory. |

## 8. Agent chat import gates

| Gate | Required result |
|---|---|
| Explicit import | Ordinary chat does not update long-term memory unless user/policy imports it. |
| User-only extraction | Only user messages can update user profile. |
| Persona message context | Persona Agent messages are context only. |
| No target contamination | Simulated target profile does not change from its generated replies. |
| Same workflow | Chat transcript import uses conversation source -> extraction -> merge -> version. |

## 9. Persistence gates

| Gate | Required result |
|---|---|
| Migration parity | Drizzle schema and migrations match. |
| Table comments | P0 tables have comments/purpose. |
| Workspace purge | Purge removes workspace-scoped rows. |
| Commit atomicity | Version save rollback keeps old head. |
| Head move audit | Every head movement has audit row. |
| `persona_snapshots` absence | No product DTO/API depends on `persona_snapshots`. |
| Queue outbox durability | Redis outage leaves replayable outbox state. |

## 10. Redis / worker gates

| Gate | Required result |
|---|---|
| Typed task client | API/business code does not import BullMQ directly. |
| Queue payload schema | Every queue payload has contract schema. |
| Deterministic job id | Every job has deterministic id. |
| Worker idempotency | Duplicate delivery does not duplicate documents/commits/messages. |
| Worker runs | Each attempt writes `worker_runs`. |
| Cache registry | Every Redis cache key has source of truth, TTL, invalidation, fallback. |
| No Redis truth | Redis keys do not define accepted memory or active head. |
| Shutdown/readiness | Worker readiness and graceful shutdown covered. |

## 11. Trace Console gates

| Gate | Required result |
|---|---|
| Read-only routes | Trace Console has no manual write builders. |
| No `/test` route | Product/dev audit does not use `/test`. |
| Data backed | Views read from DB trace tables or redacted local trace metadata. |
| DTO fixtures not UI | Contract rejection and fixture reports are CLI/CI/test outputs. |
| Status visibility | Trace can show reply-status toolcall before final response. |

## 12. Suggested validation commands

```bash
# Tech stack and dependency preflight
git status --short --branch
node -v
pnpm -v
corepack enable
pnpm install --frozen-lockfile
docker compose up -d postgres redis minio || docker compose up -d postgres redis
docker compose ps

# Baseline validation
pnpm typecheck
pnpm test
pnpm lint
git diff --check

# DTO and deprecated concept scan
rg -n "PersonaSnapshot|EvidenceGap\[\]|PersonaAnswerMode|direct\s*\|\s*applied\s*\|\s*bounded\s*\|\s*no_answer|/test" apps packages docs

# DeepAgent/status coverage
rg -n "assess_persona_reply_status|ReplyStatusDecision|PersonaReplyStatus|ProfileBlock" apps packages docs

# Redis/worker boundaries
rg -n "new Queue|new Worker|from ['\"]bullmq['\"]" apps packages
rg -n "queue_outbox|worker_runs|workflow_tool_calls|persona_chat_tool_calls" apps packages docs

# Manual DTO builder scan
rg -n "buildCandidateObservation|snapshotSeeds|pipelineManifest|manual DTO|fixture builder" apps/web apps/api packages
```

## 13. Release blockers

- Persona Chat can generate final answer without status toolcall.
- Final answer model outputs `replyStatus` directly.
- Profile build write tool is callable by ordinary chat agent.
- Role class is generated by LLM.
- Context/other role gets PersonaDocument in P0.
- Restore creates a new commit.
- No-change run creates a commit.
- PersonaDocument contains EvidenceGap.
- Redis cache has no TTL/invalidation/source-of-truth declaration.
- Trace Console offers manual DTO construction.
- Codex begins implementation without dependency/runtime preflight.
- Object-store artifacts become product truth without Postgres metadata.
