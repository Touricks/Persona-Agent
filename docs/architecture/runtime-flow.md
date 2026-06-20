# Runtime Flow

Status: draft
Owner: Project team
Last Updated: 2026-06-20
Applies To: `person-agent`
Depends On: `module-map.md`, `../contracts/state-machine.md`
Blocks: MVP implementation planning
Decision State: proposed

This is the first-pass runtime flow for the Judgment Transfer Console.

## Sequence

```text
1. web: create workspace
2. api: persist persona workspace and orientation assumptions
3. web: upload source document
4. api: persist source document metadata and raw text reference
5. api: enqueue normalization job
6. worker: parse source document into speaker-neutral canonical timeline
7. worker: persist timeline messages and parse diagnostics
8. web: show timeline review and source speakers
9. web: submit speaker binding
10. api: validate required roles and persist binding
11. api: enqueue attitude-card extraction job
12. worker: segment evidence spans and propose attitude cards
13. web: review, edit, accept, disable, or defer cards
14. web: submit transfer question
15. api/worker: retrieve reviewed cards and evidence spans
16. api/worker: produce transfer answer with answer mode and citations
17. web: show answer, evidence panel, and correction entry
18. web/api: persist feedback event and correction guidance when user corrects the system
19. api: enqueue memory-document-write job
20. worker: build Memory Patch input from persisted cards, feedback, corrections, and gaps
21. worker: validate LLM Memory Patch against contract schemas
22. worker: persist Memory Document version, entries, and patch application audit
23. worker: call P0 no-op MemoryIndexer for active entries
24. web: expose Memory Document audit, source links, revocation, and replay checks in `/test`
```

## Runtime Ownership

| Runtime Step         | Owner | Notes                                                            |
| -------------------- | ----- | ---------------------------------------------------------------- |
| Web page composition | A     | Must use MUI for new or materially changed forms.                |
| API orchestration    | B     | Must keep workflow status deterministic.                         |
| Worker jobs          | C     | Must write structured results and diagnostics.                   |
| Contracts            | B     | A and C review whenever shared state changes.                    |
| Persistence          | B     | Postgres is source of truth.                                     |
| Answer quality       | C     | Must preserve answer-mode and evidence-boundary rules.           |
| Memory document      | B/C   | B owns persistence/contracts; C owns patch and retrieval policy. |

## Failure Paths

Each failure path needs a user-visible status and a structured contract:

- Upload rejected.
- Parse failed.
- Parse completed with low confidence warnings.
- Required speaker binding missing.
- Extraction failed.
- No accepted cards available.
- Retrieval returned insufficient support.
- LLM/provider call failed.
- Answer generated but requires bounded/no-answer mode.
- Memory Patch validation failed.
- Memory Document entry lacks a valid source reference.
- MemoryIndexer adapter fails or is misconfigured.

Failures should not mutate original source evidence. Correction guidance may change
future behavior, but it must not rewrite raw source documents. Memory Document
updates should be append-only; failed patches are audit records and must not change
the active Memory Document version.
