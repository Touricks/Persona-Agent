# Data Model: Trace Console Read-Only UI/API

## TraceConsoleOverviewResponse

- `workspaceId`
- `imports`: summaries from source/import tables.
- `profileBuilds`: summaries from run, step, workflow tool, and provider trace tables.
- `chatSessions`: summaries from Persona Chat session/message/tool/trace tables.
- `queueOutbox`: pending/sent/final queue rows.
- `workerRuns`: worker execution rows.
- `issues`: trace issue rows.

## TraceConsoleProfileBuildDetailResponse

- `run`
- `steps`
- `workflowToolCalls`
- `providerTraces`
- `versionCommits`
- `headMovements`
- `issues`

## TraceConsoleChatDetailResponse

- `session`
- `messages`
- `toolCalls`
- `traces`
- `replyStatusAudit`
- `issues`

## Read-Only Rules

- Repository methods use SELECT queries only.
- API registers GET routes only.
- Web pages fetch the Product API read routes and render passive controls only.
