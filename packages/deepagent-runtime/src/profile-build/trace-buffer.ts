// In-memory trace buffer for ProfileBuild agent tool-loop events. Unlike the chat buffer, rows are
// stamped with an auto-incremented seq on append: the worker persists them through the append-only
// per-section toolcall key form `profile-build:{runId}:{section}:{seq}:{toolName}`, so ordering must
// be part of the row rather than implied by array position.
import type { ProfileBuildAgentToolCall, ProfileBuildAgentToolKind } from "./types";

export interface ProfileBuildAgentToolCallDraft {
  toolName: string;
  toolKind: ProfileBuildAgentToolKind;
  inputSummary: Record<string, unknown>;
  outputSummary: Record<string, unknown>;
  status: "succeeded" | "rejected" | "failed";
}

export class ProfileBuildTraceBuffer {
  private readonly toolCalls: ProfileBuildAgentToolCall[] = [];
  private nextSeq = 1;

  // Appends one tool-call row, stamping the next sequence number in observed execution order.
  append(draft: ProfileBuildAgentToolCallDraft): ProfileBuildAgentToolCall {
    const row: ProfileBuildAgentToolCall = { seq: this.nextSeq, ...draft };
    this.nextSeq += 1;
    this.toolCalls.push(row);

    return row;
  }

  // Returns buffered rows in exact observed execution order.
  drain(): ProfileBuildAgentToolCall[] {
    return [...this.toolCalls];
  }
}
