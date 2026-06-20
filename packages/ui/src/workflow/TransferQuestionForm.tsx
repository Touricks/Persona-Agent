"use client";

import { useState } from "react";
import { Button, Stack, TextField } from "@mui/material";

export function TransferQuestionForm({ onSubmit }: { onSubmit: (questionText: string) => void }) {
  const [questionText, setQuestionText] = useState("How should I prepare for a similar discussion?");
  return (
    <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
      <TextField
        fullWidth
        label="Transfer question"
        onChange={(event) => setQuestionText(event.target.value)}
        value={questionText}
      />
      <Button disabled={questionText.trim().length === 0} onClick={() => onSubmit(questionText)} variant="contained">
        Ask
      </Button>
    </Stack>
  );
}
