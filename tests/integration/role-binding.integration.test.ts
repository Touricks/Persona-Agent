import { describe, expect, it } from "vitest";

import { createApp } from "../../apps/api/src/app.js";
import { createApiTestClient } from "../utils/api-client.js";

describe("role binding workflow", () => {
  it("requires user-confirmed ideal_role and user bindings after timeline normalization", async () => {
    const app = createApp();
    const client = createApiTestClient(app);

    const workspaceResponse = await client.post("/api/workspaces", {
      displayName: "Mentor learning space",
      primaryLanguage: "zh-CN"
    });
    expect(workspaceResponse.status).toBe(200);
    const workspace = (await workspaceResponse.json()) as { workspaceId: string; workflowStatus: string };
    expect(workspace.workflowStatus).toBe("workspace_draft");

    const uploadResponse = await client.post(`/api/workspaces/${workspace.workspaceId}/source-documents`, {
      fileName: "wechat-demo.txt",
      sourceKind: "wechat_txt",
      text: "Mentor\n2026/06/19 10:00\n先看证据，再给建议。\n\nStudent\n2026/06/19 10:01\n我会整理材料。"
    });
    expect(uploadResponse.status).toBe(200);

    const timelineResponse = await client.get(`/api/workspaces/${workspace.workspaceId}/timeline`);
    expect(timelineResponse.status).toBe(200);
    const timeline = (await timelineResponse.json()) as {
      sourceSpeakers: string[];
      messages: Array<{ sourceSpeakerLabel: string; sourceText: string }>;
    };
    expect(timeline.sourceSpeakers).toEqual(["Mentor", "Student"]);
    expect(JSON.stringify(timeline.messages)).not.toContain("ideal_role");

    const incompleteBindingResponse = await client.put(`/api/workspaces/${workspace.workspaceId}/speaker-bindings`, {
      bindings: [
        { sourceSpeakerLabel: "Mentor", role: "ideal_role", displayLabel: "Mentor" },
        { sourceSpeakerLabel: "Student", role: "others", displayLabel: "Student" }
      ]
    });
    expect(incompleteBindingResponse.status).toBe(422);

    const bindingResponse = await client.put(`/api/workspaces/${workspace.workspaceId}/speaker-bindings`, {
      bindings: [
        { sourceSpeakerLabel: "Mentor", role: "ideal_role", displayLabel: "Mentor" },
        { sourceSpeakerLabel: "Student", role: "user", displayLabel: "Me" }
      ]
    });
    expect(bindingResponse.status).toBe(200);
    const binding = (await bindingResponse.json()) as { workflowStatus: string; cardExtractionJobId: string };
    expect(binding.workflowStatus).toBe("binding_complete");
    expect(binding.cardExtractionJobId).toMatch(/^job_/);
  });
});
