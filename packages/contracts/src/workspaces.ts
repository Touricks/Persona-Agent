import { z } from "zod";

import { workspaceIdSchema } from "./shared/ids.js";
import { workflowStatusSchema } from "./shared/statuses.js";
import { personalityDimensionSetSchema } from "./personality.js";

export const orientationAssumptionLabelSchema = z.literal("user_provided_assumption");

export const orientationAssumptionsSchema = z
  .object({
    selfOrientation: z.string().optional(),
    targetOrientation: z.string().optional(),
    orientationNotes: z.string().optional(),
    assumptionLabel: orientationAssumptionLabelSchema,
    evidenceOverrideAllowed: z.literal(false)
  })
  .strict();

export const createWorkspaceRequestSchema = z
  .object({
    displayName: z.string().min(1),
    primaryLanguage: z.string().min(2).default("zh-CN"),
    selfOrientation: z.string().optional(),
    targetOrientation: z.string().optional(),
    orientationNotes: z.string().optional(),
    personalityDimensionSet: personalityDimensionSetSchema.default("combined_mbti_ocean")
  })
  .strict();

export const createWorkspaceResponseSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    workflowStatus: workflowStatusSchema.extract(["workspace_draft"]),
    personalityDimensionSet: personalityDimensionSetSchema.default("combined_mbti_ocean"),
    orientationAssumptions: orientationAssumptionsSchema.optional()
  })
  .strict();

export type OrientationAssumptions = z.infer<typeof orientationAssumptionsSchema>;
export type CreateWorkspaceRequest = z.infer<typeof createWorkspaceRequestSchema>;
export type CreateWorkspaceResponse = z.infer<typeof createWorkspaceResponseSchema>;
