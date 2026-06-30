# packages/object-store

Status: Task 4 ArtifactStore / MinIO-compatible storage foundation.

## Code Files

- `src/artifact-uri.ts`: artifact key normalization, URI formatting, byte conversion, and SHA-256 helpers.
- `src/config.ts`: local and S3 environment config helpers that report missing keys without exposing secret values.
- `src/errors.ts`: typed ArtifactStore errors for configuration, invalid keys, and missing objects.
- `src/index.ts`: public re-export entrypoint.
- `src/local-artifact-store.ts`: filesystem-backed development adapter with path traversal protection.
- `src/object-store.test.ts`: local adapter, MinIO/S3 adapter, config, and metadata-boundary tests.
- `src/s3-artifact-store.ts`: AWS SDK v3 adapter for MinIO/S3-compatible object storage.
- `src/types.ts`: ArtifactStore interfaces, references, and adapter config contracts.

## Implemented Business Logic

- `ArtifactStore` is the only package-owned byte storage boundary for raw upload artifacts, normalized import artifacts, and large trace/debug payloads.
- `LocalArtifactStore` stores bytes under a configured filesystem root for local development and rejects absolute paths, traversal, and empty path segments.
- `S3ArtifactStore` stores bytes in a MinIO-compatible S3 bucket using path-style AWS SDK v3 access.
- Write results return `storageUri`, `storageKey`, `contentType`, `byteLength`, and `sha256` for DB-owned metadata rows.
- The package does not decide source retention, workspace purge, lifecycle status, source manifests, or DB row ownership.

## Dependencies

- Runtime: `@aws-sdk/client-s3`.
- Root development/tooling: TypeScript, Vitest, ESLint.
- Runtime services for integration tests: repository-owned MinIO bucket from Docker Compose.

## Consumers

- Current consumers: root `pnpm object-store:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Future consumers: `apps/api`, `apps/worker`, source import, trace persistence, retention cleanup, and DB repositories that persist storage references.
