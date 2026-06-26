# Provider And E2E Contracts

## Provider Environment Health

Input source:

API runtime configuration from `apps/api/src/env.ts`.

Output:

```json
{
  "providerName": "ark",
  "model": "model-name",
  "endpoint": "https://provider.example/v1",
  "hasCredentials": true,
  "healthStatus": "healthy",
  "reason": null
}
```

Failure output:

```json
{
  "providerName": null,
  "model": null,
  "endpoint": null,
  "hasCredentials": false,
  "healthStatus": "unhealthy",
  "reason": "missing credentials or provider health check failed"
}
```

## E2E Rule

- If provider health is `healthy`, provider-backed E2E must call the configured
  provider interface from the API runtime `TEXT_*` configuration.
- If provider health is `unhealthy`, provider-backed E2E must skip or fail with
  the explicit reason.
- Provider-backed E2E must not instantiate or import a hardcoded mock provider as
  fallback. `packages/ai` must not read `.env` or choose provider routing.

## Provider Trace Requirement

Provider-backed scenarios must record:

- provider name
- model
- request id
- response name
- template id
- validation status

The trace does not replace product evidence and must not be treated as a source
fact.
