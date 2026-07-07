// Repository for Transfer (persona memory export/import, ADR-020): export snapshot reads, the
// stateless person-import analysis, and the single-transaction import writes. Hash verification
// runs in the service layer BEFORE id remapping (backend-design §3.1); this repository receives an
// already-verified package, re-runs the conflict analysis inside the import transaction, remaps
// ids, and writes roles → memory_import commit → document → head → blocks → outbox atomically.
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  personaDocumentSchema,
  personaDocumentVersion,
  transferFormatVersion,
  transferImportPlanSchema,
  transferPersonImportResponseSchema,
  workspaceTransferImportResponseSchema,
  type PersonaDocument,
  type PersonaTransferPackage,
  type TransferCounterpartDecision,
  type TransferCounterpartResolution,
  type TransferImportPlan,
  type TransferManifestDocument,
  type TransferPersonDecision,
  type TransferPersonImportResponse,
  type TransferPersonResolution,
  type TransferRole,
  type TransferRoleOrigin,
  type WorkspaceTransferImportResponse
} from "@persona-memory/contracts";
import { buildPersonaDocumentHash, insertPersonaProfileBlocks, stableStringify } from "./persona-document-write";
import { upgradeRoleClassToTarget, type RoleQueryable } from "./role-repository";

export type TransferRepositoryErrorCode =
  | "WORKSPACE_ROLE_NOT_FOUND"
  | "NO_ACTIVE_DOCUMENT"
  | "ROLE_NAME_CONFLICT"
  | "PERSON_ALREADY_EXISTS";

export class TransferRepositoryError extends Error {
  readonly code: TransferRepositoryErrorCode;

  // Creates a typed repository error for transfer API mapping.
  constructor(code: TransferRepositoryErrorCode, message: string) {
    super(message);
    this.name = "TransferRepositoryError";
    this.code = code;
  }
}

// Thrown when the execute decision set no longer matches the in-transaction re-analysis; carries
// the freshest plan so the API can answer 409 + plan for in-place step-2 rerender (ADR-020 Q1).
export class TransferDecisionSetMismatchError extends Error {
  readonly plan: TransferImportPlan;

  constructor(message: string, plan: TransferImportPlan) {
    super(message);
    this.name = "TransferDecisionSetMismatchError";
    this.plan = plan;
  }
}

export interface TransferExportRole {
  id: string;
  displayName: string;
  profileClass: "target" | "context" | "other";
  identityKind: "user_self" | "imported";
  origin: TransferRoleOrigin | undefined;
}

export interface TransferExportData {
  roles: TransferExportRole[];
  documents: Array<{ roleId: string; document: PersonaDocument }>;
}

export interface ExecutePersonImportInput {
  workspaceId: string;
  pkg: PersonaTransferPackage;
  personDecision: TransferPersonDecision;
  counterpartDecisions: readonly TransferCounterpartDecision[];
  embeddingConfigured: boolean;
}

export interface ExecuteWorkspaceImportInput {
  ownerId: string;
  workspaceName: string;
  pkg: PersonaTransferPackage;
  embeddingConfigured: boolean;
}

// Package-level hash (ADR-020 Q5): locks the role catalog plus the per-document hash list; document
// bodies are locked by their own hashes. Roles and manifest documents are sorted here so the hash
// is independent of caller ordering.
export function buildTransferPackageHash(input: {
  formatVersion: string;
  personaSchemaVersion: string;
  kind: "workspace" | "person";
  roles: readonly TransferRole[];
  manifestDocuments: readonly TransferManifestDocument[];
}): string {
  return createHash("sha256")
    .update(
      stableStringify({
        formatVersion: input.formatVersion,
        personaSchemaVersion: input.personaSchemaVersion,
        kind: input.kind,
        roles: [...input.roles].sort((left, right) => left.id.localeCompare(right.id)),
        documents: [...input.manifestDocuments].sort((left, right) => left.roleId.localeCompare(right.roleId))
      })
    )
    .digest("hex");
}

