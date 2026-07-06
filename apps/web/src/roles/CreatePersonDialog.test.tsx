// CreatePersonDialog render and submit-logic tests for the user-persona closed loop.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type { WorkspaceRole } from "@persona-memory/contracts";
import {
  buildCreatePersonRequest,
  createPersonErrorMessage,
  CreatePersonDialog,
  submitCreatePerson,
  type CreatePersonFormState
} from "./CreatePersonDialog";
import type { CreateWorkspaceRoleResult, RoleBindingApiErrorState } from "./role-binding-client";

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
  expect(createPersonErrorMessage(errorState("USER_SELF_ROLE_ALREADY_EXISTS"))).toContain("我本人");
  expect(createPersonErrorMessage(errorState("DRAFT_DISPLAY_NAME_TAKEN"))).toContain("已被登记");
  expect(createPersonErrorMessage({ status: "error", errorCode: "API_UNAVAILABLE", message: "boom" })).toBe("boom");
});

test("submit create person returns the created role on success", async () => {
  const createRole = vi.fn(async (): Promise<CreateWorkspaceRoleResult> => ({ role: createdRole() }));
  const result = await submitCreatePerson({
    workspaceId: "workspace_role_test",
    form: formState({ displayName: "Me", note: "", profileClass: "target", isSelf: true }),
    createRole
  });

  expect(createRole).toHaveBeenCalledWith("workspace_role_test", { displayName: "Me", profileClass: "target", identityKind: "user_self" });
  expect(result).toEqual({ ok: true, role: createdRole() });
});

test("submit create person surfaces a 409 self conflict as an inline message", async () => {
  const createRole = vi.fn(async (): Promise<CreateWorkspaceRoleResult> => errorState("USER_SELF_ROLE_ALREADY_EXISTS"));
  const result = await submitCreatePerson({
    workspaceId: "workspace_role_test",
    form: formState({ displayName: "Me", note: "", profileClass: "target", isSelf: true }),
    createRole
  });

  expect(result.ok).toBe(false);
  expect(result.ok ? "" : result.message).toContain("我本人");
});

test("submit create person rejects a blank display name before calling the API", async () => {
  const createRole = vi.fn(async (): Promise<CreateWorkspaceRoleResult> => ({ role: createdRole() }));
  const result = await submitCreatePerson({
    workspaceId: "workspace_role_test",
    form: formState({ displayName: "   ", note: "", profileClass: "target", isSelf: false }),
    createRole
  });

  expect(createRole).not.toHaveBeenCalled();
  expect(result).toEqual({ ok: false, message: "请填写人物名称。" });
});

test("dialog renders the create form fields and self toggle when open", () => {
  const html = renderToStaticMarkup(
    <CreatePersonDialog disablePortalForServerRender onClose={vi.fn()} onCreated={vi.fn()} open workspaceId="workspace_role_test" />
  );

  expect(html).toContain("创建人物");
  expect(html).toContain("data-testid=\"create-person-display-name\"");
  expect(html).toContain("data-testid=\"create-person-note\"");
  expect(html).toContain("data-testid=\"create-person-profile-class\"");
  expect(html).toContain("data-testid=\"create-person-is-self\"");
  expect(html).toContain("这是我本人");
});

test("dialog defaulted to self checks the toggle and locks profile class to target", () => {
  const html = renderToStaticMarkup(
    <CreatePersonDialog defaultIsSelf disablePortalForServerRender onClose={vi.fn()} onCreated={vi.fn()} open workspaceId="workspace_role_test" />
  );
  const selfCheckboxChunk = html.slice(html.indexOf("create-person-is-self"));

  expect(html).toContain("固定为 Target");
  expect(selfCheckboxChunk).toContain("checked");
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
