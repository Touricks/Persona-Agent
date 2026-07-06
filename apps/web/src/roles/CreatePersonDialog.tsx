// Shared "create person" dialog for the Role Registry and Persona Chat user-persona closed loop.

"use client";

import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
  type SelectChangeEvent
} from "@mui/material";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { CreateWorkspaceRoleRequest, WorkspaceRole } from "@persona-memory/contracts";
import { createWorkspaceRole, type CreateWorkspaceRoleResult, type RoleBindingApiErrorState } from "./role-binding-client";

type RegistryRoleProfileClass = WorkspaceRole["profileClass"];

// One create-person form's user-editable field values.
export interface CreatePersonFormState {
  displayName: string;
  note: string;
  profileClass: RegistryRoleProfileClass;
  isSelf: boolean;
}

// Result of one create-person submit attempt for the dialog to render.
export type SubmitCreatePersonResult = { ok: true; role: WorkspaceRole } | { ok: false; message: string };

interface CreatePersonDialogProps {
  open: boolean;
  workspaceId: string;
  onClose(): void;
  onCreated(role: WorkspaceRole): void;
  defaultIsSelf?: boolean;
  disablePortalForServerRender?: boolean;
  createRole?: (workspaceId: string, request: CreateWorkspaceRoleRequest) => Promise<CreateWorkspaceRoleResult>;
}

// Builds the initial form state, locking profile class to target when the person is the user themselves.
function initialFormState(defaultIsSelf: boolean): CreatePersonFormState {
  return { displayName: "", note: "", profileClass: "target", isSelf: defaultIsSelf };
}

// Renders the create-person MUI dialog with an optional "this is me" self-identity toggle.
export function CreatePersonDialog({
  open,
  workspaceId,
  onClose,
  onCreated,
  defaultIsSelf = false,
  disablePortalForServerRender = false,
  createRole = createWorkspaceRole
}: CreatePersonDialogProps): ReactNode {
  const [form, setForm] = useState<CreatePersonFormState>(() => initialFormState(defaultIsSelf));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();

  // Resets the form whenever the dialog is opened so stale field values never leak between uses.
  useEffect(() => {
    if (open) {
      setForm(initialFormState(defaultIsSelf));
      setIsSubmitting(false);
      setErrorMessage(undefined);
    }
  }, [open, defaultIsSelf]);

  // Submits the create-person request and forwards the created role or an inline error message.
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(undefined);
    const result = await submitCreatePerson({ workspaceId, form, createRole });
    if (!result.ok) {
      setErrorMessage(result.message);
      setIsSubmitting(false);
      return;
    }

    setIsSubmitting(false);
    onCreated(result.role);
  }

  // Toggles the self-identity flag and locks profile class to target while it is on.
  function handleIsSelfChange(isSelf: boolean): void {
    setForm((current) => ({ ...current, isSelf, profileClass: isSelf ? "target" : current.profileClass }));
    setErrorMessage(undefined);
  }

  return (
    <Dialog
      disablePortal={disablePortalForServerRender}
      fullWidth
      maxWidth="sm"
      onClose={() => {
        if (!isSubmitting) {
          onClose();
        }
      }}
      open={open}
    >
      <form onSubmit={handleSubmit}>
        <DialogTitle>创建人物</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {errorMessage === undefined ? null : (
              <Alert data-testid="create-person-error" severity="error">
                {errorMessage}
              </Alert>
            )}
            <TextField
              autoFocus
              data-testid="create-person-display-name"
              label="人物名称"
              onChange={(event) => {
                setForm((current) => ({ ...current, displayName: event.target.value }));
                setErrorMessage(undefined);
              }}
              required
              value={form.displayName}
            />
            <TextField
              data-testid="create-person-note"
              label="备注（可选）"
              multiline
              minRows={2}
              onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
              value={form.note}
            />
            <FormControl disabled={form.isSelf} size="small">
              <InputLabel id="create-person-profile-class-label">人物类型</InputLabel>
              <Select
                data-testid="create-person-profile-class"
                label="人物类型"
                labelId="create-person-profile-class-label"
                onChange={(event: SelectChangeEvent) => setForm((current) => ({ ...current, profileClass: normalizeProfileClass(event.target.value) }))}
                value={form.profileClass}
              >
                <MenuItem value="target">Target（可建人格并对话）</MenuItem>
                <MenuItem value="context">Context（仅作为关系背景出现）</MenuItem>
              </Select>
              {form.isSelf ? <FormHelperText>“我本人”固定为 Target 人物。</FormHelperText> : null}
            </FormControl>
            <FormControlLabel
              control={
                <Checkbox
                  checked={form.isSelf}
                  data-testid="create-person-is-self"
                  onChange={(event) => handleIsSelfChange(event.target.checked)}
                />
              }
              label="这是我本人"
            />
            <Typography sx={{ color: "text.secondary", fontSize: "0.78rem" }}>
              勾选后，这个人物会成为本工作区唯一的“我本人”人格，聊天沉淀时默认由它承载记忆。
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={isSubmitting} onClick={onClose} variant="outlined">
            取消
          </Button>
          <Button data-testid="create-person-submit" disabled={isSubmitting || form.displayName.trim().length === 0} type="submit" variant="contained">
            创建
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

// Builds the contract create-role request from form state, forcing user_self persons to target class.
export function buildCreatePersonRequest(form: CreatePersonFormState): CreateWorkspaceRoleRequest {
  const request: CreateWorkspaceRoleRequest = {
    displayName: form.displayName.trim(),
    profileClass: form.isSelf ? "target" : form.profileClass
  };
  const note = form.note.trim();
  if (note.length > 0) {
    request.note = note;
  }
  if (form.isSelf) {
    request.identityKind = "user_self";
  }

  return request;
}

// Maps a create-person API failure to an inline Chinese message for the dialog.
export function createPersonErrorMessage(error: RoleBindingApiErrorState): string {
  if (error.errorCode === "USER_SELF_ROLE_ALREADY_EXISTS") {
    return "这个工作区已经登记过“我本人”人物了，无需重复创建。";
  }
  if (error.errorCode === "DRAFT_DISPLAY_NAME_TAKEN") {
    return "这个人物名称已被登记，请换一个名称。";
  }

  return error.message;
}

// Validates and submits one create-person request, returning the created role or a display message.
export async function submitCreatePerson({
  workspaceId,
  form,
  createRole
}: {
  workspaceId: string;
  form: CreatePersonFormState;
  createRole: (workspaceId: string, request: CreateWorkspaceRoleRequest) => Promise<CreateWorkspaceRoleResult>;
}): Promise<SubmitCreatePersonResult> {
  if (form.displayName.trim().length === 0) {
    return { ok: false, message: "请填写人物名称。" };
  }

  const result = await createRole(workspaceId, buildCreatePersonRequest(form));
  if (isRoleBindingError(result)) {
    return { ok: false, message: createPersonErrorMessage(result) };
  }

  return { ok: true, role: result.role };
}

// Narrows a create-role result to the shared client error branch.
function isRoleBindingError(result: CreateWorkspaceRoleResult): result is RoleBindingApiErrorState {
  return "status" in result && result.status === "error";
}

// Narrows a raw select value to the target/context profile-class vocabulary.
function normalizeProfileClass(value: string): RegistryRoleProfileClass {
  return value === "context" ? "context" : "target";
}
