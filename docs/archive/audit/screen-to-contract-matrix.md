# PersonaMemory v10 Screen-To-Contract Matrix

Date: 2026-07-01

Sources:
- UI target source: `docs/reference/UI_design/`
- Technical/current-state docs: `docs/core/`
- Product docs: `docs/persona_memory_v10/product/`
- Audit report: `docs/audit/2026-07-01-persona-memory-v10-ui-migration-audit.md`

## Matrix

| Surface | Current route | Target UI mapping | API / read model | Product truth owner | Required migration action | Phase | Acceptance evidence |
|---|---|---|---|---|---|---|---|
| Workbench Landing | `/` | Workbench catalog with `Your workspaces`, `New workspace`, selected delete affordance | GET/POST/PATCH/DELETE `/api/workspaces`, POST `/api/workspaces/bulk-delete` | `workspaces` repository rows | Replace light catalog cards with Observatory catalog while preserving CRUD/bulk delete clients | Phase 1 | Browser route shows data-backed catalog; no old light shell; tests for workspace client still pass |
| Workspace Home | `/workspaces/[workspaceId]` | Workspace metadata, source/persona counts, module cards, next action, activity feed | GET `/api/workspaces/:workspaceId`; new read-only summary only if required | `workspaces`, source, role, build, chat, trace repositories | Replace generic static module card page and static shell readiness with truthful read model or explicit unknown/loading state | Phase 1 | Module cards do not hardcode ready/completed product truth; browser route shows data-backed or unknown/loading state |
| Compatibility blockers | `/import`, `/roles`, `/profile`, `/chat`, `/trace` | Workspace-selection blocker or redirect | None beyond shell navigation | None | Keep as blocker/redirect only; do not host old full-page UI | Phase 1 | Routes do not render full legacy module pages |
| Import | `/workspaces/[workspaceId]/import` | Observatory import form, result panel, next actions | POST `/api/workspaces/:workspaceId/sources` | `source_documents`, `source_speakers`, `canonical_conversation_messages`, `import_quality_reports`, object store metadata | Replace visual layout; keep raw text input only as source import input | Phase 2 | Real POST succeeds/fails with typed state; no raw source display outside allowed import/result scope |
| Import canonical conversion guide | `/workspaces/[workspaceId]/import` (shown when `sourceFormat === "canonical_jsonl"`) | Collapsible conversion guide with copyable conversion prompt, field reference, example line; copyable fix-it prompt on `SOURCE_IMPORT_PARSE_ERROR` error state | Same POST `/sources` route; binds `sourceFormat` request field and `SOURCE_IMPORT_PARSE_ERROR` error envelope; prompt text from `apps/web/src/import/canonical-conversion-prompt.ts` (mirrors `persona-core` `normalizeCanonicalJsonl`) | Parser contract in `packages/persona-core/src/source-import.ts`; no new persistence | Static guide + clipboard copy only; no new free text input; client pre-normalization (fence strip / array rejection) never replaces server parser gate | Phase 2 follow-up (2026-07-04) | Guide renders only for canonical format; fix-it prompt renders only for canonical `SOURCE_IMPORT_PARSE_ERROR`; server parser remains sole validation authority |
| Role Registry / Speaker Binding | `/workspaces/[workspaceId]/roles` | Target roles, context roles, pending sources, processed history, speaker binding cards/table | GET/POST/PATCH roles; GET sources/speakers; POST speaker-bindings; DELETE pending source | `workspace_roles`, `speaker_role_bindings`, `source_documents` | Replace visual grouping and controls; preserve five decisions | Phase 2 | All five decisions map to contract values; processed source state remains read-only |
| Role classification | Same as Roles | Target/context/other semantics | `speakerBindingDecisionSchema` and role class DTOs | `speaker_role_bindings.action`, `workspace_roles.profile_class` | Make participation semantics visible without adding unknown/ignore UI | Phase 2 | `other` cannot appear as profile-owning target |
| Profile Build | `/workspaces/[workspaceId]/profile/build` | Build readiness, seven-step timeline, five-domain progress, explainability summaries | POST profile-builds; GET trace profile-build detail | `profile_build_runs`, `profile_build_steps`, `provider_traces`, `workflow_tool_calls`, observation/version rows | Replace technical/ID-heavy UI with user-facing read-model presentation | Phase 3 | Running/completed/completed_no_delta/failed/cancelled states are clear and data-backed |
| Profile Preview | `/workspaces/[workspaceId]/profile/preview` | Active five-domain PersonaDocument dashboard and active/historical context | GET `/api/workspaces/:workspaceId/profile-preview` | `persona_heads`, `persona_version_commits`, `persona_documents`, `persona_profile_blocks` | Replace preview layout; avoid raw source/provider payload display | Phase 4 | Active preview still works; five domains are visible; raw source/provider payload scans are clean |
| Version History / Restore | Profile Preview route unless later split | Version timeline and restore confirmation | Restore Product API if missing; profile preview/history read model | `persona_heads`, `persona_head_move_audits`, `persona_version_commits` | Wire safe restore if Product API exists or implement smallest safe route | Phase 4 | Restore moves active head only, writes audit, and does not create a new commit |
| Persona Agent Card | `/workspaces/[workspaceId]/chat` | Target role cards with active profile/version status | GET profile-preview; POST persona-chat session | `persona_agents`, `persona_heads`, `persona_version_commits`, chat sessions | Keep P1 unless existing data supports truthful small card polish | Phase 5 | No fake Persona Agent card state |
| Persona Chat session list | `/workspaces/[workspaceId]/chat` | Observatory contact/session layout | Persona chat session list/start APIs | `persona_chat_sessions`, `persona_chat_messages`, profile preview rows | Replace landing/session selection layout | Phase 5 | Session list uses real APIs and handles empty/error states |
| Persona Chat session | `/workspaces/[workspaceId]/chat/[sessionId]` | Thread, composer, memory/status panel, trace link | GET session/messages/status; POST message; response-status route | `persona_chat_*`, `persona_profile_blocks`, `persona_agents` | Replace chat layout; keep only composer as free custom chat input | Phase 5 | Reply status reflects backend/tool-owned status only |
| Explicit chat transcript import | Chat session page | Explicit confirmation, policy, result/history | POST `/api/workspaces/:workspaceId/chat-transcript-imports` | agent chat transcript source, bindings, queued profile build | Polish import UI without changing memory policy | Phase 5 | Ordinary chat does not write long-term memory; import requires confirmation |
| Trace overview | `/workspaces/[workspaceId]/trace` | Read-only event timeline, categories, detail drawer | GET `/api/workspaces/:workspaceId/trace` | Trace read repository over source/build/chat/queue tables | Replace overview composition; no write controls | Phase 6 | Trace is read-only and data-backed |
| Trace profile-build detail | Missing standalone page | Read-only profile-build run detail | GET `/api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` through proxy | `profile_build_*`, `provider_traces`, `workflow_tool_calls`, observations, version/head rows | Add standalone read-only page if still missing | Phase 6 | Route exists and is linked; no write action reachable |
| Trace chat detail | `/workspaces/[workspaceId]/trace/chat/[sessionId]`, `/trace/chat/[sessionId]/[userMessageId]` | Tool order, ProfileBlocks, reply status proof, final response trace | GET chat trace routes | `persona_chat_messages`, `persona_chat_tool_calls`, `persona_chat_traces` | Replace visual layout only | Phase 6 | Status/tool order proof preserved; no import/write button |

## Contract Boundaries

- Workspace and module status must be Product API/read-model backed. Static shell
  route metadata can remain navigation metadata only.
- Import is the only P0 surface allowed to collect raw source text, aside from
  explicit chat transcript import confirmation/result flow.
- Role decisions are exactly `bind_existing_target`, `create_new_target`,
  `bind_existing_context`, `create_new_context`, and `other`.
- Profile Build provider output is candidate input. Accepted product profile
  facts must come through backend verification and PersonaDocument/version rows.
- Restore moves active head and writes audit. It does not create a new memory
  commit and does not restore discarded raw conversation files.
- Persona Chat ordinary messages do not update long-term memory.
- Trace Console is read-only and cannot expose repair, replay, import, delete,
  restore, or manual DTO write controls.
