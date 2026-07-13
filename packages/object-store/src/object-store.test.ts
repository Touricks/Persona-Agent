// ArtifactStore boundary tests for local filesystem and MinIO-compatible storage.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { ArtifactConfigError, ArtifactImmutableCollisionError, ArtifactKeyError, ArtifactNotFoundError } from "./errors";
import { loadS3ArtifactStoreConfig, resolveArtifactStoreDriver } from "./config";
import { LocalArtifactStore } from "./local-artifact-store";
import { S3ArtifactStore } from "./s3-artifact-store";

const temporaryDirectories: string[] = [];

// Loads root .env.local values for integration tests without printing them.
function loadEnvLocalForTests(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env };
  const candidatePaths = [join(process.cwd(), ".env.local"), join(process.cwd(), "../../.env.local")];
  const envPath = candidatePaths.find((candidatePath) => existsSync(candidatePath));

  if (envPath === undefined) {
    return env;
  }

  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#") || !trimmed.includes("=")) {
      continue;
    }

    const [key, ...valueParts] = trimmed.split("=");
    if (key !== undefined && env[key] === undefined) {
      env[key] = valueParts.join("=").replace(/^['"]|['"]$/g, "");
    }
  }

  return env;
}

// Encodes readable test content as bytes.
function bytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

// Calculates the digest expected from adapter write results.
function sha256Hex(body: Uint8Array): string {
  return createHash("sha256").update(body).digest("hex");
}

// Creates and tracks a temporary artifact root for local adapter tests.
async function createTempRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "persona-artifacts-"));
  temporaryDirectories.push(root);
  return root;
}

// Removes temporary local adapter roots after each test.
afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("local adapter writes, reads, stats, and deletes artifact bytes", async () => {
  const rootDir = await createTempRoot();
  const store = new LocalArtifactStore({ rootDir });
  const body = bytes("persona artifact content");
  const key = "workspaces/ws_1/sources/source_1/raw.txt";

  const reference = await store.put({ key, body, contentType: "text/plain" });

  expect(reference).toMatchObject({
    storageUri: `artifact://local/${key}`,
    storageKey: key,
    contentType: "text/plain",
    byteLength: body.byteLength,
    sha256: sha256Hex(body)
  });

  const stat = await store.stat(key);
  expect(stat).toMatchObject(reference);

  const object = await store.get(key);
  expect(new TextDecoder().decode(object.body)).toBe("persona artifact content");
  expect(object.reference).toMatchObject(reference);

  await store.delete(key);
  await expect(store.get(key)).rejects.toBeInstanceOf(ArtifactNotFoundError);
});

test("local adapter rejects keys that escape the configured root", async () => {
  const rootDir = await createTempRoot();
  const store = new LocalArtifactStore({ rootDir });

  for (const key of ["../escape.txt", "/absolute.txt", "a/../../b.txt", "a//b.txt", ""]) {
    await expect(store.put({ key, body: bytes("blocked") })).rejects.toBeInstanceOf(ArtifactKeyError);
  }
});

test("local immutable putIfAbsent serializes concurrent same-body creation and rejects a different body", async () => {
  const rootDir = await createTempRoot();
  const store = new LocalArtifactStore({ rootDir });
  const key = "workspace_1/trace/model-calls/call_1.json";
  const body = bytes('{"input":"prompt","output":"reply"}');
  const results = await Promise.all([
    store.putIfAbsent({ key, body, contentType: "application/json" }),
    store.putIfAbsent({ key, body, contentType: "application/json" })
  ]);

  expect(results.map((result) => result.disposition).sort()).toEqual(["created", "exists"]);
  expect(results[0]?.reference.sha256).toBe(sha256Hex(body));
  await expect(store.putIfAbsent({ key, body: bytes('{"different":true}') })).rejects.toBeInstanceOf(ArtifactImmutableCollisionError);
  expect(new TextDecoder().decode((await store.get(key)).body)).toBe('{"input":"prompt","output":"reply"}');
});

