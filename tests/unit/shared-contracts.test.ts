import { describe, expect, test } from "vitest";

import {
  answerModeSchema,
  createId,
  feedbackTypeSchema,
  jobQueueNameSchema,
  recoverabilitySchema,
  normalizeTimelineJobPayloadSchema,
  userVisibleErrorSchema,
  memoryEntryStatusSchema,
  productRoleSchema,
  workflowStatusSchema,
  workspaceIdSchema
} from "@persona-agent/contracts";

describe("shared contract IDs", () => {
  test("workspace IDs are branded by prefix and reject other entity prefixes", () => {
    expect(workspaceIdSchema.parse("ws_123")).toBe("ws_123");
    expect(workspaceIdSchema.safeParse("ans_123").success).toBe(false);
    expect(createId("ws")).toMatch(/^ws_[0-9a-f-]{36}$/);
  });
});

describe("shared contract statuses", () => {
  test("core workflow statuses and user-facing enums reject unsupported values", () => {
    expect(workflowStatusSchema.parse("binding_required")).toBe("binding_required");
    expect(answerModeSchema.parse("bounded")).toBe("bounded");
    expect(productRoleSchema.parse("ideal_role")).toBe("ideal_role");
    expect(feedbackTypeSchema.parse("style_or_tone")).toBe("style_or_tone");
    expect(memoryEntryStatusSchema.parse("revoked")).toBe("revoked");

    expect(workflowStatusSchema.safeParse("role_guessed").success).toBe(false);
    expect(answerModeSchema.safeParse("confident").success).toBe(false);
  });
});

describe("shared error contracts", () => {
  test("user-visible errors include a known code, message, recoverability, and details", () => {
    const parsed = userVisibleErrorSchema.parse({
      code: "timeline_failed",
      message: "Could not parse this transcript into a usable timeline.",
      recoverability: "retry_or_upload_new_file",
      details: []
    });

    expect(parsed.recoverability).toBe(recoverabilitySchema.parse("retry_or_upload_new_file"));
    expect(userVisibleErrorSchema.safeParse({ code: "role_guessed", message: "bad" }).success).toBe(false);
  });
});

describe("job contract registry", () => {
  test("normalization job payloads validate queue names and branded IDs", () => {
    expect(jobQueueNameSchema.parse("timeline-normalization")).toBe("timeline-normalization");
    expect(
      normalizeTimelineJobPayloadSchema.parse({
        jobId: "job_1",
        workspaceId: "ws_1",
        sourceDocumentId: "src_1"
      })
    ).toEqual({
      jobId: "job_1",
      workspaceId: "ws_1",
      sourceDocumentId: "src_1"
    });

    expect(jobQueueNameSchema.safeParse("vector-indexing").success).toBe(false);
  });
});
