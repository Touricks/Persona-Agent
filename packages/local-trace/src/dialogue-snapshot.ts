import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

import type { PreparedLocalTraceWorkspace } from "./paths.js";
import { redactSensitiveValues } from "./redaction.js";

export type DialogueSnapshotStatus = "normalized" | "rejected";

export interface DialogueSnapshotInput {
  timestamp: string;
  workspaceId: string;
  sourceDocumentId?: string;
  importFormat: "feishu_txt" | "jsonl" | "system_correction_jsonl";
  parser: string;
  sourceHash?: string;
  status: DialogueSnapshotStatus;
  rejectionReason?: string;
  source: unknown;
  canonicalMessages: readonly unknown[];
}

export interface DialogueSnapshotWriteResult {
  written: boolean;
  snapshotId: string;
  snapshotDir: string;
  manifestPath: string;
}

export async function writeDialogueSnapshot(
  workspace: PreparedLocalTraceWorkspace,
  input: DialogueSnapshotInput
): Promise<DialogueSnapshotWriteResult> {
  const snapshotId = buildSnapshotId(input.timestamp, input.sourceDocumentId);
  const snapshotDir = resolve(workspace.dialogueDir, snapshotId);
  await mkdir(snapshotDir, { recursive: true });

  const manifestPath = resolve(snapshotDir, "manifest.json");
  const sourcePath = resolve(snapshotDir, "source.json");
  const canonicalMessagesPath = resolve(snapshotDir, "canonical-messages.jsonl");
  const manifest = compactObject({
    timestamp: input.timestamp,
    snapshotId,
    workspaceId: input.workspaceId,
    sourceDocumentId: input.sourceDocumentId,
    importFormat: input.importFormat,
    parser: input.parser,
    sourceHash: input.sourceHash,
    status: input.status,
    messageCount: input.status === "normalized" ? input.canonicalMessages.length : undefined,
    rejectionReason: input.rejectionReason
  });

  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  await writeFile(sourcePath, `${JSON.stringify(redactSensitiveValues(input.source), null, 2)}\n`, "utf8");

  if (input.status === "normalized" && input.canonicalMessages.length > 0) {
    const lines = input.canonicalMessages.map((message) => JSON.stringify(redactSensitiveValues(message))).join("\n");
    await writeFile(canonicalMessagesPath, `${lines}\n`, "utf8");
  }

  return {
    written: true,
    snapshotId,
    snapshotDir,
    manifestPath
  };
}

export function buildSnapshotId(timestamp: string, sourceDocumentId?: string): string {
  const compactTimestamp = timestamp.replace(/[-:]/g, "").replace(".", "");
  return sourceDocumentId ? `${compactTimestamp}-${sanitizePathSegment(sourceDocumentId)}` : compactTimestamp;
}

function sanitizePathSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function compactObject(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
}
