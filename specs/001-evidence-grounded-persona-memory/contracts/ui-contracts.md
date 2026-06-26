# UI Contracts: Evidence-Grounded Persona Memory

## UI Standard

Frontend surfaces must use Material UI components for form controls, menus,
loading states, empty states, disabled states, validation, error display,
drawers, dialogs, tables, tabs, chips, and buttons. Custom controls require a
documented reason.

## Phase 1: Import Quality UI

Surface:
- Upload source
- SourceDocument lifecycle
- Parser warnings
- Timestamp coverage
- Duplicate message count
- Reply resolution warnings
- Canonical timeline preview

States:
- empty
- loading
- parsed
- warning
- failed
- discarded

## Phase 2: Person Registry, Speaker Binding, Analysis Lens

Surface:
- Person list and create/edit dialog
- Source speaker binding table
- Existing person, new person, unknown, ignore actions
- AnalysisLens role selection
- Correction-as-conversation entry

States:
- suggested binding
- confirmed binding
- rejected binding
- unconfirmed speaker blocked
- validation error

Accessibility:
- Keyboard reachable binding actions
- Clear loading/error state for saves

## Phase 3-4: Evidence Window And Validation Audit

Surface:
- EvidenceWindow list
- Message membership drawer
- Provider raw output audit
- Candidate rejection reasons
- Quote validation result
- EvidenceRef and ObservationRecord creation trace

States:
- no signal
- insufficient context
- schema rejected
- numeric rejected
- quote mismatch
- window-outside reference
- validated

## Phase 5-8: Persona Read Model And Versioning

Surface:
- CoreProfile
- DialogueProfile
- DecisionProfile
- RelationshipMemory
- TopicMemory
- EvidenceSupportSummary display
- Version History
- Restore commit action

Rules:
- Do not show model confidence percentages.
- Do not translate lifecycle into probability.
- Show scope, limits, evidence counts, firstObservedAt, and lastObservedAt.

## Phase 9: Evidence Drawer And `/test`

Evidence Drawer path:

```text
Pattern
-> ObservationRecord
-> EvidenceRef
-> EvidenceWindow
-> source span
-> quote
```

`/test` audit views:
- import audit
- binding audit
- window audit
- provider output audit
- validation audit
- aggregation audit
- commit audit
- snapshot audit
- answer trace audit

## Phase 10: Persona-Grounded Answer UI

Surface:
- Question input
- commit selector
- answer mode badge
- retrieved pattern/evidence list
- evidence gaps
- answer trace

Rules:
- Answer must display `personaCommitId`.
- Bounded and no-answer modes must be first-class results, not errors.
- Old answer traces must remain readable after head moves.