// Rewrites ONLY the workspace-relative ids inside a document: workspaceId, targetRoleId, and
// relationshipMemories[].counterpartRoleId (v12 topic/decision domains carry none). Evidence ids
// and sourceDocumentIds stay verbatim as unverifiable provenance (ADR-020 Decision #1).
export function remapPersonaDocument(
  document: PersonaDocument,
  workspaceId: string,
  targetRoleId: string,
  personaCommitId: string,
  roleIdMap: ReadonlyMap<string, string>
): PersonaDocument {
  return personaDocumentSchema.parse({
    ...document,
    workspaceId,
    targetRoleId,
    personaCommitId,
    relationshipMemories: document.relationshipMemories.map((memory) => {
      const mappedCounterpartId = roleIdMap.get(memory.counterpartRoleId);
      if (mappedCounterpartId === undefined) {
        throw new Error(`Transfer package references counterpart '${memory.counterpartRoleId}' missing from its role catalog.`);
      }
      return { ...memory, counterpartRoleId: mappedCounterpartId };
    })
  });
}

interface AnalyzedCounterpart {
  role: TransferRole;
  resolution: TransferCounterpartResolution;
}

interface PersonImportAnalysis {
  plan: TransferImportPlan;
  mainRole: TransferRole;
  mainDocument: PersonaDocument;
  counterparts: AnalyzedCounterpart[];
}

interface ExistingRoleRow {
  id: string;
  displayName: string;
  profileClass: string;
}

export class TransferRepository {
  private readonly pool: Pool;

  // Creates a transfer repository backed by a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Loads the export snapshot: full role registry (all classes) plus every active head document
  // for a workspace export, or the main role + referenced relationship counterparts for a person
  // export. Person export requires an active PersonaDocument head.
  async loadExportData(workspaceId: string, roleId?: string): Promise<TransferExportData> {
    if (roleId === undefined) {
      const roles = await this.loadExportRoles(workspaceId);
      const documents = await this.loadActiveHeadDocuments(workspaceId);
      return { roles, documents };
    }

    const documents = await this.loadActiveHeadDocuments(workspaceId, roleId);
    const mainDocument = documents[0];
    if (mainDocument === undefined) {
      throw new TransferRepositoryError("NO_ACTIVE_DOCUMENT", `Workspace role '${roleId}' has no active PersonaDocument to export.`);
    }
    const referencedRoleIds = new Set<string>([roleId]);
    for (const memory of mainDocument.document.relationshipMemories) {
      referencedRoleIds.add(memory.counterpartRoleId);
    }
    const roles = (await this.loadExportRoles(workspaceId)).filter((role) => referencedRoleIds.has(role.id));
    if (!roles.some((role) => role.id === roleId)) {
      throw new TransferRepositoryError("WORKSPACE_ROLE_NOT_FOUND", `Workspace role '${roleId}' was not found.`);
    }
    return { roles, documents };
  }

  // Runs the read-only person import analysis for the import-plan route (zero writes).
  async analyzePersonImport(workspaceId: string, pkg: PersonaTransferPackage): Promise<TransferImportPlan> {
    const analysis = await analyzePersonImport(this.pool, workspaceId, pkg);
    return analysis.plan;
  }

  // Executes a person import: re-runs the conflict analysis inside the transaction, validates the
  // decision set against it (mismatch → TransferDecisionSetMismatchError with the fresh plan), then
  // writes roles → memory_import commit #1 → document → head → blocks → outbox atomically.
  async executePersonImport(input: ExecutePersonImportInput): Promise<TransferPersonImportResponse> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const analysis = await analyzePersonImport(client, input.workspaceId, input.pkg);
      validatePersonDecisions(analysis, input.personDecision, input.counterpartDecisions);

      let personRoleId: string;
      let personAction: "created" | "upgraded";
      if (input.personDecision.kind === "create") {
        personRoleId = await insertTransferRole(client, {
          workspaceId: input.workspaceId,
          displayName: input.personDecision.displayName,
          profileClass: "target",
          identityKind: "imported",
          origin: analysis.mainRole.origin
        });
        personAction = "created";
      } else {
        await upgradeRoleClassToTarget(client, input.workspaceId, input.personDecision.roleId);
        await persistOriginIfNull(client, input.workspaceId, input.personDecision.roleId, analysis.mainRole.origin);
        personRoleId = input.personDecision.roleId;
        personAction = "upgraded";
      }

