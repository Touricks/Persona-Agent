import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { prepareProjectWorkspace, readProjectWorkspaceConfig } from "@persona-agent/local-workspace";

const testRoots: string[] = [];

describe("project workspace paths", () => {
  afterEach(async () => {
    await Promise.all(testRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  it("creates .person and documents directories under the configured workspace", async () => {
    const workspaceDirectory = await makeTmpWorkspace("project-paths");
    const prepared = await prepareProjectWorkspace(
      readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: workspaceDirectory })
    );

    expect(prepared).toMatchObject({
      rootDir: workspaceDirectory,
      personDir: resolve(workspaceDirectory, ".person"),
      documentsDir: resolve(workspaceDirectory, ".person/documents"),
      manifestPath: resolve(workspaceDirectory, ".person/manifest.json")
    });
    expect(existsSync(resolve(workspaceDirectory, ".person"))).toBe(true);
    expect(existsSync(resolve(workspaceDirectory, ".person/documents"))).toBe(true);
    expect(existsSync(resolve(workspaceDirectory, ".persona"))).toBe(false);
  });

  it("reports a filesystem diagnostic when the selected workspace path is a file", async () => {
    const workspacePath = resolve(process.cwd(), "tmp", `project-path-file-${Date.now().toString(36)}.txt`);
    testRoots.push(workspacePath);
    await mkdir(resolve(workspacePath, ".."), { recursive: true });
    await writeFile(workspacePath, "not a directory", "utf8");

    await expect(
      prepareProjectWorkspace(readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: workspacePath }))
    ).rejects.toThrow(/not a directory/i);
  });
});

async function makeTmpWorkspace(label: string): Promise<string> {
  const root = resolve(process.cwd(), "tmp", `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(root, { recursive: true });
  testRoots.push(root);
  return root;
}
