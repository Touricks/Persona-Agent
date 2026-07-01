# Claude Design Workspace IA And Data Field Report

Task: collect the current PersonaMemory v10 web information architecture, page data fields, visual tokens, copy boundaries, empty/error states, and interaction priorities for Claude Design.

## 1. Page Route Table / Information Architecture

| Route | Current implementation | Primary purpose | Notes for design |
|---|---|---|---|
| `/` | `WorkbenchLandingPage` | Workbench Landing / workspace catalog. | First page. User creates, selects, renames, deletes, bulk deletes workspaces. |
| `/workspaces` | Not implemented as a page route. | Suggested alias for Workbench Landing if design requires this URL. | Current catalog route is `/`; `/workspaces` would 404 unless implemented later. |
| `/workspaces/:workspaceId` | `WorkspaceControlPage` | Workspace Home / module launcher. | Shows selected workspace metadata and module cards. |
| `/workspaces/:workspaceId/import` | `ImportConversationPage` | Source import. | Upload/paste Feishu text or canonical JSONL. Submit controls sit above raw text editor. |
| `/workspaces/:workspaceId/roles` | `RoleRegistryPage` | Role Registry and per-source speaker binding. | Data-backed. Supports pending/processed source lists, five decisions, role edit. |
| `/workspaces/:workspaceId/profile` | `ProfileRouteIndexPage` | Compatibility entry for split Profile module. | Links to Build and Preview. Not in requested final IA, but exists today. |
| `/workspaces/:workspaceId/profile/build` | `ProfileBuildPage` | Start and inspect Profile Build runs. | Data-backed source/role scope; run detail comes from Trace Console proxy. |
| `/workspaces/:workspaceId/profile/preview` | `ProfilePreviewPlaceholderPage` | PersonaDocument preview. | Placeholder only. No active PersonaDocument dashboard API/UI yet. |
| `/workspaces/:workspaceId/chat` | `WorkspaceChatPage` | Persona Chat shell. | Shell only. No chat composer/thread UI in current web implementation. |
| `/workspaces/:workspaceId/trace` | `TraceConsoleWorkspaceView` | Read-only trace overview. | Server fetches Product API read model; no write controls. |
| `/import`, `/roles`, `/profile`, `/chat`, `/trace` | `WorkspaceRequiredPage` blockers. | Prevent using module routes without selected workspace. | Copy: "Select a workspace first". |

## 2. Page Data Fields

### Workbench Landing: `/` and potential `/workspaces`

Workspace card:
- `id`
- `displayName`
- `createdAt`
- `updatedAt`
- `lastActivityAt`
- `counts.sourceDocumentCount`
- `counts.workspaceRoleCount`
- `counts.profileBuildRunCount`
- `counts.chatSessionCount`

Page interaction state:
- catalog status: `loading | ready | error`
- `selectedWorkspaceIds`
- create form `displayName`
- rename form `workspaceId`, `displayName`
- mutation errors: `errorCode`, `message`, `statusCode`, optional `issues`

Primary actions:
- Create Workspace
- Refresh
- Enter
- Rename
- Delete
- Select all
- Clear selection
- Delete selected

### Workspace Home: `/workspaces/:workspaceId`

Workspace metadata:
- `id`
- `displayName`
- `createdAt`
- `updatedAt`
- `lastActivityAt`

Module card:
- `key`
- `label`
- `href`
- `description`
- `status`: `ready | waiting | blocked`

Current modules:
- Workspace
- Import
- Roles
- Profile Build
- Profile Preview
- Chat
- Trace

### Import: `/workspaces/:workspaceId/import`

Form fields:
- `workspaceId` from route
- `sourceFormat`: `feishu_text | canonical_jsonl`
- `filename`
- `rawText`

Import result:
- `sourceDocument.id`
- `sourceDocument.workspaceId`
- `sourceDocument.sourceKind`
- `sourceDocument.filename`
- `sourceDocument.rawTextHash`
- `sourceDocument.retentionPolicy`
- `sourceDocument.parseStatus`: `pending | parsed | warning | failed`
- `sourceDocument.lifecycleStatus`: `staged | building | merged | discarded | failed`
- `sourceDocument.createdAt`
- `speakerCount`
- `canonicalMessageCount`
- `storageUri`
- `importQuality.id`
- `importQuality.report.format`
- `importQuality.report.status`: `parsed | warning | failed`
- `importQuality.report.messageCount`
- `importQuality.report.speakerCount`
- `importQuality.report.warnings`
- `importQuality.report.failureReason`
- `importQuality.createdAt`

