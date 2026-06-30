# packages/provider-surface

Status: Task 18 provider and tool surface registry.

## Code Files

- `src/index.ts`: provider prompt template registry, provider/tool schema registry, tool surface metadata, DeepAgent config metadata, lookup helpers, caller-permission checks, and registry validation.
- `src/provider-surface.test.ts`: registry completeness, prompt/schema integrity, caller-permission, closed-schema, mutable-tag, and final-reply status-boundary tests.

## Implemented Business Logic

- Provider prompt templates are repository-controlled for `profile.extract.signal.v1` and `persona.reply.generate.v1`.
- Provider/tool schema metadata records stable input/output/provider-response schema ids, parser references, model-facing flags, and closed JSON schemas.
- Profile read tool output schemas use the contracts-owned `ProfileReadToolOutput` wrapper so runtime tools return string blocks instead of raw DTOs or database rows.
- Reply-status and final-reply input schemas use contracts-owned parser refs so final reply generation receives a locked tool status and no mutable provider-local schema.
- Tool surface entries cover profile build workflow tools, profile read tools, reply-status assessment, final reply generation, PersonaVersion save/head update workflow controls, trace write, and Agent Chat import.
- Agent Chat import registry metadata points at the contracts-owned queue payload and import result schemas so workflow callers carry the allowed owner role and queued Profile Build result shape.
- Caller permissions keep workflow-control surfaces out of ordinary Persona Chat while allowing read/status/final-reply surfaces for chat.
- DeepAgent config metadata registers Persona Chat and Profile Build workflow routines without owning product truth or mutable external prompt tags.
- `validateProviderSurfaceRegistry` reports duplicate ids, missing required surfaces, unresolved prompt/schema refs, workflow chat leaks, mutable prompt refs, and final-reply status leaks.

## Dependencies

- No runtime dependencies yet.
- Target boundary: repository-controlled provider-facing surface without database, route, worker queue, or provider transport ownership.
- Test/dev inherited from the root workspace: TypeScript, Vitest, ESLint, and TypeScript ESLint.

## Consumers

- Current consumers: `packages/deepagent-runtime`, root `pnpm provider-surface:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Future consumers: `apps/worker` provider-backed extraction, Persona Chat orchestration, and Trace Console read models.
