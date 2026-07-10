// Lightweight sidebar warning badge that lights up when the latest profile build recorded findings.
// Read-only per ADR-007: it only deep-links to the run's Trace detail and never mutates state.

"use client";

import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import { IconButton } from "@mui/material";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { useTranslation } from "../i18n/config";
import {
  getTraceConsoleOverview,
  getTraceConsoleProfileBuildDetail,
  type TraceConsoleClientOptions
} from "../trace/trace-console-client";

// Reads the newest run once (overview limit:1), then its detail once, and returns the run id only
// when it recorded issues or redacted warnings. Any fetch/parse failure resolves to undefined: the
// badge is best-effort and must never surface an error into the shell. No interval, no polling.
export async function loadProfileBuildWarningRunId(
  workspaceId: string,
  options: TraceConsoleClientOptions = {}
): Promise<string | undefined> {
  const overview = await getTraceConsoleOverview(workspaceId, { ...options, limit: 1 });
  if (overview.status !== "ready") {
    return undefined;
  }

  const latest = overview.data.profileBuilds[0];
  if (latest === undefined) {
    return undefined;
  }

  const detail = await getTraceConsoleProfileBuildDetail(workspaceId, latest.profileBuildRunId, options);
  if (detail.status !== "ready") {
    return undefined;
  }

  const hasFindings = detail.data.issues.length > 0 || detail.data.run.warnings.length > 0;
  return hasFindings ? latest.profileBuildRunId : undefined;
}

// Renders the amber warning control linking to the run's Trace detail. Presentational only.
export function ProfileBuildWarningBadgeView({ runId, workspaceId }: { runId: string; workspaceId: string }): ReactNode {
  const { t } = useTranslation("common");
  const label = t("common:shell.buildWarningBadge");
  const href = `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(runId)}`;

  return (
    <IconButton
      LinkComponent={Link}
      aria-label={label}
      data-testid="build-warning-badge"
      href={href}
      size="small"
      sx={{
        bgcolor: "rgba(251, 191, 36, 0.14)",
        border: "1px solid rgba(251, 191, 36, 0.24)",
        borderRadius: 1.4,
        color: "#fcd34d",
        height: 30,
        width: 30,
        "&:hover": { bgcolor: "rgba(251, 191, 36, 0.22)" }
      }}
      title={label}
    >
      <WarningAmberOutlinedIcon sx={{ fontSize: 16 }} />
    </IconButton>
  );
}

// Resolves the newest build's warning run id once per mount and returns it (or undefined). Hoisting the
// lookup into a hook lets a single owner (AppShell) fetch once and share the result with both nav
// surfaces, so the desktop sidebar and mobile nav no longer each re-fetch. An undefined workspace (catalog
// scope) resolves to undefined without fetching. Any fetch/parse failure resolves to undefined: the badge
// is best-effort and must never surface an error into the shell. No interval, no polling.
export function useProfileBuildWarningRunId(
  workspaceId: string | undefined,
  clientOptions?: TraceConsoleClientOptions
): string | undefined {
  const [runId, setRunId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setRunId(undefined);
    if (workspaceId === undefined) {
      return;
    }

    let cancelled = false;
    void loadProfileBuildWarningRunId(workspaceId, clientOptions ?? {})
      .then((resolved) => {
        if (!cancelled) {
          setRunId(resolved);
        }
      })
      .catch(() => {
        // Best-effort: a badge lookup failure must never break the shell.
      });

    return () => {
      cancelled = true;
    };
  }, [workspaceId, clientOptions]);

  return runId;
}
