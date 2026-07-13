// MinIO-compatible S3 ArtifactStore adapter using AWS SDK v3.
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
  type GetObjectCommandOutput
} from "@aws-sdk/client-s3";
import { Buffer } from "node:buffer";
import {
  concatBytes,
  defaultContentType,
  formatS3ArtifactUri,
  normalizeArtifactKey,
  sha256Hex,
  toArtifactBytes
} from "./artifact-uri";
import { ArtifactImmutableCollisionError, ArtifactNotFoundError } from "./errors";
import type {
  ArtifactObject,
  ArtifactReference,
  ArtifactStore,
  PutArtifactInput,
  PutIfAbsentArtifactResult,
  S3ArtifactStoreConfig
} from "./types";

export class S3ArtifactStore implements ArtifactStore {
  private readonly client: S3Client;
  private readonly config: Required<S3ArtifactStoreConfig>;

  // Creates an S3 adapter configured for MinIO-compatible path-style access.
  constructor(config: S3ArtifactStoreConfig) {
    this.config = {
      ...config,
      forcePathStyle: config.forcePathStyle ?? true
    };
    this.client = new S3Client({
      endpoint: this.config.endpoint,
      region: this.config.region,
      forcePathStyle: this.config.forcePathStyle,
      credentials: {
        accessKeyId: this.config.accessKeyId,
        secretAccessKey: this.config.secretAccessKey
      }
    });
  }

  // Ensures the configured bucket exists so artifact writes do not depend on an external
  // provisioning step (replaces the docker-compose minio-init container). Idempotent and safe
  // to call on every boot: a HeadBucket hit on an existing bucket needs read-only access, so the
  // normal production path (bucket pre-provisioned by IaC) never requires CreateBucket permission.
  async ensureBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.config.bucket }));
      return;
    } catch (error) {
      if (!isBucketMissingError(error)) {
        throw error;
      }
    }

    try {
      await this.client.send(new CreateBucketCommand({ Bucket: this.config.bucket }));
    } catch (error) {
      // A concurrent boot may have created the bucket between our HeadBucket and CreateBucket.
      if (!isBucketAlreadyOwnedError(error)) {
        throw error;
      }
    }
  }

  // Writes artifact bytes and returns reference metadata for DB-owned rows.
  async put(input: PutArtifactInput): Promise<ArtifactReference> {
    const key = normalizeArtifactKey(input.key);
    const body = toArtifactBytes(input.body);
    const contentType = input.contentType ?? defaultContentType;
    const sha256 = sha256Hex(body);

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: Buffer.from(body),
        ContentType: contentType,
        Metadata: { sha256 }
      })
    );

    return {
      storageUri: this.uriForKey(key),
      storageKey: key,
      contentType,
      byteLength: body.byteLength,
      sha256
    };
  }

  // Creates an immutable object with S3's conditional If-None-Match write. A 412 race is a normal
  // resume path only when the already-stored bytes verify to the exact same SHA-256.
  async putIfAbsent(input: PutArtifactInput): Promise<PutIfAbsentArtifactResult> {
    const key = normalizeArtifactKey(input.key);
    const body = toArtifactBytes(input.body);
    const contentType = input.contentType ?? defaultContentType;
    const sha256 = sha256Hex(body);
    const expected: ArtifactReference = {
      storageUri: this.uriForKey(key),
      storageKey: key,
      contentType,
      byteLength: body.byteLength,
      sha256
    };

    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
          Body: Buffer.from(body),
          ContentType: contentType,
          Metadata: { sha256 },
          IfNoneMatch: "*"
        })
      );
      return { disposition: "created", reference: expected };
    } catch (error) {
      if (!isS3PreconditionFailed(error)) {
        throw error;
      }
      const existing = await this.get(key);
      if (existing.reference.sha256 !== expected.sha256 || existing.reference.byteLength !== expected.byteLength) {
        throw new ArtifactImmutableCollisionError(key, expected.sha256, existing.reference.sha256);
      }
      return { disposition: "exists", reference: existing.reference };
    }
  }

  // Reads artifact bytes and reference metadata by key.
  async get(key: string): Promise<ArtifactObject> {
    const normalizedKey = normalizeArtifactKey(key);

    try {
      const result = await this.client.send(
        new GetObjectCommand({
          Bucket: this.config.bucket,
          Key: normalizedKey
        })
      );
      const body = await collectBodyBytes(result.Body);

      const reference: ArtifactReference = {
        storageUri: this.uriForKey(normalizedKey),
        storageKey: normalizedKey,
        contentType: result.ContentType ?? defaultContentType,
        byteLength: body.byteLength,
        sha256: sha256Hex(body)
      };
      if (result.LastModified !== undefined) {
        reference.updatedAt = result.LastModified;
      }

      return {
        body,
        reference
      };
    } catch (error) {
      if (isS3NotFoundError(error)) {
        throw new ArtifactNotFoundError(normalizedKey);
      }
      throw error;
    }
  }

  // Reads artifact reference metadata without returning artifact bytes.
  async stat(key: string): Promise<ArtifactReference> {
    const normalizedKey = normalizeArtifactKey(key);

    try {
      const result = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.config.bucket,
          Key: normalizedKey
        })
      );

      const reference: ArtifactReference = {
        storageUri: this.uriForKey(normalizedKey),
        storageKey: normalizedKey,
        contentType: result.ContentType ?? defaultContentType,
        byteLength: result.ContentLength ?? 0,
        sha256: result.Metadata?.sha256 ?? ""
      };
      if (result.LastModified !== undefined) {
        reference.updatedAt = result.LastModified;
      }

      return reference;
    } catch (error) {
      if (isS3NotFoundError(error)) {
        throw new ArtifactNotFoundError(normalizedKey);
      }
      throw error;
    }
  }

  // Deletes an artifact object when it exists.
  async delete(key: string): Promise<void> {
    const normalizedKey = normalizeArtifactKey(key);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.config.bucket,
        Key: normalizedKey
      })
    );
  }

  // Formats the opaque S3 storage URI for a key.
  uriForKey(key: string): string {
    return formatS3ArtifactUri(this.config.bucket, key);
  }

  // Releases SDK resources owned by this adapter instance.
  destroy(): void {
    this.client.destroy();
  }
}

