# Architecture 05: Profile Build Workflow

Status: target standard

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
  | "failed"
  | "cancelled";
```

Only `completed` with valid profile delta can create PersonaVersionCommit.

## 4. Step sequence

| Step | Tool/worker | Writes | Failure behavior |
|---|---|---|---|
| Normalize source | `normalize_conversation_source` | canonical messages, source speakers, import quality | final parse failure or retry dependency |
| Confirm binding | UI/API + `bind_source_speakers` readiness | speaker bindings | block until complete |
| Classify roles | UI/API + policy | workspace_roles.profile_class | block invalid class changes |
| Prepare build | `start_profile_build` | profile_build_run, outbox | retry dependency |
| Extract | `extract_profile_patch` | provider_traces, profile_build_steps | schema rejection does not write memory |
| Verify | backend verifier | evidence/observation internal rows or trace summaries | candidate rejected; continue when possible |
| Merge | `merge_profile_patch` | merge patch step, warnings | no direct head movement |
| Save version | `save_persona_version` | persona_version_commit, document, profile blocks, head, head audit | transaction rollback keeps head |
| Retention cleanup | retention worker | source/canonical discard or retention mark | retry dependency |
| Trace finalize | `write_trace` | trace issues, run summary | non-critical but logged |

## 5. Extraction contract

Provider/model output is narrow:

```ts
export type CandidateObservation = {
  claim: string;
  evidencePointers: CandidateEvidencePointer[];
  scopeHint?: CandidateScopeHint;
};
```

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
| Message id | Must be from allowed source/window/chunk. |
| Quote | Must match canonical message exactly or accepted normalized match. |
| Speaker binding | Source speaker must be confirmed or allowed as context; unknown/ignore cannot become target memory. |
| Role class | Target can own profile; context can be counterpart only; other excluded. |
| Numeric guard | Reject unsupported percentages/frequencies/long-term claims. |
| Scope resolver | Convert weak scope hints to role/topic/situation only when unambiguous. |
| Duplicate evidence | Dedupe by source/message/span/hash. |

## 7. Merge rules

Merge service receives verified signals and previous active PersonaDocument for a target role.

Rules:

1. Merge cannot use raw provider output directly.
2. Merge can create profile patterns only inside five PersonaDocument sections.
3. RelationshipMemory is directed and owner-target-bound.
4. Context roles can appear only as relationship counterparts.
5. Other roles are excluded from PersonaDocument.
6. Evidence gaps do not enter PersonaDocument.
7. Merge warnings enter `ProfileBuildRun.warnings[]` and `TraceIssue[]`.
8. If no valid delta exists, run status becomes `completed_no_delta` and no commit is created.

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
5. Trace Console may keep redacted summaries;
6. local debug files do not become product truth.

## 11. Idempotency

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

## 12. Trace requirements

Trace Console must reconstruct:

```text
source -> binding -> role class -> extraction calls -> candidate parse -> verifier rejection/acceptance -> merge patch -> version save -> head movement -> retention cleanup
```

Trace Console must not expose raw secrets or provide manual DTO writing.

## 13. Quality gates

- All steps appear in `profile_build_steps` or `workflow_tool_calls`.
- Provider output with forbidden fields is rejected.
- Verified candidate count and merge delta count are visible.
- Completed_no_delta writes trace but no PersonaVersionCommit.
- Failed version save does not move head.
- Source discard does not break PersonaDocument read.
- Agent chat transcript import cannot update simulated target profile.
