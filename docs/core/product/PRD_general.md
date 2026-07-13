# PersonaMemory PRD

Status: product truth candidate
Audience: product, design, engineering, Codex implementation agents, evaluation owners

## 0. Product one-liner

PersonaMemory builds Persona Agents from specific roles found in user-uploaded conversations. The final product presents each target role as a chat contact, similar to a WeChat/WhatsApp friend: the user can converse with the agent, the agent can use profile and relationship memory, and future versions can proactively send candidate messages under user-controlled policies.

The current version is a **Profile Build and Persona Chat stability test**. It verifies whether the system can import conversations, bind per-source speakers to workspace roles, classify roles as `target / context / other`, extract stable five-domain profile memory for target roles, save versioned PersonaDocuments, and generate profile-grounded chat replies through a DeepAgent/toolcall runtime.

## 1. Product positioning

### 1.1 Strategic direction

PersonaMemory is not primarily a personality report generator. A profile page is only the memory surface of a larger Persona Agent product.

Long-term product direction:

1. User creates a workspace.
2. User uploads multiple conversations from one or more platforms.
3. User binds speakers in each source to workspace roles.
4. User chooses which roles become Persona Agents.
5. Target Persona Agents appear as contacts/friends.
6. User chats with target Persona Agents.
7. Future versions generate proactive message candidates from relationship memory, topic memory, and user-approved triggers.

### 1.2 Current version objective

Current version validates two capabilities:

1. **Profile stability**: repeated profile builds from the same source, binding, role class, prompt, model, and policy versions should produce comparable PersonaDocument versions and traceable drift reports.
2. **Profile-grounded chat**: Persona Chat should use stored profile blocks through tools, choose an explicit reply status through a toolcall, and avoid inventing long-term persona claims not present in the profile.

### 1.3 Current version success statement

P0 is successful when a user can:

1. Create a workspace.
2. Upload more than one conversation source.
3. Bind speakers in each source to workspace roles.
4. Mark roles as `target`, `context`, or `other`.
5. Build or update PersonaDocuments for target roles.
6. Restore a target role to a previous PersonaDocument version by moving the active head pointer.
7. Chat with a target role through Persona Chat.
8. Inspect the workspace's read-only model-call Trace Console: effective input/output, start time, duration, token usage, model surface, and actual model parameters.
9. Optionally import a user-agent chat transcript to update only the user's own profile or user-owned relationship memory.

## 2. Product boundaries

### 2.1 In scope for current version

| Scope | Product behavior | Implementation boundary |
|---|---|---|
| Workspace | A workspace contains multiple sources, roles, target agents, versions, chat sessions, and trace records. | Workspace is the tenant/purge boundary. |
| Source Import | User uploads Feishu `.txt` or canonical JSONL. | Source becomes canonical conversation input before profile build. |
| Per-source Speaker Binding | Each source has its own speaker labels. User binds them to existing role, new role, unknown, or ignore. | Binding is source-level; workspace role is cross-source. |
| Role Registry | Workspace contains roles A/B/C/... aggregated across sources. | Role identity metadata is not automatically a persona fact. |
| Role Classification | User marks each role as `target`, `context`, or `other`. | Role class is profile participation policy, not identity fact. |
| Persona Agent Card | Target roles appear as Persona Agent cards with active version and chat entry. | Agent card binds target role id and active PersonaDocument version; it does not claim to be the real person. |
| Profile Build | User builds/updates profiles for one or more target roles. | Extraction, verification, merge, version save, and head movement are internal workflow phases. |
| PersonaDocument | Target role has five-domain commit-pinned memory. | PersonaDocument is the snapshot content; no separate product `PersonaSnapshot`. |
| Version History | User sees versions and can select a historical version as active. | Restore moves `PersonaHead.activeCommitId`; it does not create a new memory commit. |
| Persona Chat | User asks/chat with target Persona Agent. | DeepAgent orchestrator must use profile read tools and reply-status toolcall. |
| Agent Chat Import | User can explicitly import a completed user-agent conversation. | It updates only user-owned profile / user-owned relationship memory. |
| Trace Console | Workspace owner inspects persisted model-call interactions: effective input/output and compact execution facts. | Model-only, read-only; no `/test`, no manual DTO builder, no fake product state, and no business/operations timeline. See `PRD_trace.md`. |
| Local Debug Workspace | Developers may configure local trace/debug directories. | `.persona/traces/` trace artifacts and `.persona/documents/` test/template documents are debug artifacts, not product truth. |