Current result panel displays:
- `sourceDocumentId`
- filename
- workspaceId
- canonical message count
- speaker count
- quality status and warning count
- Go to Roles link with `sourceDocumentId`
- Open Trace link

### Roles / Binding: `/workspaces/:workspaceId/roles`

Role Registry role:
- `id`
- `workspaceId`
- `displayName`
- `note`
- `profileClass`: `target | context`
- `aliases`
- `createdAt`
- `updatedAt`

Source summary:
- `sourceDocumentId`
- `filename`
- `parseStatus`
- `lifecycleStatus`
- `bindingStatus`: `pending | processed`
- `canDelete`
- `speakerCount`
- `confirmedBindingCount`
- `canonicalMessageCount`
- `createdAt`

Source speaker:
- `id`
- `workspaceId`
- `sourceDocumentId`
- `sourceSpeakerLabel`
- `sampleText`
- `messageCount`
- `createdAt`

Speaker binding:
- `id`
- `workspaceId`
- `sourceDocumentId`
- `sourceSpeakerId`
- `workspaceRoleId` optional
- `action`: one of the five decisions below
- `status`: `suggested | confirmed | rejected`
- `confirmedByUser`
- `updatedAt`

Production speaker decisions:
- `bind_existing_target`
- `create_new_target`
- `bind_existing_context`
- `create_new_context`
- `other`

Role edit fields:
- `displayName`
- `note`

Important current behavior:
- Role Registry lists only target/context people.
- `other` creates no role and does not appear in the Role Registry.
- Pending and processed sources are separated.
- Pending source delete appears only when `bindingStatus=pending` and `canDelete=true`.
- Processed source history remains visible and locked.
- Commit requires every source speaker to have exactly one valid decision.

### Profile Build: `/workspaces/:workspaceId/profile/build`

Build scope source:
- all `SourceBindingSummary` fields
- only `bindingStatus=processed` sources enter the default build request

Build scope role:
- all `WorkspaceRole` fields
- target roles are required
- context roles are optional
- other roles are excluded from the UI; request sends `otherRoleIds: []`

Start Profile Build request:
- `sourceDocumentIds`
- `targetRoleIds`
- `contextRoleIds`
- `otherRoleIds`
- `policyVersion`
- `promptVersion`
- `modelRef` optional

Profile Build run:
- `id`
- `workspaceId`
- `sourceDocumentIds`
- `targetRoleIds`
- `contextRoleIds`
- `otherRoleIds`
- `status`: `queued | running | completed | completed_no_delta | failed | cancelled`
- `policyVersion`
- `promptVersion`
- `modelRef`
- `resultSummary`
- `warnings`
- `createdAt`
- `updatedAt`

Profile Build step:
- `id`
- `workspaceId`
- `profileBuildRunId`
- `stepName`
- `status`: `queued | running | succeeded | rejected | failed | skipped`
- `inputRef`
- `outputSummary`
- `errorSummary`
- `startedAt`
- `finishedAt`
- `createdAt`

Explainability step view:
- `stepName`
- `label`
- `description`
- `status`: `not_started | queued | running | succeeded | rejected | failed | skipped`
- `hasPersistedRow`
- `outputSummary`
- `errorSummary`
- `startedAt`
- `finishedAt`

Domain progress:
- `section`: `role_profile | dialogue_style | decision_action | relationship_memory | topic_memory`
- `label`
- `status`: `not_started | recorded`
- `candidateCount`
- `verifiedCount`
- `rejectedCount`

Run detail also contains:
- `workflowToolCalls`
- `providerTraces`
- `versionCommits`
- `headMovements`
- `issues`

### Profile Preview: `/workspaces/:workspaceId/profile/preview`

Current state:
- Placeholder only: "Preview will appear after a successful PersonaDocument version exists."

