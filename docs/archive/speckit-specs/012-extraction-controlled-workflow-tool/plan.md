# Implementation Plan: Extraction as Controlled Workflow Tool

**Branch**: `012-extraction-controlled-workflow-tool` | **Date**: 2026-06-30 | **Spec**: `specs/012-extraction-controlled-workflow-tool/spec.md`

## Summary

Add controlled provider-backed profile extraction without product-memory writes. Extend contracts with provider trace/extraction signal-set schemas, extend DB profile build repository with extraction input preparation and trace recording, add worker provider boundary and extraction service using the Task 11 registry, add tests, update READMEs, run scans and validation, and commit.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: Existing contracts, provider-surface registry, pg DB repository, worker runtime

**Storage**: `provider_traces`, `profile_build_steps`, and `workflow_tool_calls`; no product memory writes

**Testing**: Contract parser tests, DB repository tests, worker integration tests with external-provider boundary mock

## Constitution Check

- Source of truth: Task 12 uses `05-profile-build-workflow.md`, `08-prompt-tool-surface-registry.md`, `04-deepagent-toolcall-runtime.md`, and Responses API reference docs.
- Provider gate: Required variables are present and `/responses` returned completed text before coding.
- Module README discipline: `packages/contracts`, `packages/db`, `apps/worker`, and `packages/provider-surface` READMEs must be updated if touched.
- Source comments: every TypeScript source file added or edited under `apps/` and `packages/` must start with a comment; every function must have a leading comment.
- No mock final-chain gate: tests may mock only the external provider boundary.

## Project Structure

```text
packages/contracts/src/profile-build.ts
packages/contracts/src/contracts.test.ts
packages/contracts/src/gate-metadata.ts
packages/db/src/profile-build-repository.ts
packages/db/src/profile-build-repository.test.ts
apps/worker/src/profile-extraction-provider.ts
apps/worker/src/profile-extraction-service.ts
apps/worker/src/queue-runtime.test.ts
```

**Structure Decision**: Keep provider transport and extraction orchestration in worker, metadata in provider-surface, DTO parsing in contracts, and durable trace writes in DB repository.
