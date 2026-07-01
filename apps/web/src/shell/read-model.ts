// Read-only shell selectors for PersonaMemory workbench and workspace routes.
import type { WorkspaceHomeModule } from "@persona-memory/contracts";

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
  | "trace";

export interface WorkspaceShellRoute {
  key: ShellRouteKey;
  label: string;
  href: string;
  description: string;
  status: ShellSurfaceStatus;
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
}

interface ShellRouteDescriptor {
  key: ShellRouteKey;
  label: string;
  pathSegment?: "import" | "roles" | "profile/build" | "profile/preview" | "chat" | "trace";
  description: string;
  status: ShellSurfaceStatus;
}

const workspaceRouteDescriptors: readonly ShellRouteDescriptor[] = [
  {
    key: "workspace",
    label: "Workspace",
    description: "Sources, roles, versions, chats, and trace records",
    status: "ready"
  },
  {
    key: "import",
    label: "Import",
    pathSegment: "import",
    description: "Upload Feishu text or canonical JSONL sources",
    status: "ready"
  },
  {
    key: "roles",
    label: "Roles",
    pathSegment: "roles",
    description: "Target and context role registry",
    status: "waiting"
  },
  {
    key: "profileBuild",
    label: "Profile Build",
    pathSegment: "profile/build",
    description: "Workflow state and run explainability",
    status: "waiting"
  },
  {
    key: "profilePreview",
    label: "Profile Preview",
    pathSegment: "profile/preview",
    description: "Active five-domain PersonaDocument preview",
    status: "waiting"
  },
  {
    key: "chat",
    label: "Chat",
    pathSegment: "chat",
    description: "Profile-grounded Persona Chat entry",
    status: "waiting"
  },
  {
    key: "trace",
    label: "Trace",
    pathSegment: "trace",
    description: "Read-only workflow and chat audit state",
    status: "ready"
  }
];

const catalogRoutes: readonly WorkspaceShellRoute[] = [
  {
    key: "workbench",
    label: "Workbench",
    href: "/",
    description: "Workspace Catalog",
    status: "ready"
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
  workspaceName: "PersonaMemory",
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
    workspaceName: options.workspaceDisplayName ?? "PersonaMemory",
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
function buildWorkspaceRoutes(workspaceId: string, moduleStates: readonly WorkspaceHomeModule[] = []): readonly WorkspaceShellRoute[] {
  const encodedWorkspaceId = encodeURIComponent(workspaceId);
  const workspaceBaseHref = `/workspaces/${encodedWorkspaceId}`;
  const statusByRouteKey = new Map<ShellRouteKey, ShellSurfaceStatus>(
    moduleStates.map((moduleState) => [moduleState.key, moduleState.status])
  );

  return workspaceRouteDescriptors.map((route) => ({
    key: route.key,
    label: route.label,
    href: route.pathSegment === undefined ? workspaceBaseHref : `${workspaceBaseHref}/${route.pathSegment}`,
    description: route.description,
    status: statusByRouteKey.get(route.key) ?? route.status
  }));
}
