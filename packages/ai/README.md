# packages/ai

Status: unified AI registry (prompts, model-facing JSON schemas, tool surfaces, DeepAgent configs) plus the shared Ark Responses transport client. Successor of the former `packages/provider-surface` (deleted; design doc `docs/persona_memory_v10/architecture/techstack/08-prompt-tool-surface-registry.md` updated to point here).

## Code Files

- `src/index.ts`: public registry API re-exports (types, tables, lookups, active versions, previews). Does NOT export the client; use the `@persona-memory/ai/client` subpath.
- `src/types.ts`: `POLICY_VERSION`, `SURFACE_VERSION`, caller/permission/redaction/runtime/schema-kind unions, `reasoningEffortLevels`/`ReasoningEffort`, `surfaceIds`, required-surface lists, `JsonSchemaObject` value types, and all registry entry types (`DeepAgentConfigEntry` carries the optional per-section `sectionBudgets`).
- `src/verification-remediation.ts`: `profileCandidateRejectionReasons` (local literal union aligned name-for-name with the contracts zod enum) and `rejectionRemediationTable` (definition/commonMisread/remediation/modelFixable per reason) surfaced through the dry-run verify tool description (ADR-013 §5).
- `src/registry.ts`: assembles the four tables, `get*`/`list*` lookups, `isCallerAllowed`, and `validateProviderSurfaceRegistry()` (duplicates, missing refs, mutable-ref ban, workflow→persona_chat leak ban, replyStatus leak ban, broken active-binding detection).
- `src/active-versions.ts`: `defaultActivePromptBindings`, `resolveActivePrompt(surfaceId, env?)`, `resolveActivePromptBinding`, and strict `AI_PROMPT_OVERRIDES` parsing (`surfaceId=promptTemplateId` pairs; unknown surface, unregistered/cross-surface template, and mutable tokens all throw at resolution time).
- `src/preview.ts`: `buildProviderRequestPreview` / `buildDeepAgentConfigPreview` — pure registry functions producing paste-ready provider request bodies with `model: "<TEXT_ENDPOINT_ID>"` placeholders; never read secrets.
- `src/prompts/`: one prompt template per file (`profile-extract-section.v1.ts`, `persona-reply-generate.v1.ts`, `persona-reply-generate.v2.ts`, `persona-chat-agent-system.v1.ts`, `profile-merge-patch.v1.ts`, `profile-merge-patch.v2.ts`); `index.ts` assembles `providerPromptTemplates`. `profile-merge-patch.v2.ts` (B6a) adds the memory-cadence tier tendencies as SOFT guidance (relationship append-only/old entries immutable, dialogue+decision prefer add/duplicate with example-only merge_into, role_profile revisions budgeted, no numeric claims); it is the active default for `profile.merge.patch.v1` with v1 kept registered for `AI_PROMPT_OVERRIDES` rollback. `profile-extract-section.v1.ts` also exports `profileSectionGuidance` (per-section text the worker appends at the END of user input; the prompt body itself is section-agnostic per the ADR-012 §3 cache-prefix layout constraint).
- `src/schemas/`: `json-schema-builders.ts` plus per-domain schema modules (`profile-extract-section.ts`, `profile-merge.ts`, `persona-version.ts`, `profile-read.ts`, `chat-history.ts`, `reply-status.ts`, `reply-signals.ts`, `persona-reply.ts`, `source-workflow.ts`, `agent-chat-import.ts`); `index.ts` assembles `providerResponseSchemas`.
- `src/tools/`: `factories.ts` (workflowTool/providerTool/readTool/policyTool + surface descriptions; `readTool`/`policyTool` accept optional `allowedCallers`, and `policyTool` an optional `dbWritePermission`, so extraction surfaces can be scoped to `profile_build_workflow` and the dry-run verifier can be `policy_tool` + `none`) and per-domain tool modules (`profile-build-tools.ts`, `persona-chat-tools.ts`, `agent-chat-import-tools.ts`); `index.ts` assembles `toolSurfaces`.
- `src/configs/`: one DeepAgent config per file (`persona-chat-orchestrator.v1.ts`, `profile-build-workflow.v1.ts`, `profile-extraction-agent.v1.ts`); `index.ts` assembles `deepAgentConfigs`.
- `src/client/`: shared Ark Responses transport (`ark-responses-client.ts` with `generateStructuredJson` — `reasoningEffort` accepts `minimal|low|medium|high`, default `minimal` — / `generateWithTools` / `ensureFunctionCallingAvailable`; `config.ts` with `loadTextProviderConfig` over `TEXT_*` env; `errors.ts`; `responses-shapes.ts` parsing/redaction helpers; `trace.ts` hook contract). The capability probe is memoized per `baseUrl|endpointId`.
- `src/cli/export-surface.ts`: debug CLI printing full provider request bodies (see Usage).
- Tests: `registry.test.ts` (migrated unchanged from provider-surface), `active-versions.test.ts`, `preview.test.ts`, `client/ark-responses-client.test.ts`, `client/config.test.ts`.

## Implemented Business Logic

