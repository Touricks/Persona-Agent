"use client";

import { useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from "@mui/material";
import type { FeedbackType } from "@persona-agent/contracts";
import { feedbackTypes } from "@persona-agent/contracts";

export function DislikeFeedbackDialog({
  open,
  onClose,
  onSubmit
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (feedback: { feedbackType: FeedbackType; userDetails: string }) => void;
}) {
  const [feedbackType, setFeedbackType] = useState<FeedbackType>("incorrect_or_incomplete");
  const [userDetails, setUserDetails] = useState("Too certain; show boundaries.");

  return (
    <Dialog fullWidth maxWidth="sm" onClose={onClose} open={open}>
      <DialogTitle>Dislike feedback</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label="Feedback type"
            onChange={(event) => setFeedbackType(event.target.value as FeedbackType)}
            select
            value={feedbackType}
          >
            {feedbackTypes.map((type) => (
              <MenuItem key={type} value={type}>
                {type}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Details"
            minRows={4}
            multiline
            onChange={(event) => setUserDetails(event.target.value)}
            value={userDetails}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button onClick={() => onSubmit({ feedbackType, userDetails })} variant="contained">
          Submit feedback
        </Button>
      </DialogActions>
    </Dialog>
  );
}
