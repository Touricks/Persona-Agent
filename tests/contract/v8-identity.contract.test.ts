import { describe, expect, it } from "vitest";

import { analysisLensSchema, personEntitySchema, speakerPersonBindingSchema } from "@persona-agent/contracts";
import { validateIdentityFactEvidence } from "@persona-agent/persona-core";

describe("v8 identity contracts", () => {
  it("separates stable person identity from analysis lens roles", () => {
    expect(
      personEntitySchema.parse({
        id: "person_contract",
        workspaceId: "ws_contract",
        displayName: "Speaker One",
        aliases: ["说话人 1"],
        personType: "known_person",
        createdAt: "2026-06-27T00:00:00.000Z",
        updatedAt: "2026-06-27T00:00:00.000Z"
      })
    ).toMatchObject({
      displayName: "Speaker One"
    });

    expect(
      analysisLensSchema.parse({
        id: "lens_contract",
        workspaceId: "ws_contract",
        name: "Learn speaker decision style",
        purpose: "learn_person",
        perspectivePersonId: "person_contract",
        targetPersonIds: ["person_contract"],
        contextPersonIds: [],
        excludedPersonIds: [],
        createdAt: "2026-06-27T00:00:00.000Z",
        updatedAt: "2026-06-27T00:00:00.000Z"
      })
    ).toMatchObject({
      purpose: "learn_person"
    });
  });

  it("keeps binding confirmation metadata out of IdentityFact source authority", () => {
    expect(
      speakerPersonBindingSchema.parse({
        id: "bind_contract",
        workspaceId: "ws_contract",
        sourceDocumentId: "src_contract",
        sourceSpeakerId: "speaker_1",
        sourceSpeakerLabel: "说话人 1",
        personId: "person_contract",
        action: "bind_existing",
        status: "confirmed",
        confirmedByUser: true,
        confirmationEvidenceRefIds: ["evref_contract"],
        confirmedAt: "2026-06-27T00:00:00.000Z"
      })
    ).toMatchObject({
      confirmedByUser: true
    });

    expect(
      validateIdentityFactEvidence({
        assertionEvidenceRefIds: [],
        confirmationEvidenceRefIds: ["evref_contract"],
        source: { type: "user_confirmed" }
      })
    ).toMatchObject({
      ok: false
    });
  });
});
