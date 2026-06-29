import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { readProjectWorkspaceConfig } from "@persona-agent/local-workspace";

describe("project workspace configuration", () => {
  it("uses the repository default when PERSONA_PROJECT_WORKSPACE_DIR is absent", () => {
    const repositoryRoot = resolve(process.cwd());

    const config = readProjectWorkspaceConfig({}, { repositoryRoot });

    expect(config).toEqual({
      repositoryRoot,
      source: "default",
      workspaceDirectory: resolve(repositoryRoot, "tmp/person-workspace")
    });
  });

  it("resolves relative env values against the repository root", () => {
    const repositoryRoot = resolve(process.cwd());

    const config = readProjectWorkspaceConfig(
      { PERSONA_PROJECT_WORKSPACE_DIR: "tmp/debug-person" },
      { repositoryRoot }
    );

    expect(config).toMatchObject({
      repositoryRoot,
      source: "env",
      rawValue: "tmp/debug-person",
      workspaceDirectory: resolve(repositoryRoot, "tmp/debug-person")
    });
  });

  it("keeps absolute env values as the effective workspace directory", () => {
    const repositoryRoot = resolve(process.cwd());
    const absoluteWorkspace = resolve(repositoryRoot, "tmp/custom-person-workspace");

    const config = readProjectWorkspaceConfig(
      { PERSONA_PROJECT_WORKSPACE_DIR: absoluteWorkspace },
      { repositoryRoot }
    );

    expect(config).toMatchObject({
      repositoryRoot,
      source: "env",
      rawValue: absoluteWorkspace,
      workspaceDirectory: absoluteWorkspace
    });
  });

  it("rejects an explicitly empty configured workspace value", () => {
    expect(() =>
      readProjectWorkspaceConfig(
        { PERSONA_PROJECT_WORKSPACE_DIR: "   " },
        { repositoryRoot: resolve(process.cwd()) }
      )
    ).toThrow(/empty/i);
  });
});
