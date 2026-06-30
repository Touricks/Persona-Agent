// Public exports for the PersonaMemory web shell module.

export { AppShell } from "./shell/AppShell";
export { getActiveShellRoute, getWorkspaceShellReadModel } from "./shell/read-model";
export type {
  ChatShellState,
  ProfileDomainShellItem,
  RoleShellItem,
  ShellReadModel,
  WorkspaceShellRoute
} from "./shell/read-model";
export { shellTheme } from "./shell/theme";
