import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { parseCanonicalJsonl } from "@persona-agent/persona-core";
import { v8FixturePaths } from "../helpers/v8.js";

describe("Canonical JSONL import parser", () => {
  it("accepts only v8 CanonicalInputMessage lines and reports rejected lines", () => {
    const accepted = parseCanonicalJsonl({
      text: readFileSync(v8FixturePaths.acceptedJsonl, "utf8")
    });

    expect(accepted.messages).toHaveLength(3);
    expect(accepted.rejections).toEqual([]);
    expect(accepted.messages[0]).toMatchObject({
      message_id: "msg_20260610_0001",
      reply_to: []
    });
    expect(accepted.messages[1]?.reply_to).toEqual(["msg_20260610_0001"]);

    const rejected = parseCanonicalJsonl({
      text: readFileSync(v8FixturePaths.rejectedJsonl, "utf8")
    });

    expect(rejected.messages).toEqual([]);
    expect(rejected.rejections.map((rejection) => rejection.reason)).toEqual([
      "missing timestamp",
      "invalid timestamp",
      "missing text"
    ]);
  });
});
