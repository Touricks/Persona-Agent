// Shared ADR-022 model-call redaction. Both API and worker capture paths use this module so a
// workspace-owned provider call cannot receive weaker persistence scrubbing because it originated
// from a different runtime.

// Redacts secret-looking fields recursively before any durable model-call record is built.
export function redactSecrets(value: unknown): unknown {
  return redactSecretsAtPath(value, []);
}

function redactSecretsAtPath(value: unknown, path: readonly string[]): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSecretsAtPath(item, path));
  }
  if (typeof value === "string") {
    return redactSecretText(value);
  }
  if (value === null || typeof value !== "object") {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, rawValue]) => {
      const nextPath = [...path, key];
      if (isUsageContainerKey(key) || (isWithinUsage(path) && isUsageDetailContainerKey(key))) {
        return [key, redactSecretsAtPath(rawValue, nextPath)];
      }
      if (isAllowedNumericField(path, key, rawValue)) {
        return [key, rawValue];
      }
      return [key, isSecretKey(key) ? "[REDACTED]" : redactSecretsAtPath(rawValue, nextPath)];
    })
  );
}

// Adds configured secret-value removal to key-name, connection, and header scrubbing. Values are used
// only as replacement needles; callers must never log this configuration map or a raw provider payload.
export function createModelCallRedactor(env: Record<string, string | undefined> = process.env): (value: unknown) => unknown {
  const configuredSecrets = Object.entries(env)
    .filter(([key, value]) => value !== undefined && value.length >= 4 && isConfiguredSecretKey(key))
    .map(([, value]) => value as string)
    .sort((left, right) => right.length - left.length);

  return (value: unknown): unknown => redactConfiguredSecretValues(
    redactSecrets(redactConfiguredSecretObjectKeys(value, configuredSecrets)),
    configuredSecrets
  );
}

// Redacts credential-bearing text embedded in an error/message field. Object-key redaction alone is not
// enough for transport diagnostics such as `DATABASE_URL=...` or `MINIO_ROOT_PASSWORD=...`.
export function redactSecretText(value: string): string {
  if (!value.includes("=") && !value.includes(":") && !value.includes("://") && !value.includes("Bearer ")) {
    return value;
  }

  return value
    .replace(/\bBearer\s+[^\s,;]+/giu, "Bearer [REDACTED]")
    .replace(
      /(["']?(?:authorization|proxy-authorization|cookie|set-cookie|x-api-key|api[_-]?key|apiKey|access[_-]?tokens?|refresh[_-]?tokens?|session[_-]?tokens?|id[_-]?tokens?|client_secret|secret|password|tokens?|bearer|TEXT_API_KEY|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|MINIO_ROOT_USER|MINIO_ROOT_PASSWORD|accessKeyId|secretAccessKey|(?:DATABASE|POSTGRES(?:QL)?|REDIS|MYSQL|MONGO(?:DB)?|AMQP)_URL)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}\]]+)/giu,
      "$1[REDACTED]"
    )
    .replace(
      /(\b[A-Z][A-Z0-9_]{0,64}_(?:API_?KEY|SECRET|TOKENS?|PASSWORD|COOKIE)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}\]]+)/gu,
      "$1[REDACTED]"
    )
    .replace(/\b(?:postgres(?:ql)?|redis(?:s)?|mysql(?:s)?|mongodb(?:\+srv)?|amqp(?:s)?):\/\/[^\s'"<>]+/giu, "[REDACTED_CONNECTION_URL]")
    .replace(/\b(?:https?|wss?|ftp|s3|ssh):\/\/[^/\s:@]+(?::[^@\s/]*)?@[^\s'"<>]+/giu, "[REDACTED_CREDENTIAL_URL]")
    .replace(/\bdata:[^\s,;]+(?:;base64)?,[^\s]+/giu, "[REDACTED_DATA_URL]");
}

// Token-shaped keys are credentials by default. `redactSecretsAtPath` narrowly bypasses this default
// only for known numeric counters inside an explicit usage container and known numeric model
// parameters. A key-only predicate cannot prove either safe path, so it deliberately returns true for
// tokenUsage, plural OAuth aliases, and maxOutputTokens.
export function isSecretKey(key: string): boolean {
  return /authorization|api[_-]?key|tokens?|secret|password|bearer|cookie|credential|connection(?:string)?|dsn|environment|env(?:ironment)?|aws[_-]?(?:access[_-]?key(?:[_-]?id)?|secret[_-]?access[_-]?key)|accessKeyId|secretAccessKey|minio[_-]?root[_-]?(?:user|password)/iu.test(key);
}

const usageCounterKeys = new Set([
  "inputtokens",
  "cachedinputtokens",
  "outputtokens",
  "reasoningtokens",
  "totaltokens",
  "cachedtokens"
]);

function isUsageContainerKey(key: string): boolean {
  const normalized = normalizeKey(key);
  return normalized === "usage" || normalized === "tokenusage";
}

function isUsageDetailContainerKey(key: string): boolean {
  const normalized = normalizeKey(key);
  return normalized === "inputtokensdetails" || normalized === "outputtokensdetails";
}

function isWithinUsage(path: readonly string[]): boolean {
  return path.some((segment) => isUsageContainerKey(segment));
}

function isAllowedNumericField(path: readonly string[], key: string, value: unknown): boolean {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return false;
  }
  const normalized = normalizeKey(key);
  if (isWithinUsage(path) && usageCounterKeys.has(normalized)) {
    return true;
  }
  return path.at(-1) === "parameters" && normalized === "maxoutputtokens";
}

function normalizeKey(key: string): string {
  return key.replace(/[_-]/gu, "").toLowerCase();
}

function isConfiguredSecretKey(key: string): boolean {
  return isSecretKey(key) || /(?:database|postgres(?:ql)?|redis|mysql|mongo(?:db)?|amqp)_url$/iu.test(key);
}

function redactConfiguredSecretObjectKeys(value: unknown, configuredSecrets: readonly string[]): unknown {
  if (configuredSecrets.length === 0) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactConfiguredSecretObjectKeys(item, configuredSecrets));
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  const allocatedKeys = new Set(entries.map(([key]) => key));
  let nextPlaceholder = 1;
  return Object.fromEntries(entries.map(([key, item]) => {
    let redactedKey = key;
    if (configuredSecrets.some((secret) => key.includes(secret))) {
      do {
        redactedKey = `[REDACTED_KEY_${nextPlaceholder}]`;
        nextPlaceholder += 1;
      } while (allocatedKeys.has(redactedKey));
      allocatedKeys.add(redactedKey);
    }
    return [redactedKey, redactConfiguredSecretObjectKeys(item, configuredSecrets)];
  }));
}

function redactConfiguredSecretValues(value: unknown, configuredSecrets: readonly string[]): unknown {
  if (configuredSecrets.length === 0) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactConfiguredSecretValues(item, configuredSecrets));
  }
  if (typeof value === "string") {
    return configuredSecrets.reduce((redacted, secret) => redacted.replaceAll(secret, "[REDACTED]"), value);
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  const allocatedKeys = new Set(entries.map(([key]) => key));
  let nextPlaceholder = 1;
  return Object.fromEntries(
    entries.map(([key, item]) => {
      let redactedKey = key;
      if (configuredSecrets.some((secret) => key.includes(secret))) {
        do {
          redactedKey = `[REDACTED_KEY_${nextPlaceholder}]`;
          nextPlaceholder += 1;
        } while (allocatedKeys.has(redactedKey));
        allocatedKeys.add(redactedKey);
      }
      return [redactedKey, redactConfiguredSecretValues(item, configuredSecrets)];
    })
  );
}
