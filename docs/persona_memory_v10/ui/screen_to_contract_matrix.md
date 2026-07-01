# PersonaMemory v10 Screen-to-Contract Matrix

Status: Phase 6 Trace Console migration coverage
Date: 2026-07-01

This matrix records active target-state UI screens and the Product API contracts
that own their data. It is an anti-drift document for UI migration work; it is
not a product source of truth and must not introduce browser-owned product state.

## Phase 6 Trace Console

| Screen | Active route | Product API / proxy contract | UI-owned state allowed | Write actions |
|---|---|---|---|---|
| Trace overview | `/workspaces/:workspaceId/trace` | `GET /api/workspaces/:workspaceId/trace` through the same-origin Next proxy | Category filter and selected event drawer only | None |
| Profile Build trace detail | `/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` | `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId` through the same-origin explainability proxy | None beyond navigation/render state | None |
| Persona Chat session trace | `/workspaces/:workspaceId/trace/chat/:sessionId` | `GET /api/workspaces/:workspaceId/trace/chat/:sessionId` through the same-origin Next proxy | None beyond navigation/render state | None |
| Persona Chat message trace | `/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId` | `GET /api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId` through the same-origin Next proxy | None beyond navigation/render state | None |

## Phase 6 Guardrails

- Trace Console remains read-only: no repair, replay, rerun, import, manual DTO,
  or workflow write actions are reachable from active Trace routes.
- Trace overview event filters and the detail drawer are UI navigation state only;
  they do not alter Product API data or create browser-local product truth.
- Profile Build trace detail renders persisted run steps, candidate summaries,
  provider/tool counts, merge/version/head movement, retention, warnings, and
  TraceIssue records when the Product API response includes them.
- Persona Chat trace detail renders message metadata, ProfileBlock usage counts,
  tool order, reply-status proof, and final-response trace summaries without raw
  conversation text.
- Long backend ids are secondary metadata. Primary copy uses counts, statuses,
  domain labels, and route-scoped detail links.
