// 087-A A2 (approach a): worker-side AsyncLocalStorage that attributes shared AI client trace events to a
// Persona Chat turn. chat-response-handler wraps orchestrator.generateReply in run(...) so every provider
// call it triggers — each langchain retrieval loop round plus the final reply — reads the same workspace/
// session/user-message ids and a shared, monotonically increasing sequence. Any other job (profile-build)
// runs outside this context, so getProviderCallContext() returns undefined there and the model-call hook
// skips the row entirely. Zero contract changes: attribution never travels through the provider interface.
import { AsyncLocalStorage } from "node:async_hooks";

export interface ProviderCallAttribution {
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
}

export interface ProviderCallContextStore extends ProviderCallAttribution {
  // Returns the next 1-based call sequence for this generateReply run, shared across loop rounds and the
  // final reply so the DB rows sort deterministically.
  nextSeq(): number;
}

const storage = new AsyncLocalStorage<ProviderCallContextStore>();

// Runs fn inside a fresh Persona Chat provider-call context whose sequence counter starts at zero.
export function runWithProviderCallContext<T>(attribution: ProviderCallAttribution, fn: () => Promise<T>): Promise<T> {
  let seq = 0;
  const store: ProviderCallContextStore = {
    ...attribution,
    nextSeq: () => {
      seq += 1;
      return seq;
    }
  };

  return storage.run(store, fn);
}

// Reads the active provider-call context, or undefined when no chat turn wraps the call (non-chat jobs).
export function getProviderCallContext(): ProviderCallContextStore | undefined {
  return storage.getStore();
}
