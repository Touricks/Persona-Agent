"use client";

import { useState } from "react";
import { Alert, Chip, Paper, Stack, Typography } from "@mui/material";
import type { FeedbackType, OrientationAssumptions, TransferAnswer } from "@persona-agent/contracts";

import { AnswerCitationPanel } from "./AnswerCitationPanel.js";
import { DislikeFeedbackDialog } from "../correction/DislikeFeedbackDialog.js";

export function TransferAnswerPanel({
  answer,
  orientationAssumptions,
  onFeedback
}: {
  answer: TransferAnswer;
  orientationAssumptions?: OrientationAssumptions | undefined;
  onFeedback?: (feedback: { feedbackType: FeedbackType; userDetails: string }) => void;
}) {
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const hasOrientation =
    Boolean(orientationAssumptions?.selfOrientation) ||
    Boolean(orientationAssumptions?.targetOrientation) ||
    Boolean(orientationAssumptions?.orientationNotes);
  return (
    <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
      <Stack spacing={2}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Typography component="h2" sx={{ flex: 1 }} variant="h6">
            Transfer answer
          </Typography>
          <Chip color={answer.answerMode === "no_answer" ? "warning" : "success"} label={answer.answerMode} />
        </Stack>
        <Typography>{answer.summary}</Typography>
        {hasOrientation ? (
          <Alert severity="info">Orientation is labeled as an assumption and cannot change the answer mode.</Alert>
        ) : null}
        <AnswerCitationPanel citations={answer.directEvidence} boundaries={answer.boundaries} />
        {onFeedback ? (
          <Chip clickable color="warning" label="Dislike" onClick={() => setFeedbackOpen(true)} sx={{ width: "fit-content" }} />
        ) : null}
      </Stack>
      <DislikeFeedbackDialog
        onClose={() => setFeedbackOpen(false)}
        onSubmit={(feedback) => {
          onFeedback?.(feedback);
          setFeedbackOpen(false);
        }}
        open={feedbackOpen}
      />
    </Paper>
  );
}
