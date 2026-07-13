# S3 legacy producer/consumer scan

Date: 2026-07-12
Worktree: `/Users/carrick/.codex/worktrees/d064/person-agent`
Branch: `codex/chat-098-099-port-d064`

## Scope and non-negotiable target

S3 is a clean API cutover. The only new Trace authority is `workspace_model_call_events`
metadata plus the completed canonical snapshot `${workspaceId}/trace/events.json`. The Trace
read path must not read, backfill, redirect to, or fall back to the listed legacy sources.

## Legacy inventory and disposition

`execution status` records the S3 cutover state and, where noted, the completed S4/S6/final-closeout
follow-up. During S3, `replace + deferred-to-S4` was deliberately distinct from `removed` and
`inert-history`; the table now records the final disposition of that deferred work.

| Path / legacy producer or consumer | Owner | Execution status at S3 cutover | Disposition | Reason |
| --- | --- | --- | --- | --- |
| `apps/worker/src/{provider-model-call-trace-hook.ts,provider-trace-hook.ts,local-model-call-trace.ts}` and Chat `persona_chat_model_call_refs` writer | worker/db | deleted; no active import | removed | The workspace capture handoff replaces these producers. |
| `packages/db/src/{persona-chat-model-call-repository.ts,trace-console-repository.ts}` and `apps/api/src/{routes/trace-console.ts,trace-console-service.ts}` | db/api | deleted; API registration test asserts 404 | removed | No new Trace reader joins the former Chat/Profile/mixed audit sources. |
| `apps/api/src/api.test.ts` | api | active in `pnpm api:check` | replace (completed in S3) | It proves the old Trace routes are absent, the legacy sink tables remain empty, and canonical list/detail contracts replace them. |
| legacy object keys `model-calls/{workspace}/{session}/{message}/...` | worker/object-store | no producer or API payload reader | inert-history | Historic objects are not read, backfilled, redirected, or exposed. |
| `packages/db/src/profile-build-repository.ts` legacy `provider_traces` write path; `provider_traces` table | db/worker | writer deleted; table persists | inert-history | Current Profile calls reach the S2 workspace capture path only. |
| `apps/worker/src/queue-runtime.test.ts` `provider_traces` queries | worker test | active in `pnpm worker:check` | inert-history assertion | These are negative assertions that the retired table remains empty; they are not a producer or a fallback consumer. |
| `packages/db/migrations/{0000_persona_memory_v10.sql,0015_persona_chat_model_call_refs.sql}` and historical docs | db/docs | migration/history only | inert-history | Physical removal is a separately approved retention/migration task. |
| `packages/contracts/src/{trace-console.ts,index.ts,gate-metadata.ts}` former mixed Trace DTO exports | contracts/S4 | no backend or web consumer after final closeout | replace (completed in S4/final closeout) | The obsolete mixed DTOs, metadata entry, and fixtures were removed after the canonical page/client migration. |
| `apps/web/app/api/workspaces/[workspaceId]/trace/**` and `apps/web/src/trace/**` old page/client readers | web/S4 | replaced or deleted; canonical model-call proxy/client tests pass | replace (completed in S4) | S4 replaced the mixed UI with canonical model-call routes without a compatibility proxy. |
| `apps/web/app/workspaces/[workspaceId]/trace/{page.tsx,profile-build/**,chat/**}` | web/S4 | canonical landing page retained; nested legacy pages deleted | replace (completed in S4) | The Trace route family now exposes only the model-call timeline and canonical model-call detail. |
| `apps/web/src/profile/{profile-build-client.ts,ProfileBuildPage.tsx,profile-build-client.test.ts,useProfileBuildRunPolling.test.ts,ProfileBuildPage.test.tsx}` | web/Profile | status/list reader and tests are active; no old Trace request | replace (completed in S3) | Profile Build now uses only `/profile-builds` and `/profile-builds/:runId/status`; tests lock that boundary and exclude model-call input/output payloads. |
| `apps/web/scripts/{check-b4-section-build.ts,check-b6-full-flow.ts,check-llm-merge-trace.ts,check-p5-chat-langchain-runtime.ts,check-transfer-chains.ts,check-ux-test-account.ts,check-viewport-fit.ts,reflow-acceptance.ts}` | web/S4/S6 | active scripts migrated; obsolete `check-llm-merge-trace.ts` deleted; S6 Browser accepted | replace (completed in S4/S6) | Current scripts use domain status/context or canonical Trace selectors; none calls a retired endpoint. |
| `scripts/eval/e1-build-1607-fixture.ts` | eval | active direct eval; S3 changed its poll to `profile-builds/:runId/status` | replace (completed in S3) | Business progress now uses the narrow Profile Build status contract. |
| `scripts/eval/e2-rebuild-1607.ts` | eval | manual evaluator migrated during final closeout | replace (completed in final closeout) | Its status poll now uses the narrow `/profile-builds/:runId/status` route. |
| `packages/eval-harness/src/{api-client.ts,pipeline-driver.ts,dedup-check.ts,report.ts,evaluators/drift.ts,eval-harness.test.ts}` and `packages/eval-harness/README.md` | eval-harness | active in `pnpm eval-harness:check`; `pnpm eval -- build`, `dedup-check`, report, and drift consume its artifacts | replace (completed in S3) | Polling uses only `/profile-builds/:runId/status`; token metrics page the canonical body-free model-call list and retain only matching `origin.profileBuildRunId`; candidate quality uses safe status counts; drift uses PersonaDocument preview only. No old Trace route, `provider_traces` reader, local trace artifact, fallback, model input/output, or object key remains. |
| root `README.md` | docs | active route book | replace (completed in S3) | It now lists model-call Trace home/detail only, not profile/chat Trace routes. |
| `apps/{api,worker,web}/README.md`, `packages/{db,contracts,ai,deepagent-runtime}/README.md` | module owners | inventory/docs, not runtime | replace where current inventory changed; older 084/087 prose is inert-history | API/worker/db current inventory records the cutover; the web Trace inventory is explicitly S4-deferred. |
| `persona_chat_traces`, `persona_chat_tool_calls`, `profile_build_steps`, workflow rows | Chat/Profile Build business repositories | business endpoint reads may remain; no new Trace read | inert-history for Trace | Dedicated status/context endpoints may read only their own business facts and never return model input/output or a Trace envelope. |

