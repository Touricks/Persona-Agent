// 087-A: provider-call attribution context tests — the AsyncLocalStorage store is visible only inside
// runWithProviderCallContext, and its sequence counter increments once per read across the whole run.
import { expect, test } from "vitest";
import { getProviderCallContext, runWithProviderCallContext } from "./provider-call-context";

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
