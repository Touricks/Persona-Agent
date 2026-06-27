"use client";

import { useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Typography } from "@mui/material";
import type { PersonaRepositoryCommit } from "@persona-agent/contracts";

export interface PersonaVersionsProps {
  commits: PersonaRepositoryCommit[];
  restoreMessage: string;
  onRestoreFirstVersion(): void;
  restoreDisabled: boolean;
}

export function PersonaVersions(props: PersonaVersionsProps) {
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);

  function confirmRestore() {
    setRestoreDialogOpen(false);
    props.onRestoreFirstVersion();
  }

  return (
    <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
      <Stack spacing={2}>
        <Typography component="h2" variant="h6">
          Version Controls
        </Typography>
        <Button
          disabled={props.restoreDisabled || props.commits.length < 2}
          onClick={() => setRestoreDialogOpen(true)}
          variant="contained"
        >
          Restore First Version
        </Button>
        {props.restoreMessage ? <Alert severity="success">{props.restoreMessage}</Alert> : null}
      </Stack>

      <Dialog onClose={() => setRestoreDialogOpen(false)} open={restoreDialogOpen}>
        <DialogTitle>Restore First Version</DialogTitle>
        <DialogContent>
          <Typography>
            This creates a new restore commit from the first loaded version while preserving existing history.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRestoreDialogOpen(false)}>Cancel</Button>
          <Button onClick={confirmRestore} variant="contained">
            Confirm Restore
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
