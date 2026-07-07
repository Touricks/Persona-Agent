// Transfer API service (ADR-020): builds export packages and runs the stateless two-phase person
// import plus the single-phase workspace import. Verification order is fixed (backend-design §3.1):
// JSON/zod parse → personaSchemaVersion compare → per-document hash against the PACKAGE ORIGINAL
// ids → package hash → only then id remapping and the repository transaction.
import {
  personaDocumentVersion,
  personaTransferPackageSchema,
  transferErrorCodes,
  transferFormatVersion,
  transferImportPlanResponseSchema,
  type PersonaTransferPackage,
  type TransferImportPlan,
  type TransferImportPlanResponse,
  type TransferKind,
  type TransferManifestDocument,
  type TransferPersonImportRequest,
  type TransferPersonImportResponse,
  type TransferRole,
  type WorkspaceTransferImportRequest,
  type WorkspaceTransferImportResponse
} from "@persona-memory/contracts";
import {
  buildPersonaDocumentHash,
  buildTransferPackageHash,
  RoleRepositoryError,
  TransferDecisionSetMismatchError,
  TransferRepository,
  TransferRepositoryError
} from "@persona-memory/db";
import { workspaceDisplayNameMaxLength } from "@persona-memory/contracts";
import { ApiError } from "./errors";
import type { WorkspaceService } from "./workspace-service";

export interface TransferServiceDependencies {
  transferRepository: TransferRepository;
  workspaceService: WorkspaceService;
  // Known at startup: whether the EMBEDDING_*/QDRANT_URL runtime is configured. Drives the typed
  // embeddingIndexing response value and whether import transactions insert an outbox row.
  embeddingConfigured: boolean;
}

// Carries the freshest plan out of a 409 decision-set mismatch so the route can attach it beside
// the standard error envelope (frontend re-renders step 2 in place).
export class TransferImportReplanError extends Error {
  readonly plan: TransferImportPlan;

  constructor(message: string, plan: TransferImportPlan) {
    super(message);
    this.name = "TransferImportReplanError";
    this.plan = plan;
  }
}

export class TransferService {
  private readonly transferRepository: TransferRepository;
  private readonly workspaceService: WorkspaceService;
  private readonly embeddingConfigured: boolean;

  // Creates the transfer service with repository dependencies.
  constructor(dependencies: TransferServiceDependencies) {
    this.transferRepository = dependencies.transferRepository;
    this.workspaceService = dependencies.workspaceService;
    this.embeddingConfigured = dependencies.embeddingConfigured;
  }

  // Builds the export package (workspace kind without roleId, person kind with): role catalog with
  // sticky origin fallback, active-head documents, per-document hashes, and the package hash.
  // Returns the pure JSON package body — file naming happens in the frontend (ADR-020 Q10).
  async exportPackage(workspaceId: string, roleId?: string): Promise<PersonaTransferPackage> {
    const kind: TransferKind = roleId === undefined ? "workspace" : "person";
    let data;
    try {
      data = await this.transferRepository.loadExportData(workspaceId, roleId);
    } catch (error) {
      throw mapTransferRepositoryError(error);
    }

    const roles: TransferRole[] = data.roles
      .map((role) => ({
        id: role.id,
        displayName: role.displayName,
        profileClass: role.profileClass,
        identityKind: role.identityKind,
        // Origin stickiness (ADR-020 Q4): keep the earliest known origin, else this workspace/role.
        origin: role.origin ?? { workspaceId, roleId: role.id }
      }))
      .sort((left, right) => left.id.localeCompare(right.id));
    const manifestDocuments: TransferManifestDocument[] = data.documents
      .map((entry) => ({ roleId: entry.roleId, documentHash: buildPersonaDocumentHash(entry.document) }))
      .sort((left, right) => left.roleId.localeCompare(right.roleId));
    const packageHash = buildTransferPackageHash({
      formatVersion: transferFormatVersion,
      personaSchemaVersion: personaDocumentVersion,
      kind,
      roles,
      manifestDocuments
    });
    // Prefill-only workspace name for the Workbench import dialog (workspace kind only; not hashed).
    const workspaceName = kind === "workspace" ? (await this.workspaceService.requireWorkspace(workspaceId)).displayName : undefined;

    return personaTransferPackageSchema.parse({
      formatVersion: transferFormatVersion,
      personaSchemaVersion: personaDocumentVersion,
      kind,
      ...(workspaceName === undefined ? {} : { workspaceName }),
      manifest: { packageHash, documents: manifestDocuments },
      roles,
      documents: [...data.documents].sort((left, right) => left.roleId.localeCompare(right.roleId))
    });
  }

