# packages/contracts

Status: Chat module Phase 3 history, signal, and trace-runtime contracts.

## Code Files

- `src/core.ts`: shared id aliases, timestamp schema, core enums, and strict object helper.
- `src/source-role.ts`: workspace, Workbench catalog active profile summary, Workspace Home summary, workspace bulk delete, source import request/response, source document, source binding summary, source speaker, canonical message, import quality, workspace role registry, role update, source speaker listing, and speaker binding schemas and types.
- `src/profile-build.ts`: `ProfileBuildScope`, start build request/response, `ProfileBuildRun`, `ProfileBuildStep`, seven-step explainability metadata, five-domain progress metadata, `WorkflowToolCall`, `ProviderTrace`, `CandidateObservation`, candidate verification read views, `ProfilePatchSignal`, `ProfileExtractionSignalSet`, `ProfileMergePatch`, save Persona version request/result, restore head request/result, retention cleanup result schemas and types, plus the shared `buildExtractionSourceIndexMap`/`qualifiedExtractionMessageId` helpers that keep extraction-input message references and db-side evidence verification on one source-qualified id scheme for multi-source builds.
- `src/queue.ts`: queue names, job names, payload schemas, task schemas, and queue task types for Redis/BullMQ runtime.
- `src/persona-document.ts`: five-domain `PersonaDocument` schemas and types.
- `src/version.ts`: `PersonaVersionCommit`, `PersonaHead`, and `HeadMovementAudit` schemas and types.
- `src/profile-preview.ts`: Profile Preview target role, active commit metadata, version timeline metadata, empty-state reason, and dashboard response schemas and types.
- `src/chat.ts`: `ProfileBlock`, Persona Chat profile/history read tool input/output wrappers, bounded reply-signal schema, reply-status tool input, final reply provider input with bounded history blocks, `ReplyStatusDecision` with `signalSource`, `PersonaChatFinalOutput`, `PersonaChatSession`, session list/detail response schemas, Persona Chat session start request/response schemas, `PersonaChatMessage`, message list/send request/send response schemas, chat response status and outbox summary schemas, `PersonaChatToolCall`, `PersonaChatTrace` with strategy/fallback/round metadata, `AgentChatTranscriptSource`, and Agent Chat transcript import request/result schemas and types.
- `src/gate-metadata.ts`: LLM-facing DTO width metadata, forbidden field list, and backend field ownership matrices.
- `src/eval.ts`: evaluation-asset schemas for the eval-harness (`EvalDatasetManifest`, `EvalRunRecord`, `EvalReport`); NOT product DTOs, excluded from `src/index.ts` and gate metadata, exported only via the `./eval` subpath for `@persona-memory/eval-harness`.
- `src/contracts.test.ts`: parser, Workspace Home summary, width-gate, forbidden-field, ownership coverage, and deprecated-name tests.
- `src/index.ts`: public re-export entrypoint (deliberately excludes `src/eval.ts`).

## Implemented Business Logic