### 2.2 Out of scope for current version

The current version does not deliver:

1. Real WeChat/WhatsApp integration.
2. Production proactive message sending or autonomous relationship maintenance loops.
3. Manual editing of another role's target Persona Profile.
4. Direct profile patching outside conversation-source import.
5. Agentopia-style autonomous world simulation, economy, career, assets, fulfillment/vitality state, reward training, or multi-agent society runtime.
6. MBTI, Big Five, Agentopia numeric traits, or talent/skill scores as P0 profile facts.
7. Graph DB as required P0 infrastructure.
8. Branch, rebase, cherry-pick, selective source replay, single-source unmerge, or arbitrary history rewrite in product UI.
9. Production dependence on mutable external prompt tags or uncontrolled LangChain/DeepAgent loops.
10. Long-term storage of raw conversation text by default after successful merge.

### 2.3 Safety and representation copy

Persona profile is a source-grounded behavioral and memory summary extracted from uploaded conversations. It is not clinical diagnosis, psychological measurement, medical advice, legal advice, financial advice, or proof of a real person's current identity or consent. Persona Agent output must not claim to be the real person.

## 2.4 Technical stack baseline

The current implementation baseline is a TypeScript-first web application with a separate API process and worker process. The technology stack is part of the product boundary because it controls how Codex should slice work, where contracts live, and which runtime owns long-running toolcalls.

| Layer | Selected stack | Product boundary |
|---|---|---|
| Frontend | TypeScript, React, Next.js App Router, MUI | Owns product UI, chat UI, profile review, version history, and Trace Console. Next.js may provide BFF-lite routes, but it must not own long-running product workflows. |
| Product API | TypeScript, Fastify, Zod, OpenAPI generation/export | Owns command/query routes, auth/session boundary, request parsing, response mapping, and repository-backed orchestration.|
| Worker runtime | TypeScript, BullMQ, Redis, Pino, Zod queue payloads | Owns import/profile-build/chat-import jobs and retryable workflow execution. BullMQ is queue/workflow runtime, not application cache or product truth. |
| Durable database | PostgreSQL, Drizzle ORM, Drizzle Kit migrations | Owns workspace, source metadata, role registry, profile versions, PersonaDocuments, PersonaHeads, chat traces, toolcall traces, and queue outbox. |
| Cache / queue backend | Redis + BullMQ | Redis stores runtime queue state, attempts, events, short TTL caches, and operational counters only. It never owns accepted persona memory or active head truth. |
| Object storage | MinIO-compatible S3 through an `ArtifactStore` interface; local filesystem adapter for development | Owns raw upload artifacts, normalized import artifacts, and trace/debug large objects when retention policy allows. DB metadata remains authoritative. |
| Validation | Zod | Owns DTO parsing for API, worker payloads, provider output, tool input/output, and DTO width gates. |
| Agent orchestration | LangChain DeepAgent / Deep Agents JS through a repository-controlled tool surface registry | Owns toolcall orchestration for Persona Chat and controlled workflow tools. It does not own product memory, persistence, prompt truth, or active head movement. |
| Logging | Pino structured logs | Logs correlation ids, workspace ids, run ids, queue job ids, toolcall ids, and redacted errors. |
| Telemetry | OpenTelemetry baseline; LangSmith optional for agent run inspection | Observability only; never product truth. |
| Testing | Vitest, Playwright, contract tests, migration parity tests, queue idempotency tests | Blocks release when DTO, DB, queue, toolcall, restore, trace, or profile-chat gates fail. |
| Package/runtime | pnpm workspace, Node.js version from repository `package.json` / `.nvmrc` / toolchain file | Codex must inspect and confirm runtime versions before implementation; do not infer Node/pnpm versions from stale docs. |

Required architecture files own the implementation details for this stack. This PRD only fixes the selected stack and the non-negotiable ownership boundaries.

### Deployment shape

The target deployable processes are:

```text
apps/web      Next.js / React / MUI
apps/api      Fastify product API
apps/worker   BullMQ workers and workflow tool executors
postgres      durable product truth
redis         BullMQ backend and optional short TTL cache
object-store  MinIO-compatible S3 endpoint or local ArtifactStore adapter
```


## 3. Core concepts

### 3.1 Conversation Source

A source is a user-uploaded conversation file or an explicitly imported user-agent chat transcript.

