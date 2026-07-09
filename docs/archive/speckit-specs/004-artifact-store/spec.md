# Feature Specification: ArtifactStore and MinIO-Compatible Storage

**Feature Branch**: `004-artifact-store`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 4: implement ArtifactStore / MinIO-compatible storage from `docs/persona_memory_v10/product/PRD_v10.md`, `docs/persona_memory_v10/architecture/11-technical-stack-and-preflight.md`, and persistence retention sections.

## User Scenarios & Testing

### User Story 1 - Store and Read Artifacts Through a Stable Interface (Priority: P1)

Import and trace code can write raw upload artifacts, normalized artifacts, and large trace payloads through a single `ArtifactStore` interface without binding callers to filesystem or S3 APIs.

**Why this priority**: Later source import and trace slices must not write raw files or S3 objects directly.

**Independent Test**: Local adapter tests write, read, stat, and delete an artifact under an isolated temporary directory and verify path traversal is rejected.

**Acceptance Scenarios**:

1. **Given** a valid storage key and bytes, **When** the local adapter writes and reads the object, **Then** the bytes and metadata match the stored artifact.
2. **Given** a key that escapes the storage root, **When** any operation is attempted, **Then** the adapter rejects it before touching disk.

---

### User Story 2 - Use MinIO-Compatible S3 Without Owning Product Metadata (Priority: P1)

The runtime can store artifact bytes in MinIO-compatible S3 while keeping source metadata, retention status, and authoritative product state in Postgres.

**Why this priority**: Task 8 source import needs object storage, but DB rows remain the product truth.

**Independent Test**: S3 adapter integration tests write, read, stat, and delete an object in the local MinIO bucket configured by `.env.local`.

**Acceptance Scenarios**:

1. **Given** local MinIO is healthy and S3 env keys are present, **When** the S3 adapter writes and reads an object, **Then** content and metadata round-trip through MinIO.
2. **Given** S3 configuration is incomplete, **When** config parsing runs, **Then** it rejects the configuration without printing secret values.

---

### User Story 3 - Document Retention and Metadata Boundaries (Priority: P2)

Developers can inspect the object-store module README and exported types to understand that storage URIs are DB metadata references, not product-truth records.

**Why this priority**: Storage code must not grow source lifecycle, purge, or retention policy logic outside the persistence layer.

**Independent Test**: README and tests prove the package exports only adapter/config logic and does not synthesize DB metadata rows.

**Acceptance Scenarios**:

1. **Given** a caller receives an artifact reference, **When** it needs product metadata, **Then** it must persist that reference in a DB-owned row outside the object-store package.
2. **Given** a workspace purge or retention cleanup, **When** artifact deletion is needed, **Then** the package exposes delete primitives but does not decide which product rows or artifacts to delete.

### Edge Cases

- Empty byte payloads are valid and produce a SHA-256 digest.
- Missing object reads must return a typed not-found error.
- Local adapter keys must be normalized and must not allow absolute paths or `..` traversal.
- S3 adapter must use path-style access for MinIO compatibility.
- Tests must use filesystem and MinIO system boundaries, not in-memory storage.

## Requirements

### Functional Requirements

- **FR-001**: `packages/object-store` MUST export an `ArtifactStore` interface with put, get, stat, delete, and URI formatting behavior.
- **FR-002**: The local adapter MUST store bytes under a configured filesystem root and reject path traversal.
- **FR-003**: The S3 adapter MUST use AWS SDK v3 and support MinIO-compatible endpoint, region, bucket, and credentials.
- **FR-004**: Adapter write results MUST include storage URI, storage key, content type, byte length, and SHA-256 hash for DB metadata consumers.
- **FR-005**: Config helpers MUST report missing S3/local settings without exposing secret values.
- **FR-006**: Tests MUST cover local adapter behavior, S3/MinIO round-trip behavior, missing-object behavior, and incomplete config rejection.
- **FR-007**: `packages/object-store/README.md` MUST list current code files, business logic, dependencies, and consumers.

### Key Entities

- **ArtifactStore**: Storage boundary for artifact byte operations.
- **ArtifactObject**: Read result containing artifact bytes and metadata.
- **ArtifactReference**: Opaque reference data that DB-owned metadata rows can persist.
- **LocalArtifactStore**: Development filesystem adapter.
- **S3ArtifactStore**: MinIO/S3-compatible adapter.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Local adapter tests pass without in-memory storage shortcuts.
- **SC-002**: S3 adapter integration tests pass against repository-owned MinIO.
- **SC-003**: `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-004**: Scans show no internal mock/fake storage implementation or object-store-owned DB metadata writes.

## Assumptions

- Task 4 does not implement source import repositories or retention cleanup workflows.
- Task 4 may add AWS SDK v3 dependencies to `packages/object-store`.
- The local MinIO bucket is configured by `.env.local` and `docker compose --profile setup up minio-init`.
