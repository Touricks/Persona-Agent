import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createLocalTraceWriter, readLocalTraceConfig } from "@persona-agent/local-trace";

const testRoots: string[] = [];

describe("dialogue snapshot writer", () => {
  afterEach(async () => {
    await Promise.all(testRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  it("writes manifest, source, and canonical message JSONL files for normalized imports", async () => {
    const workspaceDirectory = await makeTmpWorkspace("dialogue-normalized");
    const writer = await createLocalTraceWriter(
      readLocalTraceConfig({
        PERSONA_LOCAL_TRACE_ENABLED: "true",
        PERSONA_LOCAL_WORKSPACE_DIR: workspaceDirectory,
        PERSONA_LOCAL_TRACE_CAPTURE: "full"
      })
    );

    const result = await writer.writeDialogueSnapshot({
      timestamp: "2026-06-27T06:30:12.123Z",
      workspaceId: "ws_dialogue",
      sourceDocumentId: "src_dialogue",
      importFormat: "jsonl",
      parser: "parser-v1",
      sourceHash: "sha256:test",
      status: "normalized",
      source: { filename: "accepted.jsonl", rawText: "{\"message_id\":\"m1\"}" },
      canonicalMessages: [
        {
          id: "msg_1",
          sourceDocumentId: "src_dialogue",
          sourceMessageId: "m1",
          orderIndex: 0,
          timestamp: "2026-06-27T06:00:00.000Z",
          sourceSpeakerLabel: "speaker 1",
          text: "hello",
          replyTo: [],
          sourceSpan: { start: 0, end: 5 },
          messageType: "text"
        }
      ]
    });

    expect(existsSync(resolve(result.snapshotDir, "manifest.json"))).toBe(true);
    expect(existsSync(resolve(result.snapshotDir, "source.json"))).toBe(true);
    expect(existsSync(resolve(result.snapshotDir, "canonical-messages.jsonl"))).toBe(true);

    const manifest = JSON.parse(readFileSync(resolve(result.snapshotDir, "manifest.json"), "utf8"));
    expect(manifest).toMatchObject({
      workspaceId: "ws_dialogue",
      sourceDocumentId: "src_dialogue",
      importFormat: "jsonl",
      parser: "parser-v1",
      sourceHash: "sha256:test",
      status: "normalized",
      messageCount: 1
    });
    expect(manifest.snapshotId).toMatch(/^20260627T063012123Z-src_dialogue$/);

    const source = JSON.parse(readFileSync(resolve(result.snapshotDir, "source.json"), "utf8"));
    expect(source.rawText).toContain("message_id");

    const message = JSON.parse(readFileSync(resolve(result.snapshotDir, "canonical-messages.jsonl"), "utf8").trim());
    expect(message).toMatchObject({
      id: "msg_1",
      sourceDocumentId: "src_dialogue",
      text: "hello"
    });
  });

  it("writes a rejection snapshot without canonical messages", async () => {
    const workspaceDirectory = await makeTmpWorkspace("dialogue-rejected");
    const writer = await createLocalTraceWriter(
      readLocalTraceConfig({
        PERSONA_LOCAL_TRACE_ENABLED: "true",
        PERSONA_LOCAL_WORKSPACE_DIR: workspaceDirectory
      })
    );

    const result = await writer.writeDialogueSnapshot({
      timestamp: "2026-06-27T06:30:12.123Z",
      workspaceId: "ws_dialogue",
      importFormat: "jsonl",
      parser: "parser-v1",
      status: "rejected",
      rejectionReason: "missing timestamp",
      source: { filename: "bad.jsonl", rawText: "{}" },
      canonicalMessages: []
    });

    const manifest = JSON.parse(readFileSync(resolve(result.snapshotDir, "manifest.json"), "utf8"));
    expect(manifest).toMatchObject({
      status: "rejected",
      rejectionReason: "missing timestamp"
    });
    expect(existsSync(resolve(result.snapshotDir, "canonical-messages.jsonl"))).toBe(false);
  });
});

async function makeTmpWorkspace(label: string): Promise<string> {
  const root = resolve(process.cwd(), "tmp", `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(root, { recursive: true });
  testRoots.push(root);
  return root;
}