  // Read-only person import analysis (phase 1 of the stateless two-phase import): full re-parse and
  // hash verification of the file, then the conflict/provenance plan. Zero writes.
  async planPersonImport(workspaceId: string, fileContent: string): Promise<TransferImportPlanResponse> {
    const pkg = this.parseAndVerifyPackage(fileContent, "person");
    const plan = await this.transferRepository.analyzePersonImport(workspaceId, pkg);

    return transferImportPlanResponseSchema.parse({ plan });
  }

  // Person import execute (phase 2): re-verifies the file from scratch, re-runs the analysis inside
  // the write transaction, validates the decision set, and lands everything atomically.
  async executePersonImport(workspaceId: string, request: TransferPersonImportRequest): Promise<TransferPersonImportResponse> {
    const pkg = this.parseAndVerifyPackage(request.fileContent, "person");
    try {
      const response = await this.transferRepository.executePersonImport({
        workspaceId,
        pkg,
        personDecision: request.personDecision,
        counterpartDecisions: request.counterpartDecisions,
        embeddingConfigured: this.embeddingConfigured
      });
      await this.workspaceService.touchActivity(workspaceId);
      return response;
    } catch (error) {
      if (error instanceof TransferDecisionSetMismatchError) {
        throw new TransferImportReplanError(error.message, error.plan);
      }
      if (error instanceof RoleRepositoryError && error.code === "ROLE_UPGRADE_NOT_ALLOWED") {
        // The analyzed upgrade candidate changed class between analysis and update (concurrent
        // write): re-run the read-only analysis and hand the fresh plan back as a 409 replan.
        const plan = await this.transferRepository.analyzePersonImport(workspaceId, pkg);
        throw new TransferImportReplanError(error.message, plan);
      }
      throw mapTransferRepositoryError(error);
    }
  }

  // Workspace import: single-phase (a new workspace is conflict-free by construction).
  async importWorkspace(ownerId: string, request: WorkspaceTransferImportRequest): Promise<WorkspaceTransferImportResponse> {
    const pkg = this.parseAndVerifyPackage(request.fileContent, "workspace");
    try {
      return await this.transferRepository.executeWorkspaceImport({
        ownerId,
        workspaceName: normalizeWorkspaceDisplayName(request.workspaceName),
        pkg,
        embeddingConfigured: this.embeddingConfigured
      });
    } catch (error) {
      throw mapTransferRepositoryError(error);
    }
  }

  // Fixed verification sequence (§3.1 — order is not negotiable): parse, schema version, kind,
  // package internal consistency, per-document hashes against the ORIGINAL package ids, package hash.
  private parseAndVerifyPackage(fileContent: string, expectedKind: TransferKind): PersonaTransferPackage {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(fileContent);
    } catch {
      throw new ApiError(400, transferErrorCodes.invalidTransferFile, "The file is not valid JSON.");
    }

    // Version compare BEFORE the strict schema parse so an old-schema package maps to the typed
    // schema_version_mismatch instead of a generic invalid-file error.
    if (typeof parsedJson === "object" && parsedJson !== null && !Array.isArray(parsedJson)) {
      const declaredVersion = (parsedJson as Record<string, unknown>).personaSchemaVersion;
      if (typeof declaredVersion === "string" && declaredVersion !== personaDocumentVersion) {
        throw new ApiError(
          409,
          transferErrorCodes.schemaVersionMismatch,
          `This file was exported with PersonaDocument schema '${declaredVersion}' but this system runs '${personaDocumentVersion}'. Re-export it from an up-to-date system.`
        );
      }
    }

    const parsed = personaTransferPackageSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new ApiError(
        400,
        transferErrorCodes.invalidTransferFile,
        "The file is not a valid persona transfer package.",
        parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }))
      );
    }
    const pkg = parsed.data;

    if (pkg.kind !== expectedKind) {
      throw new ApiError(
        400,
        transferErrorCodes.invalidTransferFile,
        expectedKind === "person"
          ? "This is a workspace transfer file. Import it from the Workbench 'Import workspace from file' entry instead."
          : "This is a person transfer file. Import it from the workspace Transfer Import page instead."
      );
    }
    assertPackageInternalConsistency(pkg);
    verifyPackageHashes(pkg);

    return pkg;
  }
}

