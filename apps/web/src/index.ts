// Public exports for the PersonaMemory web shell module.

export { AppShell } from "./shell/AppShell";
export { getActiveShellRoute, getWorkspaceShellReadModel } from "./shell/read-model";
export { ProfileBuildPage } from "./profile/ProfileBuildPage";
export { ProfilePreviewPage } from "./profile/ProfilePreviewPage";
export { RoleRegistryPage } from "./roles/RoleRegistryPage";
export { TraceConsoleWorkspaceView } from "./trace/TraceConsoleWorkspaceView";
export { getTraceConsoleOverview } from "./trace/trace-console-client";
export { WorkbenchLandingPage } from "./workspaces/WorkbenchLandingPage";
export { WorkspaceControlPage } from "./workspaces/WorkspaceControlPage";
export { WorkspaceChatPage } from "./workspaces/WorkspaceModulePages";
export { WorkspaceRequiredPage } from "./workspaces/WorkspaceRequiredPage";
export type {
  ChatShellState,
  ProfileDomainShellItem,
  RoleShellItem,
  ShellRouteKey,
  ShellReadModel,
  ShellScope,
  WorkspaceShellRoute
} from "./shell/read-model";
export type { TraceConsoleOverviewState } from "./trace/trace-console-client";
export type {
  WorkspaceApiClientOptions,
  WorkspaceApiErrorState,
  WorkspaceCatalogReadyState,
  WorkspaceCatalogState,
  WorkspaceDetailState
} from "./workspaces/workspace-client";
export { shellTheme } from "./shell/theme";
