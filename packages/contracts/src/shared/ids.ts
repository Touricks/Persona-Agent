import { z } from "zod";

export type EntityIdPrefix =
  | "ws"
  | "src"
  | "msg"
  | "bind"
  | "ev"
  | "card"
  | "q"
  | "ans"
  | "fb"
  | "corr"
  | "memdoc"
  | "memver"
  | "mem"
  | "mempatch"
  | "prun"
  | "psig"
  | "gap"
  | "job"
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
export const timelineMessageIdSchema = brandedIdSchema("msg");
export const speakerBindingIdSchema = brandedIdSchema("bind");
export const evidenceSpanIdSchema = brandedIdSchema("ev");
export const attitudeCardIdSchema = brandedIdSchema("card");
export const transferQuestionIdSchema = brandedIdSchema("q");
export const transferAnswerIdSchema = brandedIdSchema("ans");
export const feedbackEventIdSchema = brandedIdSchema("fb");
export const correctionGuidanceIdSchema = brandedIdSchema("corr");
export const memoryDocumentIdSchema = brandedIdSchema("memdoc");
export const memoryDocumentVersionIdSchema = brandedIdSchema("memver");
export const memoryEntryIdSchema = brandedIdSchema("mem");
export const memoryPatchApplicationIdSchema = brandedIdSchema("mempatch");
export const personalityExtractionRunIdSchema = brandedIdSchema("prun");
export const personalitySignalIdSchema = brandedIdSchema("psig");
export const evidenceGapIdSchema = brandedIdSchema("gap");
export const jobIdSchema = brandedIdSchema("job");
export const requestIdSchema = brandedIdSchema("req");
