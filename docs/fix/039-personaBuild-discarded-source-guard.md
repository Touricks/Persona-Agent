---
type: fix
scope: personaBuild
layers: [api,db,web]
status: completed
date: 2026-07-01
---

# Task 039 Summary: Profile Build Discarded Source Guard

Date: 2026-07-01

## Scope

Diagnosed and fixed the Profile Build page state where a processed source could be started again after retention cleanup had already discarded its canonical message text.

## Observed Problem

The Profile Build page showed five-domain progress as `not_started` with a trace issue:

```text
PROFILE_EXTRACTION_WARNING: All provided message texts are marked '[discarded after successful merge]', so no extractable persona signals are available from this input.
```

The previous successful build had already produced active PersonaDocuments and then applied the default `discard_after_successful_merge` retention policy. The page still offered `Start Profile Build` because the source remained `bindingStatus=processed`.

## Root Cause

- The web default request used all sources whose `bindingStatus === "processed"`.
- `RoleRepository` computes processed status from speaker binding completion only.
- `ProfileBuildRepository.startProfileBuild()` validated parse status, speaker bindings, and role classes, but did not validate source lifecycle or extractable canonical text.
- Retention cleanup correctly marked the source `discarded` and redacted canonical messages, so a later rebuild had no extractable text and completed with no delta.

## Fix

- The web Profile Build client now excludes processed sources with `lifecycleStatus` of `discarded` or `failed` from default build requests.
- The Profile Build page now explains that discarded processed sources are source history only and users should inspect Profile Preview or re-upload before rebuilding.
- The repository readiness check now rejects discarded sources and sources with no extractable canonical text before queueing a run.
- The API route returns a typed `SOURCE_DOCUMENT_NOT_READY` response instead of allowing a doomed worker run.

## Setup Skill Configuration

Added Matt Pocock engineering-skill repo configuration:

- `AGENTS.md` `## Agent skills` block.
- `docs/agents/issue-tracker.md`
- `docs/agents/triage-labels.md`
- `docs/agents/domain.md`

## Tests Added

- Web client regression: discarded processed sources are excluded from default build request.
- Web page regression: discarded source guidance is rendered and unavailable source is not listed as build scope.
- DB repository regression: start build rejects sources discarded by retention cleanup.
- API regression: `POST /profile-builds` rejects a discarded source with `SOURCE_DOCUMENT_NOT_READY`.

## Verification

Targeted tests passed after the fix:

- `apps/web/src/profile/profile-build-client.test.ts`
- `apps/web/src/profile/ProfileBuildPage.test.tsx`
- `packages/db/src/profile-build-repository.test.ts`
- `apps/api/src/api.test.ts`

Full quality gates are run before final reporting.

## Remaining Risk

The current local workspace still has historical pre-fix profile build runs. The UI will display the selected/latest persisted run until the user starts from a new buildable source or opens Profile Preview to inspect the successful active PersonaDocuments.
