# Data Model: AI Input Management Package

## AIInputPackage

Represents the shared package boundary under `packages/ai`.

Fields:

- `name`
- `exports`
- `providerModules`
- `promptModules`
- `demoFixtureModules`
- `evalFixtureModules`

Validation:

- Must be part of the pnpm workspace and root TypeScript project references.
- Must not depend on `apps/*`.
- May depend on `packages/contracts`.
- Must not own product truth or database records.

## PromptTemplate

Represents an LLM-facing request template.

Fields:

- `id`
- `purpose`
- `messages`
- `responseName`
- `temperature`
- `metadata`
- `outputContract`

Validation:

- Must be typed.
- Must reference an output contract or documented response shape.
- Must not encode product policy as the only enforcement mechanism.
- Must not treat orientation assumptions as evidence facts.

## ProviderRequestBuilder

Converts product records into a structured provider request.

Fields:

- `builderName`
- `inputRecords`
- `templateId`
- `request`
- `requiredContracts`

Validation:

- Must consume persisted or contract-validated product records.
- Must not fabricate evidence spans, cards, corrections, or memory entries.
- Must return a provider request plus trace metadata hooks.

## DemoFixtureSet

Represents named demo data used by web and `/test` surfaces.

Fields:

- `fixtureId`
- `description`
- `workspace`
- `transcript`
- `timeline`
- `speakerBindings`
- `evidenceSpans`
- `attitudeCards`
- `transferAnswers`
- `corrections`
- `memoryDocument`
- `evidenceGaps`

Validation:

- Raw transcripts must be speaker-neutral.
- Fixture IDs and source IDs must be stable enough for tests.
- Fixtures must be immutable from UI page code.

## EvalQuestionSet

Represents transfer-question eval inputs.

Fields:

- `setId`
- `questions`
- `expectedMode`
- `notes`

Validation:

- Must include supported and unsupported examples.
- Must be importable by tests without reading UI page internals.

## ProviderEnvironmentProfile

Represents `.env.local` provider availability for E2E.

Fields:

- `envPath`
- `providerName`
- `model`
- `endpoint`
- `hasCredentials`
- `healthStatus`
- `reason`

Validation:

- Must report healthy/unhealthy explicitly.
- Healthy provider-backed E2E must use the configured interface.
- Unhealthy provider-backed E2E must skip or fail explicitly, never mock silently.

## MockProviderFixture

Represents a test-only provider fake.

Fields:

- `fixtureId`
- `responseName`
- `rawText`
- `schemaTarget`

Validation:

- Must live in a test-only path or be exported with explicit test-only naming.
- Must not be imported by production/demo runtime modules.
