import { existsSync, readFileSync, readdirSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  prepareProjectWorkspace,
  readProjectWorkspaceConfig,
  writeProjectDocument
} from "@persona-agent/local-workspace";

const testRoots: string[] = [];

describe("project workspace file contract", () => {
  afterEach(async () => {
    await Promise.all(testRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  it("creates .person under a custom configured workspace without creating .persona", async () => {
    const workspaceDirectory = await makeTmpWorkspace("contract-custom");

    const prepared = await prepareProjectWorkspace(
      readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: workspaceDirectory })
    );

    expect(prepared.rootDir).toBe(workspaceDirectory);
    expect(existsSync(resolve(workspaceDirectory, ".person/manifest.json"))).toBe(true);
    expect(existsSync(resolve(workspaceDirectory, ".person/documents"))).toBe(true);
    expect(existsSync(resolve(workspaceDirectory, ".persona"))).toBe(false);
  });

  it("creates .person under the documented default workspace", async () => {
    const repositoryRoot = await makeTmpWorkspace("contract-default-root");
    const config = readProjectWorkspaceConfig({}, { repositoryRoot });

    const prepared = await prepareProjectWorkspace(config);

    expect(prepared.rootDir).toBe(resolve(repositoryRoot, "tmp/person-workspace"));
    expect(existsSync(resolve(repositoryRoot, "tmp/person-workspace/.person/manifest.json"))).toBe(true);
  });

  it("writes redacted complete project document JSON files", async () => {
    const workspaceDirectory = await makeTmpWorkspace("contract-document");

    const first = await writeProjectDocument(
      readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: workspaceDirectory }),
      {
        documentId: "unsafe/id with spaces",
        documentType: "runtime-state",
        createdAt: "2026-06-28T06:30:00.000Z",
        workspaceId: "ws_contract",
        personId: "person_contract",
        source: "contract-test",
        content: {
          note: "debug copy",
          apiKey: "secret",
          Authorization: "Bearer secret"
        }
      }
    );
    const second = await writeProjectDocument(
      readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: workspaceDirectory }),
      {
        documentId: "unsafe/id with spaces",
        documentType: "runtime-state",
        content: { note: "second copy" }
      }
    );

    expect(first.documentPath).not.toBe(second.documentPath);
    const files = readdirSync(resolve(workspaceDirectory, ".person/documents")).filter((name) => name.endsWith(".json"));
    expect(files).toHaveLength(2);
    const document = JSON.parse(readFileSync(first.documentPath, "utf8"));
    expect(document).toMatchObject({
      documentId: first.documentId,
      documentType: "runtime-state",
      createdAt: "2026-06-28T06:30:00.000Z",
      workspaceId: "ws_contract",
      personId: "person_contract",
      source: "contract-test",
      content: {
        note: "debug copy",
        apiKey: "[redacted]",
        Authorization: "[redacted]"
      }
    });
    expect(JSON.stringify(document)).not.toContain("secret");
  });
});

async function makeTmpWorkspace(label: string): Promise<string> {
  const root = resolve(process.cwd(), "tmp", `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(root, { recursive: true });
  testRoots.push(root);
  return root;
}
