// Public exports for the PersonaMemory web shell module.

export { AppShell } from "./shell/AppShell";
export { getActiveShellRoute, getWorkspaceShellReadModel } from "./shell/read-model";
export { TraceConsoleWorkspaceView } from "./trace/TraceConsoleWorkspaceView";
export { getTraceConsoleOverview } from "./trace/trace-console-client";
export type {
  ChatShellState,
  ProfileDomainShellItem,
  RoleShellItem,
  ShellReadModel,
  WorkspaceShellRoute
} from "./shell/read-model";
export type { TraceConsoleOverviewState } from "./trace/trace-console-client";
export { shellTheme } from "./shell/theme";
