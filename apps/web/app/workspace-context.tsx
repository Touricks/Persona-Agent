"use client";

import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { TextField } from "@mui/material";

import { defaultWorkspaceId, getWorkspaceIdValidationError, workspaceStorageKey } from "./workspace-state";

export interface WorkspaceContextValue {
  workspaceId: string;
  draftWorkspaceId: string;
  setDraftWorkspaceId(value: string): void;
  saveWorkspaceId(value?: string): boolean;
  resetWorkspaceId(): void;
  validationError: string;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider(props: { children: ReactNode }) {
  const [workspaceId, setWorkspaceId] = useState(defaultWorkspaceId);
  const [draftWorkspaceId, setDraftWorkspaceId] = useState(defaultWorkspaceId);
  const validationError = getWorkspaceIdValidationError(draftWorkspaceId) ?? "";

  useEffect(() => {
    const stored = window.localStorage.getItem(workspaceStorageKey);
    if (!stored) {
      return;
    }

    if (getWorkspaceIdValidationError(stored)) {
      window.localStorage.removeItem(workspaceStorageKey);
      return;
    }

    setWorkspaceId(stored);
    setDraftWorkspaceId(stored);
  }, []);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      workspaceId,
      draftWorkspaceId,
      setDraftWorkspaceId,
      saveWorkspaceId(valueToSave = draftWorkspaceId) {
        const nextWorkspaceId = valueToSave.trim();
        if (getWorkspaceIdValidationError(nextWorkspaceId)) {
          setDraftWorkspaceId(valueToSave);
          return false;
        }

        setWorkspaceId(nextWorkspaceId);
        setDraftWorkspaceId(nextWorkspaceId);
        window.localStorage.setItem(workspaceStorageKey, nextWorkspaceId);
        return true;
      },
      resetWorkspaceId() {
        setWorkspaceId(defaultWorkspaceId);
        setDraftWorkspaceId(defaultWorkspaceId);
        window.localStorage.setItem(workspaceStorageKey, defaultWorkspaceId);
      },
      validationError
    }),
    [draftWorkspaceId, validationError, workspaceId]
  );

  return <WorkspaceContext.Provider value={value}>{props.children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) {
    throw new Error("useWorkspace must be used within WorkspaceProvider.");
  }
  return value;
}

export function WorkspaceTextField(props: { autoSave?: boolean; required?: boolean }) {
  const workspace = useWorkspace();
  return (
    <TextField
      error={Boolean(workspace.validationError)}
      helperText={workspace.validationError || "Shared across local Persona Agent pages."}
      label="Workspace"
      onChange={(event) => {
        const nextValue = event.target.value;
        workspace.setDraftWorkspaceId(nextValue);
        if (props.autoSave) {
          workspace.saveWorkspaceId(nextValue);
        }
      }}
      required={props.required}
      value={workspace.draftWorkspaceId}
    />
  );
}
