export function redactProjectWorkspaceValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactProjectWorkspaceValue(item));
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [
      key,
      isSensitiveKey(key) ? "[redacted]" : redactProjectWorkspaceValue(nested)
    ])
  );
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[-_]/g, "");
  return (
    normalized === "authorization" ||
    normalized === "apikey" ||
    normalized === "token" ||
    normalized === "secret" ||
    normalized === "password" ||
    normalized === "credential" ||
    normalized === "credentials" ||
    normalized.includes("credential")
  );
}
