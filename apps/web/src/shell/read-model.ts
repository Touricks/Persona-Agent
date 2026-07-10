// Read-only shell selectors for PersonaMemory workbench and workspace routes.
import type { WorkspaceActiveProfileSummary, WorkspaceHomeModule } from "@persona-memory/contracts";

export type ShellSurfaceStatus = "ready" | "waiting" | "blocked" | "unknown";
export type ShellScope = "catalog" | "workspace";
export type ShellRouteKey =
  | "workbench"
  | "workspace"
  | "import"
  | "roles"
  | "profileBuild"
  | "profilePreview"
  | "chat"
  | "trace"
  | "transferExport"
  | "transferImport";

// Pure structural navigation route. All user-facing labels/descriptions live in i18n (common:nav.*)
// and the Workspace Home module cards; keeping this file copy-free is a regression guard.
export interface WorkspaceShellRoute {
  key: ShellRouteKey;
  href: string;
  status?: ShellSurfaceStatus;
}

export interface ShellReadModel {
  scope: ShellScope;
  workspaceId?: string;
  workspaceName?: string;
  activeProfileCommitNumber?: number;
  routes: readonly WorkspaceShellRoute[];
}

interface WorkspaceShellReadModelOptions {
  moduleStates?: readonly WorkspaceHomeModule[];
  workspaceId?: string;
  workspaceDisplayName?: string;
  activeProfile?: WorkspaceActiveProfileSummary;
}

interface ShellRouteDescriptor {
  key: ShellRouteKey;
  pathSegment?: "import" | "roles" | "profile/build" | "profile/preview" | "chat" | "trace" | "transfer/export" | "transfer/import";
  usesModuleStatus: boolean;
}

const workspaceRouteDescriptors: readonly ShellRouteDescriptor[] = [
  { key: "workspace", usesModuleStatus: false },
  { key: "import", pathSegment: "import", usesModuleStatus: true },
  { key: "roles", pathSegment: "roles", usesModuleStatus: true },
  { key: "profileBuild", pathSegment: "profile/build", usesModuleStatus: true },
  { key: "profilePreview", pathSegment: "profile/preview", usesModuleStatus: true },
  { key: "chat", pathSegment: "chat", usesModuleStatus: true },
  { key: "trace", pathSegment: "trace", usesModuleStatus: true },
  { key: "transferExport", pathSegment: "transfer/export", usesModuleStatus: true },
  { key: "transferImport", pathSegment: "transfer/import", usesModuleStatus: true }
];

const catalogRoutes: readonly WorkspaceShellRoute[] = [{ key: "workbench", href: "/workbench" }];

const catalogReadModel: ShellReadModel = {
  scope: "catalog",
  workspaceName: "PersonaHub",
  routes: catalogRoutes
};

// Returns the shell read model for the catalog or a selected workspace.
export function getWorkspaceShellReadModel(options: WorkspaceShellReadModelOptions = {}): ShellReadModel {
  if (options.workspaceId === undefined) {
    return catalogReadModel;
  }

  return {
    scope: "workspace",
    workspaceId: options.workspaceId,
    ...(options.workspaceDisplayName === undefined ? {} : { workspaceName: options.workspaceDisplayName }),
    ...(options.activeProfile === undefined ? {} : { activeProfileCommitNumber: options.activeProfile.commitNumber }),
    routes: buildWorkspaceRoutes(options.workspaceId, options.moduleStates)
  };
}

// Finds the navigation item for the active route.
export function getActiveShellRoute(activeRoute: ShellRouteKey, readModel: ShellReadModel): WorkspaceShellRoute {
  const fallbackRoute = readModel.routes[0];

  if (!fallbackRoute) {
    throw new Error("Shell routes must include at least one route.");
  }

  return readModel.routes.find((route) => route.key === activeRoute) ?? fallbackRoute;
}

// Builds workspace-scoped navigation routes from the durable workspace id.
function buildWorkspaceRoutes(workspaceId: string, moduleStates: readonly WorkspaceHomeModule[] | undefined): readonly WorkspaceShellRoute[] {
  const encodedWorkspaceId = encodeURIComponent(workspaceId);
  const workspaceBaseHref = `/workspaces/${encodedWorkspaceId}`;
  const statusByRouteKey =
    moduleStates === undefined
      ? undefined
      : new Map<ShellRouteKey, ShellSurfaceStatus>(moduleStates.map((moduleState) => [moduleState.key, moduleState.status]));

  return workspaceRouteDescriptors.map((route) => {
    const baseRoute: WorkspaceShellRoute = {
      key: route.key,
      href: route.pathSegment === undefined ? workspaceBaseHref : `${workspaceBaseHref}/${route.pathSegment}`
    };

    if (!route.usesModuleStatus || statusByRouteKey === undefined) {
      return baseRoute;
    }

    return {
      ...baseRoute,
      status: statusByRouteKey.get(route.key) ?? "unknown"
    };
  });
}
