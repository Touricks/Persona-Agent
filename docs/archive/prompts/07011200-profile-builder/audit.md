# Task 032: Profile Build Run Audit and Split Plan

Date: 2026-07-01

## Scope

This report audits the current Profile Build implementation only. It does not implement code, Persona Chat, proactive messages, `/test` routes, or provider-backed workflow changes.

## Product Problem

The current Profile page shows a seven-step internal build run, but users cannot understand:

- what each step does;
- whether five-domain extraction has actually run;
- what candidate observations were extracted;
- what was rejected and why;
- what the merged active PersonaDocument looks like.

The product decision is to split the current Profile module into:

- Profile Build: workflow/import/build state and run explainability.
- Profile Preview: active five-domain PersonaDocument display, similar to a dashboard for Role/Identity, Dialogue Style, Decision Logic, Relationships, and Topics.

## 1. Current Route Map For Profile, Build, And Trace

Web App Router:

- `/profile` renders `WorkspaceRequiredPage` from `apps/web/app/profile/page.tsx`.
- `/workspaces/[workspaceId]/profile` renders `ProfileBuildPage` from `apps/web/app/workspaces/[workspaceId]/profile/page.tsx`.
- `/workspaces/[workspaceId]/trace` renders `TraceConsoleWorkspaceView` from `apps/web/app/workspaces/[workspaceId]/trace/page.tsx`.
- `/api/workspaces/[workspaceId]/profile-builds` has a Next POST proxy in `apps/web/app/api/workspaces/[workspaceId]/profile-builds/route.ts`.

Current missing web routes:

- No `/workspaces/[workspaceId]/profile/build`.
- No `/workspaces/[workspaceId]/profile/preview`.
- No `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]`.
- No Next proxy for `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`.

Fastify API:

- `POST /api/workspaces/:workspaceId/profile-builds` starts a queued Profile Build skeleton in `apps/api/src/routes/profile-builds.ts`.
- `GET /api/workspaces/:workspaceId/trace` returns Trace Console overview in `apps/api/src/routes/trace-console.ts`.
- `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` returns Profile Build trace detail in `apps/api/src/routes/trace-console.ts`.

Shell navigation:

- `apps/web/src/shell/read-model.ts` currently has one `profile` route with label `Profile` and path segment `profile`.
- The route description says `Five-domain PersonaDocument read surface`, but the actual route renders the build workflow page. This is a product mismatch.

## 2. Current Worker Queue Map And Started Queues

Contract and registry queue names include:

- `import-normalization`
- `profile-build`
- `profile-extraction`
- `profile-merge`
- `persona-version`
- `chat-response`
- `chat-transcript-import`
- `outbox-publish`

`apps/worker/src/dev-worker.ts` starts only:

- `profile-build`
- `chat-transcript-import`
- outbox publisher loop

`apps/worker/src/profile-build-handler.ts` handles only:

- `start_profile_build`

The profile-build worker currently rejects any other profile build job as unsupported. No worker is started for `profile-extraction`, `profile-merge`, or `persona-version`.

Current runtime rotation is:

1. Web calls the Next proxy.
2. Next proxy calls Fastify `POST /api/workspaces/:workspaceId/profile-builds`.
3. `ProfileBuildService.startProfileBuild()` calls `ProfileBuildRepository.startProfileBuild()`.
4. The repository creates a queued run, seven initial step rows, and a `queue_outbox` row for `start_profile_build`.
5. The outbox publisher publishes to BullMQ.
6. The `profile-build` worker handles `start_profile_build`.
7. The worker calls `markProfileBuildStarted()`.
8. The run becomes `running`, and skeleton workflow tool calls are upserted.

## 3. Exact Status Of The Seven Steps

The repository inserts these initial seven steps in `ProfileBuildRepository.startProfileBuild()`.

