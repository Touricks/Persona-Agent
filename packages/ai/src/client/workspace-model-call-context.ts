// Shared AsyncLocalStorage attribution for all workspace-owned provider requests. API and worker
// processes import the same contract so a lazy provider construction cannot silently lose Trace context.
import { AsyncLocalStorage } from "node:async_hooks";

export type WorkspaceModelCallOriginKind =
  | "persona_chat.retrieval_loop"
  | "persona_chat.final_reply"
  | "profile_build.extraction"
  | "profile_build.merge"
  | "chat_session.summarize"
  | "future";

export interface WorkspaceModelCallOrigin {
  kind: WorkspaceModelCallOriginKind;
  sessionId?: string;
  userMessageId?: string;
  profileBuildRunId?: string;
  section?: string;
  attempt?: number;
}

export interface WorkspaceModelCallContextInput {
  workspaceId: string;
  origin: WorkspaceModelCallOrigin;
}

export interface WorkspaceModelCallContextStore extends WorkspaceModelCallContextInput {
  nextAttempt(): number;
}

interface WorkspaceModelCallCounters {
  nextAttempt: number;
  nextLegacySequence: number;
}

interface WorkspaceModelCallContextInternal extends WorkspaceModelCallContextStore {
  counters: WorkspaceModelCallCounters;
}

const storage = new AsyncLocalStorage<WorkspaceModelCallContextInternal>();

// Runs fn inside an explicit workspace operation. Nested scopes share counters while replacing only the
// origin metadata, keeping every model request attempt distinguishable.
export function runWithWorkspaceModelCallContext<T>(
  input: WorkspaceModelCallContextInput,
  fn: () => Promise<T>
): Promise<T> {
  const parent = storage.getStore();
  const counters = parent?.counters ?? { nextAttempt: 0, nextLegacySequence: 0 };
  const store: WorkspaceModelCallContextInternal = {
    workspaceId: input.workspaceId,
    origin: { ...input.origin },
    counters,
    nextAttempt: () => {
      counters.nextAttempt += 1;
      return counters.nextAttempt;
    }
  };

  return storage.run(store, fn);
}

// Narrows an active operation without creating context for system/probe work.
export function runWithWorkspaceModelCallOrigin<T>(origin: WorkspaceModelCallOrigin, fn: () => Promise<T>): Promise<T> {
  const parent = storage.getStore();
  if (parent === undefined) {
    return fn();
  }

  return runWithWorkspaceModelCallContext({ workspaceId: parent.workspaceId, origin: { ...parent.origin, ...origin } }, fn);
}

// No active context is an explicit exclusion from workspace model-call capture.
export function getWorkspaceModelCallContext(): WorkspaceModelCallContextStore | undefined {
  return storage.getStore();
}

// Compatibility for 087-A's temporary Chat-only reference writer. Its sequence is deliberately
// independent from S1 attempts, so preserving legacy data cannot alter new coordinator identity.
export interface ProviderCallAttribution {
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
}

export interface ProviderCallContextStore extends ProviderCallAttribution {
  nextSeq(): number;
}

export function runWithProviderCallContext<T>(attribution: ProviderCallAttribution, fn: () => Promise<T>): Promise<T> {
  return runWithWorkspaceModelCallContext(
    {
      workspaceId: attribution.workspaceId,
      origin: {
        kind: "persona_chat.retrieval_loop",
        sessionId: attribution.sessionId,
        userMessageId: attribution.userMessageId
      }
    },
    fn
  );
}

export function getProviderCallContext(): ProviderCallContextStore | undefined {
  const store = storage.getStore();
  const sessionId = store?.origin.sessionId;
  const userMessageId = store?.origin.userMessageId;
  if (store === undefined || sessionId === undefined || userMessageId === undefined) {
    return undefined;
  }

  return {
    workspaceId: store.workspaceId,
    sessionId,
    userMessageId,
    nextSeq: () => {
      store.counters.nextLegacySequence += 1;
      return store.counters.nextLegacySequence;
    }
  };
}
