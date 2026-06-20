import { z } from "zod";

import { attitudeCardSchema, evidenceSpanSchema } from "./attitude-cards.js";
import { workflowStatusSchema } from "./shared/statuses.js";
import { workspaceIdSchema } from "./shared/ids.js";

export const learnedPatternItemSchema = attitudeCardSchema.pick({
  id: true,
  title: true,
  claim: true,
  category: true,
  supportKind: true,
  evidenceSpanIds: true,
  confidence: true,
  reviewStatus: true
});

export const learnedPatternSummarySchema = z
  .object({
    workspaceId: workspaceIdSchema,
    workflowStatus: workflowStatusSchema.extract(["cards_review_required", "answer_ready"]),
    summary: z.string().min(1),
    usableCardCount: z.number().int().nonnegative(),
    disabledCardCount: z.number().int().nonnegative(),
    patterns: z.array(learnedPatternItemSchema),
    evidenceSpans: z.array(evidenceSpanSchema)
  })
  .strict();

export type LearnedPatternItem = z.infer<typeof learnedPatternItemSchema>;
export type LearnedPatternSummary = z.infer<typeof learnedPatternSummarySchema>;
