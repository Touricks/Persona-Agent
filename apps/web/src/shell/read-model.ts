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

export interface WorkspaceShellRoute {
  key: ShellRouteKey;
  label: string;
  href: string;
  description: string;
  status?: ShellSurfaceStatus;
}

export interface RoleShellItem {
  label: string;
  profileClass: "target" | "context";
  status: string;
  sourceCount: number;
}

export interface ProfileDomainShellItem {
  domain: string;
  state: string;
  sectionCount: number;
}

export interface ChatShellState {
  targetLabel: string;
  activeVersion: string;
  replyStatus: string;
  toolState: string;
}

export interface ShellReadModel {
  scope: ShellScope;
  workspaceId?: string;
  workspaceName: string;
  activeProfileLabel?: string;
  routeSummary: string;
  routes: readonly WorkspaceShellRoute[];
  roleItems: readonly RoleShellItem[];
  profileDomains: readonly ProfileDomainShellItem[];
  chatState: ChatShellState;
}

interface WorkspaceShellReadModelOptions {
  moduleStates?: readonly WorkspaceHomeModule[];
  workspaceId?: string;
  workspaceDisplayName?: string;
  activeProfile?: WorkspaceActiveProfileSummary;
}

interface ShellRouteDescriptor {
  key: ShellRouteKey;
  label: string;
  pathSegment?: "import" | "roles" | "profile/build" | "profile/preview" | "chat" | "trace" | "transfer/export" | "transfer/import";
  description: string;
  usesModuleStatus: boolean;
}

const workspaceRouteDescriptors: readonly ShellRouteDescriptor[] = [
  {
    key: "workspace",
    label: "Workspace",
    description: "Sources, roles, versions, chats, and trace records",
    usesModuleStatus: false
  },
  {
    key: "import",
    label: "Import",
    pathSegment: "import",
    description: "Upload Feishu text or canonical JSONL sources",
    usesModuleStatus: true
  },
  {
    key: "roles",
    label: "Roles",
    pathSegment: "roles",
    description: "Target and context role registry",
    usesModuleStatus: true
  },
  {
    key: "profileBuild",
    label: "Profile Build",
    pathSegment: "profile/build",
    description: "Workflow state and run explainability",
    usesModuleStatus: true
  },
  {
    key: "profilePreview",
    label: "Profile Preview",
    pathSegment: "profile/preview",
    description: "Active five-domain PersonaDocument preview",
    usesModuleStatus: true
  },
  {
    key: "chat",
    label: "Chat",
    pathSegment: "chat",
    description: "Profile-grounded Persona Chat entry",
    usesModuleStatus: true
  },
  {
    key: "trace",
    label: "Trace",
    pathSegment: "trace",
    description: "Read-only workflow and chat audit state",
    usesModuleStatus: true
  },
  {
    key: "transferExport",
    label: "Transfer Export",
    pathSegment: "transfer/export",
    description: "Export persona memory snapshots as a transfer file",
    usesModuleStatus: true
  },
  {
    key: "transferImport",
    label: "Transfer Import",
    pathSegment: "transfer/import",
    description: "Import a person from a persona transfer file",
    usesModuleStatus: true
  }
];

const catalogRoutes: readonly WorkspaceShellRoute[] = [
  {
    key: "workbench",
    label: "Workbench",
    href: "/workbench",
    description: "Workspace Catalog"
  }
];

const roleItems: readonly RoleShellItem[] = [
  {
    label: "Target roles",
    profileClass: "target",
    status: "No target role selected",
    sourceCount: 0
  },
  {
    label: "Context roles",
    profileClass: "context",
    status: "No counterpart role loaded",
    sourceCount: 0
  }
];

const profileDomains: readonly ProfileDomainShellItem[] = [
  { domain: "Role", state: "Awaiting active target", sectionCount: 0 },
  { domain: "Dialogue Style", state: "Awaiting active target", sectionCount: 0 },
  { domain: "Decision and Action", state: "Awaiting active target", sectionCount: 0 },
  { domain: "Relationships", state: "Awaiting active target", sectionCount: 0 },
  { domain: "Topics", state: "Awaiting active target", sectionCount: 0 }
];

const catalogReadModel: ShellReadModel = {
  scope: "catalog",
  workspaceName: "PersonaHub",
  routeSummary: "Workspace Catalog",
  routes: catalogRoutes,
  roleItems,
  profileDomains,
  chatState: {
    targetLabel: "No target selected",
    activeVersion: "No active version",
    replyStatus: "No reply status",
    toolState: "Profile tools not connected"
  }
};

// Returns the shell read model for the catalog or a selected workspace.
export function getWorkspaceShellReadModel(options: WorkspaceShellReadModelOptions = {}): ShellReadModel {
  if (options.workspaceId === undefined) {
    return catalogReadModel;
  }

  return {
    ...catalogReadModel,
    scope: "workspace",
    workspaceId: options.workspaceId,
    workspaceName: options.workspaceDisplayName ?? "Loading workspace",
    activeProfileLabel:
      options.activeProfile === undefined ? "No profile version yet" : `Profile commit #${options.activeProfile.commitNumber}`,
    routeSummary: "Profile Build and Persona Chat",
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
    const baseRoute = {
      key: route.key,
      label: route.label,
      href: route.pathSegment === undefined ? workspaceBaseHref : `${workspaceBaseHref}/${route.pathSegment}`,
      description: route.description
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
