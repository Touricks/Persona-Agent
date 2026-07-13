# packages/ai

Status: unified AI registry (prompts, model-facing JSON schemas, tool surfaces, DeepAgent configs) plus the shared Ark Responses transport client. Successor of the former `packages/provider-surface` (deleted; design doc `docs/core/techstack/08-prompt-tool-surface-registry.md` updated to point here).

## Code Files

- `src/index.ts`: public registry API re-exports (types, tables, lookups, active versions, previews). Does NOT export the client; use the `@persona-memory/ai/client` subpath.
- `src/types.ts`: `POLICY_VERSION`, `SURFACE_VERSION`, caller/permission/redaction/runtime/schema-kind unions, `reasoningEffortLevels`/`ReasoningEffort`, `surfaceIds`, required-surface lists, `JsonSchemaObject` value types, and all registry entry types (`DeepAgentConfigEntry` carries the optional per-section `sectionBudgets`).
- `src/verification-remediation.ts`: `profileCandidateRejectionReasons` (local literal union aligned name-for-name with the contracts zod enum) and `rejectionRemediationTable` (definition/commonMisread/remediation/modelFixable per reason) surfaced through the dry-run verify tool description (ADR-013 §5).
- `src/registry.ts`: assembles the four tables, `get*`/`list*` lookups, `isCallerAllowed`, and `validateProviderSurfaceRegistry()` (duplicates, missing refs, mutable-ref ban, workflow→persona_chat leak ban, replyStatus leak ban, broken active-binding detection).
- `src/active-versions.ts`: canonical-v1 `defaultActivePromptBindings`, `resolveActivePrompt(surfaceId, env?)`, `resolveActivePromptBinding`, and strict `AI_PROMPT_OVERRIDES` parsing. Each provider surface currently has exactly one registered prompt, so removed pre-reset ids and unregistered future experiment ids fail closed.
- Final-reply input schema identity remains an independent binding (`schema.persona.reply.generate.input.v3`).
- `src/preview.ts`: `buildProviderRequestPreview` / `buildDeepAgentConfigPreview` — pure registry functions producing paste-ready provider request bodies with `model: "<TEXT_ENDPOINT_ID>"` placeholders; never read secrets. The reply-surface preview mirrors the true runtime instructions shape: `systemPrompt` + `<PERSONA_SUPPLY_HERE>` (where the orchestrator splices the composed persona supply) + `taskPrompt`, at `reasoning.effort: "medium"` (D4-aligned).
- `src/prompts/`: the five provider surfaces each own exactly one canonical v1 template: `profile-extract-section.v1.ts`, `profile-merge-patch.v1.ts`, `persona-reply-generate.v1.ts`, `persona-chat-agent-system.v1.ts`, and `persona-chat-session-summarize.v1.ts`; `persona-chat-global-contract.v1.ts` remains the shared frozen L0 Chinese contract imported by final reply. `index.ts` registers only those five templates. The canonical files retain the exact pre-cutover effective prompt bytes; `profile-extract-section.v1.ts` also exports the current de-scenario `profileSectionGuidance` appended at the end of worker user input.
- `src/schemas/`: `json-schema-builders.ts` plus per-domain schema modules (`profile-extract-section.ts`, `profile-merge.ts`, `persona-version.ts`, `profile-read.ts`, `chat-history.ts`, `reply-status.ts`, `reply-signals.ts`, `persona-reply.ts`, `source-workflow.ts`, `agent-chat-import.ts`, `chat-session-summarize.ts` (E5-1 model-facing closed conversation input + `{summary}` output)); `index.ts` assembles `providerResponseSchemas`.
- `src/tools/`: `factories.ts` (workflowTool/providerTool/readTool/policyTool + surface descriptions; `readTool`/`policyTool` accept optional `allowedCallers`, and `policyTool` an optional `dbWritePermission`, so extraction surfaces can be scoped to `profile_build_workflow` and the dry-run verifier can be `policy_tool` + `none`) and per-domain tool modules (`profile-build-tools.ts`, `persona-chat-tools.ts`, `agent-chat-import-tools.ts` — the latter now also registers the provider-backed `summarize_chat_session` face `persona.chat_session.summarize.v1`, scoped to `agent_chat_import`/`admin`, alongside the workflow import tool); `index.ts` assembles `toolSurfaces`.
- `src/configs/`: one DeepAgent config per file (`persona-chat-orchestrator.v2.ts` (ADR-017 seven-tool allowlist; v1 retired with the old read surfaces), `profile-build-workflow.v1.ts`, `profile-extraction-agent.v1.ts`); `index.ts` assembles `deepAgentConfigs`.
- `src/client/`: shared Ark Responses transport (`ark-responses-client.ts` with `generateStructuredJson` — `reasoningEffort` accepts `minimal|low|medium|high`, default `medium` (087 D4) — / `generateWithTools` (default `thinking: disabled`; pass `thinkingDisabled: false` to enable provider thinking) / `ensureFunctionCallingAvailable`; `config.ts` with `loadTextProviderConfig` over `TEXT_*` env; `errors.ts`; `responses-shapes.ts` parsing/redaction helpers; `trace.ts` immutable resolved-prompt identity plus hook contract; `workspace-model-call-context.ts` generic server-side AsyncLocalStorage attribution; and `workspace-model-call-handoff.ts` storage-free S1 handoff to S2) plus `chat-session-summarize-provider.ts` (`ArkChatSessionSummarizeProvider.summarizeChatSession(...)`, E5-1). The capability probe is memoized per `baseUrl|endpointId`. Unlike the worker's reply provider, the session summary provider lives inside this package (still zero-dependency: it resolves the active prompt + registered output schema by id and reuses `ArkResponsesClient`); trace storage stays with the caller via the optional `onCall` hook.
- `src/cli/export-surface.ts`: debug CLI printing full provider request bodies (see Usage).
- Tests: `registry.test.ts` (migrated unchanged from provider-surface), `active-versions.test.ts`, `preview.test.ts`, `client/ark-responses-client.test.ts`, `client/config.test.ts`.

