// Unit tests for the read-time 语感样本 (voice-sample) strip over existing nl-memory-note.v1 blocks
// (087 §4/W2.3, D1 unconditional gist-only). Covers the happy strip, the label-absent no-op (v2
// blocks), and the fail-closed path when the closing marker is missing.
import { describe, expect, it } from "vitest";
import { DIALOGUE_SAMPLE_LABEL } from "@persona-memory/contracts";
import { stripDialogueSampleSection } from "./index";

// Builds a v1-shape dialogue block with an optional verbatim sample section and optional closer.
function dialogueBlock(options: { withSample: boolean; withCloser?: boolean }): string {
  const lines = [
    "[ProfileBlock]",
    "section: dialogue_style",
    "renderVersion: nl-memory-note.v1",
    "content:",
    "风格概要：语气亲和放松。",
    "近期语气基调：",
    "- 表达直白接地气",
    "表达习惯：",
    "- 提问多用确认式反问"
  ];
  if (options.withSample) {
    lines.push(DIALOGUE_SAMPLE_LABEL, "- 哎，你好，能听得见吗？", "- 理解，诶，所以简化了输入，是吗？");
  }
  if (options.withCloser !== false) {
    lines.push("[/ProfileBlock]");
  }
  return lines.join("\n");
}

describe("stripDialogueSampleSection", () => {
  it("strips the sample section from the label line up to the closing marker", () => {
    const result = stripDialogueSampleSection(dialogueBlock({ withSample: true }));

    expect(result.stripped).toBe(true);
    expect(result.block).not.toContain(DIALOGUE_SAMPLE_LABEL);
    expect(result.block).not.toContain("哎，你好，能听得见吗？");
    expect(result.block).not.toContain("理解，诶，所以简化了输入，是吗？");
    // Everything before the label is preserved, and the block still closes cleanly.
    expect(result.block).toContain("表达习惯：");
    expect(result.block).toContain("- 提问多用确认式反问");
    expect(result.block.endsWith("[/ProfileBlock]")).toBe(true);
    // Byte-exact: the strip only removes the label line and the sample bullets.
    expect(result.block).toBe(dialogueBlock({ withSample: false }));
  });

  it("is a no-op when the label is absent (nl-memory-note.v2 blocks never render it)", () => {
    const block = dialogueBlock({ withSample: false });
    const result = stripDialogueSampleSection(block);

    expect(result.stripped).toBe(false);
    expect(result.block).toBe(block);
  });

  it("fails closed by discarding from the label onward when no closing marker follows", () => {
    const result = stripDialogueSampleSection(dialogueBlock({ withSample: true, withCloser: false }));

    expect(result.stripped).toBe("fail_closed");
    expect(result.block).not.toContain(DIALOGUE_SAMPLE_LABEL);
    expect(result.block).not.toContain("哎，你好，能听得见吗？");
    expect(result.block).not.toContain("[/ProfileBlock]");
    // Content before the label survives (strip more rather than leak samples).
    expect(result.block).toContain("- 提问多用确认式反问");
  });
});
