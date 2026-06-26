import { expect, test } from "@playwright/test";

import {
  buildTransferAnswerExpressionRequest,
  demoWorkspaceFixture
} from "../../packages/ai/src/index.ts";
import { readApiEnv } from "../../apps/api/src/env.ts";
import { createProviderFromApiEnv, getProviderEnvironmentProfile } from "../../apps/api/src/provider.ts";

test("provider-backed transfer answer uses .env.local when available", async () => {
  const env = readApiEnv();
  const profile = getProviderEnvironmentProfile(env);
  test.skip(
    profile.healthStatus !== "healthy",
    `provider-unavailable: ${profile.reason ?? "missing provider configuration"}`
  );

  const fixture = demoWorkspaceFixture("ws_demo");
  const provider = createProviderFromApiEnv(env);
  const request = buildTransferAnswerExpressionRequest({
    workspaceId: "ws_demo",
    questionId: "q_demo",
    questionText: "How should I prepare for a similar discussion?",
    answerMode: "bounded",
    cards: fixture.cards,
    evidenceSpans: fixture.evidenceSpans,
    activeGuidance: [],
    memoryEntries: []
  });
  let trace: Awaited<ReturnType<typeof provider.generateStructured>>;
  try {
    trace = await provider.generateStructured(request);
  } catch (error) {
    test.skip(true, `provider-unavailable: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }

  expect(trace.provider).toBe(profile.providerName);
  expect(trace.model).toBe(profile.model);
  expect(trace.rawText.length).toBeGreaterThan(0);
});
