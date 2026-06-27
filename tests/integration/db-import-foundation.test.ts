import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { sourceImportResponseSchema } from "@persona-agent/contracts";
import {
  createDatabase,
  createPostgresImportRepository,
  runCoreMigrations,
  type DatabaseRuntime
} from "@persona-agent/db";
import { createApp } from "../../apps/api/src/app.js";
import { v8FixturePaths } from "../helpers/v8.js";

function databaseUrl(): string {
  const value = process.env.DATABASE_URL ?? "postgres://persona_agent:persona_agent@localhost:5433/persona_agent";
  return value;
}

async function withDatabase<T>(fn: (database: DatabaseRuntime) => Promise<T>): Promise<T> {
  const database = createDatabase({ connectionString: databaseUrl() });
  try {
    await runCoreMigrations(database);
    return await fn(database);
  } finally {
    await database.close();
  }
}

function workspaceId(name: string): string {
  return `ws_db-${name}-${Date.now().toString(36)}`;
}

describe("DB import foundation", () => {
  it("pings Postgres through the packages/db runtime", async () => {
    await withDatabase(async (database) => {
      await expect(database.ping()).resolves.toBe(true);
    });
  });

  it("runs the core import migration smoke check", async () => {
    await withDatabase(async (database) => {
      const tables = await database.pool.query<{ table_name: string }>(
        `
          select table_name
          from information_schema.tables
          where table_schema = 'public'
            and table_name in (
              'workspaces',
              'source_documents',
              'canonical_timeline_messages',
              'import_quality_reports',
              'queue_outbox'
            )
          order by table_name
        `
      );

      expect(tables.rows.map((row) => row.table_name)).toEqual([
        "canonical_timeline_messages",
        "import_quality_reports",
        "queue_outbox",
        "source_documents",
        "workspaces"
      ]);
    });
  });

  it("persists SourceDocument, canonical timeline, import quality, and outbox rows through the import route", async () => {
    await withDatabase(async (database) => {
      const importRepository = createPostgresImportRepository(database);
      const app = createApp({ sourceImport: { importRepository, now: () => "2026-06-27T00:00:00.000Z" } });
      const currentWorkspaceId = workspaceId("route");

      const response = await app.request(`/api/workspaces/${currentWorkspaceId}/sources`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          importFormat: "feishu_txt",
          filename: "feishu-reference.txt",
          rawText: readFileSync(v8FixturePaths.feishuReference, "utf8")
        })
      });

      expect(response.status).toBe(200);
      const body = sourceImportResponseSchema.parse(await response.json());
      const sourceId = body.data.sourceDocument.id;

      await expect(importRepository.getSourceDocument(currentWorkspaceId, sourceId)).resolves.toMatchObject({
        id: sourceId,
        workspaceId: currentWorkspaceId,
        importFormat: "feishu_txt",
        parseStatus: "warning",
        mergeStatus: "staged"
      });
      await expect(importRepository.listTimelineMessages(currentWorkspaceId, sourceId)).resolves.toHaveLength(6);
      await expect(importRepository.getImportQualityReport(currentWorkspaceId, sourceId)).resolves.toMatchObject({
        sourceDocumentId: sourceId,
        workspaceId: currentWorkspaceId,
        status: "warning"
      });
      await expect(importRepository.listOutboxEntries(currentWorkspaceId, sourceId)).resolves.toEqual([
        expect.objectContaining({
          queueName: "import-normalization",
          status: "pending"
        })
      ]);
    });
  });

  it("reads canonical timeline and import quality from persistence for the import response", async () => {
    await withDatabase(async (database) => {
      const importRepository = createPostgresImportRepository(database);
      const app = createApp({ sourceImport: { importRepository, now: () => "2026-06-27T00:00:00.000Z" } });
      const currentWorkspaceId = workspaceId("readback");

      const response = await app.request(`/api/workspaces/${currentWorkspaceId}/sources`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          importFormat: "jsonl",
          filename: "canonical-input.accepted.jsonl",
          rawText: readFileSync(v8FixturePaths.acceptedJsonl, "utf8")
        })
      });

      const body = sourceImportResponseSchema.parse(await response.json());
      const persistedTimeline = await importRepository.listTimelineMessages(
        currentWorkspaceId,
        body.data.sourceDocument.id
      );
      const persistedQuality = await importRepository.getImportQualityReport(
        currentWorkspaceId,
        body.data.sourceDocument.id
      );

      expect(body.data.timelineMessages.map((message) => message.id)).toEqual(
        persistedTimeline.map((message) => message.id)
      );
      expect(body.data.importQuality).toEqual(persistedQuality?.report);
      expect(body.data.canonicalMessages).toEqual(
        persistedTimeline.map((message) => ({
          message_id: message.sourceMessageId,
          timestamp: message.timestamp.toISOString(),
          speaker: message.sourceSpeakerLabel,
          text: message.text,
          reply_to: message.replyTo
        }))
      );
    });
  });

  it("keeps duplicate imports deterministic and idempotent", async () => {
    await withDatabase(async (database) => {
      const importRepository = createPostgresImportRepository(database);
      const app = createApp({ sourceImport: { importRepository, now: () => "2026-06-27T00:00:00.000Z" } });
      const currentWorkspaceId = workspaceId("duplicate");
      const rawText = readFileSync(v8FixturePaths.acceptedJsonl, "utf8");
      const request = {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          importFormat: "jsonl",
          filename: "canonical-input.accepted.jsonl",
          rawText
        })
      };

      const first = sourceImportResponseSchema.parse(
        await (await app.request(`/api/workspaces/${currentWorkspaceId}/sources`, request)).json()
      );
      const second = sourceImportResponseSchema.parse(
        await (await app.request(`/api/workspaces/${currentWorkspaceId}/sources`, request)).json()
      );

      expect(second.data.sourceDocument.id).toBe(first.data.sourceDocument.id);
      expect(second.data.timelineMessages.map((message) => message.id)).toEqual(
        first.data.timelineMessages.map((message) => message.id)
      );
      await expect(
        importRepository.listTimelineMessages(currentWorkspaceId, first.data.sourceDocument.id)
      ).resolves.toHaveLength(first.data.timelineMessages.length);
      await expect(importRepository.listOutboxEntries(currentWorkspaceId, first.data.sourceDocument.id)).resolves.toHaveLength(1);
    });
  });

  it("maps an unavailable database to a typed dependency error", async () => {
    const database = createDatabase({ connectionString: "postgres://persona_agent:persona_agent@127.0.0.1:1/persona_agent" });
    try {
      const app = createApp({
        sourceImport: {
          importRepository: createPostgresImportRepository(database),
          now: () => "2026-06-27T00:00:00.000Z"
        }
      });

      const response = await app.request(`/api/workspaces/${workspaceId("unavailable")}/sources`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          importFormat: "jsonl",
          rawText: readFileSync(v8FixturePaths.acceptedJsonl, "utf8")
        })
      });

      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({
        error: {
          code: "dependency_unavailable",
          recoverability: "retry"
        }
      });
    } finally {
      await database.close();
    }
  });
});
