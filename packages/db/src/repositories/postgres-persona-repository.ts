import type { PoolClient, QueryResultRow } from "pg";

import type { DatabaseRuntime } from "../client.js";
import type {
  PersonaDocumentRow,
  PersonaHeadRow,
  PersonaRepositoryCommitRow,
  PersonaSnapshotRow
} from "../schema/persona.js";
import type { PersonaRepository, PersonaRestoreSeed, SavePersonaCommitInput, SavePersonaCommitResult } from "./persona-repository.js";
import {
  personaCommitFromRow,
  personaCommitToRow,
  personaDocumentFromRow,
  personaDocumentToRow,
  personaHeadFromRow,
  personaHeadToRow,
  personaSnapshotFromRow,
  personaSnapshotToRow
} from "./persona-row-mappers.js";

export function createPostgresPersonaRepository(database: DatabaseRuntime): PersonaRepository {
  return {
    async saveCommitAtomic(input) {
      validateCommitCompleteness(input);
      const existing = await findCommitByHash(database, input.commit.workspaceId, input.commit.commitHash);
      if (existing) {
        return loadCommitResult(database, input.commit.workspaceId, existing.id);
      }

      const client = await database.pool.connect();
      try {
        await client.query("begin");
        await client.query(
          `
            insert into workspaces (id, name, created_at, updated_at)
            values ($1, $1, $2, $2)
            on conflict (id) do update set updated_at = excluded.updated_at
          `,
          [input.commit.workspaceId, input.commit.createdAt]
        );
        const currentHead = await selectHeadForUpdate(client, input.commit.workspaceId);
        const activeCommitId = currentHead?.active_commit_id ?? null;
        if (activeCommitId !== input.expectedParentCommitId) {
          throw new Error(
            `PersonaHead conflict: expected ${input.expectedParentCommitId ?? "root"}, found ${activeCommitId ?? "root"}.`
          );
        }

        await insertCommit(client, input.commit);
        for (const snapshot of input.snapshots) {
          await insertSnapshot(client, snapshot);
        }
        for (const document of input.documents) {
          await insertDocument(client, document);
        }
        await upsertHead(client, {
          workspaceId: input.commit.workspaceId,
          activeCommitId: input.commit.id,
          activeCommitNumber: input.commit.commitNumber,
          updatedAt: input.commit.createdAt
        });
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }

      return loadCommitResult(database, input.commit.workspaceId, input.commit.id);
    },

    async getHead(workspaceId) {
      const result = await database.pool.query<PersonaHeadQueryRow>(
        "select workspace_id, active_commit_id, active_commit_number, updated_at from persona_heads where workspace_id = $1",
        [workspaceId]
      );
      return result.rows[0] ? personaHeadFromRow(mapHeadRow(result.rows[0])) : null;
    },

    async getCommit(workspaceId, commitId) {
      const row = await getCommitRow(database, workspaceId, commitId);
      return row ? personaCommitFromRow(mapCommitRow(row)) : null;
    },

    async listCommits(workspaceId) {
      const result = await database.pool.query<PersonaCommitQueryRow>(
        `
          select *
          from persona_repository_commits
          where workspace_id = $1
          order by commit_number asc
        `,
        [workspaceId]
      );
      return result.rows.map((row) => personaCommitFromRow(mapCommitRow(row)));
    },

    async getSnapshot(workspaceId, commitId, personId) {
      const result = await database.pool.query<PersonaSnapshotQueryRow>(
        "select * from persona_snapshots where workspace_id = $1 and commit_id = $2 and person_id = $3",
        [workspaceId, commitId, personId]
      );
      return result.rows[0] ? personaSnapshotFromRow(mapSnapshotRow(result.rows[0])) : null;
    },

    async listSnapshotsForCommit(workspaceId, commitId) {
      const rows = await listSnapshotRows(database, workspaceId, commitId);
      return rows.map((row) => personaSnapshotFromRow(mapSnapshotRow(row)));
    },

    async getDocument(workspaceId, personId, commitId) {
      const result = await database.pool.query<PersonaDocumentQueryRow>(
        "select * from persona_documents where workspace_id = $1 and person_id = $2 and persona_commit_id = $3",
        [workspaceId, personId, commitId]
      );
      return result.rows[0] ? personaDocumentFromRow(mapDocumentRow(result.rows[0])) : null;
    },

    async getActiveDocument(workspaceId, personId) {
      const head = await this.getHead(workspaceId);
      if (!head?.activeCommitId) {
        return null;
      }
      return this.getDocument(workspaceId, personId, head.activeCommitId);
    },

    async restoreCommitSeed(workspaceId, targetCommitId): Promise<PersonaRestoreSeed> {
      const targetCommit = await this.getCommit(workspaceId, targetCommitId);
      if (!targetCommit) {
        throw new Error(`Restore target commit ${targetCommitId} was not found.`);
      }
      const targetSnapshots = await this.listSnapshotsForCommit(workspaceId, targetCommitId);
      if (targetSnapshots.length === 0) {
        throw new Error(`Restore target commit ${targetCommitId} has no snapshots.`);
      }
      return { targetCommit, targetSnapshots };
    }
  };
}

