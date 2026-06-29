import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import type { ProjectWorkspaceConfiguration } from "./config.js";
import { ensureProjectWorkspaceManifest } from "./manifest.js";
import { prepareProjectWorkspace } from "./paths.js";
import { redactProjectWorkspaceValue } from "./redaction.js";

export interface ProjectDocumentInput {
  documentId?: string;
  documentType: string;
  createdAt?: string;
  workspaceId?: string;
  personId?: string;
  source?: string;
  content: unknown;
}

export interface ProjectDocumentWriteResult {
  written: true;
  documentId: string;
  documentPath: string;
  manifestPath: string;
}

export async function writeProjectDocument(
  config: ProjectWorkspaceConfiguration,
  input: ProjectDocumentInput
): Promise<ProjectDocumentWriteResult> {
  const workspace = await prepareProjectWorkspace(config);
  const documentId = uniqueDocumentId(workspace.documentsDir, input.documentId);
  const documentPath = resolve(workspace.documentsDir, `${documentId}.json`);
  const createdAt = input.createdAt ?? new Date().toISOString();
  const document = compactObject({
    documentId,
    documentType: input.documentType,
    createdAt,
    workspaceId: input.workspaceId,
    personId: input.personId,
    source: input.source,
    content: redactProjectWorkspaceValue(input.content),
    localDebugOnly: true
  });

  await writeFile(documentPath, `${JSON.stringify(document, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  await ensureProjectWorkspaceManifest(workspace, config, {
    documentCount: countProjectDocumentFiles(workspace.documentsDir)
  });

  return {
    written: true,
    documentId,
    documentPath,
    manifestPath: workspace.manifestPath
  };
}

function uniqueDocumentId(documentsDir: string, requestedId?: string): string {
  const base = sanitizeDocumentId(requestedId ?? `doc_${new Date().toISOString()}_${randomUUID()}`);
  if (!existsSync(resolve(documentsDir, `${base}.json`))) {
    return base;
  }
  for (let index = 1; index < 1_000; index += 1) {
    const candidate = `${base}_${index}`;
    if (!existsSync(resolve(documentsDir, `${candidate}.json`))) {
      return candidate;
    }
  }
  return `${base}_${randomUUID()}`;
}

function sanitizeDocumentId(value: string): string {
  const sanitized = value.trim().replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^_+|_+$/g, "");
  return sanitized.length > 0 ? sanitized : `doc_${randomUUID()}`;
}

function countProjectDocumentFiles(documentsDir: string): number {
  return readdirSync(documentsDir).filter((entry) => entry.endsWith(".json")).length;
}

function compactObject(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
}
