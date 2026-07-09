# Data Model: Reply Status Toolcall Enforcement

## AssessPersonaReplyStatusInput

- `workspaceId`
- `sessionId`
- `userMessageId`
- `resolvedRoleIds`
- `retrievedProfileBlockIds`
- `questionOrMessage`
- `ambiguitySignals`
- `missingProfileSignals`

## ReplyStatusDecision

Existing contracts-owned output with:

- `status`
- `reasonCode`
- `profileBlockIds`
- optional `clarificationSlot`
- optional `shortBoundaryNote`

## PersonaReplyGenerateInput

- `lockedReplyStatus`
- `profileBlocks`
- `userMessage`

This input can only be created from a status tool result and retrieved profile block strings.

## Boundary Rules

- Status is owned by the policy tool.
- Final provider output remains `PersonaChatFinalOutput` and excludes status.
- No trace persistence is added in this slice.