function validateCommitCompleteness(input: SavePersonaCommitInput): void {
  if (input.snapshots.length === 0) {
    throw new Error("Persona commit requires at least one snapshot.");
  }
  const documentKeys = new Set(input.documents.map((document) => `${document.personId}:${document.personaCommitId}`));
  for (const snapshot of input.snapshots) {
    if (snapshot.commitId !== input.commit.id) {
      throw new Error("Persona snapshot commit id must match commit.");
    }
    if (!documentKeys.has(`${snapshot.personId}:${input.commit.id}`)) {
      throw new Error(`Persona commit requires a PersonaDocument for ${snapshot.personId}.`);
    }
  }
}

async function findCommitByHash(
  database: DatabaseRuntime,
  workspaceId: string,
  commitHash: string
): Promise<PersonaCommitQueryRow | null> {
  const result = await database.pool.query<PersonaCommitQueryRow>(
    "select * from persona_repository_commits where workspace_id = $1 and commit_hash = $2",
    [workspaceId, commitHash]
  );
  return result.rows[0] ?? null;
}

async function getCommitRow(
  database: DatabaseRuntime,
  workspaceId: string,
  commitId: string
): Promise<PersonaCommitQueryRow | null> {
  const result = await database.pool.query<PersonaCommitQueryRow>(
    "select * from persona_repository_commits where workspace_id = $1 and id = $2",
    [workspaceId, commitId]
  );
  return result.rows[0] ?? null;
}

async function listSnapshotRows(
  database: DatabaseRuntime,
  workspaceId: string,
  commitId: string
): Promise<PersonaSnapshotQueryRow[]> {
  const result = await database.pool.query<PersonaSnapshotQueryRow>(
    "select * from persona_snapshots where workspace_id = $1 and commit_id = $2 order by person_id asc",
    [workspaceId, commitId]
  );
  return result.rows;
}

async function listDocumentRows(
  database: DatabaseRuntime,
  workspaceId: string,
  commitId: string
): Promise<PersonaDocumentQueryRow[]> {
  const result = await database.pool.query<PersonaDocumentQueryRow>(
    "select * from persona_documents where workspace_id = $1 and persona_commit_id = $2 order by person_id asc",
    [workspaceId, commitId]
  );
  return result.rows;
}

async function loadCommitResult(
  database: DatabaseRuntime,
  workspaceId: string,
  commitId: string
): Promise<SavePersonaCommitResult> {
  const commit = await getCommitRow(database, workspaceId, commitId);
  const headResult = await database.pool.query<PersonaHeadQueryRow>(
    "select workspace_id, active_commit_id, active_commit_number, updated_at from persona_heads where workspace_id = $1",
    [workspaceId]
  );
  if (!commit || !headResult.rows[0]) {
    throw new Error(`Persona commit ${commitId} readback failed.`);
  }
  const snapshots = await listSnapshotRows(database, workspaceId, commitId);
  const documents = await listDocumentRows(database, workspaceId, commitId);
  return {
    commit: personaCommitFromRow(mapCommitRow(commit)),
    snapshots: snapshots.map((row) => personaSnapshotFromRow(mapSnapshotRow(row))),
    head: personaHeadFromRow(mapHeadRow(headResult.rows[0])),
    documents: documents.map((row) => personaDocumentFromRow(mapDocumentRow(row)))
  };
}

async function selectHeadForUpdate(client: PoolClient, workspaceId: string): Promise<PersonaHeadQueryRow | null> {
  const result = await client.query<PersonaHeadQueryRow>(
    "select workspace_id, active_commit_id, active_commit_number, updated_at from persona_heads where workspace_id = $1 for update",
    [workspaceId]
  );
  return result.rows[0] ?? null;
}

async function insertCommit(client: PoolClient, commit: SavePersonaCommitInput["commit"]): Promise<void> {
  const row = personaCommitToRow(commit);
  await client.query(
    `
      insert into persona_repository_commits (
        id, workspace_id, parent_commit_id, commit_number, trigger, commit_hash, source_manifest,
        pipeline_manifest, affected_person_ids, snapshot_refs, change_summary, created_at
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    `,
    [
      row.id,
      row.workspaceId,
      row.parentCommitId ?? null,
      row.commitNumber,
      row.trigger,
      row.commitHash,
      JSON.stringify(row.sourceManifest),
      JSON.stringify(row.pipelineManifest),
      JSON.stringify(row.affectedPersonIds),
      JSON.stringify(row.snapshotRefs),
      JSON.stringify(row.changeSummary),
      row.createdAt
    ]
  );
}

async function insertSnapshot(client: PoolClient, snapshot: SavePersonaCommitInput["snapshots"][number]): Promise<void> {
  const row = personaSnapshotToRow(snapshot);
  await client.query(
    `
      insert into persona_snapshots (
        id, workspace_id, commit_id, person_id, core_profile, dialogue_profile, decision_profile,
        relationship_memories, topic_memories, evidence_gaps, dynamic_context, generated_at
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    `,
    [
      row.id,
      row.workspaceId,
      row.commitId,
      row.personId,
      JSON.stringify(row.coreProfile),
      JSON.stringify(row.dialogueProfile),
      JSON.stringify(row.decisionProfile),
      JSON.stringify(row.relationshipMemories),
      JSON.stringify(row.topicMemories),
      JSON.stringify(row.evidenceGaps),
      JSON.stringify(row.dynamicContext ?? []),
      row.generatedAt
    ]
  );
}

