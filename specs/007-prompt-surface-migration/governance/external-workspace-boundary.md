# External Prompt Workspace Boundary

External prompt workspaces can help compare prompt variants, reviewer notes, and
template formats. They are not production runtime authority for this feature.

## Allowed

- Mirror repo-owned prompt content into an external workspace for review.
- Run experiments on synthetic or approved redacted fixtures.
- Record immutable external commit or version references in candidate and
  promotion records.
- Export reviewed content back into repository-controlled prompt artifacts.

## Not Allowed

- Pull a production prompt by mutable tag or environment alias at provider call
  time.
- Use raw conversation text in external prompt tools without a separate approved
  data-handling decision.
- Introduce LangChain tool-calling, multi-agent orchestration, or human-pause
  runtime behavior in this feature.
- Treat external prompt schema checks as a replacement for PRD v8 evidence,
  forbidden-field, numeric-guard, answer-boundary, and replayability gates.

## Experiment Workflow

1. Select a surface from `migration-decisions/current-surfaces.json`.
2. Use only a fixture set whose `dataClass` is `synthetic` or `redacted` and
   whose `reviewStatus` is `approved`.
3. Create a candidate record with an immutable external reference when external
   tooling is used.
4. Record evaluation evidence locally before changing any production artifact.
5. Promote only through a local promotion record and traceability manifest.
