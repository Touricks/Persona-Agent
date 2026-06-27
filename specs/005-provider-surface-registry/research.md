# Research: Provider Surface Registry

## Decision: Add `packages/provider-surface` as a narrow provider surface registry package

**Rationale**: The user needs a single inspectable location for provider prompt
templates and provider-facing JSON schema definitions. `packages/ai` currently
owns request construction and provider clients, but using it as the only
inspection surface mixes runtime client logic with auditable prompt/schema
inventory. A private `packages/provider-surface` package can expose a small public API
that both maintainers and `packages/ai` consume.

**Alternatives considered**:

- Keep prompt and JSON schema literals in `packages/ai`: rejected because it
  does not satisfy the debugging requirement.
- Move provider output Zod schemas from `packages/contracts` into
  `packages/provider-surface`: rejected because runtime DTO authority would drift from
  API/worker/tests.
- Create `packages/provider` instead of `packages/provider-surface`: rejected
  because it sounds like the runtime provider client package.
- Keep generic shared naming: rejected because it invites DTO, API, DB, queue,
  and UI contracts to drift into a broad package.

## Decision: Keep Zod runtime schemas in `packages/contracts`

**Rationale**: Current API, worker, provider parser, and tests already consume
`packages/contracts` as the shared DTO and runtime validation boundary for
window extraction. PRD v8 requires strict provider output schemas and rejection
of forbidden fields. Provider-facing JSON schema is a request artifact, not the
authoritative runtime parser. Any remaining provider output parser that is
package-local to `packages/ai` should move to `packages/contracts` in this
slice if it represents runtime DTO validation.

**Alternatives considered**:

- Generate Zod from JSON Schema: rejected for this slice because it introduces
  tooling and migration risk without changing runtime behavior.
- Generate JSON Schema from Zod: desirable long term, but not required for this
  debugging slice; manual JSON schema registry plus drift tests is the smaller
  change.

## Decision: Do not introduce function/tool calling in 005

**Rationale**: Current provider path uses Responses API JSON-schema structured
output. There is no current LLM tool registry in `apps/*` or `packages/*`.
Introducing function calling would change runtime behavior and evidence
boundaries, while the user request is about inspectability of prompt templates
and provider-facing schemas.

**Alternatives considered**:

- Model provider JSON schemas as `tool_schema`: rejected because it confuses
  structured output schema with function/tool call schemas.
- Add a function registry similar to Agentopia: rejected because Persona Agent
  is deterministic-service first and does not need scratchpad tools for this
  slice.

## Decision: Registry entries must carry consumer and parser references

**Rationale**: A registry is useful for debugging only if it explains where each
surface is used and how output is validated. Each entry should identify its
consumer, schema name, schema version, policy version, prompt template id,
provider JSON schema id, and runtime parser/schema reference string.

**Alternatives considered**:

- Registry maps only call id to schema object: rejected because maintainers
  would still need to search for consumers and parser boundaries.
- Registry maps only domain to prompt string: rejected because schema drift is
  the main debugging pain.

## Decision: Test registry coverage against current provider calls

**Rationale**: Centralization can decay if future provider calls are added
without registry entries. Contract tests should assert the six current provider
surfaces are registered, each has a prompt, schema, schema name, version
metadata, and runtime parser reference, and `packages/ai` builders use registry
data.

**Alternatives considered**:

- Rely on README discipline only: rejected because drift would be easy and
  silent.
- Only snapshot the registry: rejected because snapshots can approve drift
  without checking runtime consumption.
