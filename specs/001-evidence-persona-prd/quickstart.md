# Quickstart: Judgment Transfer Console MVP

## Prerequisites

- Node.js 22.x.
- pnpm 10.x.
- Local Postgres connection configured through project environment variables.
- Optional Ark-compatible LLM provider credentials for extraction and answer
  generation.
- Prepared `.txt` demo fixture.

## Setup

Install dependencies:

```bash
pnpm install
```

Run development processes:

```bash
pnpm dev
```

Expected services:

- Web: `http://127.0.0.1:3000`
- API health: `http://localhost:8787/health`

## Validation Commands

Run static and test gates:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
```

Run focused validation during implementation as tasks introduce them:

```bash
pnpm --filter @persona-agent/api typecheck
pnpm --filter @persona-agent/web typecheck
pnpm --filter @persona-agent/worker typecheck
```

## Manual Demo Scenario

1. Open the web app.
2. Create a workspace with display name, language, and optional learning
   orientation.
3. Upload a prepared WeChat-style or Feishu-style `.txt` transcript.
4. Wait for normalization to complete.
5. Review the timeline and confirm source speaker labels are preserved.
6. Bind one speaker to `ideal_role` and one speaker to `user`.
7. Wait for attitude-card extraction.
8. Accept at least one card, edit one card if needed, and disable one card if the
   fixture supports it.
9. Ask a supported transfer question.
10. Confirm the answer displays answer mode, used cards, evidence citations, and
    boundaries.
11. Submit a correction such as `too_certain`.
12. Ask a related transfer question and confirm the later answer respects the
    active correction guidance.
13. Open `/test/memory` or the Memory Document audit surface under `/test`.
14. Confirm the latest Memory Document version includes source-linked entries
    derived from accepted cards, correction guidance, feedback events, or
    evidence gaps.
15. Revoke one memory entry and confirm a later related answer no longer uses it.

## Expected Outcomes

- Timeline normalization does not assign product roles.
- Transfer answer is blocked before required speaker binding.
- Proposed cards include support evidence and support type.
- Disabled cards are not used in transfer answers.
- Reasonable questions return `direct`, `applied`, or `bounded`.
- Unsupported questions return `no_answer` or record an evidence gap.
- Orientation is shown as user-provided assumption, not evidence fact.
- Correction guidance changes later related answers without rewriting source evidence.
- Memory Document entries are source-linked, versioned, and auditable in `/test`.
- The P0 MemoryIndexer runs as no-op and does not require Qdrant or Neo4j.

## Implementation Validation Notes

- `pnpm lint`, `pnpm typecheck`, `pnpm test`, and focused Playwright flows are
  the source validation gates for this local MVP shell.
- Browser validation uses `/test/workspaces/{workspaceId}/cards`,
  `/corrections`, `/memory`, and `/evidence-gaps` audit pages for tester-facing
  review loops.
- The current web demo keeps workspace creation local to the Next.js demo shell,
  while API contracts and integration tests validate the same orientation
  assumption and evidence-gap shapes.
- Evidence gap recording is deterministic for `no_answer` outputs and aggregates
  similar questions by normalized text. Gaps are not converted into attitude
  cards or Memory Entries unless a later explicit memory-writing task consumes
  them with source references.

## Accepted Deviations And Follow-Ups

- The P0 MemoryIndexer is intentionally `noop`; vector and graph indexing remain
  future integration work.
- `/test` audit pages use static representative data for UI contract validation;
  API behavior is covered separately by Vitest integration tests.
- Playwright can be run through `pnpm test:e2e`; if the web server is already
  managed manually, direct `pnpm exec playwright test ... --pass-with-no-tests`
  is also valid.

## Artifact References

- Feature spec: `specs/001-evidence-persona-prd/spec.md`
- Data model: `specs/001-evidence-persona-prd/data-model.md`
- API contracts: `specs/001-evidence-persona-prd/contracts/api-contracts.md`
- Job contracts: `specs/001-evidence-persona-prd/contracts/job-contracts.md`
- UI contracts: `specs/001-evidence-persona-prd/contracts/ui-contracts.md`
