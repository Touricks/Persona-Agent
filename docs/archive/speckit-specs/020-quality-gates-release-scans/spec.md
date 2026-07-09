# Feature Specification: Quality Gates and Release Scans

**Feature Branch**: `020-quality-gates-release-scans`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 20: run release-quality gates across the implemented v10 stack and record classified evidence.

## User Scenarios & Testing

### User Story 1 - Verify Release Baseline (Priority: P1)

A maintainer can see that install, runtime dependencies, typecheck, tests, lint, DB parity, worker/queue checks, provider readiness, and diff whitespace gates were executed on the live checkout.

### User Story 2 - Classify Required Scans (Priority: P1)

A maintainer can distinguish allowed test/docs matches from release-blocking implementation matches for deprecated DTOs, manual DTO builders, `/test`, BullMQ boundaries, reply-status enforcement, and implementation markers.

## Requirements

- **FR-001**: The release scan MUST confirm Node.js and pnpm versions from live commands.
- **FR-002**: The release scan MUST confirm Docker dependency health for Postgres, Redis, and MinIO.
- **FR-003**: The release scan MUST confirm required environment/provider keys without printing secret values.
- **FR-004**: The release scan MUST execute frozen dependency install or document the blocker.
- **FR-005**: The release scan MUST run package-level checks for contracts, DB, API, web, worker, provider-surface, DeepAgent runtime, object-store, and persona-core.
- **FR-006**: The release scan MUST run baseline `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`.
- **FR-007**: The release scan MUST run and classify required grep scans for deprecated DTOs, DTO width, reply-status/ProfileBlock coverage, BullMQ ownership, queue/outbox tables, manual DTO builders, `/test`, and implementation markers.

## Success Criteria

- **SC-001**: Every required check either passes or has a documented blocker.
- **SC-002**: No release-blocking implementation scan matches remain.
- **SC-003**: A task summary records commands, results, and classified residual matches.
