---
type: chore
scope: personaBuild
layers: [docs]
status: completed
date: 2026-07-01
---

# Task 032 Summary: Profile Build Run Audit

Date: 2026-07-01

## Scope

Audited the current Profile Build run implementation after observing that the Profile page shows seven build steps without explaining what they do, what five-domain extraction status means, what was extracted, or what the merged PersonaDocument looks like.

This task is audit-only. It does not implement provider extraction, verification, merge, PersonaDocument save orchestration, retention cleanup orchestration, Profile Review UI, Persona Chat, or proactive behavior.

## Observed UX Problem

- The Profile page shows internal workflow step ids such as `extract_profile_patch` and `merge_profile_patch`, but users cannot tell what each step means.
- The page does not show five-domain extraction state for Role, Dialogue Style, Decision/Action, Relationships, or Topics.
- The page does not show extracted candidate observations, evidence quotes, warnings, rejected signals, or merged PersonaDocument content.
- The page stores only the latest `StartProfileBuildResponse` in browser state after clicking `Start Profile Build`; it does not poll persisted run state and does not read the Trace Console detail route.

## Current Runtime Flow

The current production path reaches only the Profile Build start skeleton:

```text
apps/web/src/profile/ProfileBuildPage.tsx
-> apps/web/src/profile/profile-build-client.ts
-> apps/web/app/api/workspaces/[workspaceId]/profile-builds/route.ts
-> apps/api/src/routes/profile-builds.ts
-> apps/api/src/profile-build-service.ts
-> packages/db/src/profile-build-repository.ts startProfileBuild()
-> profile_build_runs + initial profile_build_steps + queue_outbox
-> apps/worker/src/dev-worker.ts profile-build worker
-> apps/worker/src/profile-build-handler.ts handleProfileBuildTask()
-> packages/db/src/profile-build-repository.ts markProfileBuildStarted()
```

The `profile-build` worker currently accepts only `start_profile_build`. It marks the run `running`, writes an idempotent `start_profile_build` step, and writes skeleton workflow tool calls. It does not enqueue or execute `extract_profile_patch`, `merge_profile_patch`, `save_persona_version`, retention cleanup, or trace finalization.

Queue contracts already define later jobs such as `profile-extraction`, `profile-merge`, and `persona-version`, but the local development worker currently starts only the implemented `profile-build` and `chat-transcript-import` queues.

## Seven Step Meaning

| Step | Target meaning | Current implementation status |
|---|---|---|
| `prepare_build` | Validate build scope, persist build run, write durable outbox intent. | Implemented in `startProfileBuild()`. This means the run was accepted and queued, not that extraction has run. |
| `extract_profile_patch` | Call the provider-backed extraction surface and parse candidate five-domain signals. | Service exists, but the automatic Profile Build worker does not call it. Initial page status remains `queued`. |
| `verify_candidate_signals` | Backend verification of candidate observations, quotes, speaker binding, role class, numeric claims, scope hints, and dedupe. | Architecture target only in current production path. No wired verifier/orchestrator was found. |
| `merge_profile_patch` | Merge verified signals with the previous active PersonaDocument into five-domain profile changes. | Queue/tool contracts exist, but no wired production merge service was found. |
| `save_persona_version` | Save immutable PersonaVersionCommit, PersonaDocument, profile blocks, PersonaHead, and head movement audit. | Repository transaction exists, but it requires a merged PersonaDocument input and is not reached by the worker chain. |
| `retention_cleanup` | Apply source retention after successful merge, including source discard and canonical text redaction when policy requires it. | Repository method exists and is gated on completed runs, but it is not automatically executed. |
| `write_trace` | Finalize trace/read-model summary and issues for auditability. | Trace Console can read persisted rows, but no dedicated finalize worker step is wired in the current run chain. |

## Five-domain Extractor Status

Contracts and provider surface are present:

- `packages/contracts/src/profile-build.ts` defines `ProfileExtractionSignalSet`, `ProfilePatchSignal`, and `CandidateObservation`.
- `packages/contracts/src/core.ts` defines the five profile sections: `role_profile`, `dialogue_style`, `decision_action`, `relationship_memory`, and `topic_memory`.
- `packages/provider-surface/src/index.ts` registers `profile.extract.signal.v1` with `extract_profile_patch` and a strict JSON schema for provider output.
- `apps/worker/src/profile-extraction-service.ts` can prepare canonical messages, speaker bindings, and target roles, call a provider, parse `ProfileExtractionSignalSet`, and record a provider trace.

However, the current automatic Build run does not invoke `runProfileExtraction()`. Even when `runProfileExtraction()` is called directly, it records trace and step/toolcall summaries only. It does not write product memory rows, verified observations, or a read model containing full extracted claims.

Current trace storage can answer summary questions such as provider parse status, signal count, warning count, latency, model ref, and request hash. It cannot currently answer the user-facing question "what exactly was extracted?" from a durable Product API read model.

## PersonaDocument Merge Status

The five-domain PersonaDocument schema exists in `packages/contracts/src/persona-document.ts`:

- `roleProfile`
- `dialogueStyleProfile`
- `decisionActionProfile`
- `relationshipMemories`
- `topicMemories`

The DB/repository layer can save a merged PersonaDocument through `ProfileBuildRepository.savePersonaVersion()`. That transaction writes version commit metadata, the commit-pinned PersonaDocument, profile blocks, active head, and head movement audit. Duplicate document hashes can complete as `completed_no_delta`.

The missing piece is the production merge path before save:

- no wired verifier creates accepted/rejected candidate signal records;
- no wired merge service turns verified signals plus prior active PersonaDocument into a new PersonaDocument;
- no worker/orchestrator calls `savePersonaVersion()` with a merged document;
- therefore the current Profile Build UI has no merged PersonaDocument result to display.

## UI Gaps

- `ProfileBuildPage` renders only the initial `StartProfileBuildResponse` and displays raw internal step ids.
- The page does not poll `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`.
- The page does not show step explanations, domain progress, extracted candidate observations, evidence, warnings, rejected signals, version commits, active head movement, or PersonaDocument preview.
- Trace Console overview displays counts only: steps, tool calls, provider traces, and run status.
- Trace Console detail API can return steps, workflow tool calls, provider traces, version commits, head movements, and issues, but the current web Trace Console does not expose a profile-build detail page.

## Recommended Next Phase

1. Add a Profile Build orchestrator that moves a run from `start_profile_build` through extraction, verification, merge, version save, retention cleanup, and trace finalization with durable state transitions.
2. Add a durable read model for extracted candidate observations and verification results so the UI can show "what was extracted" without treating provider output as product truth.
3. Add a merge result/read model that exposes the saved PersonaDocument version and changed sections after `save_persona_version`.
4. Update Profile Build UI to replace internal step ids with user-facing labels, explanations, domain-level progress, and persisted run polling.
5. Add Profile Review UI for the five PersonaDocument domains after a successful version save.

## Key References

- `apps/web/src/profile/ProfileBuildPage.tsx`
- `apps/web/src/profile/profile-build-client.ts`
- `apps/api/src/profile-build-service.ts`
- `apps/worker/src/profile-build-handler.ts`
- `apps/worker/src/profile-extraction-service.ts`
- `packages/db/src/profile-build-repository.ts`
- `packages/contracts/src/profile-build.ts`
- `packages/contracts/src/persona-document.ts`
- `packages/provider-surface/src/index.ts`
- `docs/persona_memory_v10/product/PRD_v10.md`
- `docs/persona_memory_v10/architecture/05-profile-build-workflow.md`

## Validation

No code or product behavior was changed. No typecheck, test, lint, provider check, or browser smoke was run for this documentation-only audit report.