// Cross-reference checks the strict zod schema cannot express: manifest/document alignment, role
// catalog coverage of documents and relationship counterparts, and person single-document shape.
function assertPackageInternalConsistency(pkg: PersonaTransferPackage): void {
  const roleIds = new Set(pkg.roles.map((role) => role.id));
  const documentRoleIds = pkg.documents.map((entry) => entry.roleId);
  if (new Set(documentRoleIds).size !== documentRoleIds.length) {
    throw invalidTransferFile("The package carries more than one document for the same role.");
  }
  if (pkg.kind === "person" && pkg.documents.length !== 1) {
    throw invalidTransferFile("A person transfer package must carry exactly one document.");
  }
  const manifestRoleIds = new Set(pkg.manifest.documents.map((entry) => entry.roleId));
  if (manifestRoleIds.size !== pkg.manifest.documents.length || manifestRoleIds.size !== documentRoleIds.length) {
    throw invalidTransferFile("The package manifest does not match its document list.");
  }
  for (const entry of pkg.documents) {
    if (!roleIds.has(entry.roleId)) {
      throw invalidTransferFile(`Document role '${entry.roleId}' is missing from the role catalog.`);
    }
    if (!manifestRoleIds.has(entry.roleId)) {
      throw invalidTransferFile(`Document role '${entry.roleId}' is missing from the manifest.`);
    }
    for (const memory of entry.document.relationshipMemories) {
      if (!roleIds.has(memory.counterpartRoleId)) {
        throw invalidTransferFile(`Relationship counterpart '${memory.counterpartRoleId}' is missing from the role catalog.`);
      }
    }
  }
}

// Recomputes every document hash against the package's ORIGINAL ids (before any remapping) and then
// the package hash; any mismatch → typed document_hash_mismatch (§3.1 step 2, ADR-020 Q5).
function verifyPackageHashes(pkg: PersonaTransferPackage): void {
  const manifestHashByRoleId = new Map(pkg.manifest.documents.map((entry) => [entry.roleId, entry.documentHash]));
  for (const entry of pkg.documents) {
    const expectedHash = manifestHashByRoleId.get(entry.roleId);
    const actualHash = buildPersonaDocumentHash(entry.document);
    if (expectedHash === undefined || expectedHash !== actualHash) {
      throw new ApiError(
        409,
        transferErrorCodes.documentHashMismatch,
        `Document content for role '${entry.roleId}' does not match its manifest hash — the file was modified after export.`
      );
    }
  }
  const expectedPackageHash = buildTransferPackageHash({
    formatVersion: pkg.formatVersion,
    personaSchemaVersion: pkg.personaSchemaVersion,
    kind: pkg.kind,
    roles: pkg.roles,
    manifestDocuments: pkg.manifest.documents
  });
  if (expectedPackageHash !== pkg.manifest.packageHash) {
    throw new ApiError(
      409,
      transferErrorCodes.documentHashMismatch,
      "The package hash does not match its content — the file was modified after export."
    );
  }
}

// Builds the typed invalid-file error.
function invalidTransferFile(message: string): ApiError {
  return new ApiError(400, transferErrorCodes.invalidTransferFile, message);
}

// Trims and validates the user-owned workspace display name (same rule as workspace creation).
function normalizeWorkspaceDisplayName(displayName: string): string {
  const normalized = displayName.trim();
  if (normalized.length === 0 || normalized.length > workspaceDisplayNameMaxLength) {
    throw new ApiError(
      400,
      "WORKSPACE_DISPLAY_NAME_INVALID",
      `Workspace display name must be 1-${workspaceDisplayNameMaxLength} characters.`
    );
  }

  return normalized;
}

// Maps typed transfer repository failures into stable public API errors.
function mapTransferRepositoryError(error: unknown): unknown {
  if (error instanceof TransferRepositoryError) {
    if (error.code === "PERSON_ALREADY_EXISTS") {
      return new ApiError(409, transferErrorCodes.personAlreadyExists, error.message);
    }
    if (error.code === "ROLE_NAME_CONFLICT") {
      return new ApiError(409, transferErrorCodes.roleNameConflict, error.message);
    }
    if (error.code === "WORKSPACE_ROLE_NOT_FOUND") {
      return new ApiError(404, "WORKSPACE_ROLE_NOT_FOUND", error.message);
    }
    return new ApiError(404, "TRANSFER_EXPORT_NO_ACTIVE_DOCUMENT", error.message);
  }
  return error;
}
