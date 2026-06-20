<!--
Sync Impact Report
Version change: template -> 1.0.0
Modified principles:
- Template principle 1 -> Evidence-First Persona Behavior
- Template principle 2 -> Speaker-Neutral Normalization and Binding
- Template principle 3 -> Product-Level Specs and Contract-First Delivery
- Template principle 4 -> Material UI Form Interaction Standard
- Template principle 5 -> Testable Demo Quality Gates
Added sections:
- Product Constraints
- Development Workflow
Removed sections:
- Template placeholder comments and undefined placeholder sections
Templates requiring updates:
- ✅ .specify/templates/plan-template.md
- ✅ .specify/templates/spec-template.md
- ✅ .specify/templates/tasks-template.md
- ✅ .specify/templates/checklist-template.md
- ⚠ .specify/templates/commands/*.md (directory not present in this checkout)
Runtime guidance:
- ✅ README.md
- ✅ AGENTS.md
- ✅ specs/001-evidence-persona-prd/plan.md
Follow-up TODOs:
- TODO(MUI_MIGRATION): Existing P0 native form controls predate this constitution and must be
  migrated to MUI before the next frontend implementation milestone is considered compliant.
-->
# Persona Agent Constitution

## Core Principles

### I. Evidence-First Persona Behavior
Persona behavior MUST be grounded in imported evidence. Factual or biographical
claims MUST cite source-backed evidence, and unsupported claims MUST use a
no-answer or uncertainty state rather than fabrication. Corrections MUST be
stored as user-provided guidance and MUST NOT rewrite original source material.
Rationale: the product is an evidence-grounded persona system, not generic
roleplay.

### II. Speaker-Neutral Normalization and Binding
Transcript normalization MUST preserve original speaker labels, message order,
source text, source context, and available time information without assigning
product roles. The system MUST require explicit user confirmation before
mapping speakers to `ideal_role`, `user`, or `others`, and chat MUST remain
blocked until role binding is confirmed. Rationale: role assumptions are a core
trust and safety risk for persona creation.

### III. Product-Level Specs and Contract-First Delivery
Formal specifications MUST describe user-visible behavior and measurable
outcomes without embedding framework, package, database, or deployment details
unless a user explicitly asks for implementation constraints. Implementation
plans and tasks MUST carry technical decisions, and any API, job, or shared
data shape used across runtimes MUST be represented by contracts before route
or UI code depends on it. Rationale: product intent and engineering boundaries
must not drift from each other.

### IV. Material UI Form Interaction Standard
All new or materially changed frontend form surfaces MUST render form controls
through Material UI (MUI) components. This includes text inputs, text areas,
selects, menus, checkboxes, radio groups, switches, buttons, alerts, drawers,
dialogs, and equivalent form primitives. Click, hover, focus, disabled,
loading, and error states MUST use MUI behavior or theme tokens rather than
ad hoc native control styling. Workflows that transfer, reorder, or compare
items between forms MUST provide a drag-and-drop interaction around MUI
surfaces, with keyboard-accessible fallback behavior. Rationale: persona
workflows depend on careful choices, and consistent MUI interaction semantics
reduce ambiguity in demos and tests.

### V. Testable Demo Quality Gates
Each delivered slice MUST be independently testable through the relevant
contract, integration, browser, and command-line validation gates. Evidence
flows MUST include tests for unsupported evidence, ambiguous speakers,
unbound speakers, parsing failures, and incorrect evidence citation when those
states are in scope. Frontend form work MUST include interaction coverage for
MUI-rendered dropdowns, click states, validation errors, and drag-and-drop when
drag behavior is required. Rationale: the P0 product is a trust demo; regressions
in evidence handling or form interaction can invalidate the demo.

## Product Constraints

- This `person-agent/` directory is an independent TypeScript Spec Kit
  implementation. It MUST NOT silently depend on the parent repository's
  Python, GraphRAG, Neo4j, Qdrant, or legacy memory/persona modules.
- Parent-directory docs MAY provide historical context, but this subproject's
  `.specify/`, contracts, package structure, and tests are the implementation
  authority unless the user explicitly requests integration.
- P0 scope is text-first: WeChat/Feishu-style transcript import, speaker-neutral
  timeline review, role binding, evidence chat, no-answer fallback, correction
  guidance, and lightweight evidence gaps.
- Voice/avatar, public sharing, multi-source sync, full interview mode,
  Evidence Coverage Score, analytics, Qdrant, and Neo4j remain future scope
  unless a later feature explicitly reopens them.

## Development Workflow

- Work MUST follow the Spec Kit flow for product changes: specify, plan, tasks,
  implementation, validation, then analysis or follow-up issue creation as
  needed.
- Every plan MUST include a Constitution Check that records PASS, FAIL, N/A, or
  EXCEPTION for each applicable principle.
- Any constitution exception MUST be documented in the plan's Complexity
  Tracking section with a mitigation or follow-up task.
- Frontend form work MUST create or update tasks for MUI dependency/theme setup,
  MUI component rendering, drag-and-drop behavior when applicable, and browser
  or component tests covering the interaction states.
- Before marking implementation complete, the relevant validation commands MUST
  pass or the failure must be explicitly reported as blocked.

## Governance

This constitution supersedes conflicting local conventions, generated templates,
plans, and runtime guidance. Amendments require updating this file, recording a
Sync Impact Report, and propagating any affected plan, spec, task, checklist, or
runtime guidance templates in the same change.

Versioning follows semantic versioning:
- MAJOR for removed or incompatible governance principles.
- MINOR for new principles, new mandatory sections, or materially expanded
  obligations.
- PATCH for clarifications that do not change obligations.

Compliance review is mandatory during planning and before implementation
completion. A feature with unresolved constitution failures MUST NOT be marked
complete unless the user explicitly accepts the documented exception and
follow-up.

**Version**: 1.0.0 | **Ratified**: 2026-06-18 | **Last Amended**: 2026-06-18
