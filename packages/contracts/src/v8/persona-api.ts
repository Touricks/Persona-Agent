import { z } from "zod";

import { personIdSchema, personaRepositoryCommitIdSchema } from "../shared/ids.js";
import { commitTriggerSchema } from "../shared/statuses.js";
import { apiSuccessResponseSchema } from "./api.js";
import {
  coreProfileSchema,
  decisionProfileSchema,
  dialogueProfileSchema,
  evidenceGapSchema,
  personaDocumentSchema,
  personaHeadSchema,
  personaPipelineManifestSchema,
  personaRepositoryCommitSchema,
  personaSnapshotSchema,
  personaSourceManifestSchema,
  relationshipMemorySchema,
  topicMemorySchema
} from "./persona.js";
import { isoDateTimeStringSchema } from "./source.js";

export const personaSnapshotSeedSchema = z
  .object({
    personId: personIdSchema,
    coreProfile: coreProfileSchema,
    dialogueProfile: dialogueProfileSchema,
    decisionProfile: decisionProfileSchema,
    relationshipMemories: z.array(relationshipMemorySchema),
    topicMemories: z.array(topicMemorySchema),
    evidenceGaps: z.array(evidenceGapSchema)
  })
  .strict();

export const personaCommitParentSchema = z
  .object({
    id: personaRepositoryCommitIdSchema,
    commitNumber: z.number().int().nonnegative()
  })
  .strict();

export const personaCommitBuildRequestSchema = z
  .object({
    parentCommit: personaCommitParentSchema.optional(),
    currentHead: personaHeadSchema,
    trigger: commitTriggerSchema,
    sourceManifest: personaSourceManifestSchema,
    pipelineManifest: personaPipelineManifestSchema,
    snapshotSeeds: z.array(personaSnapshotSeedSchema).min(1),
    createdAt: isoDateTimeStringSchema.optional()
  })
  .strict();

export const personaCommitBuildResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      commit: personaRepositoryCommitSchema,
      snapshots: z.array(personaSnapshotSchema),
      head: personaHeadSchema,
      documents: z.array(personaDocumentSchema).optional()
    })
    .strict()
});

export const personaDocumentSelectorRequestSchema = z
  .object({
    personId: personIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema.optional(),
    generatedAt: isoDateTimeStringSchema.optional()
  })
  .strict();

export const personaDocumentLegacyBuildRequestSchema = z
  .object({
    commit: personaRepositoryCommitSchema,
    snapshot: personaSnapshotSchema,
    generatedAt: isoDateTimeStringSchema.optional()
  })
  .strict();

export const personaDocumentBuildRequestSchema = z.union([
  personaDocumentSelectorRequestSchema,
  personaDocumentLegacyBuildRequestSchema
]);

export const personaDocumentBuildResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      personaDocument: personaDocumentSchema
      ,
      commit: personaRepositoryCommitSchema.optional(),
      headResolved: z.boolean().optional()
    })
    .strict()
});

export const personaRestoreSelectorRequestSchema = z
  .object({
    targetCommitId: personaRepositoryCommitIdSchema,
    restoreReason: z.string().min(1).optional(),
    restoredAt: isoDateTimeStringSchema.optional()
  })
  .strict();

export const personaRestoreLegacyRequestSchema = z
  .object({
    currentCommit: personaRepositoryCommitSchema,
    currentHead: personaHeadSchema,
    targetCommit: personaRepositoryCommitSchema,
    targetSnapshots: z.array(personaSnapshotSchema).min(1),
    restoredAt: isoDateTimeStringSchema.optional()
  })
  .strict();

export const personaRestoreRequestSchema = z.union([personaRestoreSelectorRequestSchema, personaRestoreLegacyRequestSchema]);

export const personaRestoreResponseSchema = personaCommitBuildResponseSchema;

export const personaCommitAuditResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      commits: z.array(personaRepositoryCommitSchema)
    })
    .strict()
});

export const personaAuditResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      workspaceId: z.string().min(1),
      routes: z.array(z.string().min(1)),
      contractSurface: z.array(z.string().min(1)),
      guardrails: z.array(z.string().min(1)),
      commits: z.array(personaRepositoryCommitSchema).optional()
    })
    .strict()
});

export type PersonaSnapshotSeedDto = z.infer<typeof personaSnapshotSeedSchema>;
export type PersonaCommitBuildRequest = z.infer<typeof personaCommitBuildRequestSchema>;
export type PersonaCommitBuildResponse = z.infer<typeof personaCommitBuildResponseSchema>;
export type PersonaDocumentBuildRequest = z.infer<typeof personaDocumentBuildRequestSchema>;
export type PersonaDocumentBuildResponse = z.infer<typeof personaDocumentBuildResponseSchema>;
export type PersonaRestoreRequest = z.infer<typeof personaRestoreRequestSchema>;
export type PersonaRestoreResponse = z.infer<typeof personaRestoreResponseSchema>;
export type PersonaCommitAuditResponse = z.infer<typeof personaCommitAuditResponseSchema>;
export type PersonaAuditResponse = z.infer<typeof personaAuditResponseSchema>;
