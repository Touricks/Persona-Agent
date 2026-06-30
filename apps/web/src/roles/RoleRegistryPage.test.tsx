// Role Registry render tests for source speaker binding UI states.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { RoleRegistryContent } from "./RoleRegistryPage";
import type { RoleBindingViewState } from "./role-binding-client";

test("role registry renders source list and active source speakers", () => {
  const html = renderToStaticMarkup(
    <RoleRegistryContent
      onConfirmBinding={vi.fn()}
      onSelectSource={vi.fn()}
      pendingSpeakerId={undefined}
      state={readyState()}
    />
  );

  expect(html).toContain("Imported sources");
  expect(html).toContain("feishu_input.txt");
  expect(html).toContain("1/2 bound");
  expect(html).toContain("Source speaker binding");
  expect(html).toContain("Alice");
  expect(html).toContain("Create target");
  expect(html).toContain("Bind Existing Role");
});

test("role registry renders empty source state", () => {
  const html = renderToStaticMarkup(
    <RoleRegistryContent
      onConfirmBinding={vi.fn()}
      onSelectSource={vi.fn()}
      pendingSpeakerId={undefined}
      state={{ status: "ready", sources: [], roles: [], sourceSpeakers: [], bindings: [] }}
    />
  );

  expect(html).toContain("No imported sources");
});

test("role registry renders API error state", () => {
  const html = renderToStaticMarkup(
    <RoleRegistryContent
      onConfirmBinding={vi.fn()}
      onSelectSource={vi.fn()}
      pendingSpeakerId={undefined}
      state={{
        status: "error",
        errorCode: "API_DEPENDENCY_MISSING",
        message: "Role binding service is not configured.",
        statusCode: 503
      }}
    />
  );

  expect(html).toContain("API_DEPENDENCY_MISSING");
  expect(html).toContain("Role binding service is not configured.");
});

// Builds a ready role binding state fixture for static render tests.
function readyState(): RoleBindingViewState {
  return {
    status: "ready",
    selectedSourceDocumentId: "source_web_test",
    sources: [
      {
        sourceDocumentId: "source_web_test",
        filename: "feishu_input.txt",
        parseStatus: "parsed",
        lifecycleStatus: "staged",
        bindingStatus: "pending",
        canDelete: false,
        speakerCount: 2,
        confirmedBindingCount: 1,
        canonicalMessageCount: 12,
        createdAt: "2026-06-30T08:00:00.000Z"
      }
    ],
    roles: [
      {
        id: "role_existing",
        workspaceId: "workspace_web_test",
        displayName: "Existing Role",
        note: "Existing role note",
        aliases: ["Alice"],
        profileClass: "target",
        createdAt: "2026-06-30T08:00:00.000Z",
        updatedAt: "2026-06-30T08:00:00.000Z"
      }
    ],
    sourceSpeakers: [
      {
        id: "speaker_alice",
        workspaceId: "workspace_web_test",
        sourceDocumentId: "source_web_test",
        sourceSpeakerLabel: "Alice",
        sampleText: "hello",
        messageCount: 7,
        createdAt: "2026-06-30T08:00:00.000Z"
      }
    ],
    bindings: [
      {
        id: "binding_web_test",
        workspaceId: "workspace_web_test",
        sourceDocumentId: "source_web_test",
        sourceSpeakerId: "speaker_alice",
        workspaceRoleId: "role_existing",
        action: "bind_existing_target",
        status: "confirmed",
        confirmedByUser: true,
        updatedAt: "2026-06-30T08:10:00.000Z"
      }
    ]
  };
}
