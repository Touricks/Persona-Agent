import { z } from "zod";

export type EntityIdPrefix =
  | "ws"
  | "src"
  | "msg"
  | "person"
  | "bind"
  | "lens"
  | "win"
  | "evref"
  | "obs"
  | "idx"
  | "gap"
  | "snap"
  | "commit"
  | "head"
  | "ans"
  | "trace"
  | "req";

export type BrandedId<Prefix extends string> = `${Prefix}_${string}`;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function brandedIdSchema<Prefix extends EntityIdPrefix>(prefix: Prefix) {
  return z
    .string()
    .regex(new RegExp(`^${escapeRegex(prefix)}_[A-Za-z0-9-]+$`), `Expected ${prefix}_ prefixed id`)
    .transform((value) => value as BrandedId<Prefix>);
}

export function createId<Prefix extends EntityIdPrefix>(prefix: Prefix): BrandedId<Prefix> {
  return `${prefix}_${crypto.randomUUID()}` as BrandedId<Prefix>;
}

export const workspaceIdSchema = brandedIdSchema("ws");
export const sourceDocumentIdSchema = brandedIdSchema("src");
export const messageIdSchema = brandedIdSchema("msg");
export const personIdSchema = brandedIdSchema("person");
export const speakerBindingIdSchema = brandedIdSchema("bind");
export const analysisLensIdSchema = brandedIdSchema("lens");
export const evidenceWindowIdSchema = brandedIdSchema("win");
export const evidenceRefIdSchema = brandedIdSchema("evref");
export const observationRecordIdSchema = brandedIdSchema("obs");
export const personEvidenceIndexIdSchema = brandedIdSchema("idx");
export const evidenceGapIdSchema = brandedIdSchema("gap");
export const personaSnapshotIdSchema = brandedIdSchema("snap");
export const personaRepositoryCommitIdSchema = brandedIdSchema("commit");
export const personaHeadIdSchema = brandedIdSchema("head");
export const personaAnswerIdSchema = brandedIdSchema("ans");
export const answerTraceIdSchema = brandedIdSchema("trace");
export const requestIdSchema = brandedIdSchema("req");
