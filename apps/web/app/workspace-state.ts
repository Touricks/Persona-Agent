import { workspaceIdSchema } from "@persona-agent/contracts";

export const defaultWorkspaceId = "ws_test";
export const workspaceStorageKey = "persona-agent.workspaceId";

export function getWorkspaceIdValidationError(value: string): string | undefined {
  if (!value.trim()) {
    return "Workspace is required.";
  }

  if (!workspaceIdSchema.safeParse(value.trim()).success) {
    return "Workspace must start with ws_ and contain only letters, numbers, or hyphens.";
  }

  return undefined;
}