      const decisionsByPackageRoleId = new Map(input.counterpartDecisions.map((decision) => [decision.packageRoleId, decision]));
      const roleIdMap = new Map<string, string>([[analysis.mainRole.id, personRoleId]]);
      const counterpartResults: TransferPersonImportResponse["counterparts"] = [];
      for (const counterpart of analysis.counterparts) {
        const landed = await landCounterpart(client, input.workspaceId, counterpart, decisionsByPackageRoleId.get(counterpart.role.id), analysis.plan);
        roleIdMap.set(counterpart.role.id, landed.roleId);
        counterpartResults.push({ packageRoleId: counterpart.role.id, roleId: landed.roleId, outcome: landed.outcome });
      }

      const commitId = `persona_commit_${randomUUID()}`;
      const remapped = remapPersonaDocument(analysis.mainDocument, input.workspaceId, personRoleId, commitId, roleIdMap);
      const newDocumentHash = buildPersonaDocumentHash(remapped);
      await insertMemoryImportCommit(client, {
        commitId,
        workspaceId: input.workspaceId,
        targetRoleId: personRoleId,
        documentHash: newDocumentHash,
        pkg: input.pkg,
        origin: analysis.mainRole.origin,
        exportedDocumentHash: requireManifestDocumentHash(input.pkg, analysis.mainRole.id)
      });
      await insertImportedPersonaDocument(client, remapped, newDocumentHash);
      await upsertImportedPersonaHead(client, input.workspaceId, personRoleId, commitId);
      await insertPersonaProfileBlocks(client, remapped, newDocumentHash, []);
      if (input.embeddingConfigured) {
        await insertEmbeddingOutboxRow(client, input.workspaceId, personRoleId, commitId);
      }
      await client.query("COMMIT");

      return transferPersonImportResponseSchema.parse({
        personRoleId,
        personAction,
        commitId,
        counterparts: counterpartResults,
        embeddingIndexing: input.embeddingConfigured ? "queued" : "unavailable"
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw mapDisplayNameUniqueViolation(error);
    } finally {
      client.release();
    }
  }

  // Executes a workspace import: creates the workspace, restores the full role registry with new
  // ids and sticky origins, then writes one memory_import chain (commit #1 + document + head +
  // blocks + outbox row) per document-bearing role — all in one transaction.
  async executeWorkspaceImport(input: ExecuteWorkspaceImportInput): Promise<WorkspaceTransferImportResponse> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const workspaceId = `workspace_${randomUUID()}`;
      await client.query(`INSERT INTO workspaces (id, display_name, owner_id) VALUES ($1, $2, $3)`, [
        workspaceId,
        input.workspaceName,
        input.ownerId
      ]);

      const sortedRoles = [...input.pkg.roles].sort((left, right) => left.id.localeCompare(right.id));
      const roleIdMap = new Map<string, string>();
      const documentRoleIds = new Set(input.pkg.documents.map((entry) => entry.roleId));
      const roleResults: WorkspaceTransferImportResponse["roles"] = [];
      for (const role of sortedRoles) {
        const newRoleId = await insertTransferRole(client, {
          workspaceId,
          displayName: role.displayName,
          profileClass: role.profileClass,
          identityKind: role.identityKind ?? "imported",
          origin: role.origin
        });
        roleIdMap.set(role.id, newRoleId);
        roleResults.push({
          roleId: newRoleId,
          displayName: role.displayName,
          profileClass: role.profileClass,
          identityKind: role.identityKind ?? "imported",
          hasDocument: documentRoleIds.has(role.id)
        });
      }

