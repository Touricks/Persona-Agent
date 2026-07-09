# Architecture 06: Versioning, Retention, and Restore

Status: current (audited 2026-07-06) — target standard

## 1. Purpose

v10 versioning exists so users can return a target Persona Agent to a previous profile state. It is not a Git-like history editing product.

## 2. Core product objects

```text
PersonaVersionCommit = version metadata
PersonaDocument      = full profile snapshot content for one target role at one commit
PersonaHead          = current active commit pointer for one target role
HeadMovementAudit    = append-only record of head movement
```

`PersonaSnapshot` is not a product DTO. If implementation needs storage blocks, they must remain internal and not appear in product API.

## 3. Version creation

Only one P0 trigger creates a version:

```ts
export type PersonaVersionTrigger = "conversation_profile_merge";
```

A new commit is created only when profile merge produces a valid changed PersonaDocument.

No version is created for:

- user correction directly;
- pattern disable;
- restore;
- no-change run;
- ordinary Persona Chat;
- Trace Console actions;
- local debug file writes.

## 4. Commit numbering

`commit_number` is monotonic per `(workspace_id, target_role_id)`.

Example:

```text
Role A commit 1
Role A commit 2
Role B commit 1
Role A commit 3
```

Each target role has its own version sequence. If a single profile build affects multiple target roles, it creates one commit per affected target role or a grouped run id with per-target commits. P0 should prefer per-target commits for simpler restore semantics.

## 5. Restore semantics

Restore means:

```text
set PersonaHead.activeCommitId = selected existing commit id
write PersonaHeadMoveAudit(reason='restore')
```

Restore does not:

- create PersonaVersionCommit;
- create PersonaDocument;
- replay source;
- delete middle versions;
- recover discarded source text;
- perform branch/rebase/cherry-pick.

## 6. User-facing version copy

Recommended UI copy:

> Restore selects this historical Persona version as the active version. Existing version records are kept. Restore does not recover discarded source files or create a new memory version.

Avoid:

- “revert commit”
- “branch”
- “rewrite history”
- “unmerge source”
- “restore conversation file”

## 7. Source retention policy

Default:

```ts
sourceRetentionPolicy = "discard_after_successful_merge";
```

Retention meanings:

| Policy | Meaning | P0 default |
|---|---|---:|
| `discard_after_successful_merge` | Delete/redact raw source and canonical timeline after successful PersonaDocument version save. | yes |
| `retain_until_user_deletes` | Keep raw/canonical source for evidence expansion and future rebuild. | optional |
| `retain_for_debug_window` | Keep for a short debug period, then discard. | optional |

B3+ sectionStatus linkage (ADR-013/014; one build is the only extraction window):

- Retention discard runs only when every section terminal status is in
  {`extracted`, `empty_no_evidence`}. Any `failed_provider`/`failed_validation` section forces
  `retain_for_debug_window` (handler skips the discard call and the repository guard enforces it
  as a second line), so a later repaired build can still re-extract the failed section.
- Extraction is the only window: once discarded, an under-extracted section is permanently lost;
  this is why partial failure never silently discards sources.

## 8. Consequences of source discard

If source is discarded after merge, P0 cannot promise:

1. Expanding historical profile claims to raw quote forever.
2. Rebuilding a context role into target using old source.
3. Selective replay/unmerge of a specific historical source.
4. Arbitrary history rewrite.

P0 can still promise:

1. PersonaDocument history remains readable.
2. Active head can point to an old PersonaDocument.
3. Source manifest/hash remains for audit summary.
4. Trace summary remains when retained/redacted.
5. Workspace purge deletes product rows.

## 9. Data integrity invariants

| Invariant | Enforcement |
|---|---|
| Commit target role must be `target`. | DB/service check before commit. |
| Commit hash excludes volatile timestamps. | Hash policy in persona-core. |
| Document hash matches saved document payload. | Repository validation. |
| Head moves only to existing commit for same workspace/target role. | FK + service check. |
| Restore creates audit, not commit. | Restore service route. |
| Failed version save does not move head. | DB transaction. |
| No-change run has trace but no commit. | ProfileBuildRun status. |

## 10. P1/P2 deferred version features

- Semantic diff between PersonaDocuments.
- Role class promotion rebuild when retained sources exist.
- Selective source replay.
- Branch/rebase/cherry-pick/history rewrite.
- Single-source unlearning with dependency graph repair.
- Content-addressed profile block reuse optimization.

These are not hidden in P0 APIs.
