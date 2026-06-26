# Provider Contracts: Evidence-Grounded Persona Memory

## Reference Material

Provider-facing implementation must read:

- `docs/reference/responseAPI_example/POST.md`
- `docs/reference/responseAPI_example/GET.md`
- `docs/reference/responseAPI_example/DELETE.md`
- `docs/reference/responseAPI_example/json_schema/post.md`
- `docs/reference/responseAPI_example/json_schema/return.md`

Feishu parsing must read:

- `docs/reference/input_example/feishu_input.txt`

## Availability Gate

Before implementation tasks that call external providers, verify:

- `TEXT_BASE_URL`
- `TEXT_ENDPOINT_ID`
- `TEXT_API_KEY`

If any configured provider is missing, unauthorized, unhealthy, or unreachable,
pause implementation and request user assistance. Do not silently substitute
hardcoded mock responses.

## Candidate Observation Contract

Allowed common fields:

- `claim`
- `evidence`
- `counterEvidence`
- `scopeHints`

Each evidence item:

- `messageId`
- `quote`

Forbidden fields:

- `confidence`
- `stability`
- `timeScope`
- `dimension`
- `subjectPersonId`
- `status`
- provider-generated object ids

## Domain Output Contracts

### Core Window Output

Fields:
- `identityFactCandidates`
- `valueObservations`
- `no_signal`
- `insufficient_context`

Rules:
- Provider may propose local identity candidates or value observations only.
- Provider must not create IdentityFact or CoreValuePattern directly.

### Dialogue Window Output

Fields:
- fixed DialogueDimension keys
- CandidateObservation arrays per key
- `no_signal`
- `insufficient_context`

Rules:
- No free dimension strings.
- No absolute personality labels.

### Decision Window Output

Fields:
- fixed DecisionDimension keys
- CandidateObservation arrays per key
- `no_signal`
- `insufficient_context`

Rules:
- Preserve evidence scope and decision context.
- Do not infer stable value patterns from one local choice.

### Relationship Window Output

Fields:
- owner person
- counterpart person
- fixed RelationshipDimension keys
- CandidateObservation arrays per key

Rules:
- RelationshipMemory is directional.
- Third-party statements must not contaminate the wrong person's CoreProfile.

### Topic Window Output

Fields:
- person
- normalized topic or unresolved topic marker
- fixed TopicMemoryDimension keys
- CandidateObservation arrays per key

Rules:
- Single-topic observations must not be promoted to global CoreProfile or
  DecisionProfile.

## Numeric Content Guard

Reject provider-generated claims containing non-quoted:

- percentages
- frequencies
- "always" style universal claims
- "long-term" or "recent" stability claims
- probability/confidence language

Allow:

- numbers directly quoted from the source
- system-computed counts
- commit numbers
- timestamps and first/last observed times

## Provider Trace

Every provider call that affects extraction or answer must store:

- provider
- model
- endpoint profile without secret
- request id
- template id
- response name
- raw text
- validation status
- createdAt

Secrets must not be logged.