Expected data shape from contracts:
- `workspaceId`
- `targetRoleId`
- `personaCommitId`
- `roleProfile.summary`
- `roleProfile.identityFacts`
- `roleProfile.valuesAndMotivations`
- `roleProfile.preferencesAndBoundaries`
- `dialogueStyleProfile.summary`
- `dialogueStyleProfile.tonePatterns`
- `dialogueStyleProfile.expressionPatterns`
- `dialogueStyleProfile.repairAndBoundaryPatterns`
- `decisionActionProfile.summary`
- `decisionActionProfile.goalPatterns`
- `decisionActionProfile.tradeoffPatterns`
- `decisionActionProfile.riskAndEvidencePatterns`
- `relationshipMemories[].counterpartRoleId`
- `relationshipMemories[].summary`
- `relationshipMemories[].knownFactsAboutCounterpart`
- `relationshipMemories[].interactionPatterns`
- `relationshipMemories[].relationshipBoundaries`
- `topicMemories[].topicKey`
- `topicMemories[].normalizedTopic`
- `topicMemories[].summary`
- `topicMemories[].stanceOrPreference`
- `topicMemories[].ongoingThreads`

Version/head context:
- `personaVersionCommit.id`
- `commitNumber`
- `parentCommitId`
- `trigger`
- `sourceManifestHash`
- `profileDocumentHash`
- `createdAt`
- `personaHead.activeCommitId`
- `personaHead.updatedAt`

### Chat: `/workspaces/:workspaceId/chat`

Current shell state:
- `targetLabel`
- `activeVersion`
- `replyStatus`
- `toolState`

Expected contract-backed session fields:
- `session.id`
- `session.workspaceId`
- `session.personaAgentId`
- `session.targetRoleId`
- `session.defaultCommitId`
- `session.status`: `active | archived | imported | deleted`
- `session.title`
- `session.createdAt`
- `session.updatedAt`

Message fields:
- `id`
- `sessionId`
- `sender`: `user | persona_agent | assistant_system`
- `text`
- `replyStatus`: `answered | needs_clarification | insufficient_profile`
- `createdAt`

Tool/trace fields:
- `toolCall.id`
- `toolCall.workspaceId`
- `toolCall.sessionId`
- `toolCall.userMessageId`
- `toolCall.toolName`
- `toolCall.toolKind`: `profile_read | reply_status | workflow_control | trace`
- `toolCall.inputSummary`
- `toolCall.outputSummary`
- `toolCall.status`: `started | succeeded | rejected | failed`
- `trace.targetRoleIds`
- `trace.usedPersonaCommitIds`
- `trace.usedProfileBlockIds`
- `trace.toolCallTraceIds`
- `trace.replyStatus`
- `trace.createdAt`

### Trace: `/workspaces/:workspaceId/trace`

Overview response:
- `workspaceId`
- `imports`
- `profileBuilds`
- `chatSessions`
- `queueOutbox`
- `workerRuns`
- `issues`

Import summary:
- `sourceDocumentId`
- `sourceKind`
- `parseStatus`
- `lifecycleStatus`
- `speakerCount`
- `canonicalMessageCount`
- `importQualityStatus`
- `createdAt`

Profile Build summary:
- `profileBuildRunId`
- `status`
- `sourceDocumentIds`
- `targetRoleIds`
- `stepCount`
- `workflowToolCallCount`
- `providerTraceCount`
- `createdAt`
- `updatedAt`

Chat session summary:
- `sessionId`
- `status`
- `targetRoleId`
- `messageCount`
- `toolCallCount`
- `traceCount`
- `updatedAt`

Queue/worker summary:
- `outboxId`
- `queueName`
- `jobName`
- `jobId`
- `status`
- `attemptCount`
- `createdAt`
- `workerRunId`
- `workerName`
- `attemptNumber`
- `startedAt`
- `finishedAt`

Issue summary:
- `id`
- `workspaceId`
- `traceScope`: `import | binding | profile_build | merge | version | chat | queue | worker`
- `scopeId`
- `severity`: `info | warning | error`
- `issueCode`
- `message`
- `createdAt`

## 3. Supporting API Map

Fastify Product API:
- `GET /api/workspaces`
- `POST /api/workspaces`
- `POST /api/workspaces/bulk-delete`
- `GET /api/workspaces/:workspaceId`
- `PATCH /api/workspaces/:workspaceId`
- `DELETE /api/workspaces/:workspaceId`
- `POST /api/workspaces/:workspaceId/sources`
- `GET /api/workspaces/:workspaceId/sources`
- `DELETE /api/workspaces/:workspaceId/sources/:sourceDocumentId`
- `GET /api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers`
- `POST /api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings`
- `GET /api/workspaces/:workspaceId/roles`
- `POST /api/workspaces/:workspaceId/roles`
- `PATCH /api/workspaces/:workspaceId/roles/:roleId`
- `POST /api/workspaces/:workspaceId/profile-builds`
- `POST /api/workspaces/:workspaceId/chat-transcript-imports`
- `GET /api/workspaces/:workspaceId/trace`
- `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`
- `GET /api/workspaces/:workspaceId/trace/chat/:sessionId`
- `GET /api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId`

