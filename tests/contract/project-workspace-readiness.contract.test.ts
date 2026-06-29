import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../apps/api/src/app.js";
import { prepareProjectWorkspace, readProjectWorkspaceConfig } from "@persona-agent/local-workspace";

const testRoots: string[] = [];

describe("project workspace readiness contract", () => {
  afterEach(async () => {
    await Promise.all(testRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
    delete process.env.PERSONA_PROJECT_WORKSPACE_DIR;
  });

  it("reports effective .person workspace diagnostics without secrets", async () => {
    const workspaceDirectory = await makeTmpWorkspace("readiness");
    process.env.PERSONA_PROJECT_WORKSPACE_DIR = workspaceDirectory;
    await prepareProjectWorkspace(readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: workspaceDirectory }));

    const app = createApp();
    const response = await app.request("/ready");
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.dependencies.projectWorkspace).toMatchObject({
      configured: true,
      status: "ready",
      workspaceDirectory,
      personDirectory: resolve(workspaceDirectory, ".person"),
      configurationSource: "env",
      recoverability: "none"
    });
    expect(JSON.stringify(json)).not.toContain("TEXT_API_KEY");
    expect(JSON.stringify(json)).not.toContain("Bearer ");
  });
});

async function makeTmpWorkspace(label: string): Promise<string> {
  const root = resolve(process.cwd(), "tmp", `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(root, { recursive: true });
  testRoots.push(root);
  return root;
}
