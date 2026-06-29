# Prompt Migration Governance Artifacts

This directory records how provider-facing prompt surfaces may use external
prompt tooling without making external mutable aliases the production source of
truth.

## Directory Contract

- `current-provider-surfaces.md`: human-readable inventory for active provider
  prompt surfaces.
- `migration-decisions/current-surfaces.json`: one active migration disposition
  for every active provider surface.
- `migration-decisions/no-migration-policy.md`: criteria for keeping a prompt
  surface repo-owned.
- `external-workspace-boundary.md`: rules for LangSmith/LangChain-style prompt
  workspaces.
- `fixture-data-handling.md`: fixture classes and external-use rules.
- `fixture-sets/`: approved fixture-set records.
- `candidates/`: prompt candidate records.
- `evaluations/`: prompt evaluation result records.
- `promotions/`: prompt promotion records.
- `manifests/`: traceability manifests for promoted prompt artifacts.
- `replay-rollback-glossary.md`: vocabulary for replay and rollback reviews.

## Migration Decision Workflow

1. Inventory the active provider surface from `packages/provider-surface`.
2. Create exactly one migration decision record for the surface.
3. Keep `productionRuntimeAllowed` false unless a local artifact, immutable
   external reference, promotion record, quality evidence, and rollback
   reference are all present.
4. Use only synthetic or approved redacted fixtures in external prompt tooling.
5. Promote through a repository-reviewed promotion record rather than a mutable
   external tag.
6. Preserve provider trace metadata so replay can resolve local prompt and
   schema artifacts without calling an external prompt service.

## Review Rule

Migration governance records must not include API keys, bearer tokens, raw user
conversation text, or mutable external prompt aliases as production authority.
