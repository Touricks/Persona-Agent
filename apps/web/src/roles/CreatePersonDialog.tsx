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
import type { TFunction } from "i18next";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { CreateWorkspaceRoleRequest, WorkspaceRole } from "@persona-memory/contracts";
import { useTranslation } from "../i18n/config";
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
  selfPersonExists?: boolean;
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
  selfPersonExists = false,
  disablePortalForServerRender = false,
  createRole = createWorkspaceRole
}: CreatePersonDialogProps): ReactNode {
  const { t } = useTranslation("roles");
  // A workspace holds at most one "me" person, so when one already exists the self toggle is forced off.
  const effectiveDefaultIsSelf = selfPersonExists ? false : defaultIsSelf;
  const [form, setForm] = useState<CreatePersonFormState>(() => initialFormState(effectiveDefaultIsSelf));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();

  // Resets the form whenever the dialog is opened so stale field values never leak between uses.
  useEffect(() => {
    if (open) {
      setForm(initialFormState(effectiveDefaultIsSelf));
      setIsSubmitting(false);
      setErrorMessage(undefined);
    }
  }, [open, effectiveDefaultIsSelf]);

  // Submits the create-person request and forwards the created role or an inline error message.
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(undefined);
    const result = await submitCreatePerson({ workspaceId, form, createRole, t });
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
        <DialogTitle>{t("createPerson.title")}</DialogTitle>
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
              label={t("createPerson.nameLabel")}
              onChange={(event) => {
                setForm((current) => ({ ...current, displayName: event.target.value }));
                setErrorMessage(undefined);
              }}
              required
              value={form.displayName}
            />
            <TextField
              data-testid="create-person-note"
              label={t("createPerson.noteLabel")}
              multiline
              minRows={2}
              onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
              value={form.note}
            />
            <FormControl disabled={form.isSelf} size="small">
              <InputLabel id="create-person-profile-class-label">{t("createPerson.typeLabel")}</InputLabel>
              <Select
                data-testid="create-person-profile-class"
                label={t("createPerson.typeLabel")}
                labelId="create-person-profile-class-label"
                onChange={(event: SelectChangeEvent) => setForm((current) => ({ ...current, profileClass: normalizeProfileClass(event.target.value) }))}
                value={form.profileClass}
              >
                <MenuItem value="target">{t("createPerson.typeTargetOption")}</MenuItem>
                <MenuItem value="context">{t("createPerson.typeContextOption")}</MenuItem>
              </Select>
              {form.isSelf ? <FormHelperText>{t("createPerson.selfLockedHelper")}</FormHelperText> : null}
            </FormControl>
            <FormControlLabel
              control={
                <Checkbox
                  checked={form.isSelf}
                  data-testid="create-person-is-self"
                  disabled={selfPersonExists}
                  onChange={(event) => handleIsSelfChange(event.target.checked)}
                />
              }
              label={t("createPerson.isSelfLabel")}
            />
            <Typography sx={{ color: "text.secondary", fontSize: "0.78rem" }}>
              {selfPersonExists ? t("createPerson.selfExistsHint") : t("createPerson.selfDescription")}
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={isSubmitting} onClick={onClose} variant="outlined">
            {t("createPerson.cancel")}
          </Button>
          <Button data-testid="create-person-submit" disabled={isSubmitting || form.displayName.trim().length === 0} type="submit" variant="contained">
            {t("createPerson.submit")}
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

// Maps a create-person API failure to an inline localized message for the dialog.
export function createPersonErrorMessage(t: TFunction<"roles">, error: RoleBindingApiErrorState): string {
  if (error.errorCode === "USER_SELF_ROLE_ALREADY_EXISTS") {
    return t("createPerson.error.selfAlreadyExists");
  }
  if (error.errorCode === "DRAFT_DISPLAY_NAME_TAKEN") {
    return t("createPerson.error.displayNameTaken");
  }

  return error.message;
}

// Validates and submits one create-person request, returning the created role or a display message.
export async function submitCreatePerson({
  workspaceId,
  form,
  createRole,
  t
}: {
  workspaceId: string;
  form: CreatePersonFormState;
  createRole: (workspaceId: string, request: CreateWorkspaceRoleRequest) => Promise<CreateWorkspaceRoleResult>;
  t: TFunction<"roles">;
}): Promise<SubmitCreatePersonResult> {
  if (form.displayName.trim().length === 0) {
    return { ok: false, message: t("createPerson.error.displayNameRequired") };
  }

  const result = await createRole(workspaceId, buildCreatePersonRequest(form));
  if (isRoleBindingError(result)) {
    return { ok: false, message: createPersonErrorMessage(t, result) };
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
