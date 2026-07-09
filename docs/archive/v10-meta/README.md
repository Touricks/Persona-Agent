# PersonaMemory v10 Revised PRD Document Set

Status: revised draft for product, implementation planning, and technology-stack execution
Input basis: `PRD_v9.md`, four uploaded feedback files, `000-dto.md`, existing specs `001`–`009`, and Agentopia architecture notes.

## Why this revision exists

The previous PRD over-centered the evidence pipeline. That pipeline is still useful, but it is no longer the product story. PersonaMemory’s final product direction is to build a Persona Agent from a specific role appearing in user-uploaded conversations. The agent is eventually presented as a WeChat/WhatsApp-like contact: users can chat with it, maintain conversation continuity, and later let it proactively send candidate messages under user-controlled policies.

The current version is narrower: it tests whether the system can reliably import conversations, bind speakers to workspace roles, extract stable five-domain profile memory for `target` roles, version the resulting `PersonaDocument`, and answer/chat from profile blocks through a DeepAgent/toolcall runtime.

## Document map

| File | Purpose |
|---|---|
| `product/PRD_v10.md` | Product truth draft: positioning, modules, lifecycle, versioning, Persona Chat, quality gates. |
| `product/Agentopia_mapping_v10.md` | What to borrow from Agentopia and what not to copy. |
| `product/Appendix_v10_quality_roadmap.md` | P0/P1/P2 roadmap and product metrics. |
| `architecture/00-system-overview.md` | System-level boundaries and lifecycle. |
| `architecture/01-contracts-dto.md` | DTO contracts, field ownership, LLM-facing width gate, reply-status tool contract. |
| `architecture/02-persistence-postgres.md` | PostgreSQL table design with comments, constraints, ownership, purge behavior. |
| `architecture/03-redis-worker-runtime.md` | Redis, BullMQ, worker queues, outbox, cache keys, worker persistence tables. |
| `architecture/04-deepagent-toolcall-runtime.md` | DeepAgent runtime, profile read tools, workflow tools, reply-status toolcall. |
| `architecture/05-profile-build-workflow.md` | Import → binding → extraction → merge → version workflow. |
| `architecture/06-versioning-retention-restore.md` | Retention, restore, and no-Git product boundary. |
| `architecture/07-trace-console-local-workspaces.md` | Trace Console scope and local debug artifact boundaries. |
| `architecture/08-prompt-tool-surface-registry.md` | Prompt, schema, DeepAgent and tool registry ownership. |
| `architecture/09-testing-quality-gates.md` | Release gates and scans. |
| `architecture/10-codex-implementation-playbook.md` | Codex task slicing, updated task order, initial prompt, and anti-drift prompts. |
| `architecture/11-technical-stack-and-preflight.md` | Technology stack, Fastify/API decision, dependency install rules, Docker/runtime checks, env confirmation, and preflight gates. |
| `adr/ADR-001-persona-agent-not-profile-report.md` | Persona Agent product framing. |
| `adr/ADR-002-role-registry-and-profile-class.md` | Workspace roles, source speaker bindings, and target/context/other policy. |
| `adr/ADR-003-conversation-only-memory-update.md` | Conversation-source-only long-term memory update path. |
| `adr/ADR-004-persona-document-as-snapshot.md` | PersonaDocument, commit, head, and restore boundary. |
| `adr/ADR-005-reply-status-as-toolcall.md` | Reply status as required tool output before final chat response. |
| `adr/ADR-006-deepagent-is-orchestrator-not-truth.md` | DeepAgent orchestration boundary and Postgres truth ownership. |
| `adr/ADR-007-trace-console-read-only.md` | Trace Console read-only/data-backed inspection boundary. |
| `COMPLETENESS_CHECKLIST.md` | Delivery checklist proving DTO, Postgres, Redis, and worker surfaces are explicitly designed. |

## Implementation sync

The repository implementation through Task 20 now has tracked evidence in `docs/logs/task_summary/000-repository-audit-preflight.md` through `docs/logs/task_summary/020-quality-gates-release-scans.md`.

Key synchronized boundaries:

- Fastify owns Product API routes and OpenAPI export.
- Next.js/MUI owns read-only shell pages and the Trace Console overview route.
- PostgreSQL owns workspace, source, role, profile build, version, chat, queue outbox, worker run, and trace product truth.
- Redis/BullMQ remains runtime transport only; queue intent is durable in `queue_outbox`.
- DeepAgent/provider surfaces are controlled by repository registries and Zod schemas.
- Trace Console is read-only and data-backed; it does not reintroduce `/test` or manual DTO construction.
- Task 20 release scans passed with `pnpm typecheck`, `pnpm test`, `pnpm lint`, package-level checks, provider health, and required grep scans.

## Hard corrections from v9

1. `Person Registry` + `Analysis Lens` becomes `Role Registry & Per-source Speaker Binding` plus `Role Classification`.
2. Workspace supports multiple conversation sources. Each source has independent speaker labels; all bindings converge into workspace roles.
3. Roles have `target`, `context`, or `other` profile participation class. Only `target` owns a PersonaDocument and Persona Agent.
4. Product-level `EvidenceWindow`, `Validation/Critic`, `ObservationRecord`, and `PersonEvidenceIndex` are no longer user modules. They are internal trace / verification / persistence objects.
5. Long-term memory update has one P0 path: conversation source → profile extraction → profile merge → PersonaDocument version.
6. `PersonaSnapshot` is removed from product DTOs. `PersonaDocument` is the commit-pinned snapshot content.
7. `EvidenceGap[]` is removed from PersonaDocument. Gaps become build warnings, Trace Console issues, investigation findings, or reply-local boundary notes.
8. `direct / applied / bounded / no_answer` is removed from Persona Chat. The runtime uses `answered / needs_clarification / insufficient_profile` from an explicit reply-status toolcall.
9. `/test` is removed from product and developer audit. Trace Console is read-only and data-backed. Contract/fixture reports belong to automated tests or CLI/CI.
10. DeepAgent is P0 for Persona Chat orchestration and allowed for workflow tool orchestration, but it is not the product truth source.
11. Technical stack is fixed for implementation: TypeScript, Next.js/React/MUI, Fastify, PostgreSQL/Drizzle, Redis/BullMQ, Pino, MinIO-compatible ArtifactStore, Zod, and LangChain DeepAgent.
12. Codex must run dependency/toolchain/runtime preflight before implementation; missing provider/DB/Redis/object-store dependencies are blockers, not permission to fake final-chain behavior.