      const commitIds: string[] = [];
      const sortedDocuments = [...input.pkg.documents].sort((left, right) => left.roleId.localeCompare(right.roleId));
      for (const entry of sortedDocuments) {
        const newRoleId = roleIdMap.get(entry.roleId);
        if (newRoleId === undefined) {
          throw new Error(`Transfer package document role '${entry.roleId}' is missing from its role catalog.`);
        }
        const packageRole = input.pkg.roles.find((role) => role.id === entry.roleId);
        const commitId = `persona_commit_${randomUUID()}`;
        const remapped = remapPersonaDocument(entry.document, workspaceId, newRoleId, commitId, roleIdMap);
        const newDocumentHash = buildPersonaDocumentHash(remapped);
        await insertMemoryImportCommit(client, {
          commitId,
          workspaceId,
          targetRoleId: newRoleId,
          documentHash: newDocumentHash,
          pkg: input.pkg,
          origin: packageRole?.origin ?? { workspaceId: entry.document.workspaceId, roleId: entry.roleId },
          exportedDocumentHash: requireManifestDocumentHash(input.pkg, entry.roleId)
        });
        await insertImportedPersonaDocument(client, remapped, newDocumentHash);
        await upsertImportedPersonaHead(client, workspaceId, newRoleId, commitId);
        await insertPersonaProfileBlocks(client, remapped, newDocumentHash, []);
        if (input.embeddingConfigured) {
          await insertEmbeddingOutboxRow(client, workspaceId, newRoleId, commitId);
        }
        commitIds.push(commitId);
      }
      await client.query("COMMIT");

      return workspaceTransferImportResponseSchema.parse({
        workspaceId,
        workspaceName: input.workspaceName,
        roles: roleResults,
        commitIds,
        embeddingIndexing: input.embeddingConfigured ? "queued" : "unavailable"
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw mapDisplayNameUniqueViolation(error);
    } finally {
      client.release();
    }
  }

  // Loads the full role registry rows for export (all profile classes, PRD resolution #5).
  private async loadExportRoles(workspaceId: string): Promise<TransferExportRole[]> {
    const result = await this.pool.query<{
      id: string;
      displayName: string;
      profileClass: string;
      identityKind: string;
      originWorkspaceId: string | null;
      originRoleId: string | null;
    }>(
      `SELECT
         id,
         display_name AS "displayName",
         profile_class AS "profileClass",
         identity_kind AS "identityKind",
         origin_workspace_id AS "originWorkspaceId",
         origin_role_id AS "originRoleId"
       FROM workspace_roles
       WHERE workspace_id = $1
       ORDER BY id ASC`,
      [workspaceId]
    );

    return result.rows.map((row) => ({
      id: row.id,
      displayName: row.displayName,
      profileClass: normalizeProfileClass(row.profileClass),
      identityKind: row.identityKind === "user_self" ? "user_self" : "imported",
      origin:
        row.originWorkspaceId === null || row.originRoleId === null
          ? undefined
          : { workspaceId: row.originWorkspaceId, roleId: row.originRoleId }
    }));
  }

  // Loads active-head PersonaDocuments (backfill-style commit-pinned read), optionally for one role.
  private async loadActiveHeadDocuments(workspaceId: string, roleId?: string): Promise<Array<{ roleId: string; document: PersonaDocument }>> {
    const conditions = ["d.workspace_id = $1", "d.persona_commit_id IN (SELECT active_commit_id FROM persona_heads WHERE workspace_id = $1 AND active_commit_id IS NOT NULL)"];
    const values: string[] = [workspaceId];
    if (roleId !== undefined) {
      values.push(roleId);
      conditions.push(`d.target_role_id = $${values.length}`);
    }
    const result = await this.pool.query<{
      targetRoleId: string;
      personaCommitId: string;
      roleProfile: unknown;
      dialogueStyleProfile: unknown;
      decisionActionProfile: unknown;
      relationshipMemories: unknown;
      topicMemories: unknown;
    }>(
      `SELECT
         d.target_role_id AS "targetRoleId",
         d.persona_commit_id AS "personaCommitId",
         d.role_profile AS "roleProfile",
         d.dialogue_style_profile AS "dialogueStyleProfile",
         d.decision_action_profile AS "decisionActionProfile",
         d.relationship_memories AS "relationshipMemories",
         d.topic_memories AS "topicMemories"
       FROM persona_documents d
       WHERE ${conditions.join(" AND ")}
       ORDER BY d.target_role_id ASC`,
      values
    );

    return result.rows.map((row) => ({
      roleId: row.targetRoleId,
      document: personaDocumentSchema.parse({
        workspaceId,
        targetRoleId: row.targetRoleId,
        personaCommitId: row.personaCommitId,
        roleProfile: row.roleProfile,
        dialogueStyleProfile: row.dialogueStyleProfile,
        decisionActionProfile: row.decisionActionProfile,
        relationshipMemories: row.relationshipMemories,
        topicMemories: row.topicMemories
      })
    }));
  }
}

