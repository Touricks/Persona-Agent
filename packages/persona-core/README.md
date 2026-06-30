# packages/persona-core

Status: Task 8 source import normalization module.

## Code Files

- `src/index.ts`: public package entrypoint for pure PersonaMemory domain policy exports.
- `src/source-import.ts`: pure Feishu text and canonical JSONL source normalizer, speaker summarizer, canonical message builder, and import quality reporter.
- `src/source-import.test.ts`: parser coverage for the repository-owned Feishu reference input, canonical JSONL success, and canonical JSONL rejection quality.

## Implemented Business Logic

- Feishu `.txt` transcript exports normalize into ordered source-local canonical conversation messages.
- Canonical JSONL imports validate non-empty speaker/text fields, stable source message ids, optional timestamps, reply references, source span metadata, parser quality, and message type.
- Source speaker summaries aggregate label, first sample text, and message count for later binding.
- Parser failures throw `ConversationSourceNormalizationError` with failed import quality details and no persistence side effects.
- Role policies, profile merge policy, version hash policy, reply-status policy, and block formatting begin in later slices.

## Dependencies

- No runtime dependencies yet.
- Target boundary: pure domain policy without provider transport, route handlers, or database connections.
- Test/dev inherited from the root workspace: TypeScript and Vitest.

## Consumers

- Current consumers: `apps/api` source import service, root `pnpm persona-core:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Future consumers: `apps/worker`, `packages/deepagent-runtime`, and profile build workflow tests.
