# Security V1

Status: Accepted
Owner: Security + Tech Lead
Last Updated: 2026-06-27
Applies To: Auth, data protection, provider credentials, audit, export, purge
Depends On: `domain_v1.md`, `runtime_flow_v1.md`, `backend_v1.md`
Blocks: External exposure and production deployment
Decision State: Accepted

## 1. Executive Summary

P0 is local-first and evidence-heavy. Security V1 focuses on trust boundaries,
secret redaction, private source handling, provider credential handling, audit
visibility, export, and workspace purge. External exposure is blocked until auth
and privacy decisions are accepted.

## 2. Current Reality

The repo has local API and web shells, provider env variables, and reference
materials. It does not yet have a production auth model or finalized retention
policy.

## 3. Target State

### 3.1 Sensitive Areas

| Area | Risk | Mitigation |
| --- | --- | --- |
| Source text and canonical timeline | private conversation leakage | no raw payload in normal logs; workspace purge |
| Provider credentials | credential exposure | redacted readiness/errors; never return keys |
| Provider raw output | private content and invalid claims | trace as audit/candidate only |
| Evidence Drawer | quote exposure | workspace-scoped access; no external exposure without auth |
| Answer trace | inferred sensitive profile claims | commit pinning and export/purge control |
| Database | durable private records | Postgres only through API/repositories |
| Redis/BullMQ | job metadata exposure | no product truth; bounded retention |

### 3.2 Trust Boundaries

```text
browser
-> Hono API
-> repositories / task client
-> Postgres / Redis
-> worker
-> external provider
```

The browser never accesses DB, Redis, or provider directly.

## 4. Contracts / Interfaces

| Interface | Security requirement | Owner |
| --- | --- | --- |
| `/ready` | redacted dependency status | Backend |
| import route | no raw parse failure secrets | Backend/Data |
| provider health | redacted endpoint/key status | AI/Backend |
| audit routes | no secrets or raw SQL errors | API/QA |
| export route | explicit workspace scope | Backend/Security |
| purge route | workspace-owned rows deleted and audited | Backend/Data |

## 5. Implementation Slices

| Slice | Security scope | Notes |
| --- | --- | --- |
| DB import foundation | raw source storage, redacted logging | First security gate |
| Provider readiness | secret redaction | Blocks provider-backed work |
| Evidence Drawer | quote exposure boundary | Requires auth before external exposure |
| Export/purge | data lifecycle | Release hardening |

## 6. Acceptance Tests

- Readiness never returns provider key or DB password.
- API errors do not expose SQL strings.
- Provider trace response is redacted.
- Workspace purge removes all workspace-owned rows.
- P1 replay/branch requests return explicit boundary error.

## 7. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Auth model | Product/Security | Not required for local MVP; required before external exposure |
| Retention period | Product/Security | Workspace lifetime for MVP, purge on workspace delete |
| Raw source encryption | Security/Data | Needs review before external users |

## 8. Related Docs

- `backend_v1.md`
- `frontend_v1.md`
- `../testing/test_strategy_v1.md`
