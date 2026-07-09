# Research: Persona Chat Trace Detail UI And Proxies

## Decision 1: Use Same-Origin Next Proxies For Web Fetches

**Decision**: Add `/api/workspaces/:workspaceId/trace`, `/trace/chat/:sessionId`, and `/trace/chat/:sessionId/:userMessageId` proxies in `apps/web/app/api`.

**Rationale**: Existing chat and profile routes use same-origin proxies so the browser does not depend on a hardcoded Product API origin. The current trace client defaults to `http://127.0.0.1:3000`, which can route back into Next and create 404/confusing runtime behavior when same-origin routes are missing.

**Alternatives Rejected**:

- Continue direct Fastify fetches from web components: rejected because it keeps localhost/base-url drift and bypasses the browser validation path.
- Add new Fastify APIs: rejected because the required Product API routes already exist.

## Decision 2: Add Read-Only Web Detail Components

**Decision**: Add a dedicated `TraceConsoleChatDetailView` that can render both session-level and message-level `TraceConsoleChatDetailResponse` data.

**Rationale**: The current overview component only displays counts. A separate detail component keeps trace detail rendering testable and avoids mixing dense evidence UI into the overview page.

**Alternatives Rejected**:

- Extend overview cards with all details: rejected because it would make the overview too dense and less navigable.
- Use Trace Console as a mutation/debug console: rejected by ADR-007 and the hard boundaries.

## Decision 3: Message-Level Read Model Should Be Precise

**Decision**: When `userMessageId` is supplied, the trace read model should return the requested user message and its associated persona-agent reply, not the entire session transcript.

**Rationale**: The Phase 3 UI must prove one reply chain: user message -> tool calls -> final response -> saved persona message. Returning the whole session makes the status equality proof ambiguous once a session contains multiple turns.

**Alternatives Rejected**:

- Let frontend infer pairing from timestamps: rejected because durable backend read models should own trace truth.
- Change the chat generation/persistence path: rejected because this phase is UI/read-only only.

## Decision 4: Use Existing MUI Patterns

**Decision**: Use the existing `Card`, `Stack`, `Chip`, `List`, `Alert`, and `Button` patterns already present in Trace Console and Chat pages.

**Rationale**: The configured MUI MCP tools were not exposed in this environment. Existing components already define the local visual language and accessibility conventions.

## Decision 5: Keep Provider Payload Summarized

**Decision**: Render `inputSummary` and `outputSummary` through bounded pretty summaries and named fields, not raw provider request/response payloads.

**Rationale**: Trace Console must show enough evidence for debugging while avoiding secrets, raw full PersonaDocument JSON, and raw provider payloads.
