// Evaluation-asset contract schemas for the eval-harness: dataset manifest, run records, and eval reports.
// These are evaluation tooling contracts, NOT product DTOs: they never cross the LLM boundary, are not
// registered in gate metadata, and are intentionally excluded from the package index export surface.
import { z } from "zod";
import { profileSectionSchema } from "./core";
import { profileBuildRunStatusSchema, profileCandidateRejectionReasonSchema } from "./profile-build";
import { sourceFormatSchema } from "./source-role";

export const evalSha256Schema = z.string().regex(/^[0-9a-f]{64}$/u, "must be a lowercase hex sha256");
export const evalProviderModeSchema = z.enum(["real", "fixture"]);
export const evalUnmatchedSpeakerPolicySchema = z.enum(["context", "other"]);

// One dataset source file entry; path is relative to the dataset root directory.
export const evalDatasetFileSchema = z
  .object({
    path: z.string().min(1),
    sha256: evalSha256Schema,
    bytes: z.number().int().nonnegative()
  })
  .strict();

// One evaluated role: speakerAliases are the raw speaker labels bound to this role per source file.
export const evalDatasetRoleSchema = z
  .object({
    roleKey: z.string().regex(/^[a-z0-9_-]+$/u, "roleKey must be a stable ascii slug"),
    displayName: z.string().min(1),
    profileClass: z.enum(["target", "context"]),
    speakerAliases: z.array(z.string().min(1)).min(1),
    sourceRefs: z.array(z.string().min(1)).min(1)
  })
  .strict();

// Versioned dataset manifest; checksum binds every eval report to exact dataset bytes.
export const evalDatasetManifestSchema = z
  .object({
    datasetId: z.string().min(1),
    version: z.string().min(1),
    sourceFormat: sourceFormatSchema,
    generatedAt: z.string().min(1),
    checksum: evalSha256Schema,
    files: z.array(evalDatasetFileSchema).min(1),
    roles: z.array(evalDatasetRoleSchema),
    unmatchedSpeakerPolicy: evalUnmatchedSpeakerPolicySchema,
    groundTruth: z
      .object({
        personaCards: z.boolean(),
        replyStatusQuestions: z.boolean()
      })
      .strict(),
    license: z.string().min(1),
    notes: z.string().optional()
  })
  .strict();

export const evalRunStageSchema = z.enum([
  "workspace_created",
  "sources_imported",
  "bindings_confirmed",
  "build_started",
  "build_finished",
  "preview_fetched"
]);

// One completed pipeline stage with its wall-clock timestamp and optional stage detail.
export const evalRunStageRecordSchema = z
  .object({
    stage: evalRunStageSchema,
    at: z.string().min(1),
    detail: z.record(z.string(), z.unknown()).optional()
  })
  .strict();

// Durable record of one driver run; persisted per run directory to support resume and reporting.
export const evalRunRecordSchema = z
  .object({
    runId: z.string().min(1),
    datasetId: z.string().min(1),
    datasetChecksum: evalSha256Schema,
    roleKey: z.string().min(1),
    provider: evalProviderModeSchema,
    apiBaseUrl: z.string().min(1),
    policyVersion: z.string().min(1),
    promptVersion: z.string().min(1),
    modelRef: z.string().min(1).optional(),
    workspaceId: z.string().min(1).optional(),
    workspaceDisplayName: z.string().min(1).optional(),
    sourceDocumentIds: z.array(z.string().min(1)),
    targetRoleIds: z.array(z.string().min(1)),
    contextRoleIds: z.array(z.string().min(1)),
    otherRoleIds: z.array(z.string().min(1)),
    profileBuildRunId: z.string().min(1).optional(),
    buildStatus: profileBuildRunStatusSchema.optional(),
    startedAt: z.string().min(1),
    finishedAt: z.string().min(1).optional(),
    wallClockMs: z.number().int().nonnegative().optional(),
    stages: z.array(evalRunStageRecordSchema)
  })
  .strict();

export const evalCandidateQualitySectionSchema = z
  .object({
    section: profileSectionSchema,
    totalCount: z.number().int().nonnegative(),
    acceptedCount: z.number().int().nonnegative(),
    rejectedCount: z.number().int().nonnegative(),
    rejectionReasons: z.array(
      z
        .object({
          reason: profileCandidateRejectionReasonSchema,
          count: z.number().int().nonnegative()
        })
        .strict()
    )
  })
  .strict();

export const evalCandidateQualityRunSchema = z
  .object({
    runId: z.string().min(1),
    roleKey: z.string().min(1),
    totalCount: z.number().int().nonnegative(),
    acceptedCount: z.number().int().nonnegative(),
    rejectedCount: z.number().int().nonnegative(),
    sections: z.array(evalCandidateQualitySectionSchema)
  })
  .strict();

