import { z } from "zod";

import {
  analysisLensIdSchema,
  personIdSchema,
  personaRepositoryCommitIdSchema,
  sourceDocumentIdSchema,
  workspaceIdSchema
} from "../shared/ids.js";
import { commitTriggerSchema } from "../shared/statuses.js";
import { apiSuccessResponseSchema } from "./api.js";
import { evidenceRefSchema, evidenceWindowSchema, observationRecordSchema } from "./evidence.js";
import { providerTraceRecordSchema } from "./evidence-api.js";
import { isoDateTimeStringSchema, canonicalTimelineMessageSchema, sourceDocumentSchema } from "./source.js";

export const workbenchBlockerCodeSchema = z.enum([
  "source_import_missing",
  "binding_incomplete",
  "analysis_lens_missing",
  "evidence_missing",
  "provider_unavailable",
  "validation_rejected",
  "observations_missing",
  "persona_head_missing",
  "persona_document_missing",
  "version_unavailable",
  "commit_run_blocked"
]);

export const workbenchBlockerRecoverabilitySchema = z.enum([
  "user_action_required",
  "system_action_required",
  "provider_configuration_required",
  "retry_later",
  "not_recoverable"
]);

export const workbenchBlockerSchema = z
  .object({
    code: workbenchBlockerCodeSchema,
    module: z.string().min(1),
    message: z.string().min(1),
    recoverability: workbenchBlockerRecoverabilitySchema
  })
  .strict();

export const workbenchSourceDocumentOptionSchema = z
  .object({
    sourceDocumentId: sourceDocumentIdSchema,
    rawTextHash: z.string().min(1),
    status: z.string().min(1),
    importQualityStatus: z.string().min(1).optional(),
    createdAt: isoDateTimeStringSchema
  })
  .strict();

export const workbenchBindingSummarySchema = z
  .object({
    totalSpeakers: z.number().int().nonnegative(),
    confirmedCount: z.number().int().nonnegative(),
    unknownCount: z.number().int().nonnegative(),
    ignoredCount: z.number().int().nonnegative(),
    unresolvedSpeakerLabels: z.array(z.string().min(1))
  })
  .strict();

export const workbenchAnalysisLensOptionSchema = z
  .object({
    analysisLensId: analysisLensIdSchema,
    name: z.string().min(1),
    targetPersonIds: z.array(personIdSchema)
  })
  .strict();

export const workbenchEvidencePipelineSchema = z
  .object({
    windowCount: z.number().int().nonnegative(),
    providerTraceCount: z.number().int().nonnegative(),
    validatedObservationCount: z.number().int().nonnegative(),
    rejectedObservationCount: z.number().int().nonnegative(),
    evidenceRefCount: z.number().int().nonnegative(),
    personEvidenceIndexCount: z.number().int().nonnegative(),
    latestProviderStatus: z.string().min(1).optional()
  })
  .strict();

export const workbenchPersonaHeadSummarySchema = z
  .object({
    activeCommitId: personaRepositoryCommitIdSchema.optional(),
    updatedAt: isoDateTimeStringSchema
  })
  .strict();

export const personaVersionOptionSchema = z
  .object({
    personaCommitId: personaRepositoryCommitIdSchema,
    commitNumber: z.number().int().nonnegative(),
    trigger: commitTriggerSchema,
    createdAt: isoDateTimeStringSchema,
    isActiveHead: z.boolean(),
    hasPersonaDocument: z.boolean(),
    sourceDocumentIds: z.array(sourceDocumentIdSchema),
    summaryLabel: z.string().min(1)
  })
  .strict();

export const workbenchActiveDocumentSummarySchema = z
  .object({
    personaCommitId: personaRepositoryCommitIdSchema.optional(),
    available: z.boolean(),
    generatedAt: isoDateTimeStringSchema.optional()
  })
  .strict();

export const workbenchCommitSelectorSchema = z
  .object({
    kind: z.enum(["active_head", "version_history"]),
    personaCommitId: personaRepositoryCommitIdSchema.optional()
  })
  .strict();

export const workbenchAnswerDefaultsSchema = z
  .object({
    policyVersion: z.string().min(1),
    commitSelector: workbenchCommitSelectorSchema
  })
  .strict();

export const workbenchRouteScopeSchema = z.enum([
  "formal_profile",
  "formal_answer",
  "binding_module",
  "import_module",
  "test_audit"
]);

