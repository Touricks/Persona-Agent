// 087-A compatibility plus S1 generic workspace model-call attribution tests.
import { expect, test } from "vitest";
import {
  getProviderCallContext,
  getWorkspaceModelCallContext,
  runWithProviderCallContext,
  runWithWorkspaceModelCallContext,
  runWithWorkspaceModelCallOrigin
} from "./provider-call-context";

const attribution = { workspaceId: "ws_1", sessionId: "sess_1", userMessageId: "msg_1" };

test("getProviderCallContext returns undefined outside a run", () => {
  expect(getProviderCallContext()).toBeUndefined();
});

test("getProviderCallContext exposes the attribution inside a run and clears it afterwards", async () => {
  const seen = await runWithProviderCallContext(attribution, async () => {
    const store = getProviderCallContext();
    return { workspaceId: store?.workspaceId, sessionId: store?.sessionId, userMessageId: store?.userMessageId };
  });

  expect(seen).toEqual(attribution);
  // The store must not leak past the run boundary.
  expect(getProviderCallContext()).toBeUndefined();
});

test("nextSeq increments monotonically from 1 across the whole run", async () => {
  const sequence = await runWithProviderCallContext(attribution, async () => {
    const store = getProviderCallContext();
    return [store?.nextSeq(), store?.nextSeq(), store?.nextSeq()];
  });

  expect(sequence).toEqual([1, 2, 3]);
});

test("separate runs each start their sequence from 1", async () => {
  const first = await runWithProviderCallContext(attribution, async () => getProviderCallContext()?.nextSeq());
  const second = await runWithProviderCallContext(attribution, async () => getProviderCallContext()?.nextSeq());

  expect(first).toBe(1);
  expect(second).toBe(1);
});

test("generic context is absent outside an operation and preserves workspace metadata across a nested origin", async () => {
  expect(getWorkspaceModelCallContext()).toBeUndefined();

  const seen = await runWithWorkspaceModelCallContext(
    {
      workspaceId: "ws_2",
      origin: { kind: "persona_chat.retrieval_loop", sessionId: "sess_2", userMessageId: "msg_2" }
    },
    async () => {
      const firstAttempt = getWorkspaceModelCallContext()?.nextAttempt();
      return runWithWorkspaceModelCallOrigin(
        { kind: "persona_chat.final_reply" },
        async () => {
          const context = getWorkspaceModelCallContext();
          return { workspaceId: context?.workspaceId, origin: context?.origin, attempts: [firstAttempt, context?.nextAttempt()] };
        }
      );
    }
  );

  expect(seen).toEqual({
    workspaceId: "ws_2",
    origin: { kind: "persona_chat.final_reply", sessionId: "sess_2", userMessageId: "msg_2" },
    attempts: [1, 2]
  });
  expect(getWorkspaceModelCallContext()).toBeUndefined();
});
