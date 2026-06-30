// Environment configuration helpers for local and MinIO-compatible ArtifactStore adapters.
import { join } from "node:path";
import { ArtifactConfigError } from "./errors";
import type { LocalArtifactStoreConfig, S3ArtifactStoreConfig } from "./types";

type Env = Record<string, string | undefined>;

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
