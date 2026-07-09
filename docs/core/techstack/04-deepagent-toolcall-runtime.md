# Architecture 04: DeepAgent Toolcall Runtime

Status: partially superseded (audited 2026-07-06) — runtime is LangChain createReactAgent per ADR-008/011; tool inventory superseded by tool surface v2 per ADR-017; see ../modules/chat/

## 1. Purpose

Persona Chat must be built as a DeepAgent/toolcall runtime, not a single prompt that receives raw profile JSON. The runtime selects roles and profile sections, retrieves string ProfileBlocks through tools, obtains a locked reply status through a toolcall, then generates the final chat message.

DeepAgent may also orchestrate workflow control tools for profile build, but write tools are restricted to system workflows and must remain idempotent.

## 2. External framework boundary

LangChain Deep Agents provide a harness for tools, system prompts, subagents, memory/profile configuration, and structured output. This is useful for orchestration, but PersonaMemory keeps product truth in Postgres and contracts in repository-controlled schemas.

Per ADR-008 through ADR-011 (2026-07-02), the Persona Chat toolcall runtime is implemented on LangChain standard components (`langchain` 1.x / `@langchain/langgraph` plus a custom Ark Responses chat model adapter). The `deepagents` npm package was spike-tested and rejected for production because its published built-in filesystem/task tool names conflict with the strict Persona Chat tool allowlist; P3+ uses `createReactAgent` / `createAgent`. Complexity analysis and the five-phase migration plan live in `docs/archive/chat-module/techstack/`.

DeepAgent is not:

- a memory source of truth;
- a DB writer by itself;
- a prompt/schema authority;
- a product trace replacement;
- an autonomous profile updater.

## 3. Runtime agents

| Agent/routine | P0 status | Responsibility | Tools |
|---|---:|---|---|
| `PersonaChatOrchestrator` | Required | Supervisor for role resolution, profile retrieval, status toolcall, final response. | profile read + status + trace |
| `RoleResolverAgent` | Inline or subagent | Resolves mentioned roles/counterparts from workspace role registry. | `list_workspace_roles`, optional `resolve_roles_from_message` |
| `ProfileRetrieverAgent` | Inline or subagent | Selects necessary profile sections and retrieves ProfileBlocks. | profile read tools |
| `PersonaReplyAgent` | Inline or subagent | Generates final message from locked status and ProfileBlocks. | no write tools |
| `MemoryImportAgent` | Workflow agent | Imports chat transcript after user action. | workflow control tools only |
| `ProfileBuildWorkflowAgent` | Workflow agent | Enqueues/polls/summarizes profile build steps. | workflow control tools only |

## 4. Tool categories

| Tool category | Ordinary Persona Chat may call | Writes DB | Purpose |
|---|---:|---:|---|
| Profile read tools | Yes | No | Retrieve role/profile context as string blocks. |
| Reply status tool | Yes, required | Writes trace only | Lock answer branch. |
| Trace tools | Yes | Writes trace only | Save toolcall summaries. |
| Workflow control tools | No, except explicit workflow contexts | Yes | Import/build/merge/version/head operations. |
| Admin/debug tools | No | Maybe | Not part of P0 product runtime. |

## 5. P0 profile read tools

Tool results given to the model must be string-form blocks, not raw DTOs or DB rows.

```ts
tool list_workspace_roles(input: {
  workspaceId: WorkspaceId;
}): string

tool get_role_profile_block(input: {
  workspaceId: WorkspaceId;
  roleId: WorkspaceRoleId;
  personaCommitId?: PersonaCommitId;
  section: "role_profile" | "dialogue_style" | "decision_action";
}): string

tool get_relationship_profile_block(input: {
  workspaceId: WorkspaceId;
  ownerRoleId: WorkspaceRoleId;
  counterpartRoleId: WorkspaceRoleId;
  personaCommitId?: PersonaCommitId;
}): string

tool search_topic_profile_block(input: {
  workspaceId: WorkspaceId;
  roleId: WorkspaceRoleId;
  topicHint: string;
  personaCommitId?: PersonaCommitId;
}): string
```

Example returned string:

```text
[ProfileBlock]
workspace: ws_123
role: B
commit: 17
section: relationship_memory
scope: B -> A
content:
- B tends to reassure A before offering disagreement.
- B avoids making promises when future availability is uncertain.
- B repairs tension by acknowledging A's concern first.
[/ProfileBlock]
```

## 6. Reply status toolcall

### 6.1 Why status is a tool

`PersonaReplyStatus` materially changes model behavior. If the final response model self-assigns the status, it can rationalize an answer after already deciding what to say. Therefore status must be a prior toolcall.

### 6.2 Tool contract

```ts
tool assess_persona_reply_status(input: {
  workspaceId: WorkspaceId;
  sessionId: PersonaChatSessionId;
  userMessageId: PersonaChatMessageId;
  resolvedRoleIds: WorkspaceRoleId[];
  retrievedProfileBlockIds: string[];
  questionOrMessage: string;
  ambiguitySignals: string[];
  missingProfileSignals: string[];
}): ReplyStatusDecision
```

