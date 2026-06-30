// DeepAgent runtime bindings for Persona Chat profile read tool surfaces.
import {
  getRelationshipProfileBlockInputSchema,
  getRoleProfileBlockInputSchema,
  listWorkspaceRolesToolInputSchema,
  profileReadToolOutputSchema,
  searchTopicProfileBlockInputSchema,
  type GetRelationshipProfileBlockInput,
  type GetRoleProfileBlockInput,
  type ListWorkspaceRolesToolInput,
  type ProfileReadToolOutput,
  type SearchTopicProfileBlockInput
} from "@persona-memory/contracts";
import { getToolSurface, type SurfaceId, type ToolSurfaceEntry } from "@persona-memory/provider-surface";

export const personaChatProfileReadToolNames = [
  "list_workspace_roles",
  "get_role_profile_block",
  "get_relationship_profile_block",
  "search_topic_profile_block"
] as const;

export type PersonaChatProfileReadToolName = (typeof personaChatProfileReadToolNames)[number];

export type PersonaChatProfileReadToolReader = Readonly<{
  listWorkspaceRoles(input: ListWorkspaceRolesToolInput): Promise<ProfileReadToolOutput>;
  getRoleProfileBlock(input: GetRoleProfileBlockInput): Promise<ProfileReadToolOutput>;
  getRelationshipProfileBlock(input: GetRelationshipProfileBlockInput): Promise<ProfileReadToolOutput>;
  searchTopicProfileBlock(input: SearchTopicProfileBlockInput): Promise<ProfileReadToolOutput>;
}>;

export type PersonaChatProfileReadTool = Readonly<{
  name: PersonaChatProfileReadToolName;
  surfaceId: SurfaceId;
  surface: ToolSurfaceEntry;
  call(input: unknown): Promise<ProfileReadToolOutput>;
}>;

const profileReadToolSurfaceIds = {
  list_workspace_roles: "profile.read.workspace_roles.v1",
  get_role_profile_block: "profile.read.role_block.v1",
  get_relationship_profile_block: "profile.read.relationship_block.v1",
  search_topic_profile_block: "profile.read.topic_block.v1"
} as const satisfies Record<PersonaChatProfileReadToolName, SurfaceId>;

// Creates registered Persona Chat profile read tool bindings around a read repository.
export function createPersonaChatProfileReadTools(reader: PersonaChatProfileReadToolReader): readonly PersonaChatProfileReadTool[] {
  return [
    {
      name: "list_workspace_roles",
      surfaceId: profileReadToolSurfaceIds.list_workspace_roles,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.list_workspace_roles),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.listWorkspaceRoles(listWorkspaceRolesToolInputSchema.parse(input)));
      }
    },
    {
      name: "get_role_profile_block",
      surfaceId: profileReadToolSurfaceIds.get_role_profile_block,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.get_role_profile_block),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.getRoleProfileBlock(getRoleProfileBlockInputSchema.parse(input)));
      }
    },
    {
      name: "get_relationship_profile_block",
      surfaceId: profileReadToolSurfaceIds.get_relationship_profile_block,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.get_relationship_profile_block),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.getRelationshipProfileBlock(getRelationshipProfileBlockInputSchema.parse(input)));
      }
    },
    {
      name: "search_topic_profile_block",
      surfaceId: profileReadToolSurfaceIds.search_topic_profile_block,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.search_topic_profile_block),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.searchTopicProfileBlock(searchTopicProfileBlockInputSchema.parse(input)));
      }
    }
  ];
}

// Invokes one registered profile read tool by stable tool name.
export async function callPersonaChatProfileReadTool(
  tools: readonly PersonaChatProfileReadTool[],
  name: PersonaChatProfileReadToolName,
  input: unknown
): Promise<ProfileReadToolOutput> {
  const tool = tools.find((entry) => entry.name === name);
  if (tool === undefined) {
    throw new Error(`Persona Chat profile read tool '${name}' is not registered.`);
  }

  return tool.call(input);
}

// Loads and verifies a provider-surface read tool entry for Persona Chat.
function requireReadToolSurface(surfaceId: SurfaceId): ToolSurfaceEntry {
  const surface = getToolSurface(surfaceId);
  if (surface === undefined) {
    throw new Error(`Profile read surface '${surfaceId}' is not registered.`);
  }
  if (surface.runtime !== "read_tool" || surface.dbWritePermission !== "none" || !surface.allowedCallers.includes("persona_chat")) {
    throw new Error(`Profile read surface '${surfaceId}' is not allowed for Persona Chat read execution.`);
  }

  return surface;
}
