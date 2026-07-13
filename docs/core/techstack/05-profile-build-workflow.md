# Architecture 05: Profile Build Workflow

Status: current (audited 2026-07-06; workspace single-flight run trigger added 2026-07-10); extraction runtime per ADR-012/013, fixed remains default per ADR-016

## 1. Purpose

Profile Build is the only P0 path that updates long-term Persona memory. It turns accepted conversation sources into new PersonaDocument versions for target roles.

Product flow:

```text
Conversation Source -> Profile Extraction -> Profile Merge -> PersonaDocument Version
```

Implementation flow:

```text
import
-> binding
-> role classification
-> prepare build scope
-> extract profile patch
-> verify candidate signals
-> merge profile patch
-> save persona version
-> update active head
-> write trace
```

## 2. Inputs

| Input | Required | Owner |
|---|---:|---|
| `workspaceId` | yes | API/orchestrator |
| `sourceDocumentIds` | yes | user_action/API |
| confirmed speaker bindings | yes | user_action |
| target role ids | yes | user_action/policy |
| context role ids | optional | user_action/policy |
| other role ids | optional | user_action/policy |
| source retention policy | yes | workspace/source policy |
| prompt/model/policy versions | yes | provider/tool surface registry |

## 3. Workflow states

```ts
export type ProfileBuildRunStatus =
  | "queued"
  | "running"
  | "completed"
  | "completed_no_delta"
  | "completed_partial" // B3+: role_profile succeeded but >=1 non-core section failed
  | "failed"
  | "cancelled";
```

Only `completed` / `completed_partial` with valid profile delta can create PersonaVersionCommit.

Per-section extraction status (B3+, persisted into run resultSummary and per-section steps):

```ts
export type ProfileBuildSectionStatus =
  | "extracted"          // signals emitted and verified
  | "empty_no_evidence"  // explicit model no-evidence outcome with mandatory noEvidenceReason
  | "failed_provider"    // provider/transport failure after bounded retry
  | "failed_validation"; // schema/emit failure after bounded retry
```

Terminal-state decision table: all sections in {extracted, empty_no_evidence} and merge produced no
change -> `completed_no_delta`; any `failed_*` section while `role_profile` succeeded ->
`completed_partial` (regardless of delta; partial failure must stay user-visible); `role_profile`
failed -> run `failed` (never ship a version that chat must refuse). Runs with any `failed_*`
section skip retention discard (`retain_for_debug_window`).

## 4. Step sequence

| Step | Tool/worker | Writes | Failure behavior |
|---|---|---|---|
| Normalize source | `normalize_conversation_source` | canonical messages, source speakers, import quality | final parse failure or retry dependency |
| Confirm binding | UI/API + `bind_source_speakers` readiness | speaker bindings | block until complete |
| Classify roles | UI/API + policy | workspace_roles.profile_class | block invalid class changes |
| Prepare build | `start_profile_build` | profile_build_run, outbox | retry dependency |
| Extract (per section, B3+) | `extract_profile_patch:{section}` × 5 (`PROFILE_BUILD_RUNTIME=fixed`: per-section structured call; `langchain`: bounded agentic loop with dry-run verify + forced emit, ADR-012/013) plus an aggregate `extract_profile_patch` rollup step | per-section provider_traces, profile_build_steps, agent tool-call rows | section-level bounded retry; `role_profile` failure fails the run; non-core section failure -> `completed_partial`; schema rejection does not write memory |
| Verify | backend verifier (pure-function module shared with the in-loop dry-run tool, ADR-013; deterministic pointer repair on exact-unique quote hits precedes rejection) | evidence/observation internal rows or trace summaries | candidate rejected; continue when possible |
| Merge | `merge_profile_patch` | merge patch step, warnings | no direct head movement |
| Save version | `save_persona_version` | persona_version_commit, document, profile blocks, head, head audit | transaction rollback keeps head |
| Retention cleanup | retention worker | source/canonical discard or retention mark | retry dependency |
| Trace finalize | `write_trace` | trace issues, run summary | non-critical but logged |

## 5. Extraction contract

Provider/model output is narrow. B3+ extraction is per-section: each of the five sections gets its
own call (fixed) or bounded loop (langchain) whose emit schema pins `section` to that constant and
requires an explicit empty outlet:

```ts
export type CandidateObservation = {
  claim: string;
  evidencePointers: CandidateEvidencePointer[];
  scopeHint?: CandidateScopeHint;
};

// B3+ per-section emit: signals XOR (noEvidence + mandatory reason).
export type ProfileSectionExtractionEmit =
  | { signals: ProfilePatchSignal[]; warnings?: string[] }
  | { noEvidence: true; noEvidenceReason: string; warnings?: string[] };
```

`noEvidenceReason` passes a deterministic redaction guard (verbatim source-quote fragments are
replaced with placeholders + warning) before it is persisted to step output summaries. Prompt
layout must keep a shared token prefix across the five section calls (identical instructions +
shared message payload first, per-section guidance appended last) per ADR-012 cache evidence. No
model-authored numeric persona dimensions anywhere in the contract (ADR-015).