| Step | Intended user meaning | Current implementation status |
| --- | --- | --- |
| `prepare_build` | Validate build scope, processed sources, target roles, and policy metadata. | Implemented at start time. Inserted as `succeeded` with `{ prepared: true }`. |
| `extract_profile_patch` | Run five-domain extraction over processed source history and produce candidate signals. | Extraction service exists, but automatic build run does not call it. Step starts as `queued`; it changes only if `runProfileExtraction()` is invoked by some caller outside the current build worker chain. |
| `verify_candidate_signals` | Verify candidate observations against evidence, reject unsupported/conflicting claims, and produce backend-owned validated observations. | No production verifier service or worker was found. Step stays `queued`. |
| `merge_profile_patch` | Merge validated observations into a target-owned PersonaDocument patch. | Contracts and provider-surface metadata exist, but no production merge service or worker was found. Step stays `queued`. |
| `save_persona_version` | Save a new PersonaDocument version, profile blocks, active head, and head movement audit. | Repository method exists, but no worker or route reaches it from the normal build run. Step stays `queued`. |
| `retention_cleanup` | Discard raw original source artifacts after successful merge when retention policy requires it. | Repository method exists, but no worker or route reaches it from the normal build run. Step stays `queued`. |
| `write_trace` | Finalize readable trace state for user audit. | Trace rows are readable as they are written, but no final trace-writing worker step was found. Step stays `queued`. |

After the worker handles `start_profile_build`, `markProfileBuildStarted()` also upserts a separate `start_profile_build` step. That means the trace detail can contain more than the seven initial steps.

## 4. Whether `runProfileExtraction` Is Callable And What It Writes

`runProfileExtraction()` is exported from `apps/worker/src/profile-extraction-service.ts` and is callable by code that constructs a `ProfileBuildRepository` and provider client.

It does:

- resolve `profile.extract.signal.v1` registry metadata;
- read extraction input from `ProfileBuildRepository.prepareProfileExtractionInput()`;
- call the configured provider through `generateProfileExtraction()`;
- parse provider output with `profileExtractionSignalSetSchema`;
- record a provider trace through `ProfileBuildRepository.recordProfileExtractionTrace()`;
- return the parsed `signalSet` to the caller.

It writes:

- `provider_traces`
- `profile_build_steps` for `extract_profile_patch`
- `workflow_tool_calls` for `extract_profile_patch`

It does not write product truth:

- no `evidence_refs`
- no `observation_records`
- no `person_evidence_index`
- no `persona_documents`
- no `persona_version_commits`
- no `persona_heads`

The provider trace stores redacted request and response summaries, parse status, rejection reason, token usage, and latency. It does not persist full extracted claims as a durable user-facing read model.

## 5. Whether Verifier Exists

No production verifier service was found for `verify_candidate_signals`.

Existing support surfaces:

- `candidateObservationSchema` and `profileExtractionSignalSetSchema` exist in `packages/contracts/src/profile-build.ts`.
- `evidence_refs`, `observation_records`, and `person_evidence_index` tables exist in `packages/db/src/schema.ts`.
- `observation_records` has `validation_status` and `rejection_reason` columns that could support accepted/rejected candidate read models.

Current gap:

- no service converts provider candidate observations into backend-owned evidence refs and observation records;
- no service records candidate-level rejection reasons;
- no step implementation advances `verify_candidate_signals`.

## 6. Whether Merge Service Exists

No production merge service was found.

Existing support surfaces:

- `profileMergePatchSchema` exists in `packages/contracts/src/profile-build.ts`.
- `profile.merge.patch.v1` exists in `packages/provider-surface/src/index.ts` as workflow tool metadata.
- `merge_profile_patch` appears in queue contracts and queue idempotency key generation.
- `merge_profile_patch` skeleton workflow tool calls are inserted when a run is marked started.

Current gap:

- no worker handles `merge_profile_patch`;
- no service transforms validated observations into a merge patch;
- no service creates a backend-owned PersonaDocument from verified observations;
- no user-facing merged preview exists before or after save.

Provider output must not be treated as product truth. The merge phase needs backend verification and deterministic merge policy before any PersonaDocument is saved.

## 7. Whether `savePersonaVersion` Is Reachable From Worker

`ProfileBuildRepository.savePersonaVersion()` exists and transactionally writes:

- `persona_version_commits`
- `persona_documents`
- `persona_profile_blocks`
- `persona_heads`
- `persona_head_move_audits`
- final run status and `save_persona_version` trace/tool summaries

It is not reachable from the current worker chain:

- `apps/worker/src/profile-build-handler.ts` only handles `start_profile_build`.
- `apps/worker/src/dev-worker.ts` does not start a `persona-version` worker.
- No production worker was found that calls `savePersonaVersion()`.

## 8. Existing Tables And Columns That Can Support Extracted Candidate Read Model

Already available tables:

- `profile_build_runs`: `id`, `workspace_id`, `source_document_ids`, `target_role_ids`, `context_role_ids`, `other_role_ids`, `status`, `policy_version`, `prompt_version`, `model_ref`, `result_summary`, `warnings`, `created_at`, `updated_at`.
- `profile_build_steps`: `step_name`, `status`, `input_ref`, `output_summary`, `error_summary`, `started_at`, `finished_at`.
- `workflow_tool_calls`: `tool_name`, `tool_kind`, `input_summary`, `output_summary`, `status`, `idempotency_key`.
- `provider_traces`: `provider_surface_id`, `prompt_template_id`, `json_schema_id`, `policy_version`, `model_ref`, `request_hash`, `redacted_request`, `redacted_response`, `parse_status`, `rejection_reason`, `token_usage`, `latency_ms`.
- `evidence_refs`: `source_document_id`, `canonical_message_id`, `source_message_id`, `speaker_role_id`, `quote`, `source_span`, `quote_match_status`, `dedupe_key`, `timestamp`, `retention_expires_at`.
- `observation_records`: `profile_build_run_id`, `target_role_id`, `section`, `claim`, `evidence_ref_ids`, `scope`, `validation_status`, `rejection_reason`.
- `person_evidence_index`: `role_id`, `evidence_ref_id`, `observation_record_id`, `evidence_role`, `section`, `dedupe_key`.
- `trace_issues`: `trace_scope`, `scope_id`, `severity`, `issue_code`, `message`.

These can support a candidate read model if the verifier writes durable rows. Today they are not populated by the automatic build flow.

## 9. Existing Tables And Columns That Can Support Merge Result Read Model

Already available tables:

- `persona_version_commits`: target role commit metadata, source manifest hash, profile document hash, source manifest, change summary.
- `persona_documents`: active five-domain document payload fields: `role_profile`, `dialogue_style_profile`, `decision_action_profile`, `relationship_memories`, `topic_memories`.
- `persona_heads`: active commit pointer per target role.
- `persona_head_move_audits`: head movement history.
- `persona_profile_blocks`: section-level string blocks for `role_profile`, `dialogue_style`, `decision_action`, `relationship_memory`, and `topic_memory`.

Existing read implementation:

- `PersonaChatReadRepository` can list workspace roles and read profile blocks for chat tools.
- There is no Profile Preview API that returns active PersonaDocument or dashboard-shaped domain blocks for the web UI.
- Trace detail returns version commits and head movements, but not PersonaDocument payloads or profile blocks.

## 10. Existing API Routes For Trace Profile-Build Detail

Fastify has:

- `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`
- operationId `getProfileBuildTrace`
- response schema `traceConsoleProfileBuildDetailResponseSchema`

The response includes:

- `run`
- `steps`
- `workflowToolCalls`
- `providerTraces`
- `versionCommits`
- `headMovements`
- `issues`

Current gaps:

- no same-origin Next proxy for this detail route;
- no web client function for this detail route;
- no web detail page;
- no extracted candidate observations in the response;
- no PersonaDocument preview in the response.

Repository caveat:

- `TraceConsoleRepository.getProfileBuildTrace()` lists version commits and head movements by target role ids. It does not obviously restrict those rows to commits produced by the selected profile build run. This is acceptable for broad trace context, but not sufficient for precise run explainability unless scoped or labelled.

## 11. Frontend Component Split Plan

Recommended route split:

- `/workspaces/[workspaceId]/profile/build`: Profile Build workflow, scope, run status, step explanations, extraction progress, verifier output, rejected candidates, merge/save/retention status.
- `/workspaces/[workspaceId]/profile/preview`: active PersonaDocument dashboard for selected target role.
- `/workspaces/[workspaceId]/profile`: backward-compatible index route that redirects to `/profile/build` until a product decision says Preview should be the default.

Recommended shell split:

- Add distinct navigation entries for `Profile Build` and `Profile Preview`, or add a Profile parent route with two children if the shell supports nested routes later.
- Keep `Trace` as read-only audit, not the main workflow UI.

Profile Build UI responsibilities:

- explain each workflow step in user language;
- show current run status and polling/detail state;
- show five-domain extraction status per target/domain;
- show candidate observations with evidence and rejection status only after backend verification;
- show final merge/save/retention outcomes.

Profile Preview UI responsibilities:

- show active target role selector;
- show active PersonaDocument commit metadata;
- display five dashboard areas: Role/Identity, Dialogue Style, Decision Logic, Relationships, Topics;
- show empty state when no active PersonaHead or PersonaDocument exists;
- avoid showing provider traces as product truth.

MUI component direction:

- Stepper can represent workflow progress through the build steps.
- Tabs can switch five related same-level PersonaDocument domains.
- Cards can display each domain or observation group.
- Stack can keep one-dimensional forms and metadata groups consistent with existing code.

## 12. Recommended Phased Implementation Plan

Phase 1: Explainability read route and UI split without changing provider behavior.

- Add Profile Build and Profile Preview route files.
- Keep `/profile` as a compatibility redirect or index.
- Add a Next proxy and web client for existing Fastify trace profile-build detail.
- Add user-facing step labels and descriptions.
- Add polling or explicit refresh for run status.
- Add empty states for "extraction not run", "no verified candidates", and "no active PersonaDocument".

Phase 2: Durable candidate read model.

- Implement verifier service that maps parsed provider signals into evidence refs and observation records.
- Quote match evidence against canonical messages before retention cleanup.
- Persist accepted and rejected candidate observations with rejection reasons.
- Extend contracts and API response for candidate observations by run, target, and domain.
- Do not let provider output create PersonaDocument directly.

Phase 3: Worker orchestration.

- Extend worker chain from `start_profile_build` to extraction, verification, merge, save, retention cleanup, and trace finalization.
- Start required queues or consolidate explicitly into one profile-build orchestrator queue.
- Add idempotency and retry behavior per job type.
- Run provider availability checks before provider-backed implementation work.

Phase 4: Merge and version save.

- Implement deterministic backend merge policy over validated observations.
- Generate PersonaDocument from verified product rows, not raw provider output.
- Call `savePersonaVersion()` from worker.
- Call retention cleanup only after successful completed or completed-no-delta run.

Phase 5: Profile Preview dashboard.

- Add active PersonaDocument read API for web.
- Reuse `persona_documents`, `persona_heads`, `persona_version_commits`, and `persona_profile_blocks`.
- Render the five-domain dashboard with target role and commit metadata.
- Keep Trace Console as audit detail, not the primary preview surface.

## 13. Tests Needed

Backend and contracts:

- Contract tests for any new Profile Build detail, candidate observation, and PersonaDocument preview DTOs.
- API tests for Profile Build detail proxy/read route and Profile Preview read route.
- Repository tests for evidence refs, observation records, candidate rejection reasons, and active PersonaDocument reads.
- Trace tests proving run detail includes scoped extraction, verification, merge, save, retention, and issues.

Worker:

- Worker tests for `start_profile_build` advancing to extraction.
- Provider success, provider rejected schema, provider failed, and retry/final failure tests.
- Verifier tests proving rejected candidates do not enter merge.
- Merge/save tests proving only verified observations can create versioned PersonaDocument state.
- Retention tests proving raw canonical message text is redacted only after successful merge/save.

Web:

- Route tests for `/profile/build`, `/profile/preview`, and `/profile` compatibility behavior.
- Profile Build render tests for step descriptions, polling/detail state, extracted/rejected candidate states, and error states.
- Profile Preview render tests for no head, active PersonaDocument, five domains, and target selector.
- Shell/nav tests for split routes.

End-to-end smoke:

- Import source.
- Bind roles.
- Start Profile Build.
- Observe extraction/verifier/merge/save progress.
- Confirm active PersonaDocument appears in Profile Preview.
- Confirm rejected candidates are visible as rejected evidence, not product truth.
- Confirm Persona Chat/proactive behavior is not triggered.

## 14. Blockers

- The requested source audit file did not exist before this report was created.
- Provider-backed implementation is blocked until `.env.local` provider settings and external endpoints are verified according to `AGENTS.md`.
- No production verifier exists.
- No production merge service exists.
- `savePersonaVersion()` is not reachable from worker.
- Extraction output is not persisted as a durable candidate read model.
- The web app has no trace detail proxy/page for Profile Build run detail.
- Profile Preview has no web route, client, API, or dashboard component.
- Current Trace detail version/head rows are target-scoped, not clearly run-scoped.
- Raw text retention means extraction and verification must complete before retention cleanup redacts canonical message text.
- Product still needs a default destination decision for `/workspaces/[workspaceId]/profile` after the split.

## Hard Boundaries For Next Implementation

- Do not implement Persona Chat in this slice.
- Do not implement proactive messages.
- Do not create `/test`.
- Do not treat provider output as product truth.
- Do not let LLM output create PersonaDocument directly.
- Do not store build truth only in frontend state.
- Do not use mocks or in-memory shortcuts for final runtime chain.
