// Public exports for the PersonaMemory web shell module.

export { AppShell } from "./shell/AppShell";
export { getActiveShellRoute, getWorkspaceShellReadModel } from "./shell/read-model";
export { ProfileBuildPage } from "./profile/ProfileBuildPage";
export { ProfilePreviewPage } from "./profile/ProfilePreviewPage";
export { RoleRegistryPage } from "./roles/RoleRegistryPage";
export { WorkspaceModelCallTimelineView } from "./trace/WorkspaceModelCallTimelineView";
export { WorkspaceModelCallDetailView } from "./trace/WorkspaceModelCallDetailView";
export { getWorkspaceModelCall, listWorkspaceModelCalls } from "./trace/workspace-model-call-client";
export { WorkbenchLandingPage } from "./workspaces/WorkbenchLandingPage";
export { WorkspaceControlPage } from "./workspaces/WorkspaceControlPage";
export { WorkspaceChatPage } from "./workspaces/WorkspaceModulePages";
export { WorkspaceRequiredPage } from "./workspaces/WorkspaceRequiredPage";
export type {
  ShellRouteKey,
  ShellReadModel,
  ShellScope,
  WorkspaceShellRoute
} from "./shell/read-model";
export type { WorkspaceModelCallDetailState, WorkspaceModelCallListState } from "./trace/workspace-model-call-client";
export type {
  WorkspaceApiClientOptions,
  WorkspaceApiErrorState,
  WorkspaceCatalogReadyState,
  WorkspaceCatalogState,
  WorkspaceDetailState
} from "./workspaces/workspace-client";
export { shellTheme } from "./shell/theme";
