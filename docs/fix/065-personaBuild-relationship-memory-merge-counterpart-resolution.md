---
type: fix
scope: personaBuild
layers: [worker, db]
status: completed
date: 2026-07-03
---

# Issue: relationship_memory accepted observations skipped during merge

Date: 2026-07-03

## 1. Symptom

Fixcheck run `eval/runs/genshin-multisource-laoma-fixcheck-1/` accepted 4 `relationship_memory` candidates, but the saved PersonaDocument had `relationshipMemories = 0` and the active commit `changedSections` did not include `relationship_memory`.

Evidence:

- `profile-build-trace.json` candidate summary: relationship_memory `totalCount = 10`, `acceptedCount = 4`, `rejectedCount = 6`.
- `persona-document-preview.json` active commit changed sections: `decision_action`, `dialogue_style`, `role_profile`, `topic_memory`.
- `persona-document-preview.json` PersonaDocument relationship memory count: `0`.
- Run workspace: `workspace_8843257c-9194-45ba-be59-7f4ea88b042d`.
- Build run: `profile_build_run_e53054fc-442d-4b87-9eff-adfd64ee9cab`.

## 2. Root Cause

`apps/worker/src/profile-merge-service.ts` resolved a relationship counterpart only from evidence refs whose `evidenceRole` was `counter` and whose `speakerRoleId` was not the target role. Accepted observations from the verifier can instead carry a valid context counterpart through `scope.scopeHint.counterpartSpeakerLabel`.

Real DB rows confirmed the accepted observations carried counterpart hints such as `玩家` and `派蒙`. Several accepted evidence refs were target-speaker `support` evidence only, so merge could not infer the counterpart from evidence refs even though verification had accepted the relationship candidate.

This is a merge bug, not intended design: `docs/persona_memory_v10/architecture/techstack/05-profile-build-workflow.md` § 7 says context roles can appear as relationship counterparts; it does not require provider-authored evidence role `counter`.

## 3. Fix

- `packages/db/src/profile-build-repository.ts` now includes `counterpartCandidates` in `ProfileMergeTargetInput`, derived from confirmed context-role speaker bindings for the build sources.
- `apps/worker/src/profile-merge-service.ts` now resolves directed RelationshipMemory counterparts from:
  1. verified non-target evidence role ids, or
  2. an unambiguous accepted `scopeHint.counterpartSpeakerLabel` matched against context counterpart aliases.

No prompt template or promptVersion changed.

## 4. Regression Tests

Red-before-fix evidence:

- `pnpm --filter @persona-memory/worker exec vitest run src/profile-merge-service.test.ts` failed because `changedSections` did not include `relationship_memory`.

Green-after-fix evidence:

- `pnpm --filter @persona-memory/worker exec vitest run src/profile-merge-service.test.ts` passed.
- `pnpm --filter @persona-memory/db exec vitest run src/profile-build-repository.test.ts` passed, including the merge counterpart candidate regression.

## 5. Follow-up Validation

Real-provider reruns after worker restart:

```bash
pnpm local:test:restart
pnpm eval -- build --dataset data/genshin-multisource --roles laoma --repeat 1 --provider real --tag t1check
pnpm eval -- build --dataset data/genshin-multisource --roles laoma --repeat 1 --provider real --tag t1checkv2
pnpm eval -- build --dataset data/genshin-multisource --roles laoma --repeat 1 --provider real --tag t1checkv3
```

Results:

- `eval/runs/genshin-multisource-laoma-t1check-1/`: completed, but provider output produced only 5 topic candidates and no `relationship_memory` candidates; this run did not exercise the fixed merge path.
- `eval/runs/genshin-multisource-laoma-t1checkv2-1/`: failed during extraction parse (`Invalid input: expected array, received undefined`); recorded as a retry artifact.
- `eval/runs/genshin-multisource-laoma-t1checkv3-1/`: completed with promptVersion `profile-extract-signal-v2`, but provider output produced only role_profile candidates and no `relationship_memory` candidates; this run did not exercise the fixed merge path.

Because fresh provider output did not reproduce accepted relationship candidates, validation also used a dry-run merge over the original fixcheck workspace DB rows. The dry-run used the real repository `getProfileMergeInput` path and intercepted `savePersonaVersion` before writing a new commit.

Dry-run command shape:

```bash
pnpm --filter @persona-memory/worker exec tsx - <<'TS'
# reads workspace_8843257c-... / profile_build_run_e53054fc-...
# calls ProfileBuildRepository.getProfileMergeInput(...)
# calls runProfileMergeAndVersion(...) with savePersonaVersion intercepted
TS
```

Dry-run result:

```json
{
  "acceptedRelationshipObservations": 4,
  "counterpartCandidates": 34,
  "changedSections": ["decision_action", "dialogue_style", "relationship_memory", "role_profile", "topic_memory"],
  "savedRelationshipMemories": 2
}
```

Conclusion: bug fixed for accepted observations that already carry a resolvable counterpart signal. E2 later exposed a separate provider/verifier-scope gap: accepted relationship candidates can still lack any context counterpart hint, in which case merge must skip them rather than write a directed memory to an unknown role. That follow-up is tracked in `docs/logs/issues/relationship_memory_missing_counterpart_scope/20260703_relationship_memory_missing_counterpart_scope.md`.