async function insertDocument(client: PoolClient, document: SavePersonaCommitInput["documents"][number]): Promise<void> {
  const row = personaDocumentToRow(document);
  await client.query(
    `
      insert into persona_documents (
        id, workspace_id, person_id, persona_commit_id, commit_number, core_profile, dialogue_profile,
        decision_profile, relationship_memories, topic_memories, evidence_gaps, dynamic_context, generated_at
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    `,
    [
      row.id,
      row.workspaceId,
      row.personId,
      row.personaCommitId,
      row.commitNumber,
      JSON.stringify(row.coreProfile),
      JSON.stringify(row.dialogueProfile),
      JSON.stringify(row.decisionProfile),
      JSON.stringify(row.relationshipMemories),
      JSON.stringify(row.topicMemories),
      JSON.stringify(row.evidenceGaps),
      JSON.stringify(row.dynamicContext ?? []),
      row.generatedAt
    ]
  );
}

async function upsertHead(client: PoolClient, head: SavePersonaCommitResult["head"]): Promise<void> {
  const row = personaHeadToRow(head);
  await client.query(
    `
      insert into persona_heads (workspace_id, active_commit_id, active_commit_number, updated_at)
      values ($1, $2, $3, $4)
      on conflict (workspace_id) do update set
        active_commit_id = excluded.active_commit_id,
        active_commit_number = excluded.active_commit_number,
        updated_at = excluded.updated_at
    `,
    [row.workspaceId, row.activeCommitId ?? null, row.activeCommitNumber ?? null, row.updatedAt]
  );
}

interface PersonaCommitQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  parent_commit_id: string | null;
  commit_number: number;
  trigger: string;
  commit_hash: string;
  source_manifest: unknown;
  pipeline_manifest: unknown;
  affected_person_ids: unknown;
  snapshot_refs: unknown;
  change_summary: unknown;
  created_at: Date;
}

interface PersonaSnapshotQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  commit_id: string;
  person_id: string;
  core_profile: unknown;
  dialogue_profile: unknown;
  decision_profile: unknown;
  relationship_memories: unknown;
  topic_memories: unknown;
  evidence_gaps: unknown;
  dynamic_context: unknown;
  generated_at: Date;
}

interface PersonaHeadQueryRow extends QueryResultRow {
  workspace_id: string;
  active_commit_id: string | null;
  active_commit_number: number | null;
  updated_at: Date;
}

interface PersonaDocumentQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  person_id: string;
  persona_commit_id: string;
  commit_number: number;
  core_profile: unknown;
  dialogue_profile: unknown;
  decision_profile: unknown;
  relationship_memories: unknown;
  topic_memories: unknown;
  evidence_gaps: unknown;
  dynamic_context: unknown;
  generated_at: Date;
}

function mapCommitRow(row: PersonaCommitQueryRow): PersonaRepositoryCommitRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    parentCommitId: row.parent_commit_id,
    commitNumber: row.commit_number,
    trigger: row.trigger,
    commitHash: row.commit_hash,
    sourceManifest: row.source_manifest,
    pipelineManifest: row.pipeline_manifest,
    affectedPersonIds: row.affected_person_ids,
    snapshotRefs: row.snapshot_refs,
    changeSummary: row.change_summary,
    createdAt: row.created_at
  };
}

function mapSnapshotRow(row: PersonaSnapshotQueryRow): PersonaSnapshotRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    commitId: row.commit_id,
    personId: row.person_id,
    coreProfile: row.core_profile,
    dialogueProfile: row.dialogue_profile,
    decisionProfile: row.decision_profile,
    relationshipMemories: row.relationship_memories,
    topicMemories: row.topic_memories,
    evidenceGaps: row.evidence_gaps,
    dynamicContext: row.dynamic_context,
    generatedAt: row.generated_at
  };
}

function mapHeadRow(row: PersonaHeadQueryRow): PersonaHeadRow {
  return {
    workspaceId: row.workspace_id,
    activeCommitId: row.active_commit_id,
    activeCommitNumber: row.active_commit_number,
    updatedAt: row.updated_at
  };
}

function mapDocumentRow(row: PersonaDocumentQueryRow): PersonaDocumentRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    personId: row.person_id,
    personaCommitId: row.persona_commit_id,
    commitNumber: row.commit_number,
    coreProfile: row.core_profile,
    dialogueProfile: row.dialogue_profile,
    decisionProfile: row.decision_profile,
    relationshipMemories: row.relationship_memories,
    topicMemories: row.topic_memories,
    evidenceGaps: row.evidence_gaps,
    dynamicContext: row.dynamic_context,
    generatedAt: row.generated_at
  };
}
