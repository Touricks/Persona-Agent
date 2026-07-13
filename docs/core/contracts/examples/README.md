# Contract Examples

Status: Accepted synthesis
Owner: Contracts maintainers
Last Updated: 2026-07-01
Applies To: API smoke and UI migration examples
Depends On: `docs/logs/postman/`, `packages/contracts`
Blocks: Contract example changes
Decision State: Accepted

## 1. Canonical Example Sources

- Feishu input example: `fixtures/input_example/1604-chapter0-feishu.txt`
- Postman root template: `docs/logs/postman/root.json`
- Versioned Postman collections: `docs/logs/postman/version/*.json`
- Contract parser tests: `packages/contracts/src/contracts.test.ts`

## 2. Example Rules

- Do not store secrets in examples.
- Do not store raw source text in long-lived product preview examples.
- Keep variables generic: `baseUrl`, `workspaceId`, `sourceDocumentId`,
  `targetRoleId`, `profileBuildRunId`, `chatSessionId`, `userMessageId`.
