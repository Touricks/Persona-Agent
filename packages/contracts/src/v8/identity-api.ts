import { z } from "zod";

import { apiSuccessResponseSchema } from "./api.js";
import { canonicalInputMessageSchema } from "./source.js";
import {
  analysisLensPurposeSchema,
  analysisLensSchema,
  personEntitySchema,
  speakerPersonBindingSchema
} from "./identity.js";
import { personIdSchema, sourceDocumentIdSchema } from "../shared/ids.js";
import { personTypeSchema, speakerBindingActionSchema } from "../shared/statuses.js";

export const createPersonRequestSchema = z
  .object({
    displayName: z.string().min(1),
    aliases: z.array(z.string().min(1)).optional(),
    personType: personTypeSchema.optional()
  })
  .strict();

export const personResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      person: personEntitySchema
    })
    .strict()
});

export const speakerBindingRequestSchema = z
  .object({
    sourceDocumentId: sourceDocumentIdSchema,
    sourceSpeakerLabel: z.string().min(1),
    action: speakerBindingActionSchema,
    personId: personIdSchema.optional(),
    displayName: z.string().min(1).optional()
  })
  .strict();

export const speakerBindingResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      binding: speakerPersonBindingSchema,
      person: personEntitySchema.optional()
    })
    .strict()
});

export const createAnalysisLensRequestSchema = z
  .object({
    name: z.string().min(1),
    purpose: analysisLensPurposeSchema,
    perspectivePersonId: personIdSchema.optional(),
    targetPersonIds: z.array(personIdSchema),
    contextPersonIds: z.array(personIdSchema),
    excludedPersonIds: z.array(personIdSchema)
  })
  .strict();

export const analysisLensResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      analysisLens: analysisLensSchema
    })
    .strict()
});

export const correctionCanonicalMessageRequestSchema = z
  .object({
    correctionId: z.string().min(1),
    speaker: z.string().min(1),
    text: z.string().min(1),
    replyTo: z.array(z.string().min(1)).optional()
  })
  .strict();

export const correctionCanonicalMessageResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      message: canonicalInputMessageSchema
    })
    .strict()
});

export type CreatePersonRequest = z.infer<typeof createPersonRequestSchema>;
export type PersonResponse = z.infer<typeof personResponseSchema>;
export type SpeakerBindingRequest = z.infer<typeof speakerBindingRequestSchema>;
export type SpeakerBindingResponse = z.infer<typeof speakerBindingResponseSchema>;
export type CreateAnalysisLensRequest = z.infer<typeof createAnalysisLensRequestSchema>;
export type AnalysisLensResponse = z.infer<typeof analysisLensResponseSchema>;
export type CorrectionCanonicalMessageRequest = z.infer<typeof correctionCanonicalMessageRequestSchema>;
export type CorrectionCanonicalMessageResponse = z.infer<typeof correctionCanonicalMessageResponseSchema>;
