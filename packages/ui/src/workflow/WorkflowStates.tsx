import type { ReactNode } from "react";
import { Alert, Box, Button, CircularProgress, Stack, Typography } from "@mui/material";

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
      <CircularProgress aria-label={label} size={20} />
      <Typography color="text.secondary" variant="body2">
        {label}
      </Typography>
    </Stack>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 3 }}>
      <Typography component="h2" variant="h6">
        {title}
      </Typography>
      {description ? (
        <Typography color="text.secondary" sx={{ mt: 0.5 }} variant="body2">
          {description}
        </Typography>
      ) : null}
    </Box>
  );
}

export function ErrorState({
  title,
  description,
  actionLabel,
  onAction
}: {
  title: string;
  description?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <Alert
      action={
        actionLabel && onAction ? (
          <Button color="inherit" onClick={onAction} size="small">
            {actionLabel}
          </Button>
        ) : undefined
      }
      severity="error"
    >
      <Typography sx={{ fontWeight: 700 }} variant="body2">
        {title}
      </Typography>
      {description ? <Box sx={{ mt: 0.5 }}>{description}</Box> : null}
    </Alert>
  );
}
