# ADR-005: Reply Status as Toolcall

Status: accepted in v10 draft

## Decision

`PersonaReplyStatus` must be produced by `assess_persona_reply_status` toolcall before final response generation.

## Rationale

Reply status materially changes model behavior. If the final model self-assigns status, it can rationalize unsupported answers. A toolcall locks the branch first.

## Consequences

- Final response DTO excludes `replyStatus`.
- ChatTrace records status toolcall.
- UI status comes from tool result, not final message schema.
