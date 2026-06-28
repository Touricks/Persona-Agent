import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { prepareLocalTraceWorkspace, readLocalTraceConfig } from "@persona-agent/local-trace";

const testRoots: string[] = [];

describe("local trace paths", () => {
  afterEach(async () => {
    await Promise.all(testRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  it("keeps disabled configuration as a no-op", async () => {
    const config = readLocalTraceConfig({ PERSONA_LOCAL_TRACE_ENABLED: "false" });

    await expect(prepareLocalTraceWorkspace(config)).resolves.toBeNull();
  });

  it("requires an absolute workspace directory when enabled", () => {
    expect(() =>
      readLocalTraceConfig({
        PERSONA_LOCAL_TRACE_ENABLED: "true",
        PERSONA_LOCAL_WORKSPACE_DIR: "tmp/local-trace-relative"
      })
    ).toThrow(/absolute/i);
  });

  it("creates .persona trace and dialogue directories under the selected workspace", async () => {
    const workspaceDirectory = await makeTmpWorkspace("paths");
    const workspace = await prepareLocalTraceWorkspace(
      readLocalTraceConfig({
        PERSONA_LOCAL_TRACE_ENABLED: "true",
        PERSONA_LOCAL_WORKSPACE_DIR: workspaceDirectory
      })
    );

    expect(workspace).toMatchObject({
      rootDir: workspaceDirectory,
      personaDir: resolve(workspaceDirectory, ".persona"),
      traceDir: resolve(workspaceDirectory, ".persona/trace"),
      dialogueDir: resolve(workspaceDirectory, ".persona/dialogue")
    });
    expect(existsSync(resolve(workspaceDirectory, ".persona/trace"))).toBe(true);
    expect(existsSync(resolve(workspaceDirectory, ".persona/dialogue"))).toBe(true);
  });

  it("reports a filesystem diagnostic when the selected workspace path is a file", async () => {
    const workspacePath = resolve(process.cwd(), "tmp", `paths-file-${Date.now().toString(36)}.txt`);
    testRoots.push(workspacePath);
    await mkdir(resolve(workspacePath, ".."), { recursive: true });
    await writeFile(workspacePath, "not a directory", "utf8");

    await expect(
      prepareLocalTraceWorkspace(
        readLocalTraceConfig({
          PERSONA_LOCAL_TRACE_ENABLED: "true",
          PERSONA_LOCAL_WORKSPACE_DIR: workspacePath
        })
      )
    ).rejects.toThrow(/not a directory/i);
  });
});

async function makeTmpWorkspace(label: string): Promise<string> {
  const root = resolve(process.cwd(), "tmp", `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(root, { recursive: true });
  testRoots.push(root);
  return root;
}