test("resolveArtifactStoreDriver maps explicit driver values", () => {
  expect(resolveArtifactStoreDriver({ ARTIFACT_STORE_DRIVER: "local" })).toBe("local");
  expect(resolveArtifactStoreDriver({ ARTIFACT_STORE_DRIVER: "minio" })).toBe("s3");
  expect(resolveArtifactStoreDriver({ ARTIFACT_STORE_DRIVER: "s3" })).toBe("s3");
  expect(resolveArtifactStoreDriver({ ARTIFACT_STORE_DRIVER: "  MinIO  " })).toBe("s3");
});

test("resolveArtifactStoreDriver falls back to legacy S3_* detection when unset", () => {
  expect(resolveArtifactStoreDriver({})).toBe("local");
  expect(resolveArtifactStoreDriver({ ARTIFACT_STORE_DRIVER: "" })).toBe("local");
  expect(resolveArtifactStoreDriver({ S3_ENDPOINT: "http://localhost:9000" })).toBe("s3");
});

test("resolveArtifactStoreDriver rejects an unknown driver value", () => {
  expect(() => resolveArtifactStoreDriver({ ARTIFACT_STORE_DRIVER: "gcs" })).toThrow(ArtifactConfigError);
});

test("S3 config helper rejects incomplete configuration without secret values", () => {
  expect(() =>
    loadS3ArtifactStoreConfig({
      S3_ENDPOINT: "http://localhost:9000",
      S3_BUCKET: "persona-memory-local"
    })
  ).toThrow(ArtifactConfigError);
});

test("S3 adapter round-trips artifact bytes through the configured MinIO bucket", async () => {
  const config = loadS3ArtifactStoreConfig(loadEnvLocalForTests());
  const store = new S3ArtifactStore(config);
  const key = `vitest/${randomUUID()}/normalized.json`;
  const body = bytes(JSON.stringify({ source: "upload", status: "normalized" }));

  // Self-provision the bucket so this integration test does not depend on an external init step.
  await store.ensureBucket();

  try {
    const reference = await store.put({ key, body, contentType: "application/json" });

    expect(reference).toMatchObject({
      storageUri: `s3://${config.bucket}/${key}`,
      storageKey: key,
      contentType: "application/json",
      byteLength: body.byteLength,
      sha256: sha256Hex(body)
    });

    const stat = await store.stat(key);
    expect(stat).toMatchObject(reference);

    const object = await store.get(key);
    expect(new TextDecoder().decode(object.body)).toBe(new TextDecoder().decode(body));
    expect(object.reference).toMatchObject(reference);
  } finally {
    await store.delete(key);
  }

  await expect(store.get(key)).rejects.toBeInstanceOf(ArtifactNotFoundError);
  store.destroy();
});

test("S3 immutable putIfAbsent resumes matching bytes and preserves a colliding existing generation", async () => {
  const config = loadS3ArtifactStoreConfig(loadEnvLocalForTests());
  const store = new S3ArtifactStore(config);
  const key = `vitest/${randomUUID()}/events.generations/epoch-7.json`;
  const body = bytes('{"events":[{"modelCallId":"call_1"}]}');
  await store.ensureBucket();

  try {
    const first = await store.putIfAbsent({ key, body, contentType: "application/json" });
    const resumed = await store.putIfAbsent({ key, body, contentType: "application/json" });
    expect(first.disposition).toBe("created");
    expect(resumed.disposition).toBe("exists");
    await expect(store.putIfAbsent({ key, body: bytes('{"events":[]}') })).rejects.toBeInstanceOf(ArtifactImmutableCollisionError);
    expect(new TextDecoder().decode((await store.get(key)).body)).toBe('{"events":[{"modelCallId":"call_1"}]}');
  } finally {
    await store.delete(key);
    store.destroy();
  }
});

test("artifact references leave product metadata ownership outside object-store", async () => {
  const rootDir = await createTempRoot();
  const store = new LocalArtifactStore({ rootDir });
  const reference = await store.put({ key: "traces/run_1/output.json", body: bytes("{}") });

  expect(Object.keys(reference).sort()).toEqual(["byteLength", "contentType", "sha256", "storageKey", "storageUri"]);
});
