export const repositoryErrorCodes = ["not_found", "conflict", "validation", "storage_unavailable"] as const;

export type RepositoryErrorCode = (typeof repositoryErrorCodes)[number];

export class RepositoryError extends Error {
  constructor(
    readonly code: RepositoryErrorCode,
    message: string,
    readonly cause?: unknown
  ) {
    super(message);
    this.name = "RepositoryError";
  }
}

export function createRepositoryError(
  code: RepositoryErrorCode,
  message: string,
  cause?: unknown
): RepositoryError {
  return new RepositoryError(code, message, cause);
}
