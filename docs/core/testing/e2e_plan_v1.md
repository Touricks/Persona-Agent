# E2E Plan V1

Status: Accepted
Owner: QA + Frontend
Last Updated: 2026-06-27
Applies To: Critical browser journeys
Depends On: `test_strategy_v1.md`, `../architecture/frontend_v1.md`
Blocks: MVP release confidence
Decision State: Accepted

## 1. Executive Summary

E2E tests prove that the browser-visible product loop is backed by API/runtime
state. They do not replace repository, queue, provider, or contract tests.

## 2. Critical Journeys

| Journey | User action | Evidence expected |
| --- | --- | --- |
| Import quality | upload Feishu/JSONL and inspect quality | staged source id and quality report from API |
| Binding/lens | create person, confirm speaker, create lens | persisted person/binding/lens responses |
| Evidence audit | build windows and validate candidates | windows, provider trace status, EvidenceRef/rejection |
| Persona profile | build/read PersonaDocument | commit number, evidence summary, profile sections |
| Evidence drawer | open a pattern's evidence | observation, EvidenceRef, source span, quote |
| Version history | restore an earlier commit | new restore commit and unchanged historical read |
| Answer | ask against selected commit | answer mode, trace id, personaCommitId, evidence gaps |
| `/test` audit | open audit metadata | route registry and guardrail data |

## 3. Test Data

Use small deterministic fixtures first. Real provider-backed flows require
provider health check and may run under a separate tag or manual release gate.

## 4. Acceptance Criteria

- E2E does not rely on hardcoded sample persona state as the final chain.
- UI text fits desktop and mobile viewports.
- Evidence Drawer traces to quote data.
- Answer flow visibly pins a commit.
- Failure states are visible and actionable.

## 5. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Provider-backed E2E frequency | QA/AI | Keep as manual or tagged until cost/latency baseline exists |