```ts
export type ConversationSourceKind =
  | "uploaded_conversation"
  | "agent_chat_transcript";
```

Source retention defaults to:

```ts
export type SourceRetentionPolicy = "discard_after_successful_merge";
```

P0 product truth after merge is the PersonaDocument version, not the retained raw conversation store.

### 3.2 Source Speaker

A source speaker is a label inside one conversation source, such as `我`, `Alice`, `Bob`, `张三`, or `Assistant`. Source speakers are document-local.

### 3.3 Workspace Role

A workspace role is a stable workspace-level role entity. Different source speaker labels from different source documents can bind to the same role.

Example:

```text
Source 1: speaker A, B -> Role A, Role B
Source 2: speaker B, C -> Role B, Role C
Workspace roles: A, B, C
```

### 3.4 Role Profile Class

```ts
export type RoleProfileClass = "target" | "context" | "other";
```

| Class | Meaning | Product behavior |
|---|---|---|
| `target` | Owns PersonaDocument and Persona Agent. | Profile build creates five-domain memory and chat card. |
| `context` | Does not own full profile in P0, but can be counterpart in target RelationshipMemory. | Appears in target-owned relationship memory. |
| `other` | Excluded from profile system. | Kept only in import/trace/temporary canonical data. |

A target role can also be a counterpart in another target role's RelationshipMemory. A context role can later be promoted to target, but if raw source was discarded, the user must re-upload source unless retention was explicitly enabled.

### 3.5 Persona Agent

A Persona Agent is the chat-capable representation of one target workspace role at a selected PersonaDocument version.

A Persona Agent is not the real person. It is a product object backed by uploaded conversation sources and versioned profile memory.

## 4. User-facing product modules

| Module | P0 user-visible behavior | Future direction | Hidden implementation boundary |
|---|---|---|---|
| Workspace | Create workspace; manage sources, roles, versions, chat sessions. | Multi-agent friend/contact list. | Workspace owns data/purge boundary. |
| Import | Upload Feishu `.txt` or canonical JSONL; see import quality. | More IM platform imports. | Raw input must normalize before profile build. |
| Role Registry & Speaker Binding | Bind each source speaker to existing role, new role, unknown, or ignore. | Contact-like role management and merge/split suggestions. | Per-source binding is separate from workspace role. |
| Role Classification | Mark roles as `target`, `context`, or `other`. | Auto suggestions and relationship map. | Role class is policy, not evidence-backed identity fact. |
| Persona Agent Card | See target role card, active version, source summary, chat entry. | Friend list, avatar, mute/pin, proactive settings. | Card binds targetRoleId + activeCommitId. |
| Profile Build | Build/update target profile. | Incremental update from new chat or source. | Prepare, extract, verify, merge, save version are internal workflow phases. |
| Profile Review | View five domains: Role, Dialogue Style, Decision/Action, Relationships, Topics. | User feedback and investigation reports. | Profile sections are read models, not editable DB rows. |
| Version History | See version list, source type, affected targets, change summary; restore by selecting active version. | Version diff/profile evolution. | Restore moves head pointer; no restore commit. |
| Persona Chat | Chat with target Persona Agent from active or selected commit. | Full IM runtime and proactive message candidates. | DeepAgent must use profile tools and reply-status toolcall. |
| Chat Import | User explicitly imports user-agent session. | Optional memory settings. | Only user-owned profile or user-owned RelationshipMemory can change. |
| Trace Console | Read workspace model-call input/output and execution metadata. | Behavior comparison through immutable prompt identities. | Model-only and read-only; no `/test`, manual DTO construction, replay, or business/operations audit cards. See `PRD_trace.md`. |

## 5. Product lifecycle

### 5.1 Product-level lifecycle

```text
Workspace
-> Upload Conversation Source / Import Agent Chat Transcript
-> Per-source Speaker Binding
-> Workspace Role Registry
-> Role Classification: target / context / other
-> Persona Agent Card for target roles
-> Profile Build Workflow
-> Profile Merge
-> PersonaDocument Version
-> PersonaHead.activeCommitId
-> Persona Chat
-> Optional: Import Chat Session To Update User Profile
```

### 5.2 Technical lifecycle

