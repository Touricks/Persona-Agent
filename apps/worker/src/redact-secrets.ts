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

// Detects known credential/header fields that must not be persisted in a trace. The "token" alternative
// uses a negative lookahead for a trailing "s" so SINGULAR credential tokens stay redacted
// (access_token, refresh_token, session_token, id_token, csrf_token, bare token) while PLURAL usage
// counts stay readable (input_tokens, output_tokens, total_tokens, *_tokens_details and their nested
// *_tokens sub-fields). Usage counts carry no secret material; redacting them made ark response.usage
// unreadable in the payload view (093). The other alternatives (authorization/api_key/secret/password/
// bearer) never collide with the plural token-usage keys.
export function isSecretKey(key: string): boolean {
  return /authorization|api[_-]?key|token(?!s)|secret|password|bearer/iu.test(key);
}