// Runs the person-import conflict analysis (read-only): origin match beats name match for both the
// main person (ADR-020 Q9 provenance-over-name) and every counterpart.
async function analyzePersonImport(queryable: RoleQueryable, workspaceId: string, pkg: PersonaTransferPackage): Promise<PersonImportAnalysis> {
  const mainEntry = pkg.documents[0];
  if (mainEntry === undefined) {
    throw new Error("Person transfer package must carry exactly one document.");
  }
  const mainRole = pkg.roles.find((role) => role.id === mainEntry.roleId);
  if (mainRole === undefined) {
    throw new Error(`Transfer package document role '${mainEntry.roleId}' is missing from its role catalog.`);
  }

  let personResolution: TransferPersonResolution;
  const originHit = await findRoleByOrigin(queryable, workspaceId, mainRole.origin);
  if (originHit !== undefined && originHit.profileClass === "context") {
    personResolution = { kind: "upgrade_suggested", roleId: originHit.id };
  } else if (originHit !== undefined && originHit.profileClass === "target") {
    personResolution = { kind: "blocked_person_already_exists" };
  } else {
    const nameHit = await findRoleByDisplayName(queryable, workspaceId, mainRole.displayName);
    if (nameHit !== undefined) {
      personResolution = {
        kind: "name_conflict",
        ...(nameHit.profileClass === "context" ? { upgradeCandidateRoleId: nameHit.id } : {})
      };
    } else {
      personResolution = { kind: "create" };
    }
  }

  const counterparts: AnalyzedCounterpart[] = [];
  const sortedCounterpartRoles = pkg.roles
    .filter((role) => role.id !== mainRole.id)
    .sort((left, right) => left.id.localeCompare(right.id));
  for (const role of sortedCounterpartRoles) {
    const counterpartOriginHit = await findRoleByOrigin(queryable, workspaceId, role.origin);
    if (counterpartOriginHit !== undefined) {
      counterparts.push({ role, resolution: { kind: "origin_match", existingRoleId: counterpartOriginHit.id } });
      continue;
    }
    const counterpartNameHit = await findRoleByDisplayName(queryable, workspaceId, role.displayName);
    if (counterpartNameHit !== undefined) {
      counterparts.push({ role, resolution: { kind: "name_conflict", suggestedBindRoleId: counterpartNameHit.id } });
      continue;
    }
    counterparts.push({ role, resolution: { kind: "auto_create" } });
  }

  const plan = transferImportPlanSchema.parse({
    person: {
      displayName: mainRole.displayName,
      wasUserSelf: mainRole.identityKind === "user_self",
      resolution: personResolution
    },
    counterparts: counterparts.map((counterpart) => ({
      packageRoleId: counterpart.role.id,
      displayName: counterpart.role.displayName,
      origin: counterpart.role.origin,
      resolution: counterpart.resolution
    }))
  });

  return { plan, mainRole, mainDocument: mainEntry.document, counterparts };
}

