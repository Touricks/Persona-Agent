import { z } from "zod";

import { jobIdSchema } from "./shared/ids.js";
import { productRoleSchema, workflowStatusSchema } from "./shared/statuses.js";

export const speakerBindingInputSchema = z
  .object({
    sourceSpeakerLabel: z.string().min(1),
    role: productRoleSchema,
    displayLabel: z.string().min(1)
  })
  .strict();

export const submitSpeakerBindingRequestSchema = z
  .object({
    bindings: z.array(speakerBindingInputSchema).min(2)
  })
  .strict();

export const submitSpeakerBindingResponseSchema = z
  .object({
    workflowStatus: workflowStatusSchema.extract(["binding_complete"]),
    cardExtractionJobId: jobIdSchema
  })
  .strict();

export type SpeakerBindingInput = z.infer<typeof speakerBindingInputSchema>;
export type SubmitSpeakerBindingRequest = z.infer<typeof submitSpeakerBindingRequestSchema>;
export type SubmitSpeakerBindingResponse = z.infer<typeof submitSpeakerBindingResponseSchema>;