export const workbenchFieldTreatmentSchema = z.enum([
  "editable_free_text",
  "selector",
  "read_only",
  "hidden_service_state",
  "action",
  "test_only"
]);

export const workbenchFieldBindingSchema = z
  .object({
    fieldName: z.string().min(1),
    ownerModule: z.string().min(1),
    routeScope: workbenchRouteScopeSchema,
    treatment: workbenchFieldTreatmentSchema,
    suppliedBy: z.string().min(1)
  })
  .strict();

export const formalAnswerEditableFieldsSchema = z
  .tuple([z.literal("question")])
  .readonly();

export const workbenchReadinessSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    editableFields: formalAnswerEditableFieldsSchema,
    blockers: z.array(workbenchBlockerSchema),
    sourceDocuments: z.array(workbenchSourceDocumentOptionSchema),
    bindingSummary: workbenchBindingSummarySchema,
    analysisLenses: z.array(workbenchAnalysisLensOptionSchema),
    evidencePipeline: workbenchEvidencePipelineSchema,
    personaHead: workbenchPersonaHeadSummarySchema.optional(),
    versions: z.array(personaVersionOptionSchema),
    activeDocument: workbenchActiveDocumentSummarySchema,
    answerDefaults: workbenchAnswerDefaultsSchema,
    fieldBindings: z.array(workbenchFieldBindingSchema)
  })
  .strict()
  .superRefine((value, context) => {
    for (const binding of value.fieldBindings) {
      if (binding.treatment === "editable_free_text" && binding.fieldName !== "question") {
        context.addIssue({
          code: "custom",
          message: "Only question may be an editable free text field on formal workbench routes",
          path: ["fieldBindings"]
        });
      }
    }
  });

export const workbenchReadinessResponseSchema = apiSuccessResponseSchema.extend({
  data: workbenchReadinessSchema
});

export const workbenchEvidenceTraceSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    personId: personIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema.optional(),
    observationRecords: z.array(observationRecordSchema),
    evidenceRefs: z.array(evidenceRefSchema),
    evidenceWindows: z.array(evidenceWindowSchema),
    providerTraces: z.array(providerTraceRecordSchema),
    timelineMessages: z.array(canonicalTimelineMessageSchema),
    sourceDocuments: z.array(sourceDocumentSchema)
  })
  .strict();

export const workbenchEvidenceTraceResponseSchema = apiSuccessResponseSchema.extend({
  data: workbenchEvidenceTraceSchema
});

export const workbenchCommitRunRequestSchema = z
  .object({
    sourceDocumentId: sourceDocumentIdSchema.optional(),
    analysisLensId: analysisLensIdSchema.optional(),
    trigger: commitTriggerSchema.default("source_merge")
  })
  .strict();

export const workbenchCommitRunResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      commit: z
        .object({
          id: personaRepositoryCommitIdSchema,
          commitNumber: z.number().int().nonnegative()
        })
        .strict(),
      head: z
        .object({
          activeCommitId: personaRepositoryCommitIdSchema
        })
        .strict(),
      documents: z.array(
        z
          .object({
            personId: personIdSchema,
            personaCommitId: personaRepositoryCommitIdSchema
          })
          .strict()
      ),
      readiness: workbenchReadinessSchema
    })
    .strict()
});

export const formalWorkbenchAnswerRequestSchema = z
  .object({
    personId: personIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema.optional(),
    question: z.string().trim().min(1),
    policyVersion: z.string().min(1).optional()
  })
  .strict();

export type WorkbenchReadiness = z.infer<typeof workbenchReadinessSchema>;
export type WorkbenchReadinessResponse = z.infer<typeof workbenchReadinessResponseSchema>;
export type WorkbenchFieldBinding = z.infer<typeof workbenchFieldBindingSchema>;
export type WorkbenchEvidenceTrace = z.infer<typeof workbenchEvidenceTraceSchema>;
export type WorkbenchEvidenceTraceResponse = z.infer<typeof workbenchEvidenceTraceResponseSchema>;
export type WorkbenchCommitRunRequest = z.infer<typeof workbenchCommitRunRequestSchema>;
export type WorkbenchCommitRunResponse = z.infer<typeof workbenchCommitRunResponseSchema>;
export type FormalWorkbenchAnswerRequest = z.infer<typeof formalWorkbenchAnswerRequestSchema>;
