# Original Product Source Index

Status: Accepted synthesis
Owner: Product and architecture maintainers
Last Updated: 2026-07-01
Applies To: PersonaMemory v10 scope and judging narrative
Depends On: `docs/customers/PRD_v10.md`
Blocks: Product scope changes without source traceability
Decision State: Accepted

## 1. Source Of Truth

The current product source is:

- `PRD_v10.md`

Supporting product sources:

- `docs/customers/agentopia-mapping.md`
- `docs/customers/quality_roadmap.md`
- `docs/core/decisions/*.md`
- `docs/archive/prompts/07011230-frontend-design/design-prd.md`
- `docs/archive/prompts/07011800-chatmodule/*.md`
- `docs/logs/task_summary/030-*.md` through `044-*.md` for implementation state.

## 2. One-Liner

PersonaMemory builds Persona Agents from roles found in user-uploaded
conversations. The current version proves that the system can import
conversation sources, bind speakers to roles, build versioned five-domain
PersonaDocuments for target roles, and run profile-grounded Persona Chat.

## 3. Current Version Objective

The v10 implementation is a Profile Build and Persona Chat stability test:

- profile memory is built from conversation sources, not manual profile edits;
- target roles own PersonaDocuments and Persona Agents;
- context roles can appear only as relationship counterparts;
- other roles are excluded from profile memory;
- Persona Chat uses profile read tools and a required reply-status toolcall;
- explicit chat transcript import is the only chat-to-memory path.

## 4. Audience Framing

For evaluators, the product is not a personality report page. The report-like
surfaces are memory inspection views for a larger Persona Agent workflow. The
demo should show the closed loop:

```text
Workspace -> Import -> Roles -> Profile Build -> Profile Preview -> Chat -> Trace
```

## 5. Safety Copy

Persona Agent is a source-grounded product representation, not the real person.
PersonaMemory does not provide psychological diagnosis, identity proof, medical
advice, legal advice, or financial advice.