## Required S3 removal proof

1. Registered API routes/services and DB readers have no callable `/trace/chat` or `/trace/profile-build`
   legacy surface. The separately-owned S4 web replacement is complete and no compatibility fallback
   remains.
2. The worker's active provider construction no longer wires `createProviderModelCallTraceHook`,
   `provider_traces`, or local JSONL trace writers.
3. New canonical detail never calls `TraceConsoleRepository`, `PersonaChatModelCallRepository`,
   reads `provider_traces`, or reads a legacy per-call artifact.
4. Profile Build and Persona Chat business pages use dedicated status/context contracts. The old Trace
   pages/scripts were replaced or deleted and did not receive a compatibility API.
5. The new list/detail routes expose neither object keys, API keys, nor old trace identifiers.
6. The active eval-harness reaches Profile Build only through the dedicated status route and canonical
   body-free model-call metadata. Its cursor collector terminates on an absent `nextCursor`, scopes by
   `origin.profileBuildRunId`, and persists neither model input/output nor legacy Profile Trace data.
7. The final active-source scan for legacy API/hook/local-writer identifiers finds no executable
   producer or consumer. Remaining explanatory comments and the physical `providerTraces` schema
   declaration are retained as inert history only.

## Acceptance boundary

S3 itself was contract/API/producer cutover only; S4 Trace UI, S5 prompt reset, and S6
MinIO/provider/Browser acceptance were completed by their separately recorded gates. Old physical
rows remain recoverable history but are deliberately excluded from the product Trace authority. The
Workspace Home Trace count is derived from `workspace_model_call_events`, never legacy Profile/Chat
trace rows.
