import { z } from "zod";

import { personIdSchema, personaRepositoryCommitIdSchema, workspaceIdSchema } from "../shared/ids.js";
import { commitTriggerSchema } from "../shared/statuses.js";
import { p0BoundaryResponseSchema } from "./api.js";

export const snapshotCommitRequestSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    parentCommitId: personaRepositoryCommitIdSchema.optional(),
    trigger: commitTriggerSchema,
    affectedPersonIds: z.array(personIdSchema).min(1)
  })
  .strict();

export const snapshotCommitBoundaryResponseSchema = p0BoundaryResponseSchema.extend({
  requestedFeature: z.literal("persona_snapshot_commit")
});

export type SnapshotCommitRequest = z.infer<typeof snapshotCommitRequestSchema>;
export type SnapshotCommitBoundaryResponse = z.infer<typeof snapshotCommitBoundaryResponseSchema>;
