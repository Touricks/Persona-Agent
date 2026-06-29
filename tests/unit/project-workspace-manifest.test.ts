import { readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { prepareProjectWorkspace, readProjectWorkspaceConfig } from "@persona-agent/local-workspace";

const testRoots: string[] = [];

describe("project workspace manifest", () => {
  afterEach(async () => {
    await Promise.all(testRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  it("writes a compatible manifest and reuses it on restart", async () => {
    const workspaceDirectory = await makeTmpWorkspace("project-manifest");
    const config = readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: workspaceDirectory });

    const first = await prepareProjectWorkspace(config, { now: () => "2026-06-28T06:00:00.000Z" });
    const second = await prepareProjectWorkspace(config, { now: () => "2026-06-28T06:30:00.000Z" });
    const manifest = JSON.parse(readFileSync(first.manifestPath, "utf8"));

    expect(second.manifestPath).toBe(first.manifestPath);
    expect(manifest).toMatchObject({
      manifestKind: "persona-agent.project-workspace",
      manifestVersion: 1,
      workspaceDirectory,
      personDirectory: resolve(workspaceDirectory, ".person"),
      configurationSource: "env",
      createdAt: "2026-06-28T06:00:00.000Z",
      documentCount: 0
    });
    expect(manifest.updatedAt).toBe("2026-06-28T06:30:00.000Z");
  });

  it("rejects malformed existing manifests", async () => {
    const workspaceDirectory = await makeTmpWorkspace("project-manifest-malformed");
    await mkdir(resolve(workspaceDirectory, ".person"), { recursive: true });
    await writeFile(resolve(workspaceDirectory, ".person/manifest.json"), "{not-json", "utf8");

    await expect(
      prepareProjectWorkspace(readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: workspaceDirectory }))
    ).rejects.toThrow(/manifest.*malformed/i);
  });

  it("rejects incompatible existing manifests", async () => {
    const workspaceDirectory = await makeTmpWorkspace("project-manifest-conflict");
    await mkdir(resolve(workspaceDirectory, ".person"), { recursive: true });
    await writeFile(
      resolve(workspaceDirectory, ".person/manifest.json"),
      `${JSON.stringify({
        manifestKind: "persona-agent.project-workspace",
        manifestVersion: 1,
        workspaceDirectory: resolve(process.cwd(), "tmp/other-workspace"),
        personDirectory: resolve(process.cwd(), "tmp/other-workspace/.person"),
        configurationSource: "env",
        createdAt: "2026-06-28T06:00:00.000Z",
        updatedAt: "2026-06-28T06:00:00.000Z",
        documentCount: 0
      })}\n`,
      "utf8"
    );

    await expect(
      prepareProjectWorkspace(readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: workspaceDirectory }))
    ).rejects.toThrow(/manifest.*incompatible/i);
  });
});

async function makeTmpWorkspace(label: string): Promise<string> {
  const root = resolve(process.cwd(), "tmp", `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(root, { recursive: true });
  testRoots.push(root);
  return root;
}