```text
SourceDocument
-> CanonicalConversation
-> SourceSpeaker
-> SpeakerRoleBinding
-> RoleProfileClassPolicy
-> ProfileBuildRun
-> Profile extraction toolcalls
-> CandidateObservation / ProfilePatchSignal
-> Backend verification and merge
-> PersonaVersionCommit
-> PersonaDocument
-> PersonaHead
-> PersonaChatSession
-> PersonaChatToolCalls
-> ReplyStatusDecision
-> PersonaChatTrace
-> Optional AgentChatTranscriptSource
```

`EvidenceWindow`, `EvidenceRef`, `ObservationRecord`, and `PersonEvidenceIndex` may exist as internal verification/trace/persistence objects. They are not product modules and must not appear as user-facing workflow steps.

## 6. Five-domain PersonaDocument

`PersonaDocument` is the long-term memory snapshot for one target role at one commit. It is the only P0 product object that represents the full profile state.

```text
PersonaDocument(targetRoleId, personaCommitId)
├── RoleProfile
├── DialogueStyleProfile
├── DecisionActionProfile
├── RelationshipMemory[]
└── TopicMemory[]
```

### 6.1 RoleProfile

Stable role-level identity and personal tendencies inferred from conversations.

| Field family | Purpose |
|---|---|
| `summary` | Compact natural-language profile for UI and chat context. |
| `identityFacts` | Stable evidence-backed identity or role facts found in conversations. |
| `valuesAndMotivations` | Values, motivations, conflicts, priorities, self-definitions. |
| `preferencesAndBoundaries` | Preferences, limits, dislikes, norms, refusal boundaries. |

### 6.2 DialogueStyleProfile

How the role tends to communicate.

| Field family | Purpose |
|---|---|
| `summary` | Compact style statement. |
| `tonePatterns` | Warmth, directness, humor, seriousness, intimacy, hedging. |
| `expressionPatterns` | Explanation style, evidence use, emotional disclosure, pacing. |
| `repairAndBoundaryPatterns` | Conflict repair, refusal, apology, reassurance, boundary expression. |

### 6.3 DecisionActionProfile

How the role judges, plans, acts, and responds to tradeoffs.

| Field family | Purpose |
|---|---|
| `summary` | Compact decision/action style. |
| `goalPatterns` | Goals, planning habits, action orientation, follow-through. |
| `tradeoffPatterns` | Tradeoffs, priorities, responsibility boundaries. |
| `riskAndEvidencePatterns` | Risk tolerance, evidence threshold, uncertainty handling. |

### 6.4 RelationshipMemory[]

Directed memory owned by the target role about another role.

```text
ownerTargetRoleId -> counterpartRoleId
```

Rules:

1. A → B and B → A are different memories.
2. Counterpart can be `target` or `context`.
3. `other` cannot be counterpart in P0 RelationshipMemory.
4. User correction about another role becomes user-owned RelationshipMemory, not the other role's target profile.

### 6.5 TopicMemory[]

Stable or recurring topics from the role's conversations.

| Field family | Purpose |
|---|---|
| `topicKey` / `normalizedTopic` | Stable topic identity. |
| `summary` | What the role tends to express about the topic. |
| `stanceOrPreference` | Observed stance, preference, concern, or boundary. |
| `ongoingThreads` | Already-observed unresolved plans, concerns, or recurring threads. |

### 6.6 Removed from PersonaDocument

`EvidenceGap[]` is removed from PersonaDocument. Evidence insufficiency, conflict, or missing context appears only as:

- `ProfileBuildRun.warnings[]`
- internal investigation / future Operations-Audit `TraceIssue[]`（不进入 model-only Trace Console）
- investigation / evaluation report findings
- reply-local boundary note when `PersonaReplyStatus = "insufficient_profile"`

## 7. Persona versioning

### 7.1 Version creation

P0 has one memory-update trigger:

```ts
export type PersonaVersionTrigger = "conversation_profile_merge";
```

A new PersonaDocument version is created only when:

```text
Accepted Conversation Source
-> speaker binding complete
-> role classification complete
-> profile extraction complete
-> merge produces valid profile delta
-> PersonaDocument is saved
-> PersonaHead.activeCommitId updates atomically
```

If a run completes with no valid profile delta, it does not create a PersonaVersionCommit. It creates a trace/report only.

### 7.2 User correction

User correction is not a direct profile patch.

Allowed:

```text
User says "I am not like that..."
-> imported as user-agent conversation source
-> updates user's own target profile
```

Allowed:

```text
User says "My relationship with B is not like that..."
-> imported as user-agent conversation source
-> updates RelationshipMemory(user -> B)
```

Not allowed:

```text
User says "B is actually like this; rewrite B's profile"
-> cannot directly modify B's target PersonaDocument
-> may be represented only as user's view: RelationshipMemory(user -> B)
```

### 7.3 Restore

Restore means selecting an existing PersonaDocument version as active.

Restore behavior:

1. Move `PersonaHead.activeCommitId` to the selected commit id.
2. Write `HeadMovementAudit`.
3. Do not create a new PersonaVersionCommit.
4. Do not replay sources.
5. Do not recover discarded conversation files.
6. Do not delete intermediate version records.

### 7.4 Source retention

Default:

```ts
sourceRetentionPolicy = "discard_after_successful_merge";
```

Consequences:

1. Original uploaded source can be read during import/profile build.
2. After successful merge, raw source and canonical timeline may be deleted or retained only as hash/manifest depending on workspace policy.
3. PersonaDocument remains readable even if source text is discarded.
4. Long-term quote expansion is not a P0 promise unless source retention is enabled.
5. Promoting a prior `context` role to `target` may require re-uploading historical sources if those sources were discarded.

## 8. Persona Chat

### 8.1 Product behavior

Persona Chat is the current user-facing way to test Persona Agent behavior.

P0 flow:

```text
User message
-> PersonaChatOrchestrator
-> role resolution tool
-> profile read tools
-> reply-status toolcall
-> final response generation
-> PersonaChatTrace save
```

### 8.2 Reply status

Old answer modes are removed:

```text
direct / applied / bounded / no_answer
```

New reply statuses:

```ts
export type PersonaReplyStatus =
  | "answered"
  | "needs_clarification"
  | "insufficient_profile";
```

Important: `PersonaReplyStatus` is not self-assigned by the final answer model. It must be produced by the `assess_persona_reply_status` toolcall before final response generation, because status materially changes the model branch.

| Status | Tool-created condition | User-facing behavior |
|---|---|---|
| `answered` | Role and profile sections are sufficiently resolved. | Reply normally using Persona Agent style and profile blocks. |
| `needs_clarification` | Target role, counterpart, or topic is ambiguous. | Ask one concise clarification question. |
| `insufficient_profile` | Selected profile lacks enough memory for the question. | Say current memory is insufficient and invite more source/chat import. |

### 8.3 DeepAgent boundaries

The Persona Chat orchestrator may use DeepAgent tools, subagents, memory/checkpointing, and prompt assembly. It must not:

- read database rows directly as model context;
- mutate PersonaDocument or PersonaHead directly;
- assign reply status without status toolcall;
- use mutable external prompt tags as production truth;
- treat DeepAgent filesystem/memory as product long-term memory;
- update target role memory from generated assistant/persona messages.

### 8.4 Profile tools

Profile tools return string blocks, not raw DTOs or DB rows.

Examples:

```text
tool list_workspace_roles(): string
tool get_role_profile_block(roleId, section): string
tool get_relationship_profile_block(ownerRoleId, counterpartRoleId): string
tool search_topic_profile_block(roleId, topicHint): string
tool assess_persona_reply_status(input): ReplyStatusDecision
```

### 8.5 Chat import

User can explicitly import a completed chat as `agent_chat_transcript`.

Import policy:

| Speaker | Use |
|---|---|
| `user` | May update user's own profile and user's RelationshipMemory. |
| `persona_agent` | Context only; cannot update simulated target profile. |
| `assistant_system` | Trace only. |

Ordinary chat does not update long-term memory by default.

## 9. Trace and audit

Trace Console replaces `/test` as the workspace owner's persisted, read-only **model-call** inspection surface. Its canonical routes, sensitive-data boundary, effective input/output display, prompt v1 baseline identity, model-only information architecture and responsive acceptance matrix are specified in `PRD_trace.md`.

Import, binding, profile workflow, merge/version/head, Chat business status, queue/worker and generic issue audit facts do not belong to this Trace UI. A future Operations/Audit surface may be specified separately; it is not a Trace fallback or compatibility view. Before legacy Trace readers are removed, any Profile Build/Persona Chat business screen that uses one for auxiliary data must move to its own business read path; new Trace never supplies that compatibility DTO. DTO fixture builders, manual DTO construction, contract rejection forms, and synthetic test fixtures belong to tests/CLI/CI, not product UI.

## 10. Product quality gates

P0 is not complete until these gates pass.

### A. Workspace / source / role gates

