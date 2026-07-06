// Environment configuration helpers for local and MinIO-compatible ArtifactStore adapters.
import { join } from "node:path";
import { ArtifactConfigError } from "./errors";
import type { ArtifactStoreDriver, LocalArtifactStoreConfig, S3ArtifactStoreConfig } from "./types";

type Env = Record<string, string | undefined>;

const s3SelectorKeys = ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;

// Resolves the artifact store backend from the explicit ARTIFACT_STORE_DRIVER switch.
// Values: "local" -> filesystem adapter; "minio" | "s3" -> S3-compatible adapter.
// When unset, falls back to the legacy implicit rule (any S3_* configured => s3) so existing
// environments that never set the switch keep their current behavior.
export function resolveArtifactStoreDriver(env: Env = process.env): ArtifactStoreDriver {
  const raw = env.ARTIFACT_STORE_DRIVER?.trim().toLowerCase();

  if (raw === undefined || raw.length === 0) {
    return s3SelectorKeys.some((key) => env[key] !== undefined && env[key]?.length !== 0) ? "s3" : "local";
  }

  if (raw === "local") {
    return "local";
  }

  if (raw === "minio" || raw === "s3") {
    return "s3";
  }

  throw new ArtifactConfigError(`Invalid ARTIFACT_STORE_DRIVER: "${env.ARTIFACT_STORE_DRIVER}" (expected local | minio | s3)`);
}

// Loads local adapter configuration from PERSONA_LOCAL_WORKSPACE_DIR.
export function loadLocalArtifactStoreConfig(env: Env = process.env): LocalArtifactStoreConfig {
  const workspaceDir = env.PERSONA_LOCAL_WORKSPACE_DIR;
  if (workspaceDir === undefined || workspaceDir.length === 0) {
    throw new ArtifactConfigError("Missing required local artifact setting: PERSONA_LOCAL_WORKSPACE_DIR");
  }

  return { rootDir: join(workspaceDir, ".persona", "artifacts") };
}

// Loads MinIO/S3 adapter configuration without exposing secret values.
export function loadS3ArtifactStoreConfig(env: Env = process.env): S3ArtifactStoreConfig {
  const requiredKeys = ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;
  const missingKeys = requiredKeys.filter((key) => env[key] === undefined || env[key]?.length === 0);

  if (missingKeys.length > 0) {
    throw new ArtifactConfigError(`Missing required S3 artifact settings: ${missingKeys.join(", ")}`);
  }

  return {
    endpoint: env.S3_ENDPOINT as string,
    region: env.S3_REGION as string,
    bucket: env.S3_BUCKET as string,
    accessKeyId: env.S3_ACCESS_KEY_ID as string,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY as string,
    forcePathStyle: true
  };
}
