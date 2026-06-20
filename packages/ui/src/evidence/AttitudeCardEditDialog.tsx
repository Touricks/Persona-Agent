"use client";

import { useEffect, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import type { AttitudeCard } from "@persona-agent/contracts";

export function AttitudeCardEditDialog({
  card,
  onClose,
  onSave
}: {
  card: AttitudeCard | null;
  onClose: () => void;
  onSave: (claim: string) => void;
}) {
  const [claim, setClaim] = useState("");

  useEffect(() => {
    setClaim(card?.userEditedClaim ?? card?.claim ?? "");
  }, [card]);

  return (
    <Dialog fullWidth maxWidth="sm" onClose={onClose} open={card !== null}>
      <DialogTitle>Edit card claim</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          label="Claim"
          minRows={4}
          multiline
          onChange={(event) => setClaim(event.target.value)}
          sx={{ mt: 1 }}
          value={claim}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button disabled={claim.trim().length === 0} onClick={() => onSave(claim)} variant="contained">
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