## Implemented Business Logic

- Single source of truth for every provider prompt, model-facing json_schema, tool surface, and DeepAgent config; consumers resolve by stable ids only.
- Canonical prompt baseline: all five current effective prompts are re-identified as v1 with byte-equivalent content. There is no compatibility fallback or registered pre-reset template. Future immutable experiments begin at v2+; until one is registered, `AI_PROMPT_OVERRIDES` can only resolve the canonical prompt and every removed/future/cross-surface/mutable id fails closed. Prompt version never selects input/output schema, supply layout, runtime, policy, or experiment assignment.
- One transport implementation for all Ark Responses calls: strict json_schema structured output, function-call tool loops, capability probe, timeout/abort, redacted error summaries, and an `onCall` trace hook. Every terminal hook event carries the exact `startedAt`/`completedAt` pair and their `durationMs`; `createArkPromptTraceIdentity(...)` records the resolved prompt hash, version, baseline arm, contract, supply, and output-schema identities without making version a behavior switch. `runWithWorkspaceModelCallContext(...)` attributes the five workspace-owned origins, while capability probes are explicitly `captureScope: "system"`; the S1 handoff snapshots attribution under ALS, starts its optional coordinator without awaiting it, and consumes detached rejections so capture cannot delay or fail a provider response. Transport hook errors redact configured keys, DSNs, credential URLs, environment/header/cookie assignments, and data URLs before any sink receives them; S2 still owns full record redaction. `onCall` accepts either a single hook or an array of hooks composed via the exported `composeArkCallHooks(...)` into one best-effort fan-out — each hook is isolated so one throwing never skips the others or surfaces to the caller.
- Previews and the export CLI are pure functions of the registry: no `TEXT_API_KEY`/`TEXT_BASE_URL` reads, no Bearer headers in output.

## Usage

```bash
pnpm ai:check                      # registry + client tests
pnpm ai:export-surface -- --surface persona.reply.generate.v1 [--input sample.json] [--out preview.json]
pnpm ai:export-surface -- --config deepagent.persona_chat_orchestrator.v2
```

