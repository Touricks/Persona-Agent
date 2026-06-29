import type { Hono } from "hono";
import { routeRegistryResponseSchema, type RouteRegistryEntry } from "@persona-agent/contracts";

export const routeRegistryEntries: RouteRegistryEntry[] = [
  { method: "POST", path: "/api/workspaces", phase: "foundation", status: "planned" },
  { method: "POST", path: "/api/workspaces/{workspaceId}/sources", phase: "import", status: "mounted" },
  {
    method: "GET",
    path: "/api/workspaces/{workspaceId}/sources/{sourceDocumentId}/import-quality",
    phase: "import",
    status: "planned"
  },
  {
    method: "GET",
    path: "/api/workspaces/{workspaceId}/sources/{sourceDocumentId}/timeline",
    phase: "import",
    status: "planned"
  },
  { method: "GET", path: "/api/workspaces/{workspaceId}/people", phase: "identity", status: "planned" },
  { method: "POST", path: "/api/workspaces/{workspaceId}/people", phase: "identity", status: "mounted" },
  {
    method: "GET",
    path: "/api/workspaces/{workspaceId}/sources/{sourceDocumentId}/speaker-bindings",
    phase: "identity",
    status: "planned"
  },
  { method: "POST", path: "/api/workspaces/{workspaceId}/speaker-bindings", phase: "identity", status: "mounted" },
  { method: "POST", path: "/api/workspaces/{workspaceId}/analysis-lenses", phase: "identity", status: "mounted" },
  { method: "POST", path: "/api/workspaces/{workspaceId}/corrections", phase: "identity", status: "mounted" },
  { method: "POST", path: "/api/workspaces/{workspaceId}/evidence-windows/build", phase: "evidence", status: "mounted" },
  { method: "POST", path: "/api/workspaces/{workspaceId}/window-extractions", phase: "evidence", status: "mounted" },
  { method: "POST", path: "/api/workspaces/{workspaceId}/provider-traces", phase: "evidence", status: "mounted" },
  { method: "GET", path: "/api/workspaces/{workspaceId}/provider-traces", phase: "evidence", status: "mounted" },
  { method: "POST", path: "/api/workspaces/{workspaceId}/observations/validate", phase: "evidence", status: "mounted" },
  {
    method: "POST",
    path: "/api/workspaces/{workspaceId}/persona-commits/build",
    phase: "versioning",
    status: "mounted"
  },
  {
    method: "GET",
    path: "/api/workspaces/{workspaceId}/persona-commits",
    phase: "versioning",
    status: "mounted"
  },
  {
    method: "POST",
    path: "/api/workspaces/{workspaceId}/persona-commits/restore",
    phase: "versioning",
    status: "mounted"
  },
  {
    method: "POST",
    path: "/api/workspaces/{workspaceId}/persona-documents/build",
    phase: "read-model",
    status: "mounted"
  },
  {
    method: "GET",
    path: "/api/workspaces/{workspaceId}/people/{personId}/persona-document",
    phase: "read-model",
    status: "planned"
  },
  { method: "GET", path: "/api/workspaces/{workspaceId}/audit", phase: "audit", status: "mounted" },
  { method: "POST", path: "/api/workspaces/{workspaceId}/persona-answers", phase: "answer", status: "mounted" },
  {
    method: "GET",
    path: "/api/workspaces/{workspaceId}/workbench/personas/{personId}/readiness",
    phase: "workbench",
    status: "mounted"
  },
  {
    method: "GET",
    path: "/api/workspaces/{workspaceId}/workbench/personas/{personId}/evidence-trace",
    phase: "workbench",
    status: "mounted"
  },
  {
    method: "POST",
    path: "/api/workspaces/{workspaceId}/workbench/personas/{personId}/commit-runs",
    phase: "workbench",
    status: "mounted"
  }
];

export function mountV8RouteRegistry(app: Hono): void {
  app.get("/api/v1/routes", (c) =>
    c.json(
      routeRegistryResponseSchema.parse({
        data: {
          routes: routeRegistryEntries.map((entry) => entry.path),
          entries: routeRegistryEntries
        }
      })
    )
  );
}