The provider must not output:

- workspace id;
- role id;
- source document id;
- commit id;
- profile class;
- domain/pattern key as free string;
- evidence ref ids;
- lifecycle;
- validation status;
- reply status;
- PersonaDocument;
- DB rows.

## 6. Verification rules

Verification is backend-owned.

| Verification | Required behavior |
|---|---|
| Message id | Must be from allowed source/window/chunk. Extraction input feeds source-qualified ids (`src{N}:{sourceMessageId}`, N = 1-based index in the sorted run source list) so references stay unique across a multi-source build; verification indexes the same qualified form plus bare ids for single-source backward compatibility. Bare ids that collide across sources stay conservatively rejected (recorded as `message_outside_build_scope`). See `docs/logs/issues/multisource_evidence_id_collision/`. |
| Quote | Must match canonical message exactly or accepted normalized match. |
| Speaker binding | Source speaker must be confirmed or allowed as context; unknown/ignore cannot become target memory. |
| Role class | Target can own profile; context can serve as counterpart only; in a dual-target build another target role may also be a relationship counterpart when the accepted `scopeHint.counterpartSpeakerLabel` names it (its evidence is admissible for the counterpart side, not judged `target_role_mismatch`); other excluded. |
| Numeric guard | Reject unsupported percentages/frequencies/long-term claims. |
| Scope resolver | Convert weak scope hints to role/topic/situation only when unambiguous. |
| Duplicate evidence | Dedupe by source/message/span/hash. |

## 7. Merge rules

Merge service receives verified signals and previous active PersonaDocument for a target role.

Rules:

1. Merge cannot use raw provider output directly.
2. Merge can create profile patterns only inside five PersonaDocument sections.
3. RelationshipMemory is directed and owner-target-bound.
4. Context roles can appear only as relationship counterparts; a target role can additionally appear as another target's relationship counterpart in a dual-target build (never as its own).
5. Other roles are excluded from PersonaDocument.
6. RelationshipMemory counterpart resolution uses verified non-target evidence role ids first, then an unambiguous accepted `scopeHint.counterpartSpeakerLabel` matched against confirmed context **or target** speaker bindings for the build sources, with the observation's own target role excluded before the uniqueness check.
7. Evidence gaps do not enter PersonaDocument.
8. Merge warnings enter `ProfileBuildRun.warnings[]` and `TraceIssue[]`.
9. If no valid delta exists, run status becomes `completed_no_delta` and no commit is created.

## 8. Version save rules

`save_persona_version` runs inside a repository transaction.

Transaction writes:

- `persona_version_commits`
- `persona_documents`
- `persona_profile_blocks`
- `persona_heads`
- `persona_head_move_audits`
- `source_documents.lifecycle_status`

If any write fails, transaction rolls back and active head remains unchanged.

## 9. Agent chat transcript import

A chat transcript is a conversation source with strict speaker policy.

| Chat speaker | Profile use |
|---|---|
| `user` | May update user's own RoleProfile/DialogueStyle/DecisionAction/TopicMemory. |
| `persona_agent` | Context only; cannot update simulated target profile. |
| `assistant_system` | Trace only. |

Allowed update scope:

- user target RoleProfile;
- user DialogueStyleProfile;
- user DecisionActionProfile;
- user TopicMemory;
- user-owned RelationshipMemory(user -> other role).

Forbidden update scope:

- simulated target profile;
- other target roles;
- context role full profile;
- other role profile memory.

## 10. Source retention cleanup

Default retention policy:

```text
discard_after_successful_merge
```

After successful version save:

1. raw text storage may be deleted;
2. canonical messages may be deleted or redacted;
3. source manifests and hashes remain;
4. PersonaDocument and version history remain readable;
5. ADR-022 Trace may retain complete server-redacted model-call records within
   its own 14-day retention window; Profile Build workflow summaries remain in
   the dedicated business read model and do not enter Trace;
6. local debug files do not become product truth.

## 11. Idempotency

### Run trigger: workspace single-flight (2026-07-10)

A workspace allows at most one profile build run in `queued`/`running` at a time. The former
assumption that one workspace may have multiple concurrent runs is obsolete. Duplicate
`POST /api/workspaces/:workspaceId/profile-builds` returns HTTP 409 with the typed error code
`PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT` (contract constant `profileBuildRunConflictErrorCode`
in `packages/contracts/src/profile-build.ts`).

Two enforcement layers converge on the same error code:

- partial unique index `profile_build_runs_workspace_single_flight_idx ON
  profile_build_runs(workspace_id) WHERE status IN ('queued','running')` (migration
  `0013_profile_build_single_flight.sql`, bootstrap synced) — the hard backstop for
  insert-insert races; the losing transaction's 23505 is mapped by
  `mapSingleFlightUniqueViolation`;