export const evalCandidateQualityMetricsSchema = z
  .object({
    runCount: z.number().int().nonnegative(),
    totalCount: z.number().int().nonnegative(),
    acceptedCount: z.number().int().nonnegative(),
    rejectedCount: z.number().int().nonnegative(),
    sections: z.array(evalCandidateQualitySectionSchema),
    runs: z.array(evalCandidateQualityRunSchema)
  })
  .strict();

export const evalTokenUsageMetricsSchema = z
  .object({
    tracedRunCount: z.number().int().nonnegative(),
    traceCount: z.number().int().nonnegative(),
    inputTokens: z.number().int().nonnegative(),
    cachedInputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    reasoningTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative()
  })
  .strict();

export const evalDriftRateSchema = z
  .object({
    numerator: z.number().nonnegative(),
    denominator: z.number().nonnegative(),
    rate: z.number().nonnegative()
  })
  .strict();

export const evalDriftSectionSchema = z
  .object({
    roleKey: z.string().min(1),
    section: profileSectionSchema,
    runCount: z.number().int().nonnegative(),
    pairCount: z.number().int().nonnegative(),
    blockCountRange: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]),
    structure: evalDriftRateSchema,
    content: evalDriftRateSchema,
    evidence: evalDriftRateSchema
  })
  .strict();

export const evalDriftCalibrationItemSchema = z
  .object({
    roleKey: z.string().min(1),
    section: profileSectionSchema,
    leftRunId: z.string().min(1),
    rightRunId: z.string().min(1),
    leftText: z.string(),
    rightText: z.string(),
    similarity: z.number().nonnegative(),
    automatic: z.enum(["same", "different"]),
    manual: z.enum(["same", "different"]),
    note: z.string().optional()
  })
  .strict();

export const evalDriftMetricsSchema = z
  .object({
    method: z.string().min(1),
    contentSimilarityThreshold: z.number().nonnegative(),
    embeddingEndpointId: z.string().min(1).optional(),
    roles: z.array(
      z
        .object({
          roleKey: z.string().min(1),
          runCount: z.number().int().nonnegative(),
          sections: z.array(evalDriftSectionSchema)
        })
        .strict()
    ),
    sections: z.array(evalDriftSectionSchema),
    calibration: z
      .object({
        sampleCount: z.number().int().nonnegative(),
        agreementRate: z.number().nonnegative(),
        annotator: z.string().min(1).optional(),
        annotatedAt: z.string().min(1).optional(),
        items: z.array(evalDriftCalibrationItemSchema)
      })
      .strict()
      .optional()
  })
  .strict();

// Aggregated eval report; E1 carries build-completion counts, later phases add metric blocks.
export const evalReportSchema = z
  .object({
    reportId: z.string().min(1),
    generatedAt: z.string().min(1),
    dataset: z
      .object({
        datasetId: z.string().min(1),
        version: z.string().min(1),
        checksum: evalSha256Schema
      })
      .strict(),
    fingerprint: z
      .object({
        provider: evalProviderModeSchema,
        policyVersion: z.string().min(1),
        promptVersion: z.string().min(1),
        modelRef: z.string().min(1).optional(),
        gitCommit: z.string().min(1).optional()
      })
      .strict(),
    runs: z.array(evalRunRecordSchema),
    metrics: z
      .object({
        buildCompletion: z
          .object({
            attempted: z.number().int().nonnegative(),
            completed: z.number().int().nonnegative(),
            completedNoDelta: z.number().int().nonnegative(),
            failed: z.number().int().nonnegative()
          })
          .strict(),
        candidateQuality: evalCandidateQualityMetricsSchema,
        tokenUsage: evalTokenUsageMetricsSchema,
        drift: evalDriftMetricsSchema.optional()
      })
      .strict()
  })
  .strict();

export type EvalDatasetFile = z.infer<typeof evalDatasetFileSchema>;
export type EvalDatasetRole = z.infer<typeof evalDatasetRoleSchema>;
export type EvalDatasetManifest = z.infer<typeof evalDatasetManifestSchema>;
export type EvalProviderMode = z.infer<typeof evalProviderModeSchema>;
export type EvalRunStage = z.infer<typeof evalRunStageSchema>;
export type EvalRunStageRecord = z.infer<typeof evalRunStageRecordSchema>;
export type EvalRunRecord = z.infer<typeof evalRunRecordSchema>;
export type EvalCandidateQualityMetrics = z.infer<typeof evalCandidateQualityMetricsSchema>;
export type EvalCandidateQualityRun = z.infer<typeof evalCandidateQualityRunSchema>;
export type EvalCandidateQualitySection = z.infer<typeof evalCandidateQualitySectionSchema>;
export type EvalTokenUsageMetrics = z.infer<typeof evalTokenUsageMetricsSchema>;
export type EvalDriftCalibrationItem = z.infer<typeof evalDriftCalibrationItemSchema>;
export type EvalDriftMetrics = z.infer<typeof evalDriftMetricsSchema>;
export type EvalDriftSection = z.infer<typeof evalDriftSectionSchema>;
export type EvalReport = z.infer<typeof evalReportSchema>;
