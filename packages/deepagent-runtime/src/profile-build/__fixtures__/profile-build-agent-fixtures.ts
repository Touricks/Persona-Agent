// Synthetic Chinese fixtures for the ProfileBuild agent loop tests (Architecture 08 §8 corpus red
// line: invented workplace dialogue, no real persons or imported corpora). Covers all five sections,
// an explicit empty-evidence domain, and the dry-run pointer-correction path fixture.
import type { ProfileSection } from "@persona-memory/contracts";

// Shared canonical payload text (messages-first layout, mirroring the worker's shared payload).
export const fixtureMessages = [
  { messageId: "src1:m1", speaker: "老王", text: "我更看重长期主义，短期波动不改变我的判断。" },
  { messageId: "src1:m2", speaker: "小李", text: "老王，这次排期太紧了吧？" },
  { messageId: "src1:m3", speaker: "老王", text: "先跑个小实验再决定，数据说话。" },
  { messageId: "src1:m4", speaker: "老王", text: "哈哈，跟你合作我一般让你先出方案，再一起收敛。" },
  { messageId: "src1:m5", speaker: "老王", text: "项目节奏上我坚持排期要留 buffer。" }
] as const;

export const fixturePayloadText = JSON.stringify({
  messages: fixtureMessages,
  targetRoles: [{ id: "role_laowang", displayName: "老王", profileClass: "target" }],
  speakerBindings: [],
  profileBuildRunId: "run_fixture",
  policyVersion: "persona-memory-v10-p0",
  promptVersion: "profile-extract-section-v1",
  outputContract: "Return { section, signals: [...] } XOR { section, noEvidence: true, noEvidenceReason }."
});

// One well-formed candidate observation per section (verbatim quotes from the fixture messages).
export const fixtureObservationsBySection: Record<ProfileSection, { claim: string; evidencePointers: Array<{ messageId: string; quote: string }>; scopeHint?: Record<string, string> }> = {
  role_profile: {
    claim: "老王重视长期主义。",
    evidencePointers: [{ messageId: "src1:m1", quote: "我更看重长期主义" }]
  },
  dialogue_style: {
    claim: "老王语气轻松，常用哈哈开场。",
    evidencePointers: [{ messageId: "src1:m4", quote: "哈哈，跟你合作我一般让你先出方案" }]
  },
  decision_action: {
    claim: "老王倾向先小实验再决策。",
    evidencePointers: [{ messageId: "src1:m3", quote: "先跑个小实验再决定" }]
  },
  relationship_memory: {
    claim: "老王与小李合作时习惯让对方先出方案。",
    evidencePointers: [{ messageId: "src1:m4", quote: "跟你合作我一般让你先出方案" }],
    scopeHint: { counterpartSpeakerLabel: "小李" }
  },
  topic_memory: {
    claim: "老王在项目节奏话题上坚持排期留 buffer。",
    evidencePointers: [{ messageId: "src1:m5", quote: "排期要留 buffer" }],
    scopeHint: { topicLabel: "项目节奏" }
  }
};

// The dry-run correction fixture: first-round candidate cites a wrong messageId for a real quote;
// the corrected second-round pointer must land on src1:m3.
export const fixtureWrongPointerCandidate = {
  targetRoleHint: "老王",
  claim: "老王倾向先小实验再决策。",
  evidencePointers: [{ messageId: "src1:m99", quote: "先跑个小实验再决定" }]
};

export const fixtureCorrectedPointerCandidate = {
  targetRoleHint: "老王",
  claim: "老王倾向先小实验再决策。",
  evidencePointers: [{ messageId: "src1:m3", quote: "先跑个小实验再决定" }]
};

// A Chinese no-evidence reason for the empty-exit fixture (no verbatim source substring).
export const fixtureNoEvidenceReason = "对话中没有出现该领域的稳定自述证据，均为项目排期讨论。";
