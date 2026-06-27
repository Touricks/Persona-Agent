# Provider Audit And Readiness Contracts

## Purpose

Provider audit surfaces explain provider-backed extraction without exposing
secrets or treating provider output as final memory. They support local `/test`
verification, workspace audit views, and readiness checks.

## Audit Route Contract

Behavior-level routes come from `docs/core/contracts/contract_mapping_v1.md`.
This slice may implement or extend one of these surfaces:

- `GET /api/workspaces/{workspaceId}/audit`
- `GET /api/workspaces/{workspaceId}/provider-traces`
- local `/test` provider audit panel or JSON helper

The exact route name may follow existing API conventions, but the response must
support the fields below.

## Provider Trace Summary Response

```text
{
  workspaceId,
  traces: [
    {
      providerTraceId,
      sourceDocumentId,
      evidenceWindowId,
      analysisLensId,
      targetPersonId,
      domain,
      schemaVersion,
      policyVersion,
      endpointRef,
      modelRef,
      parseStatus,
      rawOutputAuditStatus,
      rejectionReason,
      retryCount,
      tokenUsage,
      latencyMs,
      createdAt,
      updatedAt
    }
  ],
  nextCursor
}
```

Rules:

- Must require `workspaceId`.
- Must bound page size.
- Must not expose `TEXT_API_KEY`, authorization headers, DB URLs, Redis URLs,
  or unredacted provider request headers.
- Raw provider output is omitted by default. If a local test view needs raw
  output, it must be explicitly marked audit-only and redacted by policy.

## Provider Readiness Response

Provider readiness may be included in `GET /ready`, a local helper, or a
provider check command:

```text
{
  ok,
  checkedAt,
  provider: {
    configured,
    reachable,
    endpointId,
    baseUrlHost,
    statusCode,
    latencyMs,
    recoverability,
    errorCode
  }
}
```

Rules:

- No secrets in any field.
- Provider readiness is strict for provider-backed commands.
- Non-provider routes may remain ready when provider is unconfigured, but
  provider-backed work must be blocked.

## Audit Filter Contract

Input:

```text
{
  workspaceId,
  sourceDocumentId?,
  evidenceWindowId?,
  domain?,
  parseStatus?,
  limit?,
  cursor?
}
```

Validation:

- `workspaceId` is required.
- `domain` must be one of the five provider domains.
- `parseStatus` must be `created`, `parsed`, `rejected`, or `failed`.
- `limit` is bounded.

## Redaction Contract

These values must never appear in readiness, audit, logs, persisted redacted
metadata, or tests that assert secret hygiene:

- `TEXT_API_KEY` raw value;
- `Authorization` header value;
- bearer token values;
- full database URL;
- full Redis URL;
- provider request headers that contain credentials.

Allowed visible values:

- provider base URL host without credentials or path secrets;
- endpoint/model reference;
- HTTP status code;
- typed error code;
- retry count;
- schema and policy versions;
- token counts and latency.

## Audit States

| State | Meaning | Downstream behavior |
| --- | --- | --- |
| `created` | Trace request metadata exists | no formal evidence |
| `parsed` | Provider output passed provider schema | may enqueue observation-validation |
| `rejected` | Provider output violated schema or PRD boundary | no validation enqueue |
| `failed` | Provider/dependency/persistence failure | retry or final audit state |

## Required Tests

- Provider health check redacts API key.
- Audit route returns provider trace status without secrets.
- Empty workspace audit returns an empty list and stable metadata.
- Rejected trace shows rejection reason without raw secret-bearing payload.
- Provider unavailable state is visible as typed dependency or provider failure.
