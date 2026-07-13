// Typed ArtifactStore errors for configuration, key validation, and missing objects.
export class ArtifactStoreError extends Error {
  // Creates a base storage-boundary error with a stable error name.
  constructor(message: string) {
    super(message);
    this.name = "ArtifactStoreError";
  }
}

export class ArtifactConfigError extends ArtifactStoreError {
  // Creates a configuration error without including secret values.
  constructor(message: string) {
    super(message);
    this.name = "ArtifactConfigError";
  }
}

export class ArtifactKeyError extends ArtifactStoreError {
  // Creates a validation error for unsafe or invalid artifact keys.
  constructor(message: string) {
    super(message);
    this.name = "ArtifactKeyError";
  }
}

export class ArtifactNotFoundError extends ArtifactStoreError {
  // Creates a not-found error tied to the normalized artifact key.
  constructor(key: string) {
    super(`Artifact not found: ${key}`);
    this.name = "ArtifactNotFoundError";
  }
}

// Raised when an immutable key already contains bytes different from the caller's requested body.
// The key is safe to report to a server-side operator; callers must never try to overwrite it.
export class ArtifactImmutableCollisionError extends ArtifactStoreError {
  constructor(key: string, expectedSha256: string, observedSha256: string) {
    super(`Immutable artifact collision for ${key}: expected ${expectedSha256}, observed ${observedSha256}`);
    this.name = "ArtifactImmutableCollisionError";
  }
}

// Detects the typed not-found error without leaking adapter-specific details.
export function isArtifactNotFoundError(error: unknown): error is ArtifactNotFoundError {
  return error instanceof ArtifactNotFoundError;
}
