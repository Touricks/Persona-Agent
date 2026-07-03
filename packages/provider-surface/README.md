# packages/provider-surface

Status: Chat module Phase 4 provider-surface registry prompt and tool descriptions.

## Code Files

- `src/index.ts`: provider prompt template registry, provider/tool schema registry, tool surface metadata with model-facing descriptions, DeepAgent config metadata, lookup helpers, caller-permission checks, and registry validation.
- `src/provider-surface.test.ts`: registry completeness, prompt/schema integrity, caller-permission, closed-schema, Persona Chat tool-description, mutable-tag, and final-reply status-boundary tests.

## Implemented Business Logic

- Provider prompt templates are repository-controlled for `profile.extract.signal.v1`, `prompt.persona.chat_agent.system.v1`, `prompt.persona.reply.generate.v1`, and `prompt.persona.reply.generate.v2`.
- `prompt.persona.chat_agent.system.v1` contains bilingual Persona Chat retrieval guidance, Chinese synthetic examples, signal scoring rules, and relationship/topic/history tool-selection instructions.
- Persona Chat final-reply prompts require locked clarification replies to end as exactly one concise question.
- Provider/tool schema metadata records stable input/output/provider-response schema ids, parser references, model-facing flags, and closed JSON schemas.
- Profile read tool output schemas use the contracts-owned `ProfileReadToolOutput` wrapper so runtime tools return string blocks instead of raw DTOs or database rows.
- Chat history, reply-signal, reply-status, and final-reply input schemas use contracts-owned parser refs so Persona Chat tool loops receive bounded read context, signal payloads, and locked status without mutable provider-local schema.
- Tool surface entries cover profile build workflow tools, profile read tools, chat history read, reply-signal emission, reply-status assessment, final reply generation, PersonaVersion save/head update workflow controls, trace write, and Agent Chat import.
- The six Persona Chat LangChain allowlist surfaces carry registry-owned descriptions consumed by `packages/deepagent-runtime`.
- Agent Chat import registry metadata points at the contracts-owned queue payload and import result schemas so workflow callers carry the allowed owner role and queued Profile Build result shape.
- Caller permissions keep workflow-control surfaces out of ordinary Persona Chat while allowing read, signal, status, and final-reply surfaces for chat.
- Persona Chat DeepAgent config metadata records the Phase 2 allowlist of five read tools plus `persona.reply_signals.emit.v1`, `maxToolRounds`, trace-only checkpointing, fixed runtime, and ten recent history turns injected by the runtime.
- Profile Build DeepAgent config metadata remains workflow scoped and does not own product truth or mutable external prompt tags.
- `validateProviderSurfaceRegistry` reports duplicate ids, missing required surfaces, unresolved prompt/schema refs, workflow chat leaks, mutable prompt refs, and final-reply status leaks.

## Dependencies

- No runtime dependencies yet.
- Target boundary: repository-controlled provider-facing surface without database, route, worker queue, or provider transport ownership.
- Test/dev inherited from the root workspace: TypeScript, Vitest, ESLint, and TypeScript ESLint.

## Consumers

- Current consumers: `packages/deepagent-runtime`, root `pnpm provider-surface:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Future consumers: `apps/worker` provider-backed extraction, Persona Chat orchestration, and Trace Console read models.
