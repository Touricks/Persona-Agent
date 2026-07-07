// Transfer (persona memory export/import) DTO schemas for PersonaMemory (ADR-020 / PRD_transfer_v1).
// The export unit is the head-snapshot-only package: role catalog + active PersonaDocuments; commit
// history, evidence, sources, chat, traces, blocks, and vectors never travel. Evidence ids inside
// documents stay as unverifiable provenance. personaSchemaVersion is strictly rejected on mismatch.
import { z } from "zod";
import { idStringSchema, nonEmptyStringSchema, roleProfileClassSchema, strictContractObject } from "./core";
import { personaDocumentSchema } from "./persona-document";
import { workspaceDisplayNameMaxLength, workspaceRoleIdentityKindSchema, workspaceRoleOriginSchema } from "./source-role";

export const transferFormatVersion = "persona-transfer.v1";

// Typed error codes carried in ApiError envelopes by the four transfer routes (PRD §3).
export const transferErrorCodes = {
  schemaVersionMismatch: "schema_version_mismatch",
  invalidTransferFile: "invalid_transfer_file",
  documentHashMismatch: "document_hash_mismatch",
  roleNameConflict: "role_name_conflict",
  personAlreadyExists: "person_already_exists",
  fileTooLarge: "file_too_large"
} as const;

export type TransferErrorCode = (typeof transferErrorCodes)[keyof typeof transferErrorCodes];

// Emitted with HTTP 409 when the execute decision set no longer matches the re-run plan analysis;
// the response carries the latest plan so the frontend re-renders step 2 in place (ADR-020 Q1).
export const transferImportReplanErrorCode = "transfer_import_replan_required";

export const transferKindSchema = z.enum(["workspace", "person"]);

// Sticky provenance: earliest known {workspaceId, roleId}; export falls back to the current ids.
export const transferRoleOriginSchema = workspaceRoleOriginSchema;

// Role catalog entry. Workspace packages carry the full registry (bare target/context/other rows
// included, PRD resolution #5); person packages carry the main role plus referenced counterparts.
export const transferRoleSchema = strictContractObject({
  id: idStringSchema,
  displayName: nonEmptyStringSchema,
  profileClass: roleProfileClassSchema,
  identityKind: workspaceRoleIdentityKindSchema.optional(),
  origin: transferRoleOriginSchema
});

export const transferManifestDocumentSchema = strictContractObject({
  roleId: idStringSchema,
  documentHash: nonEmptyStringSchema
});

// packageHash locks {formatVersion, personaSchemaVersion, kind, roles, documents:[{roleId,
// documentHash}]} sorted by roleId; document bodies are locked by their per-document hashes.
export const transferManifestSchema = strictContractObject({
  packageHash: nonEmptyStringSchema,
  documents: z.array(transferManifestDocumentSchema)
});

export const transferDocumentEntrySchema = strictContractObject({
  roleId: idStringSchema,
  document: personaDocumentSchema
});

// personaSchemaVersion stays a plain string here so an old-version package still parses and maps to
// the typed schema_version_mismatch error instead of invalid_transfer_file. workspaceName is a
// prefill-only convenience for the Workbench import dialog (PRD story 3, workspace kind only) and
// intentionally stays OUTSIDE the package hash (ADR-020 Q5 fixes the hashed fields).
export const personaTransferPackageSchema = strictContractObject({
  formatVersion: z.literal(transferFormatVersion),
  personaSchemaVersion: nonEmptyStringSchema,
  kind: transferKindSchema,
  workspaceName: nonEmptyStringSchema.optional(),
  manifest: transferManifestSchema,
  roles: z.array(transferRoleSchema).min(1),
  documents: z.array(transferDocumentEntrySchema)
});

// --- Person import plan (read-only analysis) ---

export const transferPersonResolutionSchema = z.discriminatedUnion("kind", [
  strictContractObject({ kind: z.literal("create") }),
  // upgradeCandidateRoleId is present only when the same-named existing role is a context role —
  // upgrade is then an explicit (non-preselected) option per PRD resolution #10.
  strictContractObject({ kind: z.literal("name_conflict"), upgradeCandidateRoleId: idStringSchema.optional() }),
  strictContractObject({ kind: z.literal("upgrade_suggested"), roleId: idStringSchema }),
  strictContractObject({ kind: z.literal("blocked_person_already_exists") })
]);

export const transferCounterpartResolutionSchema = z.discriminatedUnion("kind", [
  strictContractObject({ kind: z.literal("auto_create") }),
  strictContractObject({ kind: z.literal("origin_match"), existingRoleId: idStringSchema }),
  strictContractObject({ kind: z.literal("name_conflict"), suggestedBindRoleId: idStringSchema })
]);

export const transferImportPlanCounterpartSchema = strictContractObject({
  packageRoleId: idStringSchema,
  displayName: nonEmptyStringSchema,
  origin: transferRoleOriginSchema,
  resolution: transferCounterpartResolutionSchema
});

export const transferImportPlanSchema = strictContractObject({
  person: strictContractObject({
    displayName: nonEmptyStringSchema,
    // user_self packages land as identity_kind='imported' unconditionally; this flag only drives
    // the frontend "original exporter" hint and rename guidance (ADR-020 Q7).
    wasUserSelf: z.boolean(),
    resolution: transferPersonResolutionSchema
  }),
  counterparts: z.array(transferImportPlanCounterpartSchema)
});

export const transferImportPlanRequestSchema = strictContractObject({
  fileContent: nonEmptyStringSchema
});

