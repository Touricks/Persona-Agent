# Architecture 07: Trace Console and Local Workspaces

Status: current (audited 2026-07-06) — target standard

## 1. Purpose

Trace Console is the read-only audit and debugging surface for PersonaMemory v10. It replaces `/test` as a product/developer audit concept.

Local `.persona/traces/` and `.persona/documents/` workspaces remain developer artifacts only.

## 2. Trace Console scope

Trace Console displays persisted or redacted trace data from:

- source import;
- canonical normalization;
- speaker binding;
- role classification;
- profile build runs;
- workflow tool calls;
- provider traces;
- candidate rejection and verification summaries;
- merge summaries;
- PersonaDocument version save;
- head movement audit;
- Persona Chat profile block retrieval;
- reply-status toolcall;
- final chat trace;
- worker/queue runtime status.

## 3. What Trace Console must not do

Trace Console must not:

- expose manual DTO builders;
- allow users/developers to create fake EvidenceRef/ObservationRecord/PersonaDocument;
- let model output bypass validators;
- run production write tools from UI;
- replace automated contract tests;
- become `/test` under another name.

## 4. Data-backed trace views

| View | Source tables |
|---|---|
| Import trace | `source_documents`, `source_speakers`, `canonical_conversation_messages`, `import_quality_reports` |
| Binding trace | `speaker_role_bindings`, `workspace_roles` |
| Profile build trace | `profile_build_runs`, `profile_build_steps`, `workflow_tool_calls`, `provider_traces` |
| Candidate/verification trace | `provider_traces`, `evidence_refs`, `observation_records`, `person_evidence_index`, `trace_issues` |
| Merge/version trace | `profile_build_steps`, `persona_version_commits`, `persona_documents`, `persona_heads`, `persona_head_move_audits` |
| Persona Chat trace | `persona_chat_sessions`, `persona_chat_messages`, `persona_chat_tool_calls`, `persona_chat_traces`, `persona_profile_blocks` |
| Queue/worker trace | `queue_outbox`, `worker_runs` |

## 5. Route recommendations

Suggested routes:

```text
/apps/web/workspaces/:workspaceId/trace
/apps/web/workspaces/:workspaceId/trace/profile-build/:runId
/apps/web/workspaces/:workspaceId/trace/chat/:sessionId/:messageId
```

Do not create `/test` page or `/test` route for manual DTO construction.

## 6. Local `.persona/traces/` trace workspace

`.persona/traces/` can store local developer traces:

```text
{PERSONA_LOCAL_WORKSPACE_DIR}/.persona/traces/
├── model-calls.jsonl
└── dialogue/{timestamp}/
    ├── manifest.json
    ├── source.json
    └── canonical-messages.jsonl
```

Rules:

- Disabled by default.
- May contain private conversation data.
- Must redact secrets.
- Does not create product memory.
- Does not replace Postgres traces.
- Not included in product export/purge semantics by default.

## 7. Local `.persona/documents/` test/template document workspace

`.persona/documents/` can store local test/template document artifacts:

```text
{PERSONA_PROJECT_WORKSPACE_DIR}/.persona/documents/
├── manifest.json
└── templates/{templateId}.json
```

Rules:

- Debug only.
- File presence does not create product truth.
- Must label files `localDebugOnly: true`.
- Must not be used as source import path unless a separate feature spec is approved.

## 8. Trace issue model

`TraceIssue` replaces long-term `EvidenceGap` in product profile.

```ts
export type TraceIssue = {
  id: string;
  workspaceId: string;
  traceScope: "import" | "binding" | "profile_build" | "merge" | "version" | "chat" | "queue" | "worker";
  scopeId: string;
  severity: "info" | "warning" | "error";
  issueCode: string;
  message: string;
  createdAt: ISODateTimeString;
};
```

Trace issues are for investigation; they do not become PersonaDocument fields.

## 9. Quality gates

- Trace Console contains no write mutation routes except explicit read filters.
- Trace Console cannot import fixture builders.
- Trace Console can prove reply-status toolcall happened before final response.
- Trace Console can show workflow toolcall idempotency keys.
- Local trace failure does not fail product transaction unless explicitly configured.
- Local artifacts are excluded from git commits.
