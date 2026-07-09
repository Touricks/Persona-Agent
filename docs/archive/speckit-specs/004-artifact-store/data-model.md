# Data Model: ArtifactStore and MinIO-Compatible Storage

## ArtifactReference

- `storageUri`: opaque URI persisted by DB-owned metadata rows.
- `storageKey`: normalized object key within the adapter namespace.
- `contentType`: media type when known.
- `byteLength`: number of bytes written.
- `sha256`: lowercase SHA-256 hex digest of stored bytes.
- `updatedAt`: optional object-store timestamp for stat/read responses.

## ArtifactObject

- `reference`: `ArtifactReference`.
- `body`: bytes returned as `Uint8Array`.

## ArtifactStore

- `put(input)`: writes bytes and returns `ArtifactReference`.
- `get(key)`: reads bytes and metadata or raises not-found.
- `stat(key)`: reads metadata without returning bytes or raises not-found.
- `delete(key)`: deletes an object if it exists.
- `uriForKey(key)`: formats an opaque storage URI.

## LocalArtifactStoreConfig

- `rootDir`: filesystem directory root.
- `uriPrefix`: defaults to `artifact://local`.

## S3ArtifactStoreConfig

- `endpoint`: MinIO/S3-compatible endpoint.
- `region`: S3 region.
- `bucket`: bucket name.
- `accessKeyId`: access key id.
- `secretAccessKey`: secret access key.
- `forcePathStyle`: defaults to `true` for MinIO.

## Boundary Rules

- Object-store adapters own bytes only.
- `source_documents.storage_uri`, `source_manifest`, retention policy, lifecycle status, and purge decisions remain DB/repository concerns.
- Adapter delete primitives do not decide whether a source, trace, or workspace should be purged.
