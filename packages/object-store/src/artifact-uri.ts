// Shared ArtifactStore URI, key, and byte helpers.
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { ArtifactKeyError } from "./errors";
import type { ArtifactBody } from "./types";

export const defaultContentType = "application/octet-stream";

// Normalizes an artifact key and rejects absolute paths, traversal, and empty path segments.
export function normalizeArtifactKey(key: string): string {
  if (key.length === 0 || key.trim() !== key || key.startsWith("/") || key.includes("\\") || key.includes("\0")) {
    throw new ArtifactKeyError("Artifact key must be a relative slash-delimited path");
  }

  const segments = key.split("/");
  if (segments.some((segment) => segment.length === 0 || segment === "." || segment === "..")) {
    throw new ArtifactKeyError("Artifact key contains an unsafe path segment");
  }

  return segments.join("/");
}

// Formats a local adapter URI from a normalized storage key.
export function formatLocalArtifactUri(uriPrefix: string, key: string): string {
  return `${uriPrefix.replace(/\/+$/, "")}/${normalizeArtifactKey(key)}`;
}

// Formats an S3 URI from a bucket and normalized storage key.
export function formatS3ArtifactUri(bucket: string, key: string): string {
  return `s3://${bucket}/${normalizeArtifactKey(key)}`;
}

// Converts accepted artifact body input into bytes.
export function toArtifactBytes(body: ArtifactBody): Uint8Array {
  if (typeof body === "string") {
    return new TextEncoder().encode(body);
  }

  return body;
}

// Computes the lowercase SHA-256 digest for artifact bytes.
export function sha256Hex(body: Uint8Array): string {
  return createHash("sha256").update(body).digest("hex");
}

// Concatenates byte chunks returned by adapter read streams.
export function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}