// Collects bytes from the AWS SDK body type used by Node runtimes.
async function collectBodyBytes(body: GetObjectCommandOutput["Body"]): Promise<Uint8Array> {
  if (body === undefined) {
    return new Uint8Array();
  }

  const transformableBody = body as { transformToByteArray?: () => Promise<Uint8Array> };
  if (typeof transformableBody.transformToByteArray === "function") {
    return await transformableBody.transformToByteArray();
  }

  const chunks: Uint8Array[] = [];
  for await (const chunk of body as AsyncIterable<Uint8Array | Buffer | string>) {
    chunks.push(typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk);
  }

  return concatBytes(chunks);
}

// Maps S3 and MinIO missing-object errors to ArtifactNotFoundError.
function isS3NotFoundError(error: unknown): boolean {
  if (error instanceof NoSuchKey) {
    return true;
  }

  if (typeof error !== "object" || error === null) {
    return false;
  }

  const candidate = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return candidate.name === "NoSuchKey" || candidate.name === "NotFound" || candidate.$metadata?.httpStatusCode === 404;
}

function isS3PreconditionFailed(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const candidate = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return candidate.name === "PreconditionFailed" || candidate.$metadata?.httpStatusCode === 412;
}

// Detects a missing-bucket HeadBucket error (S3 and MinIO surface 404 as NotFound/NoSuchBucket).
function isBucketMissingError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const candidate = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return candidate.name === "NotFound" || candidate.name === "NoSuchBucket" || candidate.$metadata?.httpStatusCode === 404;
}

// Detects a CreateBucket race where the bucket already exists and is owned by this account.
function isBucketAlreadyOwnedError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const candidate = error as { name?: string };
  return candidate.name === "BucketAlreadyOwnedByYou" || candidate.name === "BucketAlreadyExists";
}