1. Workspace supports multiple uploaded sources.
2. Each source has independent speaker binding.
3. Workspace Role Registry converges speakers across sources into stable roles.
4. Every role has `target`, `context`, or `other` class.
5. Only `target` roles can own PersonaDocument and Persona Agent.
6. `context` roles may appear only as RelationshipMemory counterparts.
7. `other` roles cannot enter profile memory.

### B. DTO gates

8. Every LLM-facing DTO has at most three model-authored string fields.
9. Every LLM-facing DTO has at most eight top-level fields.
10. No LLM-facing DTO contains backend ids, commit ids, validation status, lifecycle, evidence refs, role class, or profile read-model fields.
11. Backend-owned DTOs include field ownership matrix.
12. Deprecated DTOs are mapped: `PersonaSnapshot`, `EvidenceGap[]`, and `PersonaAnswerMode` are not P0 product contracts.

### C. Profile build workflow gates

13. Import → binding → role classification → extraction → merge → persona version → active head runs end-to-end.
14. Extraction provider output cannot directly create PersonaDocument, PersonaVersionCommit, PersonaHead, DB row, or profile section.
15. Profile merge failure never moves active head.
16. No valid profile delta creates trace/report only, not PersonaVersionCommit.
17. Runs with same source/binding/policy/model/prompt versions produce comparable trace for drift investigation.

### D. Version / restore / retention gates

18. Only `conversation_profile_merge` creates PersonaVersionCommit.
19. Restore moves active head to existing commit and writes HeadMovementAudit; it does not create a new commit.
20. Historical PersonaDocument reads are stable after head moves.
21. Source discard after successful merge does not break Version History or PersonaDocument reads.
22. Version History shows commit number, source type, affected target roles, created time, and profile change summary without Git-like operations.

### E. Persona Chat / DeepAgent gates

23. Persona Chat uses DeepAgent/toolcall orchestration, not one prompt with embedded raw profile JSON.
24. Profile context must come from profile read tools returning string `ProfileBlock` values.
25. `assess_persona_reply_status` toolcall is required before final answer generation.
26. Final response must use tool-produced status and must not overwrite it.
27. ChatTrace records session id, message id, tool calls, used role ids, used profile sections, used commit ids, and reply status.
28. Multi-role questions can select multiple roles and profile sections; ambiguous role/topic questions produce `needs_clarification`.
29. Insufficient profile data produces `insufficient_profile`, not hallucinated persona claims.

### F. Agent chat import gates

30. Agent chat transcript import must be user-triggered or explicitly configured.
31. Imported transcript updates only user's own profile or `RelationshipMemory(user -> other)`.
32. Persona Agent / assistant messages are context only and cannot update the simulated target's profile.
33. Chat import follows the same conversation source → extraction → merge → version workflow.

### G. Technical stack and preflight gates

34. Next.js is the web/BFF-lite framework, not the long-running workflow runtime.
35. Fastify is the P0 Product API framework.
36. PostgreSQL + Drizzle owns durable product truth and migration parity.
37. Redis + BullMQ owns queue/runtime state only; BullMQ is not described as cache.
38. MinIO-compatible storage is accessed only through `ArtifactStore`; DB metadata remains authoritative.
39. Zod owns runtime DTO parsing for API, queue, provider output, and tool calls.
40. Before each implementation slice, Codex must confirm dependencies, runtime versions, environment keys, Docker services, and baseline checks according to `architecture/11-technical-stack-and-preflight.md`.

### H. Trace / persistence / queue gates

41. Trace Console is a model-only, read-only workspace owner surface with no manual DTO construction UI; effective input/output is server-redacted before capture and response.
42. Postgres is durable product truth.
43. Redis/BullMQ is queue/runtime/cache only and never accepted memory truth.
44. All write tools are idempotent under retry.
45. Workspace purge covers product rows, profile versions, chat sessions, trace rows, and queue outbox rows.
46. Local `.persona/traces/` trace artifacts and `.persona/documents/` test/template documents are not product truth.
47. Prompt assembly, tool schemas, provider JSON schemas, policy versions, and DeepAgent configuration are versioned and repository-controlled.

## 11. Documentation ownership

Product behavior belongs in `product/PRD.md`. DTO, PostgreSQL, Redis/worker, DeepAgent tool surface, workflow, versioning, trace, testing, technology stack, preflight, and Codex implementation details belong to architecture documents.

A PRD change is incomplete unless the owning technical document is updated in the same change.
