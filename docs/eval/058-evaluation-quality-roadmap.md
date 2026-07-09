---
type: eval
scope: evaluation
layers: [docs]
status: completed
date: 2026-06-30
---

# PersonaMemory v10 Appendix: Quality Metrics and Roadmap

Status: appendix to PRD v10

## 1. Quality metric principles

The v10 metric system validates a Persona Agent memory product, not a generic evidence audit system.

Metrics should answer:

1. Can users import multiple sources and resolve roles?
2. Does profile build produce stable PersonaDocuments for target roles?
3. Does Persona Chat retrieve the right profile blocks and choose reply status correctly?
4. Does version restore select the correct active PersonaDocument without rewriting history?
5. Does chat transcript import avoid contaminating simulated target roles?
6. Do DTO, DB, Redis, worker, prompt, and tool surfaces remain explicit and testable?

## 2. P0 hard metrics

| Metric | Definition | Target |
|---|---|---:|
| Multi-source Role Registry Pass Rate | Fixture workspace with source1=A/B and source2=B/C yields roles A/B/C with correct bindings. | 100% fixture pass |
| Role Class Enforcement | Only target roles get PersonaDocument; context only as counterpart; other excluded. | 100% fixture pass |
| LLM DTO Width Compliance | All LLM-facing DTOs satisfy model-authored string fields <= 3 and top-level fields <= 8. | 100% contract pass |
| Backend DTO Ownership Coverage | Backend-owned DTOs and DB rows have owner metadata in docs/tests. | 100% documented P0 surfaces |
| Profile Build Completion | Import → binding → role class → extraction → merge → version → head completes for standard fixture. | 95%+ standard samples |
| PersonaDocument Version Creation Correctness | Commit created only when profile delta exists. | 100% fixture pass |
| Head Atomicity | Failed merge/save never moves active head. | 0 failures |
| Restore Pointer Correctness | Restore moves head to existing commit and writes audit; no new commit. | 100% fixture pass |
| Source Retention Safety | Discarded source after merge does not break PersonaDocument or Version History reads. | 100% fixture pass |
| DeepAgent Tool Context Compliance | Chat uses profile read tools, not raw DB rows or raw PersonaDocument JSON. | 100% route/tool trace pass |
| Reply Status Toolcall Coverage | Every Persona Chat response has prior `assess_persona_reply_status` toolcall. | 100% saved chats |
| Reply Status Branch Correctness | Ambiguity -> needs_clarification; insufficient profile -> insufficient_profile. | 100% targeted fixtures |
| Agent Chat Import Ownership | Imported chat updates only user profile or user-owned RelationshipMemory. | 100% fixture pass |
| Trace Console Read-only | No manual DTO builders or write mutations in Trace Console. | 100% scan pass |
| Redis Truth Boundary | Redis/BullMQ contains no product truth; all durable workflow intent in Postgres outbox/tables. | 100% design/test pass |

## 3. Observation metrics

| Metric | Purpose |
|---|---|
| Time to Import Quality Report p95 | UX and parser performance. |
| Binding Completion Rate | Friction in per-source speaker binding. |
| Role Classification Edit Rate | Whether automatic suggestions are useful in future versions. |
| Profile Build Drift Rate | Difference across repeated runs with same inputs and policy versions. |
| Profile Block Retrieval Count | Which profile sections Persona Chat actually uses. |
| Needs Clarification Rate | Indicates role/topic ambiguity in chat UX. |
| Insufficient Profile Rate | Indicates need for more source data or profile extraction improvements. |
| Chat Import Opt-in Rate | Measures whether users want chats to update memory. |
| Restore Usage Rate | Whether version selection is understood. |
| Trace Console Investigation Rate | Internal quality and debugging usage. |

## 4. Roadmap

### P0: Profile Build + Persona Chat Stability

Deliver:

- Multi-source import and canonicalization.
- Per-source speaker binding.
- Workspace Role Registry.
- Role Classification: target/context/other.
- Controlled Profile Build Workflow.
- Five-domain PersonaDocument.
- PersonaVersionCommit and PersonaHead.
- Restore as head pointer movement.
- DeepAgent Persona Chat with profile read tools and reply-status toolcall.
- Explicit agent chat transcript import.
- Trace Console read-only audit.
- DTO/Postgres/Redis/worker/tool docs and gates.

### P1: Friend-style Chat Runtime

Likely scope:

- Contact/friend list UI.
- Persistent chat threads with target Persona Agents.
- User settings for memory import policy.
- Profile evolution comparison.
- Source retention toggle and source reprocessing when enabled.
- Proactive message candidate lab, not automatic sending.
- Role merge/split suggestions.

### P2: Production Proactive Messaging

Likely scope:

- Trigger policies based on time, unresolved topic, relationship memory, or user rules.
- Frequency caps, safety review, user controls.
- Proactive proposal outbox.
- Notification integration.
- Optional vector/graph retrieval as optimization, not truth.

## 5. Evaluation fixtures

Minimum fixture suite:

1. Multi-source binding fixture: source1=A/B, source2=B/C.
2. Role class fixture: A target, B context, C other.
3. Relationship direction fixture: A→B different from B→A.
4. No source retention fixture: source discarded after merge; document reads still work.
5. Restore fixture: head moves back to earlier commit without creating commit.
6. Ambiguous chat fixture: question mentions “他/她/TA” across multiple roles; status tool returns `needs_clarification`.
7. Insufficient profile fixture: user asks about a topic absent from profile; status tool returns `insufficient_profile`.
8. Chat import contamination fixture: persona_agent message cannot update simulated target.
9. DTO scan fixture: synthetic forbidden fields are rejected.
10. Redis outage fixture: durable outbox remains recoverable.
