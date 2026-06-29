import { existsSync, readFileSync, readdirSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { readApiEnv } from "../../apps/api/src/env.js";
import { readWorkerEnv } from "../../apps/worker/src/env.js";
import { createLocalTraceWriter, readLocalTraceConfig } from "@persona-agent/local-trace";
import { readProjectWorkspaceConfig, writeProjectDocument } from "@persona-agent/local-workspace";

const testRoots: string[] = [];

describe("project workspace runtime integration", () => {
  afterEach(async () => {
    await Promise.all(testRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  it("resolves API and worker env to the same configured project workspace", async () => {
    const workspaceDirectory = await makeTmpWorkspace("runtime-env");
    const env = {
      PERSONA_PROJECT_WORKSPACE_DIR: workspaceDirectory,
      DATABASE_URL: "postgres://persona_agent:persona_agent@localhost:5433/persona_agent",
      REDIS_URL: "redis://localhost:6380"
    };

    expect(readApiEnv(env).projectWorkspace.workspaceDirectory).toBe(workspaceDirectory);
    expect(readWorkerEnv(env).projectWorkspace.workspaceDirectory).toBe(workspaceDirectory);
  });

  it("preserves multiple project document writes under .person", async () => {
    const workspaceDirectory = await makeTmpWorkspace("runtime-documents");
    const config = readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: workspaceDirectory });

    await writeProjectDocument(config, { documentType: "runtime-state", content: { sequence: 1 } });
    await writeProjectDocument(config, { documentType: "runtime-state", content: { sequence: 2, token: "secret" } });

    const documentDir = resolve(workspaceDirectory, ".person/documents");
    const files = readdirSync(documentDir).filter((name) => name.endsWith(".json"));
    expect(files).toHaveLength(2);
    expect(readFileSync(resolve(documentDir, files[1] ?? ""), "utf8")).not.toContain("secret");
  });

  it("keeps .person project documents separate from .persona local trace files", async () => {
    const traceWorkspace = await makeTmpWorkspace("runtime-trace");
    const projectWorkspace = await makeTmpWorkspace("runtime-person");

    const traceWriter = await createLocalTraceWriter(
      readLocalTraceConfig({
        PERSONA_LOCAL_TRACE_ENABLED: "true",
        PERSONA_LOCAL_WORKSPACE_DIR: traceWorkspace
      })
    );
    await traceWriter.writeModelCall({
      timestamp: "2026-06-28T06:30:00.000Z",
      traceId: "trace_project_workspace_separation",
      operation: "window_extraction",
      provider: "responses_api",
      model: "configured_endpoint",
      status: "succeeded",
      input: {},
      output: {}
    });
    await traceWriter.flush?.();

    await writeProjectDocument(readProjectWorkspaceConfig({ PERSONA_PROJECT_WORKSPACE_DIR: projectWorkspace }), {
      documentType: "runtime-state",
      content: { note: "debug copy" }
    });

    expect(existsSync(resolve(traceWorkspace, ".persona/trace/model-calls.jsonl"))).toBe(true);
    expect(existsSync(resolve(traceWorkspace, ".person"))).toBe(false);
    expect(existsSync(resolve(projectWorkspace, ".person/manifest.json"))).toBe(true);
    expect(existsSync(resolve(projectWorkspace, ".persona"))).toBe(false);
  });
});

async function makeTmpWorkspace(label: string): Promise<string> {
  const root = resolve(process.cwd(), "tmp", `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(root, { recursive: true });
  testRoots.push(root);
  return root;
}
