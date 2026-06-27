import { describe, expect, it } from "vitest";

import { safeParseWindowExtractionOutput } from "@persona-agent/ai";

describe("provider output window boundary", () => {
  it("flags provider output whose quote message is outside the evidence window", () => {
    const result = safeParseWindowExtractionOutput({
      domain: "core",
      outputText:
        '{"status":"ok","valueObservations":{"core_motivation":[{"claim":"Outside quote.","evidence":[{"messageId":"msg_outside","quote":"Outside quote."}]}]}}',
      allowedMessageIds: ["msg_inside"]
    });

    expect(result).toMatchObject({
      ok: false,
      parseStatus: "parse_rejected",
      rejectionReason: "message_outside_window"
    });
  });
});
