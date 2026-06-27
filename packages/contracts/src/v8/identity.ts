import { z } from "zod";

import {
  analysisLensIdSchema,
  evidenceRefIdSchema,
  personIdSchema,
  sourceDocumentIdSchema,
  speakerBindingIdSchema,
  workspaceIdSchema
} from "../shared/ids.js";
import { bindingStatusSchema, personTypeSchema, speakerBindingActionSchema } from "../shared/statuses.js";
import { isoDateTimeStringSchema } from "./source.js";

export const personEntitySchema = z
  .object({
    id: personIdSchema,
    workspaceId: workspaceIdSchema,
    displayName: z.string().min(1),
    aliases: z.array(z.string().min(1)),
    personType: personTypeSchema,
    createdAt: isoDateTimeStringSchema,
    updatedAt: isoDateTimeStringSchema
  })
  .strict();

export const speakerPersonBindingSchema = z
  .object({
    id: speakerBindingIdSchema,
    workspaceId: workspaceIdSchema,
    sourceDocumentId: sourceDocumentIdSchema,
    sourceSpeakerId: z.string().min(1),
    sourceSpeakerLabel: z.string().min(1),
    personId: personIdSchema.optional(),
    action: speakerBindingActionSchema,
    status: bindingStatusSchema,
    confirmedByUser: z.boolean(),
    confirmationEvidenceRefIds: z.array(evidenceRefIdSchema).optional(),
    confirmedAt: isoDateTimeStringSchema.optional()
  })
  .strict();

export const analysisLensPurposeSchema = z.enum([
  "learn_self",
  "learn_person",
  "compare_people",
  "relationship_analysis",
  "team_persona_map"
]);

export const analysisLensSchema = z
  .object({
    id: analysisLensIdSchema,
    workspaceId: workspaceIdSchema,
    name: z.string().min(1),
    purpose: analysisLensPurposeSchema,
    perspectivePersonId: personIdSchema.optional(),
    targetPersonIds: z.array(personIdSchema),
    contextPersonIds: z.array(personIdSchema),
    excludedPersonIds: z.array(personIdSchema),
    createdAt: isoDateTimeStringSchema,
    updatedAt: isoDateTimeStringSchema
  })
  .strict();

export type PersonEntity = z.infer<typeof personEntitySchema>;
export type SpeakerPersonBinding = z.infer<typeof speakerPersonBindingSchema>;
export type AnalysisLensPurpose = z.infer<typeof analysisLensPurposeSchema>;
export type AnalysisLens = z.infer<typeof analysisLensSchema>;
