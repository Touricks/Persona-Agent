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
export { composeArkCallHooks } from "./trace";
export type { ArkCallTraceEvent, ArkCallTraceHook } from "./trace";
export {
  ArkChatSessionSummarizeProvider,
  ChatSessionSummarizeProviderError,
  type ChatSessionSummarizeInput,
  type ChatSessionSummarizeMessage,
  type ChatSessionSummarizeResult
} from "./chat-session-summarize-provider";
