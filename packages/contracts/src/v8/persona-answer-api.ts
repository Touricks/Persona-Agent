import { z } from "zod";

import { personIdSchema, personaRepositoryCommitIdSchema } from "../shared/ids.js";
import { answerModeSchema } from "../shared/statuses.js";
import { apiSuccessResponseSchema } from "./api.js";
import { providerTraceRecordSchema } from "./evidence-api.js";
import { answerTraceSchema, personaAnswerSchema } from "./persona.js";

export const personaAnswerRequestSchema = z
  .object({
    personId: personIdSchema,
    personaCommitId: personaRepositoryCommitIdSchema.optional(),
    question: z.string().min(1),
    requestedMode: answerModeSchema.optional(),
    policyVersion: z.string().min(1).optional()
  })
  .strict();

export const personaAnswerResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      answer: personaAnswerSchema,
      trace: answerTraceSchema,
      providerTrace: providerTraceRecordSchema.optional()
    })
    .strict()
});

export type PersonaAnswerRequest = z.infer<typeof personaAnswerRequestSchema>;
export type PersonaAnswerResponse = z.infer<typeof personaAnswerResponseSchema>;
