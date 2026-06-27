import { describe, expect, it } from "vitest";

import { createPersonaCommit } from "@persona-agent/persona-core";
import { personaCommitBuildRequest } from "../helpers/persona-commit-fixtures.js";

describe("persona commit hash", () => {
  it("is reproducible for identical content even when createdAt differs", () => {
    const base = personaCommitBuildRequest({
      workspaceId: "ws_hash",
      personId: "person_hash",
      statement: "Content controls the commit hash.",
      createdAt: "2026-06-27T08:00:00.000Z"
    });
    const later = {
      ...base,
      createdAt: "2026-06-27T09:00:00.000Z"
    };

    const first = createPersonaCommit({ workspaceId: "ws_hash", ...base });
    const second = createPersonaCommit({ workspaceId: "ws_hash", ...later });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) {
      throw new Error("expected both commits");
    }
    expect(first.commit.commitHash).toBe(second.commit.commitHash);
    expect(first.commit.id).toBe(second.commit.id);
  });
});
