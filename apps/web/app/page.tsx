// Root unresolved routing state until auth-aware routing is connected.
"use client";

import type { ReactNode } from "react";
import { Box, Button, Stack, Typography } from "@mui/material";
import Link from "next/link";

// Renders a neutral state while login-based root routing is still undefined.
export default function Page(): ReactNode {
  return (
    <Box
      sx={{
        alignItems: "center",
        background: "linear-gradient(135deg, #05070F 0%, #090B18 55%, #0E1024 100%)",
        color: "#F5F7FB",
        display: "flex",
        minHeight: "100vh",
        px: 3,
        py: 8
      }}
    >
      <Stack spacing={2.5} sx={{ maxWidth: 620, mx: "auto" }}>
        <Typography component="h1" sx={{ fontFamily: '"Space Grotesk", Manrope, sans-serif', fontSize: { xs: 34, md: 44 }, fontWeight: 700, letterSpacing: 0, lineHeight: 1.12 }}>
          Routing state unresolved
        </Typography>
        <Typography sx={{ color: "#AAB2C3", fontSize: 15, lineHeight: 1.7 }}>
          The root route is reserved for future login-aware routing. Signed-in users will go to Workbench, and signed-out users will go to Landing/Auth after auth is connected.
        </Typography>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
          <Button LinkComponent={Link} href="/workbench" variant="contained">
            Open Workbench
          </Button>
          <Button LinkComponent={Link} href="/landing" variant="outlined">
            Open Landing/Auth
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}
