"use client";

import { useState } from "react";
import { Alert, Button, Paper, Stack, TextField, Typography } from "@mui/material";
import { correctionCanonicalMessageResponseSchema } from "@persona-agent/contracts";

export interface PersonaCorrectionsProps {
  apiBaseUrl: string;
  disabled?: boolean;
  workspaceId: string;
}

export function PersonaCorrections(props: PersonaCorrectionsProps) {
  const [correctionText, setCorrectionText] = useState("");
  const [messageId, setMessageId] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function createCorrectionMessage() {
    setErrorMessage("");
    setMessageId("");
    try {
      const response = await fetch(`${props.apiBaseUrl}/api/workspaces/${encodeURIComponent(props.workspaceId)}/corrections`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          correctionId: `correction-${Date.now()}`,
          speaker: "user",
          text: correctionText,
          replyTo: []
        })
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json?.error?.message ?? "Correction request failed.");
      }
      const parsed = correctionCanonicalMessageResponseSchema.parse(json);
      setMessageId(parsed.data.message.message_id);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Correction request failed.");
    }
  }

  return (
    <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
      <Stack spacing={2}>
        <Typography component="h2" variant="h6">
          Correction
        </Typography>
        <TextField
          label="Correction text"
          minRows={3}
          multiline
          onChange={(event) => setCorrectionText(event.target.value)}
          value={correctionText}
        />
        <Button disabled={!correctionText.trim() || props.disabled} onClick={createCorrectionMessage} variant="contained">
          Create Correction Message
        </Button>
        {messageId ? <Alert severity="success">correction {messageId}</Alert> : null}
        {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}
      </Stack>
    </Paper>
  );
}