// Validates the execute decision set against the in-transaction analysis (ADR-020 Q1/Q9): blocked
// person → typed error; upgrade must target the analyzed candidate; every name_conflict counterpart
// needs exactly one explicit decision and nothing else may carry one.
function validatePersonDecisions(
  analysis: PersonImportAnalysis,
  personDecision: TransferPersonDecision,
  counterpartDecisions: readonly TransferCounterpartDecision[]
): void {
  const resolution = analysis.plan.person.resolution;
  if (resolution.kind === "blocked_person_already_exists") {
    throw new TransferRepositoryError(
      "PERSON_ALREADY_EXISTS",
      `Person '${analysis.mainRole.displayName}' already exists as a target role in this workspace (merge imports are not supported).`
    );
  }
  if (personDecision.kind === "upgrade") {
    const upgradeCandidateRoleId =
      resolution.kind === "upgrade_suggested"
        ? resolution.roleId
        : resolution.kind === "name_conflict"
          ? resolution.upgradeCandidateRoleId
          : undefined;
    if (upgradeCandidateRoleId === undefined || upgradeCandidateRoleId !== personDecision.roleId) {
      throw new TransferDecisionSetMismatchError(
        `Upgrade decision references role '${personDecision.roleId}' which the current analysis no longer supports.`,
        analysis.plan
      );
    }
  }

  const requiredPackageRoleIds = new Set(
    analysis.counterparts.filter((counterpart) => counterpart.resolution.kind === "name_conflict").map((counterpart) => counterpart.role.id)
  );
  const seenPackageRoleIds = new Set<string>();
  for (const decision of counterpartDecisions) {
    if (!requiredPackageRoleIds.has(decision.packageRoleId) || seenPackageRoleIds.has(decision.packageRoleId)) {
      throw new TransferDecisionSetMismatchError(
        `Counterpart decision for '${decision.packageRoleId}' does not match the current conflict analysis.`,
        analysis.plan
      );
    }
    seenPackageRoleIds.add(decision.packageRoleId);
  }
  for (const packageRoleId of requiredPackageRoleIds) {
    if (!seenPackageRoleIds.has(packageRoleId)) {
      throw new TransferDecisionSetMismatchError(
        `Counterpart '${packageRoleId}' has a name conflict but no explicit decision was provided.`,
        analysis.plan
      );
    }
  }
}

// Lands one counterpart inside the import transaction and reports the typed outcome.
async function landCounterpart(
  client: PoolClient,
  workspaceId: string,
  counterpart: AnalyzedCounterpart,
  decision: TransferCounterpartDecision | undefined,
  plan: TransferImportPlan
): Promise<{ roleId: string; outcome: "created" | "reused_origin" | "bound_existing" | "created_renamed" }> {
  if (counterpart.resolution.kind === "origin_match") {
    return { roleId: counterpart.resolution.existingRoleId, outcome: "reused_origin" };
  }
  if (counterpart.resolution.kind === "auto_create") {
    const roleId = await insertTransferRole(client, {
      workspaceId,
      displayName: counterpart.role.displayName,
      profileClass: "context",
      identityKind: "imported",
      origin: counterpart.role.origin
    });
    return { roleId, outcome: "created" };
  }
  if (decision === undefined) {
    throw new Error(`Counterpart '${counterpart.role.id}' reached landing without a decision.`);
  }
  if (decision.action === "bind_existing") {
    const existing = await findRoleById(client, workspaceId, decision.existingRoleId);
    if (existing === undefined) {
      throw new TransferDecisionSetMismatchError(
        `Counterpart bind decision references role '${decision.existingRoleId}' which no longer exists.`,
        plan
      );
    }
    return { roleId: existing.id, outcome: "bound_existing" };
  }
  const roleId = await insertTransferRole(client, {
    workspaceId,
    displayName: decision.newName,
    profileClass: "context",
    identityKind: "imported",
    origin: counterpart.role.origin
  });
  return { roleId, outcome: "created_renamed" };
}

interface InsertTransferRoleInput {
  workspaceId: string;
  displayName: string;
  profileClass: "target" | "context" | "other";
  identityKind: "user_self" | "imported";
  origin: TransferRoleOrigin | undefined;
}

// Inserts one imported role with sticky origin provenance; display-name unique violations are
// mapped by the transaction wrapper to the typed role_name_conflict error.
async function insertTransferRole(client: PoolClient, input: InsertTransferRoleInput): Promise<string> {
  const roleId = `role_${randomUUID()}`;
  await client.query(
    `INSERT INTO workspace_roles (id, workspace_id, display_name, note, aliases, profile_class, identity_kind, origin_workspace_id, origin_role_id)
     VALUES ($1, $2, $3, '', '[]'::jsonb, $4, $5, $6, $7)`,
    [
      roleId,
      input.workspaceId,
      input.displayName.trim(),
      input.profileClass,
      input.identityKind,
      input.origin?.workspaceId ?? null,
      input.origin?.roleId ?? null
    ]
  );
  return roleId;
}

