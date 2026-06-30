# packages/contracts

Status: Task 2 contracts and DTO implementation.

## Code Files

- `src/core.ts`: shared id aliases, timestamp schema, core enums, and strict object helper.
- `src/source-role.ts`: `SourceDocument`, `SourceSpeaker`, `WorkspaceRole`, and `SpeakerRoleBinding` schemas and types.
- `src/profile-build.ts`: `ProfileBuildScope`, `CandidateObservation`, `ProfilePatchSignal`, and `ProfileMergePatch` schemas and types.
- `src/queue.ts`: queue names, job names, payload schemas, task schemas, and queue task types for Redis/BullMQ runtime.
- `src/persona-document.ts`: five-domain `PersonaDocument` schemas and types.
- `src/version.ts`: `PersonaVersionCommit`, `PersonaHead`, and `HeadMovementAudit` schemas and types.
- `src/chat.ts`: `ProfileBlock`, `ReplyStatusDecision`, `PersonaChatFinalOutput`, `PersonaChatMessage`, `PersonaChatTrace`, and `AgentChatTranscriptSource` schemas and types.
- `src/gate-metadata.ts`: LLM-facing DTO width metadata, forbidden field list, and backend field ownership matrices.
- `src/contracts.test.ts`: parser, width-gate, forbidden-field, ownership coverage, and deprecated-name tests.
- `src/index.ts`: public re-export entrypoint.

## Implemented Business Logic

- Zod is the runtime parser authority for PersonaMemory v10 DTOs in this package.
- LLM-facing DTO metadata covers `CandidateObservation` and `PersonaChatFinalOutput` and records model-authored string fields, top-level fields, and forbidden backend-owned fields.
- Strict schemas reject extra fields so model output cannot smuggle backend ids, lifecycle/status fields, role class, reply status, or profile read-model fields into LLM-authored contracts.
- Queue task schemas bind each architecture queue to exactly one job name and validate payloads before BullMQ publication.
- Backend-owned DTO registrations document top-level field ownership for source, role, build, document, version, chat, trace, and transcript contracts.
- Deprecated v8/v9 names such as `PersonaSnapshot`, `EvidenceGap`, and `PersonaAnswerMode` are intentionally not exported as product DTOs.

## Dependencies

- Runtime: `zod`.
- Test/dev inherited from the root workspace: TypeScript, Vitest, ESLint, and TypeScript ESLint.

## Consumers

- Current consumers: root `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Current consumers: root `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `apps/worker` queue runtime tests.
- Future consumers: `apps/web`, `apps/api`, `apps/worker`, `packages/db`, `packages/persona-core`, `packages/provider-surface`, and `packages/deepagent-runtime`.