`ReplyStatusDecision`:

```ts
export type ReplyStatusDecision = {
  status: "answered" | "needs_clarification" | "insufficient_profile";
  reasonCode:
    | "ok_profile_context"
    | "ambiguous_target_role"
    | "ambiguous_counterpart"
    | "ambiguous_topic"
    | "missing_role_profile"
    | "missing_relationship_memory"
    | "missing_topic_memory"
    | "policy_blocked_from_profile_use";
  profileBlockIds: string[];
  clarificationSlot?: "target_role" | "counterpart_role" | "topic";
  shortBoundaryNote?: string;
};
```

### 6.3 Status policy

| Condition | Status |
|---|---|
| Target/counterpart/topic unresolved and multiple valid choices exist. | `needs_clarification` |
| Required profile section missing or empty for the user question. | `insufficient_profile` |
| Required profile sections retrieved and no ambiguity signal remains. | `answered` |

### 6.4 Enforcement

1. PersonaChatOrchestrator must call status tool after profile retrieval and before final response.
2. Final response prompt receives the locked status.
3. Final response schema excludes `replyStatus`.
4. API saves replyStatus from the tool result.
5. If final response text contradicts status, response is rejected or regenerated.

## 7. Final response schema

```ts
export type PersonaChatFinalOutput = {
  messageText: string;
  optionalActionHint?: "ask_user_to_clarify" | "suggest_more_conversation_import";
};
```

Rules:

- If status is `answered`, `messageText` answers in target Persona style using profile blocks.
- If status is `needs_clarification`, `messageText` asks one concise clarification question.
- If status is `insufficient_profile`, `messageText` states memory is insufficient and may suggest importing more conversation.
- Final response must not invent profile claims beyond retrieved ProfileBlocks.
- Final response must not claim to be the real person.

## 8. Workflow control tools

These tools are callable only by ProfileBuildWorkflowAgent or backend workflow services.

```ts
tool normalize_conversation_source(input: { sourceDocumentId: SourceDocumentId }): NormalizeResult

tool bind_source_speakers(input: { sourceDocumentId: SourceDocumentId }): BindingReadinessResult

tool classify_role_participation(input: { workspaceId: WorkspaceId }): RoleClassResult

tool extract_profile_patch(input: { profileBuildRunId: ProfileBuildRunId }): ProfilePatchSignal

tool merge_profile_patch(input: { profileBuildRunId: ProfileBuildRunId }): ProfileMergeResult

tool save_persona_version(input: { profileBuildRunId: ProfileBuildRunId; targetRoleId: WorkspaceRoleId }): PersonaVersionResult

tool update_persona_head(input: { targetRoleId: WorkspaceRoleId; commitId: PersonaCommitId; reason: "profile_merge_finalize" }): HeadUpdateResult

tool write_trace(input: { scope: string; scopeId: string; summary: string }): TraceWriteResult
```

Restrictions:

- Ordinary Persona Chat agent cannot call write tools.
- Write tools must require idempotency key.
- Write tools must validate workflow state in Postgres.
- Long-running actions should enqueue/poll through BullMQ rather than running in a single LLM call.

## 9. Tool surface registry

The provider/tool surface registry owns:

- tool name;
- tool version;
- input JSON schema;
- output JSON schema;
- prompt template id if model-backed;
- policy version;
- runtime parser reference;
- allowed caller contexts;
- DB write permissions;
- trace redaction policy.

Example:

```ts
export type ToolSurfaceEntry = {
  toolName: string;
  toolVersion: string;
  inputSchemaId: string;
  outputSchemaId: string;
  policyVersion: string;
  allowedCallers: ("persona_chat" | "profile_build_workflow" | "admin")[];
  dbWritePermission: "none" | "trace_only" | "workflow_control";
  runtimeParserRef: string;
};
```

## 10. Trace requirements

Every toolcall writes:

- `toolName`
- `toolKind`
- `toolVersion`
- `inputSummary`
- `outputSummary`
- `status`
- `policyVersion`
- `durationMs`
- `redactedError`
- caller context
- correlation id

Persona Chat trace must prove:

1. roles were resolved;
2. profile blocks were retrieved;
3. reply status tool was called;
4. final response used the locked status;
5. saved chat message status equals tool status.

## 11. Testing gates

- No Persona Chat route can call final response generation before `assess_persona_reply_status`.
- Final response schema does not include `replyStatus`.
- `needs_clarification` fixture produces one clarification question.
- `insufficient_profile` fixture does not hallucinate missing memory.
- Tool results are string ProfileBlocks, not full PersonaDocument JSON.
- Ordinary chat agent cannot call workflow write tools.
- Tool registry has one entry per active tool.
- Tool registry rejects mutable external prompt tags.
