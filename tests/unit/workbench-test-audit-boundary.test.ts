import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const personaProfilePath = resolve(process.cwd(), "apps/web/app/persona/[personId]/page.tsx");
const personaAnswerPath = resolve(process.cwd(), "apps/web/app/persona/[personId]/answer/page.tsx");
const testAuditPath = resolve(process.cwd(), "apps/web/app/test/evidence/page.tsx");

describe("Workbench test audit boundary", () => {
  it("keeps manual DTO builders out of formal persona workbench routes", () => {
    const formalSource = `${readFileSync(personaProfilePath, "utf8")}\n${readFileSync(personaAnswerPath, "utf8")}`;

    expect(formalSource).not.toContain("buildCommitBuildRequest");
    expect(formalSource).not.toContain("buildEvidenceTrace");
    expect(formalSource).not.toContain("buildTimelineMessages");
    expect(formalSource).not.toContain("buildCandidateObservation");
  });

  it("keeps manual DTO fixture construction inside the explicit Test Audit surface", () => {
    const auditSource = readFileSync(testAuditPath, "utf8");

    expect(auditSource).toContain("Test Audit");
    expect(auditSource).toContain("buildTimelineMessages");
    expect(auditSource).toContain("buildCandidateObservation");
  });
});
