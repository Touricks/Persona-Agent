# Data Model: Contracts and DTOs

## DTO Families

| Family | Primary files | Purpose |
|---|---|---|
| Core ids and enums | `packages/contracts/src/core.ts` | Common identifiers, timestamps, role class, profile section, version trigger, and reply status. |
| Source, speaker, role, binding | `packages/contracts/src/source-role.ts` | Workspace source metadata and role registry contracts. |
| Profile build | `packages/contracts/src/profile-build.ts` | Build scope, candidate provider output, and merge patch contracts. |
| PersonaDocument | `packages/contracts/src/persona-document.ts` | Five-domain commit-pinned profile snapshot contracts. |
| Versioning | `packages/contracts/src/version.ts` | Commit, active head, and head movement audit contracts. |
| Persona Chat | `packages/contracts/src/chat.ts` | Profile block, reply status decision, final output, chat message, chat trace, and transcript import contracts. |
| Gate metadata | `packages/contracts/src/gate-metadata.ts` | LLM-facing width/forbidden-field metadata and backend field ownership matrix. |

## LLM-Facing DTOs

| DTO | Model-authored string concepts | Top-level fields | Forbidden ownership |
|---|---:|---:|---|
| `CandidateObservation` | 3 | 3 | No backend ids, timestamps, lifecycle, validation status, role class, reply status, profile read models, or evidence refs. |
| `PersonaChatFinalOutput` | 1 | 2 | No reply status, ids, timestamps, lifecycle, or profile read models. |

## Tool-Owned DTOs

| DTO | Owner rule |
|---|---|
| `ReplyStatusDecision` | `status` is tool-owned and locked before final response generation. |

## Backend-Owned DTOs

Backend-owned DTOs are registered with top-level field ownership metadata so future packages can audit field provenance without letting providers author backend state.

