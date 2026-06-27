import { expect, test } from "@playwright/test";

const timelineMessages = [
  {
    id: "msg_1",
    sourceDocumentId: "src_test",
    sourceMessageId: "source_1",
    orderIndex: 0,
    timestamp: "2026-06-27T00:00:00.000Z",
    sourceSpeakerLabel: "说话人 1",
    text: "结论必须回到原文引用。",
    replyTo: [],
    sourceSpan: { startOffset: 0, endOffset: 11 },
    parserQuality: "exact",
    messageType: "human_message"
  },
  {
    id: "msg_2",
    sourceDocumentId: "src_test",
    sourceMessageId: "source_2",
    orderIndex: 1,
    timestamp: "2026-06-27T00:01:00.000Z",
    sourceSpeakerLabel: "说话人 1",
    text: "如果引用缺失，就先标记证据不足。",
    replyTo: [],
    sourceSpan: { startOffset: 100, endOffset: 117 },
    parserQuality: "exact",
    messageType: "human_message"
  }
];

const speakerBindings = [
  {
    id: "bind_test",
    workspaceId: "ws_test",
    sourceDocumentId: "src_test",
    sourceSpeakerId: "speaker_test",
    sourceSpeakerLabel: "说话人 1",
    personId: "person_test",
    action: "bind_existing",
    status: "confirmed",
    confirmedByUser: true,
    confirmedAt: "2026-06-27T00:00:00.000Z"
  }
];

const providerOutput = {
  status: "ok",
  valueObservations: {
    core_motivation: [
      {
        claim: "说话人要求结论必须回到原文引用。",
        evidence: [{ messageId: "msg_1", quote: "结论必须回到原文引用" }]
      }
    ]
  }
};

const candidateObservation = {
  claim: "说话人要求结论必须回到原文引用。",
  evidence: [{ messageId: "msg_1", quote: "结论必须回到原文引用" }]
};

test("user can audit evidence windows, provider output, and observation validation", async ({ page }) => {
  await page.goto("/test/evidence");

  await expect(page.getByRole("heading", { level: 1, name: "Evidence Audit" })).toBeVisible();
  await page.getByLabel("Timeline messages JSON").fill(JSON.stringify(timelineMessages, null, 2));
  await page.getByLabel("Speaker bindings JSON").fill(JSON.stringify(speakerBindings, null, 2));
  await page.getByLabel("Provider output JSON").fill(JSON.stringify(providerOutput, null, 2));
  await page.getByLabel("Candidate observation JSON").fill(JSON.stringify(candidateObservation, null, 2));

  await page.getByRole("button", { name: "Build Windows" }).click();
  await expect(page.getByRole("cell", { name: "max_messages" })).toBeVisible();

  await page.getByRole("button", { name: "Parse Output" }).click();
  await expect(page.locator("pre").getByText('"status": "ok"')).toBeVisible();

  await page.getByRole("button", { name: "Validate Observation" }).click();
  await expect(page.getByText("validated")).toBeVisible();
  await expect(page.getByRole("cell", { name: "msg_1" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "结论必须回到原文引用" })).toBeVisible();
});
