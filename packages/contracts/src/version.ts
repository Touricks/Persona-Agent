// Versioning and head movement DTO schemas for PersonaMemory v10.
import { z } from "zod";
import {
  idStringSchema,
  isoDateTimeStringSchema,
  personaVersionTriggerSchema,
  strictContractObject
} from "./core";

export const personaVersionCommitSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  targetRoleId: idStringSchema,
  commitNumber: z.number().int().positive(),
  parentCommitId: idStringSchema.optional(),
  trigger: personaVersionTriggerSchema,
  sourceManifestHash: z.string().min(1),
  profileDocumentHash: z.string().min(1),
  createdAt: isoDateTimeStringSchema
});

export const personaHeadSchema = strictContractObject({
  workspaceId: idStringSchema,
  targetRoleId: idStringSchema,
  activeCommitId: idStringSchema.optional(),
  updatedAt: isoDateTimeStringSchema
});

export const headMovementAuditSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  targetRoleId: idStringSchema,
  fromCommitId: idStringSchema.optional(),
  toCommitId: idStringSchema,
  reason: z.enum(["restore", "profile_merge_finalize", "admin_repair"]),
  requestedBy: z.enum(["user", "system", "admin"]),
  createdAt: isoDateTimeStringSchema
});

export type PersonaVersionCommit = z.infer<typeof personaVersionCommitSchema>;
export type PersonaHead = z.infer<typeof personaHeadSchema>;
export type HeadMovementAudit = z.infer<typeof headMovementAuditSchema>;

