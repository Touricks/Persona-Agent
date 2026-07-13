# Architecture 08: Prompt, Schema, and Tool Surface Registry

Status: current (audited 2026-07-06) — target standard for v10 provider/tool governance

## 1. Purpose

PersonaMemory v10 uses model calls in two places: Profile Build and Persona Chat. To prevent prompt/schema drift, all provider prompts, tool schemas, response schemas, policy versions, and DeepAgent configuration must be registered in one surface registry.

The registry is not product truth. It does not own Postgres rows, PersonaDocument versions, PersonaHead movement, or durable memory. It only owns model-facing and tool-facing contracts.

## 2. Registry ownership

| Surface type | Owner | Contains | Must not contain |
|---|---|---|---|
| Provider prompt | `packages/ai` | system prompt, task prompt, examples, policy version | secrets, DB ids not in request, mutable external aliases |
| Provider response schema | `packages/ai` + `packages/contracts` parser ref | JSON schema id/version, parser reference | product truth or persistence writes |
| Tool schema | tool surface registry | input/output schema ids, allowed callers, DB write permission | arbitrary function access |
| DeepAgent config | DeepAgent runtime registry | model ref, system prompt id, tools, subagents, memory/backend mode, response schema | mutable external prompt tags |
| Workflow policy | backend workflow services | allowed transitions, idempotency key rules | LLM-authored state transitions |

## 3. Required active surfaces

| Surface id | Runtime | Output | Caller | Product truth? | Notes |
|---|---|---|---|---:|---|
| `profile.extract.signal.v1` | provider/tool | `ProfileExtractionSignal[]` | Profile Build workflow | no | LLM-facing output must stay narrow. |
| `profile.merge.patch.v1` | backend tool | `ProfileMergePatch` | Profile Build workflow | no until version saved | Backend-owned; no free LLM DB writes. |
| `persona.version.save.v1` | workflow tool | `PersonaVersionCommit + PersonaDocument` | Profile Build workflow | yes after transaction | Only on profile delta. |
| `profile.read.role_block.v1` | read tool | string `ProfileBlock` | Persona Chat | derived | Does not expose DB rows or full DTO. |
| `profile.read.relationship_block.v1` | read tool | string `ProfileBlock` | Persona Chat | derived | Owner must be target role. |
| `profile.read.topic_block.v1` | read tool | string `ProfileBlock` | Persona Chat | derived | Returns only existing topic memory. |
| `persona.reply_status.assess.v1` | policy tool | `ReplyStatusDecision` | Persona Chat | trace/policy | Required before final reply. |
| `persona.reply.generate.v1` | provider | `PersonaReplyDraft` | Persona Chat | no | Final output does not contain status. |
| `agent_chat.import.v1` | workflow tool | source + build job | user-confirmed workflow | yes after DB commit | Updates only user-owned memory. |

## 4. Tool surface entry

```ts
export type ToolSurfaceEntry = {
  surfaceId: string;
  toolName: string;
  toolVersion: string;
  inputSchemaId: string;
  outputSchemaId: string;
  policyVersion: string;
  promptTemplateId?: string;
  runtimeParserRef: string;
  allowedCallers: ("persona_chat" | "profile_build_workflow" | "agent_chat_import" | "admin")[];
  dbWritePermission: "none" | "trace_only" | "workflow_control";
  redactionPolicy: "metadata_only" | "redacted_payload" | "no_raw_payload";
};
```

## 5. Reply-status governance

`PersonaReplyStatus` materially branches the model's behavior. It is therefore registered as a required policy tool surface, not a field in the final reply schema.

Required behavior:

1. PersonaChatOrchestrator retrieves profile blocks first.
2. PersonaChatOrchestrator calls `assess_persona_reply_status`.
3. Backend saves the tool result to chat trace.
4. Final reply provider receives the locked status.
5. Final reply provider outputs only `PersonaReplyDraft` natural language fields.
6. API rejects a reply if the trace lacks a valid status toolcall.

## 6. Prompt and schema rules

All provider/tool surfaces must follow these rules:

- no model-authored backend ids;
- no model-authored `workspaceId`, `roleId`, `commitId`, `evidenceRefId`, `PersonaHead`, or `PersonaDocument`;
- no `confidence`, `stability`, `timeScope`, MBTI, Big Five, Agentopia numeric traits, or free `dimension` as P0 facts;
- root and nested schema objects use `additionalProperties: false` where model-facing;
- every surface has a parser reference in `packages/contracts` or an equivalent contracts package;
- production runtime cannot resolve prompts by mutable external tag.

## 7. Trace requirements

Every provider/tool call records:

- surface id and version;
- prompt/schema ids;
- policy version;
- caller context;
- input summary and output summary;
- status: `succeeded`, `failed`, or `rejected`;
- redacted error;
- correlation id;
- duration and token metrics when applicable.

Trace records are audit data, not product truth. Product memory is still created only through Profile Build workflow and Postgres persistence.

## 8. Quality gates

- Registry contains one active entry per P0 model/tool surface.
- No API route or worker embeds hidden prompt/schema literals outside the registry.
- Final reply schema excludes `PersonaReplyStatus`.
- `assess_persona_reply_status` is required before final response generation.
- Write tools are callable only by workflow contexts.
- Production prompts do not depend on mutable external tags.
- Synthetic/redacted examples are allowed; raw private conversation examples are not embedded in prompt artifacts.

## 9. Active prompt versions

Each provider surface has exactly one canonical v1 prompt binding in `packages/ai`. The canonical
v1 files preserve the byte content that was effective immediately before the 2026-07-12 lineage
reset. Superseded prompt source files, rollback arms, compatibility fallbacks, and their active
fixtures are physically absent from the repository; historical Trace records remain self-describing
through their persisted identities.

- Runtimes resolve through `resolveActivePrompt(surfaceId, env?)`. An `AI_PROMPT_OVERRIDES`
  entry naming an unregistered surface/template, a cross-surface template, or a mutable external tag
  fails fast instead of degrading silently. Until a future explicit experiment registers v2, each
  surface has no alternate arm.
- Prompt lineage identifies prompt bytes only. `promptContractId`, `supplyLayoutId`,
  `inputSchemaId`/`responseSchemaId`, and policy version are independent immutable identities. For
  example, `persona.reply.generate.v1` binds canonical prompt v1 while retaining
  `schema.persona.reply.generate.input.v3` and the four-layer `compose-persona-supply.v6` layout.
- Runtime behavior must never branch on `promptVersion`. The Persona Chat orchestrator always uses
  the independently named four-layer supply layout; `fetch_persona_identity` continues to report
  `identityComposeVersion` and `sampleSectionStripped` as supply facts.
- Trace records carry the actually effective prompt identity, content hash, contract/layout/schema
  identities, and experiment arm. The canonical reset arm is `baseline`; a future experiment begins
  at v2 with an explicit immutable arm identity rather than reviving a deleted prompt.

## 10. Provider transport

The single provider transport implementation is `ArkResponsesClient` in `@persona-memory/ai/client` (structured JSON generation, function-call tool loops, and a per-endpoint memoized function-calling capability probe). Worker providers and the LangChain chat model are thin wrappers over this client; no other module embeds its own `/responses` transport.

Exception: `packages/local-dev` `provider:check` keeps its own minimal fetch on purpose, so the health probe stays independent of the shared client and can still diagnose provider problems when the client itself misbehaves.
