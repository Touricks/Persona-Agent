# E2E And Browser Plan

Status: Accepted synthesis
Owner: QA and frontend maintainers
Last Updated: 2026-07-01
Applies To: UI migration and demo readiness
Depends On: `docs/core/testing/test_strategy_v1.md`
Blocks: UI migration done claims
Decision State: Accepted

## 1. Primary E2E Journey

```text
Open Workbench
-> create/open workspace
-> import source
-> bind speakers in Roles
-> run Profile Build
-> inspect Profile Preview
-> start Chat
-> send message
-> inspect Trace
-> explicitly import chat transcript
```

## 2. Browser Evidence To Record

For click/API failures record:

- opened URL;
- action;
- expected result;
- actual visible result;
- console errors;
- network path and status;
- Product API direct evidence when needed.

## 3. UI Migration Smoke Set

- Workbench Landing renders workspace catalog and create/delete actions.
- Import keeps upload/submit controls above raw text area.
- Roles shows pending and processed sources separately.
- Profile Build shows meaningful seven-step and five-domain progress.
- Profile Preview renders five dashboard areas and commit metadata.
- Chat renders active target roles, session detail, durable replies, and import confirmation.
- Trace renders read-only audit detail without write actions.

## 4. Known Non-Blocking Dev Noise

The local Next dev server may report `favicon.ico` 404 until a favicon asset is
added. Treat it separately from Product API, route, hydration, or UI logic errors.
