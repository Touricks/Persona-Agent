"use client";

import { useMemo, useState } from "react";
import {
  Alert,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import type { ProductRole, SpeakerBindingInput } from "@persona-agent/contracts";
import { productRoles } from "@persona-agent/contracts";

export interface SpeakerBindingFormProps {
  sourceSpeakers: string[];
  onSubmit: (bindings: SpeakerBindingInput[]) => void;
}

export function SpeakerBindingForm({ sourceSpeakers, onSubmit }: SpeakerBindingFormProps) {
  const [bindings, setBindings] = useState<Record<string, SpeakerBindingInput>>(() =>
    Object.fromEntries(
      sourceSpeakers.map((speaker) => [
        speaker,
        {
          sourceSpeakerLabel: speaker,
          role: "others",
          displayLabel: speaker
        }
      ])
    )
  );

  const bindingList = useMemo(() => sourceSpeakers.map((speaker) => bindings[speaker]!), [bindings, sourceSpeakers]);
  const roles = new Set(bindingList.map((binding) => binding.role));
  const canSubmit = roles.has("ideal_role") && roles.has("user");

  return (
    <Stack spacing={2}>
      <Typography component="h2" variant="h6">
        Speaker binding
      </Typography>
      <Alert severity="info">Binding revisions may require cards and answers to be checked again.</Alert>
      {sourceSpeakers.map((speaker) => {
        const binding = bindings[speaker]!;
        return (
          <Stack direction={{ xs: "column", md: "row" }} key={speaker} spacing={2}>
            <TextField
              fullWidth
              label="Source speaker"
              slotProps={{ input: { readOnly: true } }}
              value={binding.sourceSpeakerLabel}
            />
            <FormControl fullWidth>
              <InputLabel id={`${speaker}-role-label`}>Role</InputLabel>
              <Select
                label="Role"
                labelId={`${speaker}-role-label`}
                onChange={(event) =>
                  setBindings((current) => ({
                    ...current,
                    [speaker]: {
                      ...current[speaker]!,
                      role: event.target.value as ProductRole
                    }
                  }))
                }
                value={binding.role}
              >
                {productRoles.map((role) => (
                  <MenuItem key={role} value={role}>
                    {role}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              fullWidth
              label="Display label"
              onChange={(event) =>
                setBindings((current) => ({
                  ...current,
                  [speaker]: {
                    ...current[speaker]!,
                    displayLabel: event.target.value
                  }
                }))
              }
              value={binding.displayLabel}
            />
          </Stack>
        );
      })}
      {!canSubmit ? <Alert severity="warning">Bind at least one ideal_role and one user to continue.</Alert> : null}
      <Button disabled={!canSubmit} onClick={() => onSubmit(bindingList)} variant="contained">
        Confirm binding
      </Button>
    </Stack>
  );
}
