// Redirect-safety-net fallback: middleware.ts handles the real `/` -> /workbench|/landing redirect
// before this ever renders; this only covers the edge case where middleware is bypassed.
"use client";

import { useEffect, type ReactNode } from "react";
import { Box, Typography } from "@mui/material";

import { useTranslation } from "../src/i18n/config";

// Redirects to the signed-out entry point if middleware did not already redirect this request.
export default function Page(): ReactNode {
  const { t } = useTranslation("common");
  useEffect(() => {
    window.location.replace("/landing");
  }, []);

  return (
    <Box
      sx={{
        alignItems: "center",
        background: "linear-gradient(135deg, #05070F 0%, #090B18 55%, #0E1024 100%)",
        color: "#F5F7FB",
        display: "flex",
        justifyContent: "center",
        minHeight: "100vh"
      }}
    >
      <Typography sx={{ color: "#AAB2C3", fontSize: 15 }}>{t("redirecting")}</Typography>
    </Box>
  );
}