- Single source of truth for every provider prompt, model-facing json_schema, tool surface, and DeepAgent config; consumers resolve by stable ids only.
- Active prompt version switching: only between REGISTERED immutable templates via `AI_PROMPT_OVERRIDES` (e.g. `persona.reply.generate.v1=prompt.persona.reply.generate.v2`); the reply v2 binding pairs `schema.persona.reply.generate.input.v2` so traces stay honest; the `profile.merge.patch.v1` surface defaults to `prompt.profile.merge.patch.v2` (B6a cadence tendencies) and rolls back with `AI_PROMPT_OVERRIDES=profile.merge.patch.v1=prompt.profile.merge.patch.v1`; invalid overrides fail fast at startup/resolution.
- One transport implementation for all Ark Responses calls: strict json_schema structured output, function-call tool loops, capability probe, timeout/abort, redacted error summaries, and an `onCall` trace hook (storage stays with the caller — the worker forwards events to its local JSONL trace).
- Previews and the export CLI are pure functions of the registry: no `TEXT_API_KEY`/`TEXT_BASE_URL` reads, no Bearer headers in output.

## Usage

```bash
pnpm ai:check                      # registry + client tests
pnpm ai:export-surface -- --surface persona.reply.generate.v1 [--override persona.reply.generate.v1=prompt.persona.reply.generate.v2] [--input sample.json] [--out preview.json]
pnpm ai:export-surface -- --config deepagent.persona_chat_orchestrator.v1
```

## Adding a new surface (checklist)

1. Prompt: add `src/prompts/<name>.v1.ts` and register it in `src/prompts/index.ts`.
2. Schemas: add entries in the matching `src/schemas/<domain>.ts` (model-facing schemas MUST use `additionalProperties: false` at every level and set `modelFacing: true` with a `runtimeParserRef` pointing at the contracts zod parser).
3. Tool surface: add/extend the entry in `src/tools/<domain>-tools.ts` (attach `promptTemplateId` when the surface is provider-backed).
4. Active binding: if the surface has a prompt, add it to `defaultActivePromptBindings` (and the template→inputSchema pairing table when the input contract varies by version).
5. Run `pnpm ai:check` — `validateProviderSurfaceRegistry()` must stay `{ valid: true }`.

LLM merge workstream slots (FILLED): `src/prompts/profile-merge-patch.v1.ts` (`prompt.profile.merge.patch.v1`), decision schemas in `src/schemas/profile-merge.ts` (`schema.profile.merge.decision.input.v1` / `schema.profile.merge.decision.output.v1`, output modelFacing), `promptTemplateId` attached to the `profile.merge.patch.v1` workflow tool, and an active binding in `active-versions.ts`.

Per-section extraction agent slots (FILLED, B3-T4): three surfaces in `profile-build-tools.ts` — `profile.extract.messages.read.v1` (`read_source_messages`, read_tool/none, registered but NOT in the extraction allowlist per ADR-012), `profile.extract.verify.dryrun.v1` (`verify_section_candidates_dryrun`, policy_tool/none, zero DB writes), and `profile.extract.section_signals.emit.v1` (`emit_profile_section_signals`, policy_tool/trace_only); model-facing input schemas in `src/schemas/profile-extract-section.ts` (dry-run input and emit signals-XOR-noEvidence input); `prompt.profile.extract.section.v1` bound to the emit surface with worker-appended `profileSectionGuidance`; config `deepagent.profile_extraction_agent.v1` (allowlist = dry-run + emit, `sectionBudgets` over the five sections); rejection remediation table in `src/verification-remediation.ts`.

B4 retirement (OLD aggregate extraction): the pre-section `profile.extract.signal.v1` provider surface plus its `prompt.profile.extract.signal.v1` template (`src/prompts/profile-extract-signal.v1.ts`) and `schema.profile.extract.signal.input/output.v1` schemas (`src/schemas/profile-extract.ts`) are deleted, and the id is dropped from `surfaceIds`, both required-surface lists, and `defaultActivePromptBindings`. The legacy `deepagent.profile_build_workflow.v1` config is repointed onto the section-era artifacts (section prompt, the three per-section surfaces, and the section-signal emit input as its response schema); the live per-section fan-out remains `deepagent.profile_extraction_agent.v1`.

## Dependencies

- Zero runtime dependencies. The registry and client use only standard runtime APIs (`fetch`, `AbortController`). LangChain adapters stay in `packages/deepagent-runtime` (wrapping `ArkResponsesClient`) so `@langchain/core` never leaks into this package.

## Consumers

- `apps/worker`: `profile-extraction-service.ts` / `profile-extraction-provider.ts` / `persona-chat-reply-provider.ts` / `provider-trace-hook.ts` (registry + `@persona-memory/ai/client`).
- `packages/deepagent-runtime`: `orchestrator.ts`, `langchain/agent.ts`, `langchain/tools.ts`, `langchain/model.ts` (registry + client).
- `scripts/eval/*` and `scripts/spikes/langchain-chat/*` consume the worker re-exports (`loadTextProviderConfig`, provider classes) — no direct dependency.
- Note: `packages/local-dev`'s `provider:check` intentionally keeps its own minimal fetch probe — a health check must not depend on the transport it validates. Do not consolidate it into this client.
