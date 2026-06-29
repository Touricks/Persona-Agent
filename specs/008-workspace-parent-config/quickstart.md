# Quickstart: Debug Workspace Directory Configuration

**Feature**: `008-workspace-parent-config`

**Date**: 2026-06-28

## Prerequisites

Install dependencies and keep repository services available when validating API
readiness:

```bash
pnpm install
docker compose up -d postgres redis
docker compose ps
```

Provider health is not required for this feature because the planned slice does
not change provider-backed behavior.

## Scenario 1: Custom `.person/` Workspace

Set a custom project workspace directory:

```bash
export PERSONA_PROJECT_WORKSPACE_DIR="$(pwd)/tmp/person-workspace-custom"
```

For persistent local use, place the same key in `.env.local` or `.env`:

```dotenv
PERSONA_PROJECT_WORKSPACE_DIR=tmp/person-workspace-custom
```

Run the targeted tests or start the API and trigger a project-document write.

Expected filesystem result:

```text
$PERSONA_PROJECT_WORKSPACE_DIR/.person/manifest.json
$PERSONA_PROJECT_WORKSPACE_DIR/.person/documents/
```

Validation:

```bash
test -f "$PERSONA_PROJECT_WORKSPACE_DIR/.person/manifest.json"
test -d "$PERSONA_PROJECT_WORKSPACE_DIR/.person/documents"
node -e 'JSON.parse(require("fs").readFileSync(process.env.PERSONA_PROJECT_WORKSPACE_DIR+"/.person/manifest.json","utf8"));'
```

## Scenario 2: Default Workspace

Unset the custom variable:

```bash
unset PERSONA_PROJECT_WORKSPACE_DIR
```

Run the same preparation or document-write path.

Expected default:

```text
tmp/person-workspace/.person/manifest.json
tmp/person-workspace/.person/documents/
```

## Scenario 3: Runtime Diagnostics

Start the API and inspect readiness:

```bash
curl -s http://127.0.0.1:8787/ready
```

Expected:

- Response contains `dependencies.projectWorkspace`.
- Response reports the effective `workspaceDirectory` and `personDirectory`.
- Response does not contain API keys, Authorization headers, provider
  credentials, or raw environment dumps.

## Scenario 4: Separation From `.persona/`

Run with both local trace and project workspace settings:

```bash
export PERSONA_LOCAL_TRACE_ENABLED=true
export PERSONA_LOCAL_WORKSPACE_DIR="$(pwd)/tmp/manual-trace"
export PERSONA_PROJECT_WORKSPACE_DIR="$(pwd)/tmp/person-workspace-custom"
```

Expected:

```text
tmp/manual-trace/.persona/
tmp/person-workspace-custom/.person/
```

`.person/` project documents and `.persona/` trace files must remain separate.

## Targeted Validation Commands

```bash
git diff --check
pnpm typecheck
pnpm test
pnpm lint
./node_modules/.bin/vitest run tests/contract/project-workspace-file-contract.test.ts tests/contract/project-workspace-readiness.contract.test.ts --passWithNoTests
./node_modules/.bin/vitest run tests/unit/project-workspace-config.test.ts tests/unit/project-workspace-paths.test.ts tests/unit/project-workspace-manifest.test.ts tests/unit/project-workspace-redaction.test.ts --passWithNoTests
./node_modules/.bin/vitest run tests/integration/project-workspace-runtime.integration.test.ts --passWithNoTests
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
```

Implementation tasks must update README inventories for every changed direct
module under `apps/` or `packages/`.
