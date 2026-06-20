"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, MenuItem, Paper, Stack, TextField } from "@mui/material";
import { OrientationFields, toOrientationAssumptions, WorkflowShell, type OrientationFieldsValue } from "@persona-agent/ui";

export default function NewWorkspacePage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("Mentor learning space");
  const [primaryLanguage, setPrimaryLanguage] = useState("zh-CN");
  const [orientation, setOrientation] = useState<OrientationFieldsValue>({
    selfOrientation: "",
    targetOrientation: "",
    orientationNotes: ""
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  function createWorkspace() {
    setIsSubmitting(true);
    const workspaceId = `ws_${crypto.randomUUID()}`;
    globalThis.localStorage?.setItem(`persona-agent:orientation:${workspaceId}`, JSON.stringify(toOrientationAssumptions(orientation)));
    router.push(`/workspaces/${workspaceId}`);
  }

  return (
    <WorkflowShell
      description="Create a private learning space before uploading source evidence."
      eyebrow="Workspace setup"
      title="Judgment Transfer Console"
    >
      <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
        <Stack spacing={2}>
          <TextField
            autoFocus
            label="Display name"
            onChange={(event) => setDisplayName(event.target.value)}
            required
            value={displayName}
          />
          <TextField
            label="Primary response language"
            onChange={(event) => setPrimaryLanguage(event.target.value)}
            select
            value={primaryLanguage}
          >
            <MenuItem value="zh-CN">zh-CN</MenuItem>
            <MenuItem value="en-US">en-US</MenuItem>
          </TextField>
          <OrientationFields disabled={isSubmitting} onChange={setOrientation} value={orientation} />
          <Alert severity="info">Workspace setup is local in this demo shell; API contracts preserve the same assumption label.</Alert>
          <Button disabled={displayName.trim().length === 0 || isSubmitting} onClick={createWorkspace} variant="contained">
            Create workspace
          </Button>
        </Stack>
      </Paper>
    </WorkflowShell>
  );
}