## Adding a new surface (checklist)

1. Prompt: add `src/prompts/<name>.v1.ts` and register it in `src/prompts/index.ts`.
2. Schemas: add entries in the matching `src/schemas/<domain>.ts` (model-facing schemas MUST use `additionalProperties: false` at every level and set `modelFacing: true` with a `runtimeParserRef` pointing at the contracts zod parser).
3. Tool surface: add/extend the entry in `src/tools/<domain>-tools.ts` (attach `promptTemplateId` when the surface is provider-backed).
4. Active binding: if the surface has a prompt, add it to `defaultActivePromptBindings`; keep input/output schema and supply identities in their own bindings rather than deriving them from prompt version.
5. Run `pnpm ai:check` — `validateProviderSurfaceRegistry()` must stay `{ valid: true }`.

LLM merge workstream slots (FILLED): `src/prompts/profile-merge-patch.v1.ts` (`prompt.profile.merge.patch.v1`), decision schemas in `src/schemas/profile-merge.ts` (`schema.profile.merge.decision.input.v1` / `schema.profile.merge.decision.output.v1`, output modelFacing), `promptTemplateId` attached to the `profile.merge.patch.v1` workflow tool, and an active binding in `active-versions.ts`.

Per-section extraction agent slots (FILLED, B3-T4): three surfaces in `profile-build-tools.ts` — `profile.extract.messages.read.v1` (`read_source_messages`, read_tool/none, registered but NOT in the extraction allowlist per ADR-012), `profile.extract.verify.dryrun.v1` (`verify_section_candidates_dryrun`, policy_tool/none, zero DB writes), and `profile.extract.section_signals.emit.v1` (`emit_profile_section_signals`, policy_tool/trace_only); model-facing input schemas in `src/schemas/profile-extract-section.ts` (dry-run input and emit signals-XOR-noEvidence input); `prompt.profile.extract.section.v1` bound to the emit surface with worker-appended `profileSectionGuidance`; config `deepagent.profile_extraction_agent.v1` (allowlist = dry-run + emit, `sectionBudgets` over the five sections; the per-section `reasoningEffort` is the shipped DEFAULT — 094 slice 1 lets the worker override it uniformly at runtime from `PROFILE_EXTRACTION_REASONING_EFFORT`, default medium, while the per-section `maxOutputTokens` stay fixed); rejection remediation table in `src/verification-remediation.ts`.

B4 retirement (OLD aggregate extraction): the pre-section `profile.extract.signal.v1` provider surface plus its `prompt.profile.extract.signal.v1` template (`src/prompts/profile-extract-signal.v1.ts`) and `schema.profile.extract.signal.input/output.v1` schemas (`src/schemas/profile-extract.ts`) are deleted, and the id is dropped from `surfaceIds`, both required-surface lists, and `defaultActivePromptBindings`. The legacy `deepagent.profile_build_workflow.v1` config is repointed onto the section-era artifacts (section prompt, the three per-section surfaces, and the section-signal emit input as its response schema); the live per-section fan-out remains `deepagent.profile_extraction_agent.v1`.

## Dependencies

- Zero runtime dependencies. The registry and client use only standard runtime APIs (`fetch`, `AbortController`). LangChain adapters stay in `packages/deepagent-runtime` (wrapping `ArkResponsesClient`) so `@langchain/core` never leaks into this package.

## Consumers

- `apps/worker`: `profile-section-extraction-service.ts`, `profile-extraction-provider.ts`, `persona-chat-reply-provider.ts`, and `workspace-model-call-handoff.ts` (registry + `@persona-memory/ai/client`).
- `packages/deepagent-runtime`: `orchestrator.ts`, `langchain/agent.ts`, `langchain/tools.ts`, `langchain/model.ts` (registry + client).
- `scripts/eval/*` and `scripts/spikes/langchain-chat/*` consume the worker re-exports (`loadTextProviderConfig`, provider classes) — no direct dependency.
- Note: `packages/local-dev`'s `provider:check` intentionally keeps its own minimal fetch probe — a health check must not depend on the transport it validates. Do not consolidate it into this client.
