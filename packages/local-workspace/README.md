# packages/local-workspace

Status: v8 local project workspace debug surface
Owner: Developer Experience/Observability
Last Updated: 2026-06-28

## Purpose

Local filesystem package for `.person/` project-document debugging. It resolves
`PERSONA_PROJECT_WORKSPACE_DIR` or the default `tmp/person-workspace`, creates
`.person/` and `.person/documents/`, maintains a compatibility manifest, writes
redacted project document JSON files, and reports readiness diagnostics for
local operation.

This package is separate from `.persona/` local trace files and does not replace
PRD v8 evidence, ProviderTrace, AnswerTrace, PersonaDocument, or persona commit
persistence.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines the private workspace package, export surface, and typecheck script. | TypeScript workspace | Root workspace, API, worker, tests |
| `tsconfig.json` | TypeScript project configuration for local workspace compilation. | Root TS config | Root `tsc -b` |
| `src/index.ts` | Public barrel for config, manifest, path, project-document, readiness, and redaction helpers. | Local modules | API, worker, tests |
| `src/config.ts` | Resolves `PERSONA_PROJECT_WORKSPACE_DIR`, handles repository-root relative paths, default path selection, and empty-path errors. | Node `fs`, Node `path` | API env, worker env, tests |
| `src/paths.ts` | Validates/creates the effective workspace directory, `.person/`, `.person/documents/`, and manifest file. | Node `fs/promises`, Node `path`, local manifest helpers | Project document writer, path tests |
| `src/manifest.ts` | Creates, reads, updates, and validates `.person/manifest.json` compatibility and document counts. | Node `fs`, Node `fs/promises`, local config/path types | Path preparation, readiness, manifest tests |
| `src/project-document.ts` | Writes path-safe, collision-resistant, redacted project document JSON files under `.person/documents/`. | Node `crypto`, Node `fs`, Node `fs/promises`, local path/manifest/redaction helpers | Future debug document producers, contract/integration tests |
| `src/readiness.ts` | Reports configured/default status, effective directories, malformed state, and recoverability for API readiness and startup logs. | Node `fs`, Node `path`, local manifest helpers | API ready route, API startup, worker startup |
| `src/redaction.ts` | Recursively redacts credential-like keys before local project document persistence. | None | Project document writer, redaction tests |

## Runtime Boundaries

- `PERSONA_PROJECT_WORKSPACE_DIR` may be absolute or repository-root relative.
- Missing configuration uses `tmp/person-workspace`.
- Empty configuration is rejected.
- `.person/` files are local debug artifacts only and must not be treated as
  formal persona evidence or committed memory.
- Local files may contain private conversation content after redaction and are
  intended for trusted local development.

## Update Rule

When `.person/` file shapes, configuration, redaction behavior, readiness
diagnostics, or consumers change, update this README in the same change.
