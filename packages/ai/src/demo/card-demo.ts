import type { LearnedPatternSummary } from "@persona-agent/contracts";

import { demoWorkspaceFixture } from "./workspace-demo.js";

export function demoCardAuditFixture(workspaceId: string) {
  const fixture = demoWorkspaceFixture(workspaceId);
  return {
    fixtureId: "card.demo.evidence-first",
    cards: fixture.cards,
    evidenceSpans: fixture.evidenceSpans,
    summary: buildSummary(workspaceId, fixture)
  };
}

function buildSummary(workspaceId: string, fixture: ReturnType<typeof demoWorkspaceFixture>): LearnedPatternSummary {
  return {
    workspaceId: workspaceId as LearnedPatternSummary["workspaceId"],
    workflowStatus: "answer_ready",
    summary: "1 usable learned pattern is available.",
    usableCardCount: fixture.cards.length,
    disabledCardCount: 0,
    patterns: fixture.cards.map((card) => ({
      id: card.id,
      title: card.title,
      claim: card.claim,
      category: card.category,
      supportKind: card.supportKind,
      evidenceSpanIds: card.evidenceSpanIds,
      confidence: card.confidence,
      reviewStatus: card.reviewStatus
    })),
    evidenceSpans: fixture.evidenceSpans
  };
}
