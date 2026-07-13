// Local filesystem ArtifactStore adapter for development and integration slices.
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import {
  defaultContentType,
  formatLocalArtifactUri,
  normalizeArtifactKey,
  sha256Hex,
  toArtifactBytes
} from "./artifact-uri";
import { ArtifactImmutableCollisionError, ArtifactNotFoundError } from "./errors";
import type {
  ArtifactObject,
  ArtifactReference,
  ArtifactStore,
  LocalArtifactStoreConfig,
  PutArtifactInput,
  PutIfAbsentArtifactResult
} from "./types";

interface LocalMetadataFile {
  contentType: string;
  byteLength: number;
  sha256: string;
  updatedAt: string;
}

export class LocalArtifactStore implements ArtifactStore {
  private readonly rootDir: string;
  private readonly metadataRootDir: string;
  private readonly uriPrefix: string;

  // Creates a local adapter rooted at a configured filesystem directory.
  constructor(config: LocalArtifactStoreConfig) {
    this.rootDir = resolve(config.rootDir);
    this.metadataRootDir = resolve(this.rootDir, ".artifact-store-metadata");
    this.uriPrefix = config.uriPrefix ?? "artifact://local";
  }

  // Writes artifact bytes and local object metadata under the configured root.
  async put(input: PutArtifactInput): Promise<ArtifactReference> {
    const key = normalizeArtifactKey(input.key);
    const body = toArtifactBytes(input.body);
    const contentType = input.contentType ?? defaultContentType;
    const reference = this.buildReference(key, body, contentType);

    await mkdir(dirname(this.objectPathForKey(key)), { recursive: true });
    await mkdir(dirname(this.metadataPathForKey(key)), { recursive: true });
    await writeFile(this.objectPathForKey(key), body);
    await writeFile(
      this.metadataPathForKey(key),
      JSON.stringify(
        {
          contentType: reference.contentType,
          byteLength: reference.byteLength,
          sha256: reference.sha256,
          updatedAt: new Date().toISOString()
        } satisfies LocalMetadataFile,
        null,
        2
      )
    );

    return reference;
  }

  // Atomically creates a local object when absent. A concurrent/existing object is accepted only after
  // its bytes and checksum match the requested immutable body; it is never overwritten.
  async putIfAbsent(input: PutArtifactInput): Promise<PutIfAbsentArtifactResult> {
    const key = normalizeArtifactKey(input.key);
    const body = toArtifactBytes(input.body);
    const contentType = input.contentType ?? defaultContentType;
    const reference = this.buildReference(key, body, contentType);

    await mkdir(dirname(this.objectPathForKey(key)), { recursive: true });
    await mkdir(dirname(this.metadataPathForKey(key)), { recursive: true });
    try {
      await writeFile(this.objectPathForKey(key), body, { flag: "wx" });
      await writeFile(
        this.metadataPathForKey(key),
        JSON.stringify(
          {
            contentType: reference.contentType,
            byteLength: reference.byteLength,
            sha256: reference.sha256,
            updatedAt: new Date().toISOString()
          } satisfies LocalMetadataFile,
          null,
          2
        )
      );
      return { disposition: "created", reference };
    } catch (error) {
      if (!isNodeAlreadyExistsError(error)) {
        throw error;
      }
      return { disposition: "exists", reference: await this.assertExistingMatches(key, reference) };
    }
  }

  // Reads artifact bytes and reference metadata by key.
  async get(key: string): Promise<ArtifactObject> {
    const normalizedKey = normalizeArtifactKey(key);
    const body = await this.readObjectBytes(normalizedKey);
    const reference = await this.stat(normalizedKey);

    return { reference, body };
  }

  // Reads artifact reference metadata without returning artifact bytes.
  async stat(key: string): Promise<ArtifactReference> {
    const normalizedKey = normalizeArtifactKey(key);
    const body = await this.readObjectBytes(normalizedKey);
    const metadata = await this.readMetadata(normalizedKey);
    const fileStat = await stat(this.objectPathForKey(normalizedKey));

    return {
      storageUri: this.uriForKey(normalizedKey),
      storageKey: normalizedKey,
      contentType: metadata?.contentType ?? defaultContentType,
      byteLength: metadata?.byteLength ?? body.byteLength,
      sha256: metadata?.sha256 ?? sha256Hex(body),
      updatedAt: metadata?.updatedAt !== undefined ? new Date(metadata.updatedAt) : fileStat.mtime
    };
  }

  // Deletes artifact bytes and local object metadata when present.
  async delete(key: string): Promise<void> {
    const normalizedKey = normalizeArtifactKey(key);
    await rm(this.objectPathForKey(normalizedKey), { force: true });
    await rm(this.metadataPathForKey(normalizedKey), { force: true });
  }

  // Formats the opaque local storage URI for a key.
  uriForKey(key: string): string {
    return formatLocalArtifactUri(this.uriPrefix, key);
  }

  // Builds the DB-persistable object reference returned after a successful write.
  private buildReference(key: string, body: Uint8Array, contentType: string): ArtifactReference {
    return {
      storageUri: this.uriForKey(key),
      storageKey: key,
      contentType,
      byteLength: body.byteLength,
      sha256: sha256Hex(body)
    };
  }

  // Reads the existing bytes instead of trusting sidecar metadata alone, which makes immutable retry
  // verification resilient to a crash between object creation and metadata write.
  private async assertExistingMatches(key: string, expected: ArtifactReference): Promise<ArtifactReference> {
    const existing = await this.get(key);
    const observedSha256 = sha256Hex(existing.body);
    if (observedSha256 !== expected.sha256 || existing.body.byteLength !== expected.byteLength) {
      throw new ArtifactImmutableCollisionError(key, expected.sha256, observedSha256);
    }
    return { ...existing.reference, sha256: observedSha256, byteLength: existing.body.byteLength };
  }

  // Resolves a storage key inside the object root and rejects escapes defensively.
  private objectPathForKey(key: string): string {
    return this.safeResolve(this.rootDir, key);
  }

  // Resolves a storage key inside the local metadata root and rejects escapes defensively.
  private metadataPathForKey(key: string): string {
    return this.safeResolve(this.metadataRootDir, `${key}.json`);
  }

  // Resolves a relative key below a root directory.
  private safeResolve(rootDir: string, key: string): string {
    const resolved = resolve(rootDir, normalizeArtifactKey(key));
    if (resolved !== rootDir && !resolved.startsWith(`${rootDir}${sep}`)) {
      throw new ArtifactNotFoundError(key);
    }
    return resolved;
  }

  // Reads an object file or converts ENOENT into a typed not-found error.
  private async readObjectBytes(key: string): Promise<Uint8Array> {
    try {
      return await readFile(this.objectPathForKey(key));
    } catch (error) {
      if (isNodeNotFoundError(error)) {
        throw new ArtifactNotFoundError(key);
      }
      throw error;
    }
  }

  // Reads local metadata when present; missing metadata falls back to object bytes.
  private async readMetadata(key: string): Promise<LocalMetadataFile | undefined> {
    try {
      return JSON.parse(await readFile(this.metadataPathForKey(key), "utf8")) as LocalMetadataFile;
    } catch (error) {
      if (isNodeNotFoundError(error)) {
        return undefined;
      }
      throw error;
    }
  }
}

// Detects Node filesystem ENOENT errors.
function isNodeNotFoundError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isNodeAlreadyExistsError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";
}
