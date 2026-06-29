# No-Migration Policy

A prompt surface may remain repo-owned when external prompt management does not
improve auditability, maintainability, or review speed.

## Valid No-Migration Reasons

- The prompt is stable and rarely edited.
- The local registry already provides enough review and traceability.
- External template conversion would weaken reproducibility.
- Approved fixtures are not available for safe external experimentation.
- The surface would require agent, tool-calling, or workflow behavior outside
  this feature's scope.

## Revisit Criteria

Revisit a no-migration decision when one of these changes:

- The prompt changes frequently enough that reviewer workflow becomes a cost.
- Synthetic or redacted fixture coverage improves.
- A stable export path can preserve local artifacts and immutable external
  references.
- A later feature explicitly approves runtime orchestration beyond the current
  provider-response chain.