Next same-origin proxy routes currently exist for workspace catalog, workspace detail, sources, roles, speaker binding, profile builds, and profile build trace detail.

## 4. Brand Assets And Visual System

### Existing Assets

- Logo: no static bitmap/vector logo asset was found.
- Current app mark: `MenuBookIcon` inside a primary green square in `AppShell`.
- Current wordmark: text `PersonaMemory`.
- Route icons: MUI icons from `@mui/icons-material`.
- Avatar examples: none found in the repository.
- Public image/icon assets: none found under current app/public scan.

### Current MUI Theme

Theme file: `apps/web/src/shell/theme.ts`

Palette:
- background default: `#f7f8f5`
- background paper: `#ffffff`
- primary main: `#1f6f68`
- primary dark: `#164f4a`
- primary light: `#d8ece8`
- secondary main: `#8b4a62`
- secondary dark: `#69344a`
- secondary light: `#f2dce5`
- warning main: `#a87322`
- text primary: `#18211f`
- text secondary: `#52615c`
- divider: `#dfe5dd`

Shape:
- global border radius: `8px`
- cards/buttons/chips use `8px`

Typography:
- `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
- h1: `2rem`, weight `700`
- h2: `1.4rem`, weight `700`
- h3: `1.1rem`, weight `700`
- button: no uppercase transform, weight `700`
- letter spacing is `0`

CSS baseline:
- light color scheme
- page background matches theme default
- links inherit color and remove underline

### Visual Direction From Current UI

- Quiet operational SaaS/workbench style.
- Dense, card-based admin surfaces.
- Status chips use lowercase technical state values.
- Field labels currently preserve backend names such as `createdAt`, `updatedAt`, `sourceDocumentId`.
- No marketing hero or decorative visuals.

## 5. Copy Style And Terminology Guidance

### Language Priority

- Use English-first UI labels for parity with current app and contracts.
- Avoid mixing Chinese sentence copy with raw contract enum names unless the enum is intentionally shown as a technical status chip.

### Recommended User-visible Terms

| Concept | Current / recommended English | Chinese glossary if needed |
|---|---|---|
| Workspace | Workspace | 工作区 |
| Workbench | Workbench | 工作台 |
| Role Registry | Role Registry | 人物注册表 / 角色注册表 |
| Target role | Target person / Target role | 目标人物 |
| Context role | Context person / Context role | 关系上下文人物 |
| Other | Other | 其他 / 忽略 |
| Memory | Memory | 记忆 |
| Profile Build | Profile Build | Profile 构建 / 记忆构建 |
| PersonaDocument | PersonaDocument | 人物记忆文档 |
| Persona Agent | Persona Agent | 人格代理 |
| Trace Console | Trace Console | 审计追踪 |

Recommendation:
- Use `people` in UI when speaking to users, and `role` when describing system policy or technical binding.
- Keep `target`, `context`, and `other` visible where users are making binding decisions.
- Keep `Trace` as an audit/developer concept, not as a primary user workflow.

### Product Safety / Privacy Copy

Required product meaning from PRD/ADR:
- Persona Agent is not the real person.
- Persona profile is source-grounded behavioral/memory summary, not clinical diagnosis or psychological measurement.
- Do not claim medical, legal, financial, or identity proof.
- Raw original conversations are not retained as long-term product data by default; retention policy controls discard/retain behavior.
- Trace Console is read-only audit, not manual product-state editing.
- Chat import must be explicit user action and can update only user-owned memory paths.

Suggested design-ready copy snippets:
- "Persona Agent is a source-grounded product representation, not the real person."
- "PersonaMemory does not provide psychological diagnosis, medical advice, legal advice, financial advice, or identity proof."
- "Uploaded raw conversation content is used for import/build workflows and is discarded or redacted according to source retention policy."
- "Trace Console is read-only audit state from persisted product rows."
- "Chat transcript import updates memory only after explicit user confirmation."

## 6. Empty States And Error States

### Existing Empty / Loading / Error States

Workbench:
- Loading: "Loading workspaces"
- Empty: "No workspaces yet"
- Error: displays `errorCode`, `message`, optional status

Workspace Home:
- Loading: "Loading workspace {workspaceId}"
- Not found: "Workspace not found"
- Error: displays `errorCode`, `message`, optional status

Workspace-required root module blockers:
- "Select a workspace first"
- "{Surface} is only available inside a durable workspace."

Import:
- Empty result: "No source imported in this browser session."
- Validation: "Upload a source file or paste conversation text before importing."
- API dependency: "API dependency missing"
- Error: "Import failed"
- Missing speaker detection: "speaker detection unavailable"
- Missing filename: "filename unavailable"

Roles:
- Loading: "Loading role registry"
- Role empty: "No target people" / "No context people"
- Source empty: "No pending sources." / "No processed sources."
- No active source: "Select a pending source to bind source speakers."
- Processed source: "Processed source metadata remains in history. Binding is locked for this P0 view."
- No speakers: "No source speakers loaded for this source."
- Role display validation: "displayName is required."
- Existing role validation: "Select one existing role before commit."

Profile Build:
- Loading: "Loading profile build scope"
- Missing build scope: "A processed source and one target person are required before Profile Build can start."
- No processed source: "Process a source in Role Registry before starting Profile Build."
- No target role: "Create or bind one target person before starting Profile Build."
- No context people: "No context people selected for this workspace."
- Not started: "No profile build started in this browser session."
- Loading run: "Loading persisted build run {profileBuildRunId}."
- No extraction: "Extraction has not run yet."
- No verified candidates: "No verified candidates have been recorded."
- No version saved: "No PersonaDocument version has been saved."
- Domain no result: "No extraction results have been recorded for this run yet."

Profile Preview:
- Placeholder empty: "Preview will appear after a successful PersonaDocument version exists."

Chat:
- Shell empty: "No target selected", "No active version", "No reply status", "Profile tools not connected"
- Contract reply status includes `insufficient_profile`, but production chat UI is not implemented yet.

Trace:
- Unavailable: "Trace data unavailable"
- Imports empty: "No imports recorded"
- Profile builds empty: "No profile builds recorded"
- Chat empty: "No chat sessions recorded"
- Queue empty: "No queue or worker rows recorded"
- Issues empty: "No trace issues recorded"

### Requested But Not Fully Implemented States

- `/workspaces` route state: not implemented.
- Source parse failed full UI: contracts support `parseStatus=failed`; import error panel exists, but a dedicated source history failed-state design is needed.
- Profile Preview no target / no document detail: only placeholder exists.
- Chat `insufficient_profile`: contract exists, current chat page is shell only.

## 7. Interaction Priority For Claude Design

First priority, high fidelity:
- Workbench Landing
- Workspace Home
- Import
- Roles / Binding
- Profile Build
- Profile Preview

Second priority:
- Chat
- Trace

Design emphasis:
- Preserve workspace-first flow.
- Keep upload/import and binding actions above long content regions.
- Make pending vs processed source lifecycle visually obvious.
- Make target/context/other policy clear before commit.
- Treat Profile Build as a workflow monitor with durable run/step/progress state.
- Treat Profile Preview as the user-facing memory read surface, separate from Trace.
- Keep Chat visually secondary until profile preview/build surfaces are complete.
- Keep Trace dense, read-only, and audit-oriented.

## 8. Hard Product Boundaries For Design

- Do not design `/test` or manual DTO builder surfaces.
- Do not present raw original source text as long-term product content.
- Do not show `other` as a Role Registry role or profile participant.
- Do not imply Persona Agent is the real person.
- Do not imply psychological diagnosis, identity proof, or consent proof.
- Do not make Trace Console a write or repair surface.
- Do not make Redis/BullMQ/local files look like product truth.
- Do not let frontend-only state be the source of truth for binding decisions.
- Do not start profile build until there is at least one processed source and one target person.

## 9. Design Gaps To Call Out

- No static logo/favicon/avatar examples currently exist.
- `/workspaces` page route is missing if Claude Design treats it as separate from `/`.
- Profile Preview is only a placeholder; design should define the real active PersonaDocument dashboard.
- Chat is only a shell; design should not assume a finished chat runtime UI exists.
- Current UI uses raw ISO timestamps and backend-style field labels; design may choose friendlier formatting, but implementation must avoid hydration mismatch when formatting dates.
- Current color palette is restrained green/rose on off-white; any richer design should remain operational rather than marketing-style.
