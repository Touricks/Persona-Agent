# packages/object-store

Status: Task 1 foundation module.

## Code Files

- `src/index.ts`: typed package entrypoint reserved for artifact storage exports.

## Implemented Business Logic

- None yet. ArtifactStore interfaces, LocalArtifactStore, and MinIO-compatible adapters begin in the object storage slice.

## Dependencies

- No runtime dependencies yet.
- Target stack: MinIO-compatible S3 through ArtifactStore, with DB metadata as authoritative product truth.

## Consumers

- Future consumers: `apps/api`, `apps/worker`, `packages/db`, and storage tests.
- Root `pnpm typecheck` and `pnpm lint` include this module.

