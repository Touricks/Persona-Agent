# packages/local-trace

Status: v8 local developer trace workspace
Owner: Developer Experience/Observability
Last Updated: 2026-06-27

## Purpose

Local filesystem trace package for developer debugging. It creates an opt-in
`.persona/` sidecar under a configured local workspace directory, writes
provider model-call metadata to JSONL through Pino, writes dialogue import
snapshots as filesystem artifacts, and redacts credentials before persistence.
It does not replace Postgres-backed ProviderTrace, AnswerTrace, or `/test`
audit state.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines the private workspace package, export surface, typecheck script, and Pino dependency. | `pino` | Root workspace, API, worker, tests |
| `tsconfig.json` | TypeScript project configuration for local trace compilation. | Root TS config | Root `tsc -b` |
| `src/index.ts` | Public barrel for local trace config, path, redaction, model-call, and dialogue snapshot APIs. | Local modules | API, worker, tests |
| `src/config.ts` | Parses opt-in local trace environment settings, capture mode, and absolute workspace directory requirements. | Node `path` | API env, worker env, tests |
| `src/paths.ts` | Validates/creates selected workspace directories and prepares `.persona/trace` plus `.persona/dialogue`. | Node `fs/promises`, Node `path` | Local trace writer, path tests |
| `src/redaction.ts` | Recursively redacts credential-like keys while preserving non-secret fields such as token usage metrics. | None | Model-call writer, dialogue snapshot writer, redaction tests |
| `src/model-call-trace.ts` | Creates enabled/no-op local trace writers and writes provider model-call JSONL records with Pino. | `pino`, local path/redaction/dialogue modules | Worker window extraction, API persona answers, contract/integration tests |
| `src/dialogue-snapshot.ts` | Writes timestamped dialogue snapshot folders with manifest, source artifact, and canonical message JSONL files. | Node `fs/promises`, Node `path`, local redaction | API source import route, unit/integration tests |

## Runtime Boundaries

- Disabled mode returns a no-op writer and creates no `.persona/` directory.
- Enabled mode requires an absolute `PERSONA_LOCAL_WORKSPACE_DIR`.
- Trace files use existing provider surface identifiers; this package does not
  create prompt or schema versions.
- Local files may contain private conversation content and are for trusted local
  development only.

## Update Rule

When local trace file shapes, configuration, redaction behavior, or consumers
change, update this README in the same change.
