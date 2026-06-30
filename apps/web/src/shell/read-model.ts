// Read-only shell selectors for the first PersonaMemory web routes.

export type ShellSurfaceStatus = "ready" | "waiting" | "blocked";

export interface WorkspaceShellRoute {
  label: string;
  href: "/" | "/import" | "/roles" | "/profile" | "/chat" | "/trace";
  description: string;
  status: ShellSurfaceStatus;
}

export interface RoleShellItem {
  label: string;
  profileClass: "target" | "context" | "other";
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
  workspaceName: string;
  routeSummary: string;
  routes: readonly WorkspaceShellRoute[];
  roleItems: readonly RoleShellItem[];
  profileDomains: readonly ProfileDomainShellItem[];
  chatState: ChatShellState;
}

const shellRoutes: readonly WorkspaceShellRoute[] = [
  {
    label: "Workspace",
    href: "/",
    description: "Sources, roles, versions, chats, and trace records",
    status: "ready"
  },
  {
    label: "Import",
    href: "/import",
    description: "Upload Feishu text or canonical JSONL sources",
    status: "ready"
  },
  {
    label: "Roles",
    href: "/roles",
    description: "Target, context, and other role policy",
    status: "waiting"
  },
  {
    label: "Profile",
    href: "/profile",
    description: "Five-domain PersonaDocument read surface",
    status: "waiting"
  },
  {
    label: "Chat",
    href: "/chat",
    description: "Profile-grounded Persona Chat entry",
    status: "waiting"
  },
  {
    label: "Trace",
    href: "/trace",
    description: "Read-only workflow and chat audit state",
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
  },
  {
    label: "Other roles",
    profileClass: "other",
    status: "No excluded role loaded",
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

const shellReadModel: ShellReadModel = {
  workspaceName: "PersonaMemory",
  routeSummary: "Profile Build and Persona Chat",
  routes: shellRoutes,
  roleItems,
  profileDomains,
  chatState: {
    targetLabel: "No target selected",
    activeVersion: "No active version",
    replyStatus: "No reply status",
    toolState: "Profile tools not connected"
  }
};

// Returns the immutable shell read model used before backend read models are connected.
export function getWorkspaceShellReadModel(): ShellReadModel {
  return shellReadModel;
}

// Finds the navigation item for the active route.
export function getActiveShellRoute(href: WorkspaceShellRoute["href"]): WorkspaceShellRoute {
  const fallbackRoute = shellRoutes[0];

  if (!fallbackRoute) {
    throw new Error("Shell routes must include a workspace route.");
  }

  return shellRoutes.find((route) => route.href === href) ?? fallbackRoute;
}