- in-transaction pre-check `assertNoInFlightProfileBuildRun`
  (`packages/db/src/profile-build-repository.ts`) — returns a friendly message carrying the
  existing runId. The `insertProfileBuildRun` path in
  `agent-chat-transcript-import-repository` maps 23505 to the same code.

`FOR UPDATE` locking is deliberately not used: the constraint is "no in-flight row exists",
so there is no existing row to lock; the partial unique index is the correct concurrency
backstop. The client must not parse the 409 message; the web UI re-lists the workspace's
Profile Build business runs, selects the queued/running run, and resumes polling through
`GET /api/workspaces/:workspaceId/profile-builds/:profileBuildRunId/status`.

### Step-level idempotency keys

Idempotency keys:

| Step | Idempotency key |
|---|---|
| Normalize | `normalize:{sourceDocumentId}:{rawTextHash}` |
| Extract | `extract:{runId}:{targetRoleId}:{section}:{chunkHash}` |
| Merge | `merge:{runId}:{targetRoleId}` |
| Save version | `version:{runId}:{targetRoleId}:{documentHash}` |
| Head update | `head:{targetRoleId}:{commitId}:{reason}` |
| Chat import | `chat-import:{sessionId}:{sourceDocumentId}` |

DB uniqueness must enforce idempotency; Redis locks are optional coordination only.

## 12. Observability boundaries

The Profile Build page reconstructs its business chain from dedicated run,
step, domain-progress, candidate, version, and head read models. If a future
cross-workflow audit is needed, it belongs to a separately specified Workspace
Operations/Audit surface.

Trace records only the extraction/merge provider attempts within that chain:
the actual server-redacted model input/output, request start time, duration,
usage, parameters, status, and prompt identity. It does not render source
binding, verifier, version/head, retention-cleanup, queue, or workflow state and
never exposes raw secrets or manual DTO writing.

## 13. Quality gates

- All steps appear in `profile_build_steps` or `workflow_tool_calls`.
- Provider output with forbidden fields is rejected.
- Verified candidate count and merge delta count are visible on Profile Build business surfaces.
- A completed-no-delta run creates no PersonaVersionCommit; any provider calls it made are independently captured by the model-call seam.
- Failed version save does not move head.
- Source discard does not break PersonaDocument read.
- Agent chat transcript import cannot update simulated target profile.

B3+ additions (ADR-012/013/014/015):

- The extraction agent loop toolAllowlist contains only read/policy surfaces; no
  `workflow_control` surface is ever model-callable (symmetric to `findWorkflowChatLeaks`).
- Dry-run verify and authoritative verify share one pure-function body (parity tests pinned).
- Pointer repair uses the exact `matchQuote` branch only; multi/zero hits stay rejected.
- Any `failed_*` section skips retention discard; the source stays `retain_for_debug_window`.
- Replaying a succeeded section step performs zero provider calls (deterministic-id upserts).
- `PROFILE_BUILD_RUNTIME` defaults to `fixed` until the B5 kill-criterion comparison passes.
- Sections calls keep a shared token prefix (cache economics gate, ADR-012).

### §13 gate execution evidence (2026-07-04, B4/B5/B6)

| Gate | Evidence |
| --- | --- |
| Agent loop allowlist read/policy only | `findAgentLoopWorkflowLeaks` registry gate (config-scoped) + registry test; deepagent-runtime tool-set test (`report/B5-acceptance-20260704.md` §2) |
| Dry-run/authoritative single body | contracts `parseProfileSectionExtractionEmit` shared by both runtimes; worker loop-end parity test incl. pointerRepaired accept (B5 report §2) |
| Pointer repair exact-only | B3 tests + B4 baseline observed `pointerRepaired` 8/860 evidence refs (`report/B4-acceptance-20260704.md`) |
| failed_* skips retention discard | worker skip (`markRetentionCleanupSkipped`) + repository guard; real-provider completed_partial run evidence (B4 report §2) |
| Replay = zero provider calls | integration tests: redelivery re-bills only the failed domain; handler replay zero model invokes (B4/B5 reports) |
| PROFILE_BUILD_RUNTIME default fixed | kill criterion FAILED 2/3 dimensions → ADR-016 rejects the default switch; default asserted by test (B5 report) |
| Shared token prefix | baseline cache hit 62.8% of input tokens (2,276,725/3,625,446), per-run peak 73% (B4 report §2) |

B6a additions (ADR-014/015 landing):

- relationshipMemorySchema v2 is file-style: append-only per-build `entries[]` per counterpart;
  old entries are never rewritten (writable merge decisions targeting old-entry items degrade
  deterministically); `currentSummary` derives from the newest entry + entry count.
- Merge cadence tiers are deterministic post-validation rules: role_profile revision cap,
  dialogue/decision merge_into absorbs examples only (revisedSummary discarded) + conflict cap,
  topic append-only, relationship add/duplicate only; over-cap `conflict_replace` degrades to
  `conflict_keep_existing`; text-level dedup backstops sliced-render duplicate loss.
- A `failed_*` domain carries forward byte-identical section content from the previous version.
