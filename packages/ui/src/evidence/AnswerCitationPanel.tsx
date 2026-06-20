"use client";

import { Box, Stack, Typography } from "@mui/material";

export function AnswerCitationPanel({
  citations,
  boundaries
}: {
  citations: string[];
  boundaries: string[];
}) {
  return (
    <Stack spacing={2}>
      <Box>
        <Typography sx={{ fontWeight: 700 }} variant="body2">
          Citations
        </Typography>
        {citations.map((citation) => (
          <Typography key={citation} variant="body2">
            {citation}
          </Typography>
        ))}
      </Box>
      <Box>
        <Typography sx={{ fontWeight: 700 }} variant="body2">
          Boundaries
        </Typography>
        {boundaries.map((boundary) => (
          <Typography key={boundary} variant="body2">
            {boundary}
          </Typography>
        ))}
      </Box>
    </Stack>
  );
}
