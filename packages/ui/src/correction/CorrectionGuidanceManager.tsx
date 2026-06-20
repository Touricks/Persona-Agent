"use client";

import { Button, Chip, Stack, Typography } from "@mui/material";
import type { CorrectionGuidance } from "@persona-agent/contracts";

export function CorrectionGuidanceManager({
  corrections,
  onRevoke
}: {
  corrections: CorrectionGuidance[];
  onRevoke: (correctionId: string) => void;
}) {
  return (
    <Stack spacing={2}>
      {corrections.map((correction) => (
        <Stack
          direction={{ xs: "column", md: "row" }}
          key={correction.id}
          spacing={2}
          sx={{ alignItems: { md: "center" }, border: 1, borderColor: "divider", borderRadius: 1, p: 2 }}
        >
          <Typography sx={{ flex: 1 }}>{correction.structuredGuidance}</Typography>
          <Chip label={correction.status} />
          <Button disabled={correction.status === "revoked"} onClick={() => onRevoke(correction.id)} size="small">
            Revoke
          </Button>
        </Stack>
      ))}
    </Stack>
  );
}
