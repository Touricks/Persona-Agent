// Worker-local import path retained for 087-A callers; the shared implementation now also serves API
// lazy provider construction so every workspace-owned surface uses one context contract.
export {
  getProviderCallContext,
  getWorkspaceModelCallContext,
  runWithProviderCallContext,
  runWithWorkspaceModelCallContext,
  runWithWorkspaceModelCallOrigin
} from "@persona-memory/ai/client";
export type {
  ProviderCallAttribution,
  ProviderCallContextStore,
  WorkspaceModelCallContextInput,
  WorkspaceModelCallContextStore,
  WorkspaceModelCallOrigin,
  WorkspaceModelCallOriginKind
} from "@persona-memory/ai/client";