// Persists origin on an upgraded role only when it has none yet (origin stickiness: never overwrite).
async function persistOriginIfNull(client: PoolClient, workspaceId: string, roleId: string, origin: TransferRoleOrigin | undefined): Promise<void> {
  if (origin === undefined) {
    return;
  }
  await client.query(
    `UPDATE workspace_roles
        SET origin_workspace_id = $3,
            origin_role_id = $4,
            updated_at = now()
      WHERE workspace_id = $1 AND id = $2 AND origin_workspace_id IS NULL`,
    [workspaceId, roleId, origin.workspaceId, origin.roleId]
  );
}

interface InsertMemoryImportCommitInput {
  commitId: string;
  workspaceId: string;
  targetRoleId: string;
  documentHash: string;
  pkg: PersonaTransferPackage;
  origin: TransferRoleOrigin | undefined;
  exportedDocumentHash: string;
}

// Inserts the memory_import commit #1 (ADR-020 Q5): source_manifest_hash = the package manifest
// hash; the source_manifest jsonb carries the reconciliation chain {kind, formatVersion,
// packageManifestHash, origin, exportedDocumentHash}. profile_document_hash is the re-hashed value
// after id remapping — intentionally different from the manifest's exported hash.
async function insertMemoryImportCommit(client: PoolClient, input: InsertMemoryImportCommitInput): Promise<void> {
  const commitNumberResult = await client.query<{ nextCommitNumber: number }>(
    `SELECT COALESCE(MAX(commit_number), 0)::int + 1 AS "nextCommitNumber"
     FROM persona_version_commits
     WHERE workspace_id = $1 AND target_role_id = $2`,
    [input.workspaceId, input.targetRoleId]
  );
  const commitNumber = commitNumberResult.rows[0]?.nextCommitNumber ?? 1;
  const sourceManifest = {
    kind: "transfer_import",
    formatVersion: transferFormatVersion,
    packageManifestHash: input.pkg.manifest.packageHash,
    origin: input.origin ?? null,
    exportedDocumentHash: input.exportedDocumentHash
  };
  await client.query(
    `INSERT INTO persona_version_commits
       (id, workspace_id, target_role_id, commit_number, parent_commit_id, trigger, source_manifest_hash, profile_document_hash, source_manifest, profile_change_summary)
     VALUES ($1, $2, $3, $4, NULL, 'memory_import', $5, $6, $7::jsonb, '{}'::jsonb)`,
    [input.commitId, input.workspaceId, input.targetRoleId, commitNumber, input.pkg.manifest.packageHash, input.documentHash, JSON.stringify(sourceManifest)]
  );
}

// Inserts the commit-pinned imported PersonaDocument snapshot.
async function insertImportedPersonaDocument(client: PoolClient, document: PersonaDocument, documentHash: string): Promise<void> {
  await client.query(
    `INSERT INTO persona_documents
       (id, workspace_id, target_role_id, persona_commit_id, document_version, role_profile, dialogue_style_profile, decision_action_profile, relationship_memories, topic_memories, document_hash)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11)`,
    [
      `persona_doc_${randomUUID()}`,
      document.workspaceId,
      document.targetRoleId,
      document.personaCommitId,
      personaDocumentVersion,
      JSON.stringify(document.roleProfile),
      JSON.stringify(document.dialogueStyleProfile),
      JSON.stringify(document.decisionActionProfile),
      JSON.stringify(document.relationshipMemories),
      JSON.stringify(document.topicMemories),
      documentHash
    ]
  );
}

// Points the active head at the imported commit.
async function upsertImportedPersonaHead(client: PoolClient, workspaceId: string, targetRoleId: string, commitId: string): Promise<void> {
  await client.query(
    `INSERT INTO persona_heads (workspace_id, target_role_id, active_commit_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (workspace_id, target_role_id) DO UPDATE
       SET active_commit_id = EXCLUDED.active_commit_id,
           updated_at = now()`,
    [workspaceId, targetRoleId, commitId]
  );
}