- Zod is the runtime parser authority for PersonaMemory v10 DTOs in this package.
- Workspace/source import schemas cover `CreateWorkspaceRequest`, `WorkspaceRecord`, Workbench catalog active profile commit metadata, `BulkDeleteWorkspacesRequest`, `BulkDeleteWorkspacesResponse`, `ConversationSourceImportRequest`, `CanonicalConversationMessage`, `ImportQualityReport`, and `ConversationSourceImportResponse`.
- Workspace Home schemas cover API-owned module keys/statuses, counts, next actions, activity feed items, and `WorkspaceHomeSummaryResponse` for the target-state Workbench home route.
- Role registry and binding schemas cover `SourceBindingSummary`, `SourceBindingSummaryListResponse`, target/context `WorkspaceRole` rows with `note`, `CreateWorkspaceRoleRequest`, `UpdateWorkspaceRoleRequest`, `WorkspaceRoleResponse`, `WorkspaceRoleListResponse`, bulk `ConfirmSpeakerBindingRequest` decisions, `ConfirmSpeakerBindingResponse`, and `SourceSpeakerListResponse`.
- Profile build schemas cover queued build start requests, durable run state, step trace rows, workflow toolcall rows, provider trace rows, outbox summaries, start-build responses, seven-step user-facing metadata, five-domain explainability progress, and backend-owned candidate observation/verification read DTOs.
- Trace Console schemas cover Profile Build detail responses and the web-facing explainability response that preserves raw persisted trace records while adding step views, domain progress, candidate detail grouped by target role and profile section, deterministic merge summaries, run-scoped version/head movement rows, and retention cleanup results.
- Provider extraction schemas parse narrow candidate signal sets and reject backend-owned fields before output can move toward verification.
- Save Persona version schemas wrap backend-owned PersonaDocument version-save requests and completed/completed-no-delta results.
- Restore and retention schemas keep head rollback and discard-after-merge cleanup backend-owned, with restore audits returned as durable DB records.
- Profile Preview schemas wrap target-role selector rows, active or selected PersonaDocument commit metadata, version timeline metadata, empty-state reasons, the sanitized five-domain PersonaDocument, and role display-name maps for directed relationship rendering.
- Profile Preview empty-state reasons are `no_target_roles`, `target_not_found`, `target_has_no_active_persona_document`, and `commit_not_found`.
- Persona Chat profile read tool schemas parse workspace role listing, role block, relationship block, topic block, chat history block input, and string block output wrapper contracts.
- Reply-signal schemas bound model-emitted ambiguity and missing-profile signals to ten short entries per list plus an optional topic hint.
- Reply-status schemas parse policy-tool inputs and final reply provider inputs so the final model receives a locked status, records whether signals came from the model or regex fallback, and cannot output `replyStatus`.
- Final reply provider input accepts bounded history block strings alongside profile blocks so LangChain chat orchestration can include older context without widening the final output schema.
- Persona Chat persistence schemas parse session metadata, immutable chat messages, toolcall traces, and saved chat traces.
- Persona Chat trace schemas include optional agent-run metadata for `strategy`, `fallbackReason`, `rounds`, and `stopReason` while preserving compatibility with older rows.
- Persona Chat session start schemas require a target role id, allow an optional active commit id/title, and return durable session metadata plus the selected target role preview row.
- Persona Chat session detail schemas expose backend-owned session metadata, target role preview metadata, and default/active commit read fields for `/workspaces/:workspaceId/chat/:sessionId`.
- Persona Chat message command schemas accept only `{ messageText }`, trim user input, reject empty/oversized text, and reject client-authored sender, reply status, trace, commit, toolcall, and backend id fields through strict parsing.
- Persona Chat send response schemas return the persisted `user` message, durable response status, and `chat-response / generate_persona_chat_reply` outbox summary.
- Agent Chat transcript import schemas keep the user-confirmed import backend-owned, require an allowed owner role, and return the generated source plus queued Profile Build state.
- LLM-facing DTO metadata covers `CandidateObservation` and `PersonaChatFinalOutput` and records model-authored string fields, top-level fields, and forbidden backend-owned fields.
- Backend-owned candidate read DTO metadata covers `ProfileCandidateObservationView`, `ProfileVerificationResultView`, `ProfileDomainCandidateSummary`, and `ProfileBuildCandidateDetailResponse`; provider output cannot author validation status, rejection reasons, target ids, evidence ids, or trace issue ids.
- Strict schemas reject extra fields so model output cannot smuggle backend ids, lifecycle/status fields, role class, reply status, or profile read-model fields into LLM-authored contracts.
- Queue task schemas bind each architecture queue to exactly one job name and validate payloads before BullMQ publication, including owner-role and policy metadata for `import_agent_chat_transcript`.
- Backend-owned DTO registrations document top-level field ownership for workspace, workspace bulk delete, source import, source binding summary, canonical message, quality report, role registry, source speaker binding, profile build run/step/toolcall/provider trace, merge summary, document, version, profile preview, restore, retention cleanup, profile read tools, reply-status enforcement, chat, trace, and transcript contracts.
- Deprecated v8/v9 names such as `PersonaSnapshot`, `EvidenceGap`, and `PersonaAnswerMode` are intentionally not exported as product DTOs.

## Dependencies

- Runtime: `zod`.
- Test/dev inherited from the root workspace: TypeScript, Vitest, ESLint, and TypeScript ESLint.

## Consumers

- Current consumers: `apps/api`, `apps/worker`, `packages/db`, `packages/deepagent-runtime`, root `pnpm contracts:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Future consumers: `apps/web`, `packages/persona-core`, and `packages/provider-surface`.
