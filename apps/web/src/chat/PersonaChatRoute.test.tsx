// Persona Chat route tests for shared page reuse across deep links.
import { isValidElement, type ReactElement } from "react";
import { expect, test } from "vitest";
import ChatSessionPage from "../../app/workspaces/[workspaceId]/chat/[sessionId]/page";
import { PersonaChatPage } from "./PersonaChatPage";

test("chat deep-link route reuses the main Persona Chat page", async () => {
  const element = (await ChatSessionPage({
    params: Promise.resolve({
      sessionId: "chat_session_1",
      workspaceId: "workspace_chat_test"
    })
  })) as ReactElement<{ initialSessionId?: string; workspaceId: string }>;

  expect(isValidElement(element)).toBe(true);
  expect(element.type).toBe(PersonaChatPage);
  expect(element.props.workspaceId).toBe("workspace_chat_test");
  expect(element.props.initialSessionId).toBe("chat_session_1");
});
