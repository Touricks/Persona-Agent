# Research: Persona Chat Transcript Import Runtime And UI

## Decision: Reuse Existing Task 18 Import Repository/Service

**Rationale**: `AgentChatTranscriptImportRepository` already converts a chat session into an `agent_chat_transcript` source, canonical messages, speaker bindings, queued Profile Build run, and profile-build outbox in one DB transaction. Reusing it avoids a second import truth path and preserves existing worker/API tests.

**Alternatives considered**:

- Rebuild the API as a pending import-run that enqueues `chat-transcript-import` first. Rejected for this phase because the current public result contract returns full source/profile-build detail and the existing worker delegates to the same repository.
- Store import state in frontend and trigger later. Rejected because product truth must remain in Postgres.

## Decision: Add Runtime Dependency Injection Rather Than Change Route Contract

**Rationale**: `createApiApp()` already accepts `agentChatTranscriptImportService`, but `createRuntimeApiApp()` does not pass one from `createApiRuntimeServices()`. Adding the missing service to the runtime factory fixes the observed `API_DEPENDENCY_MISSING` without altering the route URL or response contract.

**Alternatives considered**:

- Remove dependency-missing behavior. Rejected because DI tests should still be able to assert missing service behavior intentionally.

## Decision: Add Duplicate-Session Idempotency In The Repository

**Rationale**: The API should not silently create multiple product-truth imports for the same chat session. The existing source document `source_manifest` includes `sessionId` and `importPolicy`, so the repository can detect an existing imported transcript and return its durable result.

**Alternatives considered**:

- Return a conflict on duplicate import. Rejected for the browser flow because a user may retry after a timeout and should land on the existing source/profile-build state.

## Decision: Put The Write Action On Chat Session Page Only

**Rationale**: The chat page is the user-owned place where an explicit memory update decision belongs. Trace Console remains read-only and can inspect import/profile-build state after the fact.

**Alternatives considered**:

- Add import action in Trace Console. Rejected by ADR-007 and the Phase 3 read-only boundary.

## Decision: No Provider Preflight Is Required For Implementation

**Rationale**: This phase does not call provider-backed extraction or reply endpoints. It creates source/profile-build workflow state only. Browser smoke may observe queued profile-build state, but provider execution belongs to downstream profile-build workers.

**Alternatives considered**:

- Require provider health before every chat import UI change. Rejected as unnecessary for this non-provider-backed slice.
