// Shared recursive secret redaction for worker-side model-call traces (local JSONL + 087-A ArtifactStore
// payloads). Extracted so both trace sinks apply byte-identical credential/header scrubbing.

// Redacts secret-looking fields recursively before any trace output.
export function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item));
  }
  if (value === null || typeof value !== "object") {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, rawValue]) => [
      key,
      isSecretKey(key) ? "[REDACTED]" : redactSecrets(rawValue)
    ])
  );
}

// Detects known credential/header fields that must not be persisted in a trace.
export function isSecretKey(key: string): boolean {
  return /authorization|api[_-]?key|token|secret|password|bearer/iu.test(key);
}
