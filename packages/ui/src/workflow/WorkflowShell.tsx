import type { ReactNode } from "react";
import { Box, Container, Stack, Typography } from "@mui/material";

export interface WorkflowShellProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function WorkflowShell({ eyebrow, title, description, actions, children }: WorkflowShellProps) {
  return (
    <Box component="main" sx={{ minHeight: "100vh", bgcolor: "background.default", py: { xs: 3, md: 6 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ justifyContent: "space-between" }}>
            <Box>
              {eyebrow ? (
                <Typography color="text.secondary" sx={{ fontWeight: 700 }} variant="overline">
                  {eyebrow}
                </Typography>
              ) : null}
              <Typography component="h1" variant="h3">
                {title}
              </Typography>
              {description ? (
                <Typography color="text.secondary" sx={{ mt: 1 }} variant="body1">
                  {description}
                </Typography>
              ) : null}
            </Box>
            {actions ? <Box>{actions}</Box> : null}
          </Stack>
          {children}
        </Stack>
      </Container>
    </Box>
  );
}
