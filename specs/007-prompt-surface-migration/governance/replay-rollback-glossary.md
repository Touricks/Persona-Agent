# Replay And Rollback Glossary

- Local artifact reference: repository-controlled prompt file or exported prompt
  content used to reproduce production behavior.
- Immutable external reference: external prompt commit or version id that does
  not change after review.
- Mutable external alias: tag, environment, latest pointer, or production alias
  that can move without a repository change.
- Promotion record: release evidence authorizing a candidate prompt for
  production eligibility.
- Traceability manifest: metadata that connects provider traces to prompt,
  schema, policy, parser, promotion, and local artifact identifiers.
- Rollback reference: previous approved prompt artifact and promotion identity
  used when a promoted candidate causes unacceptable drift.
- Replay: reproducing provider prompt provenance from recorded local artifacts,
  schema ids, policy versions, parser boundaries, and trace metadata.
