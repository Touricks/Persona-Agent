# ADR-003: Conversation-only Memory Update

Status: accepted in v10 draft

## Decision

Long-term memory updates only through conversation source extraction and merge.

## Consequences

- User corrections are modeled as user-assistant conversation sources, not direct profile patches.
- User correction cannot directly modify another role's target profile.
- Agent chat transcript import can update only user's own profile or user-owned RelationshipMemory.
