import { createHash } from "node:crypto";

import type {
  PersonaChangeSummary,
  PersonaPipelineManifest,
  PersonaSourceManifest
} from "@persona-agent/contracts";

export interface BuildCommitHashInput {
  workspaceId: string;
  parentCommitId?: string;
  commitNumber: number;
  trigger: string;
  sourceManifest: PersonaSourceManifest;
  pipelineManifest: PersonaPipelineManifest;
  affectedPersonIds: string[];
  changeSummary: PersonaChangeSummary;
  snapshotContent: unknown;
  createdAt?: string;
}

export function buildCommitHash(input: BuildCommitHashInput): string {
  const stableInput = { ...input };
  delete stableInput.createdAt;
  return stableHash(canonicalJson(stableInput));
}

export function buildCommitId(commitHash: string): string {
  return `commit_${commitHash.slice(0, 24)}`;
}

export function buildSnapshotId(commitId: string, personId: string): string {
  return `snap_${stableHash(commitId, personId).slice(0, 24)}`;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortJsonValue(value));
}

function sortJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonValue);
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, nested]) => [key, sortJsonValue(nested)])
  );
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex");
}
