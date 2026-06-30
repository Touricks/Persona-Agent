# Data Model: Provider and Tool Surface Registry

## CallerContext

- `persona_chat`: ordinary Persona Chat orchestration.
- `profile_build_workflow`: controlled profile build workflow.
- `agent_chat_import`: user-confirmed agent transcript import workflow.
- `admin`: future admin/debug context.

## ToolSurfaceEntry

- `surfaceId`: stable repository-owned surface id.
- `toolName`: runtime tool/function name.
- `toolVersion`: stable version string.
- `inputSchemaId`: registered input schema id.
- `outputSchemaId`: registered output schema id.
- `policyVersion`: policy version applied to this surface.
- `promptTemplateId`: optional registered prompt template id for provider-backed surfaces.
- `runtimeParserRef`: contracts parser reference.
- `allowedCallers`: caller contexts allowed to use the surface.
- `dbWritePermission`: `none`, `trace_only`, or `workflow_control`.
- `redactionPolicy`: trace payload redaction behavior.

## ProviderPromptTemplateEntry

- `promptTemplateId`: stable repository-owned prompt id.
- `surfaceId`: owning surface id.
- `promptVersion`: stable prompt version.
- `policyVersion`: policy version.
- `modelRole`: `system`, `developer`, or `user_task`.
- `systemPrompt`: repository-controlled system prompt text.
- `taskPrompt`: repository-controlled task prompt text.
- `exampleRefs`: synthetic/redacted example references only.

## ProviderResponseSchemaEntry

- `schemaId`: stable repository-owned schema id.
- `surfaceId`: owning surface id.
- `schemaVersion`: stable schema version.
- `runtimeParserRef`: contracts parser reference.
- `modelFacing`: whether a provider model receives this schema.
- `jsonSchema`: closed JSON schema object.

## DeepAgentConfigEntry

- `configId`: stable repository-owned config id.
- `agentName`: runtime agent/routine name.
- `agentVersion`: stable version.
- `modelRef`: `TEXT_ENDPOINT_ID` indirection, not the secret key or mutable external tag.
- `systemPromptTemplateId`: registered prompt id.
- `toolSurfaceIds`: registered tool surfaces enabled for the agent.
- `responseSchemaId`: optional registered final response schema.
- `memoryBackendMode`: explicit product-truth boundary.
- `checkpointMode`: explicit trace/checkpoint boundary.

## Boundary Rules

- Registry metadata does not persist product truth.
- Registry metadata does not contain API keys, base URLs, or raw private examples.
- Workflow-control surfaces cannot be called by `persona_chat`.
- Final reply schema cannot contain `replyStatus`.
- Production prompts cannot be resolved by `latest`, `prod`, mutable external tags, or provider-console aliases.