// Inserts the pending outbox row for the Transfer async embedding chain (ADR-020 Q6) inside the
// import transaction — core write and enqueue intent commit or roll back together. The job id
// mirrors buildDeterministicJobId for the persona-embedding queue so retries stay idempotent.
async function insertEmbeddingOutboxRow(client: PoolClient, workspaceId: string, targetRoleId: string, personaCommitId: string): Promise<void> {
  const digest = createHash("sha256").update(`persona-embedding:${personaCommitId}`).digest("hex").slice(0, 32);
  await client.query(
    `INSERT INTO queue_outbox (id, workspace_id, queue_name, job_name, job_id, payload, status)
     VALUES ($1, $2, 'persona-embedding', 'index_persona_embeddings', $3, $4::jsonb, 'pending')`,
    [`outbox_${randomUUID()}`, workspaceId, `pm_persona_embedding_${digest}`, JSON.stringify({ workspaceId, targetRoleId, personaCommitId })]
  );
}

// Finds a workspace role by exact origin provenance match (target workspace only, ADR-020 Q4).
async function findRoleByOrigin(queryable: RoleQueryable, workspaceId: string, origin: TransferRoleOrigin | undefined): Promise<ExistingRoleRow | undefined> {
  if (origin === undefined) {
    return undefined;
  }
  const result = await queryable.query<ExistingRoleRow>(
    `SELECT id, display_name AS "displayName", profile_class AS "profileClass"
       FROM workspace_roles
      WHERE workspace_id = $1 AND origin_workspace_id = $2 AND origin_role_id = $3
      ORDER BY created_at ASC
      LIMIT 1`,
    [workspaceId, origin.workspaceId, origin.roleId]
  );
  return result.rows[0];
}

// Finds a workspace role by exact display name.
async function findRoleByDisplayName(queryable: RoleQueryable, workspaceId: string, displayName: string): Promise<ExistingRoleRow | undefined> {
  const result = await queryable.query<ExistingRoleRow>(
    `SELECT id, display_name AS "displayName", profile_class AS "profileClass"
       FROM workspace_roles
      WHERE workspace_id = $1 AND display_name = $2`,
    [workspaceId, displayName.trim()]
  );
  return result.rows[0];
}

// Finds a workspace role by id.
async function findRoleById(queryable: RoleQueryable, workspaceId: string, roleId: string): Promise<ExistingRoleRow | undefined> {
  const result = await queryable.query<ExistingRoleRow>(
    `SELECT id, display_name AS "displayName", profile_class AS "profileClass"
       FROM workspace_roles
      WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, roleId]
  );
  return result.rows[0];
}

// Reads the manifest hash entry for one exported document (validated earlier by the service).
function requireManifestDocumentHash(pkg: PersonaTransferPackage, roleId: string): string {
  const entry = pkg.manifest.documents.find((document) => document.roleId === roleId);
  if (entry === undefined) {
    throw new Error(`Transfer package manifest has no document hash for role '${roleId}'.`);
  }
  return entry.documentHash;
}

// Narrows the stored profile_class column to the transfer catalog vocabulary.
function normalizeProfileClass(profileClass: string): "target" | "context" | "other" {
  if (profileClass === "target" || profileClass === "context") {
    return profileClass;
  }
  return "other";
}

// Maps a workspace_roles display-name unique violation to the typed role_name_conflict error.
// The constraint is matched by substring because the migrated DB names it
// workspace_roles_workspace_id_display_name_key (inline UNIQUE) while the drizzle schema calls it
// workspace_roles_workspace_display_name_idx.
function mapDisplayNameUniqueViolation(error: unknown): unknown {
  if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "23505") {
    const constraint = (error as { constraint?: unknown }).constraint;
    if (typeof constraint === "string" && constraint.startsWith("workspace_roles") && constraint.includes("display_name")) {
      return new TransferRepositoryError("ROLE_NAME_CONFLICT", "A role with this display name already exists in the workspace.");
    }
  }
  return error;
}
