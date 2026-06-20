"use client";

import { Alert, Stack, TextField } from "@mui/material";
import type { OrientationAssumptions } from "@persona-agent/contracts";

export interface OrientationFieldsValue {
  selfOrientation: string;
  targetOrientation: string;
  orientationNotes: string;
}

export interface OrientationFieldsProps {
  value: OrientationFieldsValue;
  onChange: (value: OrientationFieldsValue) => void;
  disabled?: boolean;
}

export function OrientationFields({ value, onChange, disabled = false }: OrientationFieldsProps) {
  function update(field: keyof OrientationFieldsValue, nextValue: string) {
    onChange({ ...value, [field]: nextValue });
  }

  return (
    <Stack spacing={2}>
      <TextField
        disabled={disabled}
        label="Self orientation assumption"
        onChange={(event) => update("selfOrientation", event.target.value)}
        value={value.selfOrientation}
      />
      <TextField
        disabled={disabled}
        label="Target orientation assumption"
        onChange={(event) => update("targetOrientation", event.target.value)}
        value={value.targetOrientation}
      />
      <TextField
        disabled={disabled}
        label="Learning direction notes"
        minRows={2}
        multiline
        onChange={(event) => update("orientationNotes", event.target.value)}
        value={value.orientationNotes}
      />
      <Alert severity="info">Orientation is a user-provided assumption, not evidence.</Alert>
    </Stack>
  );
}

export function toOrientationAssumptions(value: OrientationFieldsValue): OrientationAssumptions {
  return {
    selfOrientation: value.selfOrientation.trim() || undefined,
    targetOrientation: value.targetOrientation.trim() || undefined,
    orientationNotes: value.orientationNotes.trim() || undefined,
    assumptionLabel: "user_provided_assumption",
    evidenceOverrideAllowed: false
  };
}
