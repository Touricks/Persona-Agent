// Public entrypoint of the shared Ark Responses transport client subpath.
export { loadTextProviderConfig, normalizeResponsesBaseUrl } from "./config";
export type { ArkResponsesClientConfig, TextProviderConfig } from "./config";
export { ArkResponsesClientError } from "./errors";
export {
  ArkResponsesClient,
  type ArkFunctionToolSchema,
  type ArkStructuredJsonRequest,
  type ArkStructuredJsonResponse,
  type ArkToolCallRequest,
  type ArkToolCallResponse
} from "./ark-responses-client";
export {
  extractFunctionToolCalls,
  extractOutputText,
  isRecord,
  parseProviderJsonWithFallback,
  parseResponseBody,
  parseToolArguments,
  summarizeProviderErrorBody
} from "./responses-shapes";
export { composeArkCallHooks, createArkPromptTraceIdentity } from "./trace";
export type { ArkCallTraceEvent, ArkCallTraceHook, ArkPromptTraceIdentity } from "./trace";
export {
  getProviderCallContext,
  getWorkspaceModelCallContext,
  runWithProviderCallContext,
  runWithWorkspaceModelCallContext,
  runWithWorkspaceModelCallOrigin
} from "./workspace-model-call-context";
export type {
  ProviderCallAttribution,
  ProviderCallContextStore,
  WorkspaceModelCallContextInput,
  WorkspaceModelCallContextStore,
  WorkspaceModelCallOrigin,
  WorkspaceModelCallOriginKind
} from "./workspace-model-call-context";
export { createWorkspaceModelCallHandoffHook } from "./workspace-model-call-handoff";
export type { WorkspaceModelCallCaptureCoordinator, WorkspaceModelCallCaptureHandoff } from "./workspace-model-call-handoff";
export {
  ArkChatSessionSummarizeProvider,
  ChatSessionSummarizeProviderError,
  type ChatSessionSummarizeInput,
  type ChatSessionSummarizeMessage,
  type ChatSessionSummarizeResult
} from "./chat-session-summarize-provider";
