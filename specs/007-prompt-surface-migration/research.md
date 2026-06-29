# Research: Prompt Surface Migration Governance

## Decision: External Prompt Tooling Is An Experiment And Promotion Source

Use LangSmith/LangChain-style prompt management for candidate prompt
experimentation, comparison, and collaboration, but do not make mutable external
prompt aliases the production source of truth in the first migration slice.

**Rationale**: LangSmith prompt management supports prompt repository workflows,
commit/tag/environment concepts, and programmatic prompt operations. That is
valuable for prompt iteration, reviewer workflows, and candidate comparison.
Persona Agent still needs PRD v8 replayability: provider runs and answer traces
must identify exact prompt content, schema, policy, parser boundary, and rollback
version. A mutable external tag or production environment alone is not enough.

**Alternatives considered**:

- Runtime pulls production prompt by external tag on every provider call.
  Rejected because production behavior could change without a repository change
  or immutable release evidence.
- No external prompt tooling. Rejected as the only path because prompt iteration
  and comparison will become more expensive as provider surfaces grow.

Sources:

- LangSmith prompt management: <https://docs.langchain.com/langsmith/manage-prompts>
- Programmatic prompt management and structured prompts:
  <https://docs.langchain.com/langsmith/manage-prompts-programmatically>

## Decision: Keep `packages/provider-surface` As Runtime Authority

Keep `packages/provider-surface` as the runtime prompt/schema registry authority.
External prompt records may be mirrored into it, but runtime request builders
should not depend on a mutable external workspace to discover active prompt
surfaces.

**Rationale**: The current registry already records provider call id, domain,
prompt template id, JSON schema id, schema name/version, policy version,
consumer, runtime parser reference, and active/deprecated status. This matches
Persona Agent's need for local inspection, typechecked references, and auditable
provider trace links.

**Alternatives considered**:

- Move prompt registry entirely into an external prompt workspace. Rejected
  because it would weaken local code review and historical replay unless every
  external reference is exported and pinned in repository metadata.
- Duplicate local and external prompt definitions with no promotion contract.
  Rejected because drift would become hard to audit.

Local references:

- `packages/provider-surface/README.md`
- `packages/provider-surface/src/registry.ts`
- `packages/provider-surface/src/types.ts`

## Decision: Production Eligibility Requires Promotion Records

Every production-eligible prompt candidate must have a promotion record that
binds exact prompt content, immutable external version reference when present,
local prompt artifact, JSON schema id, schema version, policy version, runtime
parser reference, reviewer approval, quality evidence, and rollback reference.

**Rationale**: PRD v8 requires snapshot/answer/provider behavior to remain
reproducible and audit-friendly. Promotion records make prompt migration
reviewable, testable, and reversible.

**Alternatives considered**:

- Store only external prompt commit ids. Rejected because provider traces would
  still depend on an external service for future replay.
- Store only local prompt ids. Rejected because the team would lose provenance
  from external experimentation.

## Decision: Use Synthetic Or Redacted Fixtures For External Experiments

Prompt experiments that leave the local project boundary must use synthetic,
redacted, or separately approved examples. The default is synthetic or redacted
fixtures only.

**Rationale**: Persona Agent processes real conversation evidence. External
prompt tooling may improve prompt iteration, but user conversation text should
not be copied into external systems without an explicit data-handling decision.

**Alternatives considered**:

- Allow raw examples in external prompt tools. Rejected because it creates
  unnecessary privacy and replay risks.
- Ban all external prompt experimentation. Rejected because synthetic fixtures
  still allow useful prompt comparison.

## Decision: Exclude LangChain Agent/Tool Runtime Migration

This feature does not migrate deterministic provider-response workflows to
LangChain agents, tool-calling orchestration, multi-agent collaboration, or
human-interrupt runtime.

**Rationale**: The user explicitly called out uncertainty risk in agent
collaboration. PRD v8 defines a deterministic workflow around Evidence Windows,
strict JSON-schema output, Critic validation, aggregation, Snapshot Commit, and
commit-pinned answers. Prompt migration should not change that runtime shape.

**Alternatives considered**:

- Adopt LangChain tool calling for provider extraction. Rejected because current
  provider surfaces are structured-output calls, not autonomous tool workflows.
- Adopt LangGraph for worker orchestration in this feature. Rejected because
  queue/worker durability is not the prompt migration problem.

## Decision: Preserve Responses API JSON-Schema Output Flow

Provider-backed extraction and answer calls continue to use Responses API
JSON-schema output and existing runtime parsers/critics.

**Rationale**: Local provider examples show `text.format.type = json_schema`
with provider-facing schemas and the project already parses provider output
through runtime schemas and evidence/window validators. Prompt migration must
not weaken forbidden-field rejection, window membership checks, numeric guard,
or answer boundedness.

**Alternatives considered**:

- Switch to generic JSON object output. Rejected because it weakens model-layer
  shape constraints.
- Switch to function/tool calling. Rejected for this feature because it changes
  runtime semantics and expands the migration beyond prompt governance.

Local references:

- `docs/reference/responseAPI_example/json_schema/post.md`
- `docs/reference/responseAPI_example/json_schema/return.md`
- `docs/reference/responseAPI_example/POST.md`

## Decision: Template Format Bridging Is A Promotion Concern

If external prompt tooling uses a different template format, conversion must be
captured in promotion records and compiled local artifacts. The runtime should
consume local compiled artifacts, not execute arbitrary remote template logic.

**Rationale**: LangSmith supports template formats such as f-string and
mustache. Persona Agent prompt surfaces currently use typed prompt artifact
sections and compiled provider instructions. A promotion record can preserve the
external template reference while the local artifact keeps production behavior
deterministic.

**Alternatives considered**:

- Adopt external template rendering in production. Rejected because it adds a
  new runtime dependency and a second source of template semantics.
- Flatten all prompts to plain strings only. Rejected because maintainers still
  need field semantics, examples, and critical rules as structured prompt
  sections.

Source:

- LangSmith prompt template formats:
  <https://docs.langchain.com/langsmith/prompt-template-format>
