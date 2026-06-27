import { describe, expect, it } from "vitest";

import { personaCommitBuildRequestSchema, personaCommitBuildResponseSchema } from "@persona-agent/contracts";
import { personaCommitBuildRequest } from "../helpers/persona-commit-fixtures.js";

describe("persona commit runtime contracts", () => {
  it("keeps commit build request and response schemas repository-ready", () => {
    const request = personaCommitBuildRequestSchema.parse(
      personaCommitBuildRequest({
        workspaceId: "ws_contract-commit",
        personId: "person_contract-commit",
        statement: "Contract accepts aggregation snapshot seeds."
      })
    );
    expect(request.snapshotSeeds[0]?.personId).toBe("person_contract-commit");

    expect(
      personaCommitBuildResponseSchema.safeParse({
        data: {
          commit: undefined,
          snapshots: [],
          head: undefined
        }
      }).success
    ).toBe(false);
  });
});
