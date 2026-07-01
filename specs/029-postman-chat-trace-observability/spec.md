# Feature Specification: Postman, Persona Chat Entry, and Local Model Call Traces

**Feature Branch**: `029-postman-chat-trace-observability`

**Created**: 2026-07-01

**Status**: Draft

**Input**: User description: "Use Spec Kit to plan, task, and implement: create Postman test files for the current main backend flow under `docs/logs/postman`; diagnose and fix the PersonaChat UI issue where users cannot find a PersonaProfile-backed instance or start a session; make external model call trace transparent by writing local JSONL records with prompt, latency, return status, and content."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Start A Persona Chat Session From Active Profile Instances (Priority: P1)

A workspace user opens Persona Chat and can see target roles that actually have an active PersonaDocument. The user can start a chat session for one of those active target roles without manually copying ids from Profile Preview or Trace Console.

**Why this priority**: Persona Chat is a core PRD path, and the current page is only a static shell. Users cannot discover which target roles are chat-capable or open a session.

**Independent Test**: Seed a workspace with a target role and active PersonaDocument, open `/workspaces/:workspaceId/chat`, verify the target appears as available, click the session start action, and verify a durable Persona Chat session is created.

**Acceptance Scenarios**:

1. **Given** a workspace has target roles with active PersonaDocument heads, **When** the user opens Persona Chat, **Then** those targets are listed with active commit metadata and a session start action.
2. **Given** a target role has no active PersonaDocument, **When** the user opens Persona Chat, **Then** the target is shown as unavailable with a link back to Profile Build or Profile Preview instead of a misleading start action.
3. **Given** the user starts a session for an active target, **When** the API responds, **Then** the page shows the created session id and target context from durable API state.

---

### User Story 2 - Inspect External Model Calls In Local JSONL (Priority: P1)

A developer can inspect every external Responses API call made by profile extraction in a local JSONL file containing the prompt/request payload, response status, latency, and returned content without changing product truth.

**Why this priority**: The current Trace Console redacts provider payloads for product safety, but debugging profile build failures requires local developer-only access to full prompt and response data.

**Independent Test**: Enable local model call tracing, run a profile extraction provider call with a test provider boundary, and verify one JSONL record is written under `.persona/traces/model-calls.jsonl` with no API key and with enough request/response content to diagnose provider behavior.

**Acceptance Scenarios**:

1. **Given** local trace is disabled, **When** profile extraction calls the provider, **Then** no local JSONL artifact is created.
2. **Given** local trace is enabled, **When** profile extraction calls the provider and succeeds, **Then** one JSONL line records provider surface id, model ref, prompt metadata, request body, output text, latency, status, and response id.
3. **Given** local trace is enabled and the provider returns an error, **When** the call fails, **Then** one JSONL line records the failure status, latency, redacted error, and response body if available, without logging `TEXT_API_KEY`.

---

### User Story 3 - Exercise The Main Backend Flow From Postman (Priority: P2)

A developer can import a Postman collection from `docs/logs/postman` and run the current main backend flow without hand-copying ids between requests.

**Why this priority**: The backend now spans workspace, import, role binding, profile build, profile preview, chat session, and trace endpoints. A checked-in Postman collection gives repeatable manual API coverage outside the browser.

**Independent Test**: Import the collection, set `baseUrl`, run requests in order, and verify collection scripts persist workspace/source/role/run/session ids into Postman variables.

**Acceptance Scenarios**:

1. **Given** a local API server is running, **When** the collection runs from health through workspace creation, source import, binding, profile build, preview, chat session start, and trace reads, **Then** each request validates status and stores the next ids.
2. **Given** provider-backed profile build is not available during a manual Postman run, **When** the collection reaches profile build, **Then** the collection still exposes the route and clear variables, while provider execution remains a runtime dependency rather than mocked Postman truth.

### Edge Cases

- A workspace has target roles but none has an active PersonaDocument.
- A Profile Preview request returns `no_target_roles`, `target_has_no_active_persona_document`, or `commit_not_found`.
- The user double-clicks the chat session start action.
- The Product API dependency is unavailable behind a Next proxy.
- Local JSONL trace directory is missing, unwritable, or disabled.
- The provider returns non-JSON, an HTTP error, or a schema-invalid successful response.
- Postman collection variables are missing when a later request is run out of order.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The web Persona Chat page MUST replace the static shell with a data-backed target-role selector/list sourced from active PersonaDocument availability.
- **FR-002**: The Persona Chat page MUST show only target roles as chat-capable owners and MUST NOT expose context or other roles as Persona Agent owners.
- **FR-003**: The Persona Chat page MUST let users start a durable Persona Chat session for an active target role through Product API state.
- **FR-004**: The Product API MUST expose a workspace-scoped session start route for Persona Chat that validates the target role and active PersonaDocument commit before inserting session state.
- **FR-005**: The Persona Chat fix MUST NOT implement final reply generation, proactive messages, or agent-chat transcript import UI in this slice.
- **FR-006**: Local external model call tracing MUST write JSONL only when explicitly enabled by local trace configuration.
- **FR-007**: Local external model call trace records MUST include request prompt/payload, response status, response content, latency, provider response id when present, model ref, and a timestamp.
- **FR-008**: Local external model call trace records MUST redact secrets and MUST NOT replace or weaken existing Postgres provider traces.
- **FR-009**: Local external model call trace failure MUST NOT roll back product database transactions unless the provider call itself failed.
- **FR-010**: `docs/logs/postman` MUST contain a valid Postman collection for the current main backend flow.
- **FR-011**: The Postman collection MUST use variables for ids and base URL rather than hardcoded local runtime data.
- **FR-012**: Module READMEs for edited `apps/` and `packages/` modules MUST be updated with new files, behavior, dependencies, and consumers.

### Key Entities *(include if feature involves data)*

- **Persona Chat Target**: A target workspace role plus active PersonaDocument availability and commit metadata used by the chat page.
- **Persona Chat Session Start Request**: Workspace-scoped API command containing target role id and optional active commit id.
- **Persona Chat Session Start Response**: Durable chat session metadata returned after session creation.
- **Local Model Call Trace Entry**: One local debug-only JSONL record for an external model request and result.
- **Postman Backend Flow Collection**: Developer testing artifact containing ordered requests and variable scripts.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user with at least one active PersonaDocument can open `/workspaces/:workspaceId/chat`, identify the chat-capable target, and create a session without copying ids from another page.
- **SC-002**: A user without active PersonaDocuments sees an honest empty state and links to build/preview profile state.
- **SC-003**: With local trace disabled, provider-backed profile build behavior remains unchanged and no local JSONL trace file is created.
- **SC-004**: With local trace enabled, a profile extraction provider call appends a parseable JSONL line that contains request/response content, latency, status, and no API key.
- **SC-005**: The Postman collection JSON imports as a Postman Collection v2.1 document and covers the current main backend route chain.
- **SC-006**: `pnpm typecheck`, `pnpm test`, `pnpm lint`, `git diff --check`, provider gate, and targeted drift scans pass or any blocker is explicitly reported.

## Assumptions

- Persona Chat in this slice means discovery and durable session start only; final Persona reply generation remains a later DeepAgent/runtime feature.
- Active PersonaDocument availability can reuse the Profile Preview read model rather than duplicating profile ownership logic.
- Local JSONL traces are developer artifacts under `PERSONA_LOCAL_WORKSPACE_DIR/.persona/traces/model-calls.jsonl`.
- Postman artifacts are documentation/test assets and must not become product truth or create hidden test-only API routes.
- The current provider is the OpenAI-compatible Responses API documented under `docs/reference/responseAPI_example`.
