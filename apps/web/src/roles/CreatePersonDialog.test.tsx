// @vitest-environment happy-dom
// CreatePersonDialog render and submit-logic tests for the user-persona closed loop.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import type { WorkspaceRole } from "@persona-memory/contracts";
import i18n from "../i18n/config";
import {
  buildCreatePersonRequest,
  createPersonErrorMessage,
  CreatePersonDialog,
  submitCreatePerson,
  type CreatePersonFormState
} from "./CreatePersonDialog";
import type { CreateWorkspaceRoleResult, RoleBindingApiErrorState } from "./role-binding-client";

// Default-English translator for the roles namespace (mirrors the provider-less render defaults).
const t = i18n.getFixedT("en", "roles");

// Unmount testing-library renders between cases so mounted dialogs never leak across tests.
afterEach(cleanup);

test("build request forces self persons to target class with the user_self identity kind", () => {
  expect(buildCreatePersonRequest(formState({ displayName: "  Me  ", note: "  ", profileClass: "context", isSelf: true }))).toEqual({
    displayName: "Me",
    profileClass: "target",
    identityKind: "user_self"
  });
  expect(buildCreatePersonRequest(formState({ displayName: "Friend", note: "A note", profileClass: "context", isSelf: false }))).toEqual({
    displayName: "Friend",
    profileClass: "context",
    note: "A note"
  });
});

test("create-person error message maps the self conflict and duplicate name codes", () => {
  expect(createPersonErrorMessage(t, errorState("USER_SELF_ROLE_ALREADY_EXISTS"))).toContain("no need to create another");
  expect(createPersonErrorMessage(t, errorState("DRAFT_DISPLAY_NAME_TAKEN"))).toContain("already registered");
  expect(createPersonErrorMessage(t, { status: "error", errorCode: "API_UNAVAILABLE", message: "boom" })).toBe("boom");
});

test("submit create person returns the created role on success", async () => {
  const createRole = vi.fn(async (): Promise<CreateWorkspaceRoleResult> => ({ role: createdRole() }));
  const result = await submitCreatePerson({
    workspaceId: "workspace_role_test",
    form: formState({ displayName: "Me", note: "", profileClass: "target", isSelf: true }),
    createRole,
    t
  });

  expect(createRole).toHaveBeenCalledWith("workspace_role_test", { displayName: "Me", profileClass: "target", identityKind: "user_self" });
  expect(result).toEqual({ ok: true, role: createdRole() });
});

test("submit create person surfaces a 409 self conflict as an inline message", async () => {
  const createRole = vi.fn(async (): Promise<CreateWorkspaceRoleResult> => errorState("USER_SELF_ROLE_ALREADY_EXISTS"));
  const result = await submitCreatePerson({
    workspaceId: "workspace_role_test",
    form: formState({ displayName: "Me", note: "", profileClass: "target", isSelf: true }),
    createRole,
    t
  });

  expect(result.ok).toBe(false);
  expect(result.ok ? "" : result.message).toContain("no need to create another");
});

test("submit create person rejects a blank display name before calling the API", async () => {
  const createRole = vi.fn(async (): Promise<CreateWorkspaceRoleResult> => ({ role: createdRole() }));
  const result = await submitCreatePerson({
    workspaceId: "workspace_role_test",
    form: formState({ displayName: "   ", note: "", profileClass: "target", isSelf: false }),
    createRole,
    t
  });

  expect(createRole).not.toHaveBeenCalled();
  expect(result).toEqual({ ok: false, message: "Please enter a person name." });
});

test("dialog renders the create form fields and self toggle when open", () => {
  const html = renderToStaticMarkup(
    <CreatePersonDialog disablePortalForServerRender onClose={vi.fn()} onCreated={vi.fn()} open workspaceId="workspace_role_test" />
  );

  expect(html).toContain("Create person");
  expect(html).toContain("data-testid=\"create-person-display-name\"");
  expect(html).toContain("data-testid=\"create-person-note\"");
  expect(html).toContain("data-testid=\"create-person-profile-class\"");
  expect(html).toContain("data-testid=\"create-person-is-self\"");
  expect(html).toContain("This is me");
});

test("dialog defaulted to self checks the toggle and locks profile class to target", () => {
  const html = renderToStaticMarkup(
    <CreatePersonDialog defaultIsSelf disablePortalForServerRender onClose={vi.fn()} onCreated={vi.fn()} open workspaceId="workspace_role_test" />
  );
  const selfCheckboxChunk = html.slice(html.indexOf("create-person-is-self"));

  expect(html).toContain("fixed to a Target person");
  expect(selfCheckboxChunk).toContain("checked");
});

test("dialog with an existing self person disables the self toggle and shows the guard hint even when defaulted to self", () => {
  render(
    <CreatePersonDialog defaultIsSelf disablePortalForServerRender onClose={vi.fn()} onCreated={vi.fn()} open selfPersonExists workspaceId="workspace_role_test" />
  );
  const checkbox = screen.getByTestId("create-person-is-self").querySelector("input") as HTMLInputElement;

  expect(checkbox).not.toBeNull();
  expect(checkbox.disabled).toBe(true);
  expect(checkbox.checked).toBe(false);
  expect(screen.getByText(/at most one/)).toBeTruthy();
  expect(screen.queryByText(/carries chat memory by default/)).toBeNull();
});

test("dialog guarded by an existing self person submits without the user_self identity kind", async () => {
  const createRole = vi.fn(async (): Promise<CreateWorkspaceRoleResult> => ({ role: createdRole() }));
  render(
    <CreatePersonDialog
      createRole={createRole}
      defaultIsSelf
      disablePortalForServerRender
      onClose={vi.fn()}
      onCreated={vi.fn()}
      open
      selfPersonExists
      workspaceId="workspace_role_test"
    />
  );

  const nameInput = screen.getByTestId("create-person-display-name").querySelector("input");
  expect(nameInput).not.toBeNull();
  fireEvent.change(nameInput as HTMLInputElement, { target: { value: "Backup" } });
  fireEvent.click(screen.getByTestId("create-person-submit"));

  await waitFor(() => expect(createRole).toHaveBeenCalledTimes(1));
  expect(createRole).toHaveBeenCalledWith("workspace_role_test", { displayName: "Backup", profileClass: "target" });
});

// Builds a create-person form state fixture.
function formState(overrides: Partial<CreatePersonFormState>): CreatePersonFormState {
  return { displayName: "", note: "", profileClass: "target", isSelf: false, ...overrides };
}

// Builds a typed Role Registry API error fixture.
function errorState(errorCode: string): RoleBindingApiErrorState {
  return { status: "error", errorCode, message: `error:${errorCode}`, statusCode: 409 };
}

// Builds a created workspace role fixture.
function createdRole(): WorkspaceRole {
  return {
    id: "role_created_self",
    workspaceId: "workspace_role_test",
    displayName: "Me",
    note: "",
    aliases: [],
    profileClass: "target",
    identityKind: "user_self",
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z"
  };
}
