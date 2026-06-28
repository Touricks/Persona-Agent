# Quickstart: Local Developer Trace Workspace

**Feature**: `006-local-dev-trace-workspace`

**Date**: 2026-06-27

## Prerequisites

- Docker services available from repo root:

```bash
docker compose up -d postgres redis
docker compose ps
```

- Provider-backed validation requires healthy provider config:

```bash
pnpm check:provider
```

- Local trace environment for validation:

```bash
export PERSONA_LOCAL_TRACE_ENABLED=true
export PERSONA_LOCAL_WORKSPACE_DIR="$(mktemp -d)"
export PERSONA_LOCAL_TRACE_CAPTURE=full
```

## Scenario 1: Model Call JSONL

Run the provider-backed test or route flow that triggers window extraction or
persona grounded answer.

Expected filesystem result:

```text
$PERSONA_LOCAL_WORKSPACE_DIR/.persona/trace/model-calls.jsonl
```

Validation:

```bash
test -f "$PERSONA_LOCAL_WORKSPACE_DIR/.persona/trace/model-calls.jsonl"
node -e 'const fs=require("fs"); for (const line of fs.readFileSync(process.env.PERSONA_LOCAL_WORKSPACE_DIR+"/.persona/trace/model-calls.jsonl","utf8").trim().split("\n")) JSON.parse(line);'
```

Expected record properties:

- Contains `timestamp`, `traceId`, `operation`, `provider`, `model`, `status`.
- Contains provider input and output or redacted error details when full capture is enabled.
- Contains existing provider provenance such as `providerSurfaceId`, `promptTemplateId`, `jsonSchemaId`, or `schemaName` when runtime knows them.
- Does not contain API keys or Authorization headers.
- Does not introduce a standalone local trace schema version field.

## Scenario 2: Dialogue Snapshot

Submit one `feishu_txt` or `jsonl` source through the import route/job path.
Reference source shape comes from `docs/reference/input_example/feishu_input.txt`.

Expected filesystem result:

```text
$PERSONA_LOCAL_WORKSPACE_DIR/.persona/dialogue/{timestamp}/manifest.json
$PERSONA_LOCAL_WORKSPACE_DIR/.persona/dialogue/{timestamp}/source.json
$PERSONA_LOCAL_WORKSPACE_DIR/.persona/dialogue/{timestamp}/canonical-messages.jsonl
```

Validation:

```bash
find "$PERSONA_LOCAL_WORKSPACE_DIR/.persona/dialogue" -maxdepth 2 -type f | sort
```

Expected snapshot properties:

- `manifest.json` includes workspace id, import format, parser, status, and timestamp.
- `canonical-messages.jsonl` contains normalized canonical timeline messages when import succeeds.
- No EvidenceRef, ObservationRecord, PersonaSnapshot, PersonaDocument, or answer data is written by the snapshot.

## Scenario 3: Disabled Mode

Unset or disable local trace:

```bash
unset PERSONA_LOCAL_WORKSPACE_DIR
export PERSONA_LOCAL_TRACE_ENABLED=false
```

Run the same import/provider flow.

Expected:

- No local `.persona/` trace files are created by this feature.
- Existing API/worker/database behavior is unchanged.
- Existing ProviderTrace and AnswerTrace tests still pass.

## Targeted Validation Commands

```bash
git status --short --branch
git diff --check
pnpm check:provider
pnpm typecheck
pnpm test
pnpm lint
./node_modules/.bin/vitest run tests/contract/local-trace-file-contract.test.ts --passWithNoTests
./node_modules/.bin/vitest run tests/unit/local-trace-paths.test.ts tests/unit/local-trace-redaction.test.ts tests/unit/dialogue-snapshot-writer.test.ts --passWithNoTests
./node_modules/.bin/vitest run tests/integration/local-trace-runtime.integration.test.ts --passWithNoTests
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
```

Provider health is required before implementation touches provider-backed code.
If provider config is unavailable, pause provider-backed implementation and ask
for user assistance rather than substituting canned output.
