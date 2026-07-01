# Research: Postman, Persona Chat Entry, and Local Model Call Traces

## Decision: Reuse Profile Preview availability for Persona Chat target discovery

**Rationale**: `ProfilePreviewRepository.getProfilePreview()` already lists target roles and whether each target has an active PersonaDocument. Reusing this read model keeps Persona Chat target availability aligned with the profile dashboard and avoids duplicating head/document ownership logic.

**Alternatives considered**:

- Query `workspace_roles` directly from the web: rejected because it would show target roles without active PersonaDocuments.
- Let users paste role ids manually: rejected by product UX and repo testing policy.
- Create a separate chat target table: rejected because current tables already represent target roles, active heads, and documents.

## Decision: Add a Product API route for Persona Chat session start

**Rationale**: `PersonaChatTraceRepository.startPersonaChatSession()` already owns durable session creation and target-role validation. A Fastify route plus service gives the web page a real product command without browser-only state.

**Alternatives considered**:

- Start sessions through a Next-only route: rejected because Next route handlers should remain BFF-lite and not own product workflows.
- Write session rows from the web client: rejected because browser state cannot be product truth.
- Implement full chat turn generation now: rejected because the current requested issue is discover/start session, while final DeepAgent reply generation is a separate provider-backed runtime slice.

## Decision: Local JSONL traces live under `PERSONA_LOCAL_WORKSPACE_DIR/.persona/traces/model-calls.jsonl`

**Rationale**: Architecture 07 already defines `.persona/traces/model-calls.jsonl` as disabled-by-default, local developer trace workspace. It is the correct place for raw prompt/response debugging data that should not become product memory or product trace truth.

**Alternatives considered**:

- Store full provider prompt/response in `provider_traces`: rejected because the existing DB trace intentionally redacts payloads.
- Use `runtime/dev-logs`: rejected as less aligned with the architecture and harder to relate to `.persona` developer workspace conventions.
- Always write local traces: rejected because the local trace may contain private conversation data.

## Decision: Trace at the provider boundary, not after parser-only service work

**Rationale**: The provider boundary can capture HTTP status, raw response body, latency, request body, and response id before parsing or schema rejection transforms the result. This best answers "what did the external model call do?"

**Alternatives considered**:

- Trace only in `runProfileExtraction()`: rejected because failures inside the provider client may lose response-body/status detail.
- Trace only in Postgres after parse: rejected because rejected/non-JSON responses are exactly the cases developers need to inspect locally.

## Decision: Postman collection is a docs/test artifact with variables and scripts

**Rationale**: The backend flow crosses many generated ids. Postman test scripts can store ids from responses and keep the collection runnable without hardcoded workspace/source/role/run/session ids.

**Alternatives considered**:

- Add `/test` APIs or seed endpoints: rejected by Trace Console and no-manual-DTO-builder boundaries.
- Commit local exported environment with real ids: rejected because ids are runtime-local and would go stale.
- Use only OpenAPI export: rejected because OpenAPI describes endpoints but does not encode the current happy-path workflow and variable handoff.