export const transferImportPlanResponseSchema = strictContractObject({
  plan: transferImportPlanSchema
});

// --- Person import execute ---

export const transferPersonDecisionSchema = z.discriminatedUnion("kind", [
  strictContractObject({ kind: z.literal("create"), displayName: nonEmptyStringSchema }),
  strictContractObject({ kind: z.literal("upgrade"), roleId: idStringSchema })
]);

// Only name_conflict counterparts require an explicit decision; the backend never fills a default.
export const transferCounterpartDecisionSchema = z.discriminatedUnion("action", [
  strictContractObject({
    packageRoleId: idStringSchema,
    action: z.literal("bind_existing"),
    existingRoleId: idStringSchema
  }),
  strictContractObject({
    packageRoleId: idStringSchema,
    action: z.literal("create_renamed"),
    newName: nonEmptyStringSchema
  })
]);

export const transferPersonImportRequestSchema = strictContractObject({
  fileContent: nonEmptyStringSchema,
  personDecision: transferPersonDecisionSchema,
  counterpartDecisions: z.array(transferCounterpartDecisionSchema)
});

// Known at transaction commit time: whether an outbox embedding row was inserted ("queued") or the
// EMBEDDING env is absent ("unavailable"). The frontend renders it statically and never polls.
export const transferEmbeddingIndexingSchema = z.enum(["queued", "unavailable"]);

export const transferCounterpartOutcomeSchema = z.enum(["created", "reused_origin", "bound_existing", "created_renamed"]);

export const transferPersonImportResponseSchema = strictContractObject({
  personRoleId: idStringSchema,
  personAction: z.enum(["created", "upgraded"]),
  commitId: idStringSchema,
  counterparts: z.array(
    strictContractObject({
      packageRoleId: idStringSchema,
      roleId: idStringSchema,
      outcome: transferCounterpartOutcomeSchema
    })
  ),
  embeddingIndexing: transferEmbeddingIndexingSchema
});

// 409 replan payload: the standard error envelope shape plus the freshest plan for in-place rerender.
export const transferImportReplanResponseSchema = strictContractObject({
  error: strictContractObject({
    code: z.literal(transferImportReplanErrorCode),
    message: nonEmptyStringSchema,
    requestId: nonEmptyStringSchema
  }),
  plan: transferImportPlanSchema
});

// --- Workspace import ---

export const workspaceTransferImportRequestSchema = strictContractObject({
  fileContent: nonEmptyStringSchema,
  workspaceName: z
    .string()
    .refine((value) => value.trim().length >= 1 && value.trim().length <= workspaceDisplayNameMaxLength, {
      message: `Workspace display name must be 1-${workspaceDisplayNameMaxLength} characters.`
    })
});

export const workspaceTransferImportRoleResultSchema = strictContractObject({
  roleId: idStringSchema,
  displayName: nonEmptyStringSchema,
  profileClass: roleProfileClassSchema,
  identityKind: workspaceRoleIdentityKindSchema,
  hasDocument: z.boolean()
});

export const workspaceTransferImportResponseSchema = strictContractObject({
  workspaceId: idStringSchema,
  workspaceName: nonEmptyStringSchema,
  roles: z.array(workspaceTransferImportRoleResultSchema),
  // One memory_import commit per document-bearing role.
  commitIds: z.array(idStringSchema),
  embeddingIndexing: transferEmbeddingIndexingSchema
});

export type TransferKind = z.infer<typeof transferKindSchema>;
export type TransferRoleOrigin = z.infer<typeof transferRoleOriginSchema>;
export type TransferRole = z.infer<typeof transferRoleSchema>;
export type TransferManifestDocument = z.infer<typeof transferManifestDocumentSchema>;
export type TransferManifest = z.infer<typeof transferManifestSchema>;
export type TransferDocumentEntry = z.infer<typeof transferDocumentEntrySchema>;
export type PersonaTransferPackage = z.infer<typeof personaTransferPackageSchema>;
export type TransferPersonResolution = z.infer<typeof transferPersonResolutionSchema>;
export type TransferCounterpartResolution = z.infer<typeof transferCounterpartResolutionSchema>;
export type TransferImportPlanCounterpart = z.infer<typeof transferImportPlanCounterpartSchema>;
export type TransferImportPlan = z.infer<typeof transferImportPlanSchema>;
export type TransferImportPlanRequest = z.infer<typeof transferImportPlanRequestSchema>;
export type TransferImportPlanResponse = z.infer<typeof transferImportPlanResponseSchema>;
export type TransferPersonDecision = z.infer<typeof transferPersonDecisionSchema>;
export type TransferCounterpartDecision = z.infer<typeof transferCounterpartDecisionSchema>;
export type TransferPersonImportRequest = z.infer<typeof transferPersonImportRequestSchema>;
export type TransferEmbeddingIndexing = z.infer<typeof transferEmbeddingIndexingSchema>;
export type TransferCounterpartOutcome = z.infer<typeof transferCounterpartOutcomeSchema>;
export type TransferPersonImportResponse = z.infer<typeof transferPersonImportResponseSchema>;
export type TransferImportReplanResponse = z.infer<typeof transferImportReplanResponseSchema>;
export type WorkspaceTransferImportRequest = z.infer<typeof workspaceTransferImportRequestSchema>;
export type WorkspaceTransferImportRoleResult = z.infer<typeof workspaceTransferImportRoleResultSchema>;
export type WorkspaceTransferImportResponse = z.infer<typeof workspaceTransferImportResponseSchema>;
