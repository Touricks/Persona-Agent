---
type: fix
scope: personaBuild
layers: [worker, contracts]
status: completed
date: 2026-07-03
---

# Issue: relationship_memory candidates missing counterpart scope in E2 baseline

Date: 2026-07-03

## 1. Symptom

E2 baseline report `eval/reports/202607031350-e2baseline-drift/` analyzed 10 real-provider build attempts for `laoma` and `nefer`.

Several completed runs accepted `relationship_memory` candidates, but merge skipped them because the accepted observations did not carry a resolvable context counterpart hint:

| run | status | accepted relationship candidates | changedSections contains relationship_memory | relationship warnings |
|---|---|---:|---|---:|
| `genshin-multisource-laoma-e2baseline-2` | completed | 5 | no | 5 |
| `genshin-multisource-laoma-e2baseline-4` | completed | 5 | no | 5 |
| `genshin-multisource-laoma-e2baseline-5` | completed | 8 | yes | 0 |
| `genshin-multisource-nefer-e2baseline-4` | completed | 5 | no | 5 |
| `genshin-multisource-nefer-e2baseline-5` | completed | 2 | no | 2 |

The resulting drift denominator is therefore sparse:

- `laoma.relationship_memory`: 3 completed previews, block range `0-8`, structure drift `100.0%`.
- `nefer.relationship_memory`: 3 completed previews, block range `0-0`; no final relationship blocks to compare.

## 2. Difference From The Fixed Fixcheck Bug

The fixcheck bug in `docs/logs/issues/relationship_memory_merge_counterpart_resolution/20260703_relationship_memory_merge_counterpart_resolution.md` was a merge-side bug: accepted observations already had `scopeHint.counterpartSpeakerLabel`, but merge ignored it.

This E2 finding is different. The accepted E2 observations often lacked a counterpart hint, so the fixed merge path intentionally skipped them instead of writing directed relationship memories to an unknown counterpart.

## 3. Evidence

Representative merge warning:

```text
relationship observation <observation_id> skipped without context counterpart hint
```

Representative `nefer-e2baseline-4` trace:

- candidate summary: relationship_memory `totalCount = 6`, `acceptedCount = 5`, `rejectedCount = 1`;
- merge summary: `changedSections = ["decision_action", "dialogue_style", "role_profile", "topic_memory"]`;
- final preview: `relationshipMemories = []`.

## 4. Recommended Follow-Up

Tighten the extraction/verifier contract for `relationship_memory` so an accepted relationship candidate must include one of:

1. a verified non-target evidence speaker role id, or
2. an unambiguous `scopeHint.counterpartSpeakerLabel` that matches a context speaker binding.

Until that is implemented, E2 relationship drift should be interpreted with the reported block denominators rather than treated as stable cross-run relationship quality.
