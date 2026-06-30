// Client-rendered workspace Role Registry and per-source speaker binding page.

"use client";

import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  LinearProgress,
  Stack,
  Typography
} from "@mui/material";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ConfirmSpeakerBindingRequest, SourceSpeaker, SpeakerRoleBinding, WorkspaceRole } from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
import {
  confirmSpeakerBinding,
  countRolesByProfileClass,
  findConfirmedBinding,
  loadRoleBindingView,
  type RoleBindingApiErrorState,
  type RoleBindingReadyState,
  type RoleBindingViewState
} from "./role-binding-client";

interface RoleRegistryPageProps {
  workspaceId: string;
  initialSourceDocumentId: string | undefined;
}

interface RoleRegistryContentProps {
  state: RoleBindingViewState;
  pendingSpeakerId: string | undefined;
  onSelectSource(sourceDocumentId: string): void;
  onConfirmBinding(sourceSpeaker: SourceSpeaker, request: ConfirmSpeakerBindingRequest): void;
}

const roleClassOptions: ReadonlyArray<{ profileClass: WorkspaceRole["profileClass"]; label: string }> = [
  { profileClass: "target", label: "Create target" },
  { profileClass: "context", label: "Create context" },
  { profileClass: "other", label: "Create other" }
];

// Renders the stateful Role Registry page inside the workspace shell.
export function RoleRegistryPage({ workspaceId, initialSourceDocumentId }: RoleRegistryPageProps): ReactNode {
  const [requestedSourceDocumentId, setRequestedSourceDocumentId] = useState(initialSourceDocumentId);
  const [viewState, setViewState] = useState<RoleBindingViewState>({ status: "loading" });
  const [pendingSpeakerId, setPendingSpeakerId] = useState<string>();
  const [actionError, setActionError] = useState<RoleBindingApiErrorState>();

  useEffect(() => {
    let cancelled = false;
    setViewState({ status: "loading" });
    void loadRoleBindingView(workspaceId, requestedSourceDocumentId).then((nextState) => {
      if (!cancelled) {
        setViewState(nextState);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [workspaceId, requestedSourceDocumentId]);

  // Selects a source, refreshes the binding view, and keeps the URL shareable.
  function handleSelectSource(sourceDocumentId: string): void {
    setRequestedSourceDocumentId(sourceDocumentId);
    setActionError(undefined);
    window.history.replaceState(null, "", `/workspaces/${encodeURIComponent(workspaceId)}/roles?sourceDocumentId=${encodeURIComponent(sourceDocumentId)}`);
  }

  // Confirms one binding action, then reloads the current source summaries and speaker state.
  async function handleConfirmBinding(sourceSpeaker: SourceSpeaker, request: ConfirmSpeakerBindingRequest): Promise<void> {
    const selectedSourceDocumentId = viewState.status === "ready" ? viewState.selectedSourceDocumentId : undefined;
    if (selectedSourceDocumentId === undefined) {
      return;
    }

    setPendingSpeakerId(sourceSpeaker.id);
    setActionError(undefined);
    const result = await confirmSpeakerBinding(workspaceId, selectedSourceDocumentId, request);
    if ("status" in result && result.status === "error") {
      setActionError(result);
      setPendingSpeakerId(undefined);
      return;
    }

    const nextState = await loadRoleBindingView(workspaceId, selectedSourceDocumentId);
    setViewState(nextState);
    setPendingSpeakerId(undefined);
  }

  return (
    <AppShell activeRoute="roles" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Role Registry
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Bind document-local speakers to workspace roles before starting Profile Build.
          </Typography>
        </Stack>

        {actionError === undefined ? null : (
          <Alert severity="error">
            <Typography component="p" sx={{ fontWeight: 800 }}>
              {actionError.errorCode}
            </Typography>
            <Typography component="p">{actionError.message}</Typography>
          </Alert>
        )}

        <RoleRegistryContent
          onConfirmBinding={(sourceSpeaker, request) => {
            void handleConfirmBinding(sourceSpeaker, request);
          }}
          onSelectSource={handleSelectSource}
          pendingSpeakerId={pendingSpeakerId}
          state={viewState}
        />
      </Stack>
    </AppShell>
  );
}

// Renders loading, error, empty, and data-ready Role Registry states.
export function RoleRegistryContent({
  state,
  pendingSpeakerId,
  onSelectSource,
  onConfirmBinding
}: RoleRegistryContentProps): ReactNode {
  if (state.status === "loading") {
    return (
      <Card>
        <CardContent>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <CircularProgress size={20} />
            <Typography>Loading role registry</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  if (state.status === "error") {
    return (
      <Alert severity="error">
        <Typography component="p" sx={{ fontWeight: 800 }}>
          {state.errorCode}
        </Typography>
        <Typography component="p">{state.message}</Typography>
      </Alert>
    );
  }

  if (state.sources.length === 0) {
    return (
      <Alert severity="info">
        <Typography component="p" sx={{ fontWeight: 800 }}>
          No imported sources
        </Typography>
        <Typography component="p">Import a conversation source before binding speakers to workspace roles.</Typography>
      </Alert>
    );
  }

  return <RoleRegistryReadyContent onConfirmBinding={onConfirmBinding} onSelectSource={onSelectSource} pendingSpeakerId={pendingSpeakerId} state={state} />;
}

// Renders source selection, role counts, and speaker binding controls for ready state.
function RoleRegistryReadyContent({
  state,
  pendingSpeakerId,
  onSelectSource,
  onConfirmBinding
}: {
  state: RoleBindingReadyState;
  pendingSpeakerId: string | undefined;
  onSelectSource(sourceDocumentId: string): void;
  onConfirmBinding(sourceSpeaker: SourceSpeaker, request: ConfirmSpeakerBindingRequest): void;
}): ReactNode {
  const roleCounts = useMemo(() => countRolesByProfileClass(state.roles), [state.roles]);
  const activeSource = state.sources.find((source) => source.sourceDocumentId === state.selectedSourceDocumentId);

  return (
    <Stack spacing={2}>
      <Grid container spacing={2}>
        {(["target", "context", "other"] as const).map((profileClass) => (
          <Grid key={profileClass} size={{ xs: 12, md: 4 }}>
            <Card sx={{ height: "100%" }}>
              <CardContent>
                <Stack spacing={1}>
                  <Box sx={{ alignItems: "center", display: "flex", justifyContent: "space-between" }}>
                    <Typography component="h3" variant="h3">
                      {profileClass} roles
                    </Typography>
                    <Chip label={profileClass} size="small" />
                  </Box>
                  <Typography sx={{ fontWeight: 800 }}>{roleCounts[profileClass]} roles</Typography>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 4 }}>
          <Card sx={{ height: "100%" }}>
            <CardContent>
              <Stack spacing={1.5}>
                <Typography component="h3" variant="h3">
                  Imported sources
                </Typography>
                {state.sources.map((source) => (
                  <SourceSummaryButton
                    key={source.sourceDocumentId}
                    onSelectSource={onSelectSource}
                    selected={source.sourceDocumentId === state.selectedSourceDocumentId}
                    source={source}
                  />
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, lg: 8 }}>
          <Card>
            <CardContent>
              <Stack spacing={2}>
                <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
                  <Stack spacing={0.5}>
                    <Typography component="h3" variant="h3">
                      Source speaker binding
                    </Typography>
                    <Typography sx={{ color: "text.secondary" }}>
                      {activeSource?.filename ?? activeSource?.sourceDocumentId ?? "Select a source"}
                    </Typography>
                  </Stack>
                  {activeSource === undefined ? null : (
                    <Chip label={`${activeSource.confirmedBindingCount}/${activeSource.speakerCount} bound`} size="small" />
                  )}
                </Box>

                {state.sourceSpeakers.length === 0 ? (
                  <Alert severity="info">No source speakers loaded for this source.</Alert>
                ) : (
                  <Stack spacing={1.5}>
                    {state.sourceSpeakers.map((sourceSpeaker) => (
                      <SourceSpeakerBindingRow
                        key={sourceSpeaker.id}
                        binding={findConfirmedBinding(state.bindings, sourceSpeaker.id)}
                        disabled={pendingSpeakerId === sourceSpeaker.id}
                        onConfirmBinding={onConfirmBinding}
                        roles={state.roles}
                        sourceSpeaker={sourceSpeaker}
                      />
                    ))}
                  </Stack>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Stack>
  );
}

// Renders one selectable imported source and its binding progress.
function SourceSummaryButton({
  source,
  selected,
  onSelectSource
}: {
  source: RoleBindingReadyState["sources"][number];
  selected: boolean;
  onSelectSource(sourceDocumentId: string): void;
}): ReactNode {
  const progress = source.speakerCount === 0 ? 0 : (source.confirmedBindingCount / source.speakerCount) * 100;

  return (
    <Button
      fullWidth
      onClick={() => onSelectSource(source.sourceDocumentId)}
      sx={{ alignItems: "stretch", justifyContent: "flex-start", p: 1.25, textAlign: "left" }}
      variant={selected ? "contained" : "outlined"}
    >
      <Stack spacing={0.75} sx={{ width: "100%" }}>
        <Typography sx={{ fontWeight: 800 }}>{source.filename ?? source.sourceDocumentId}</Typography>
        <Typography sx={{ color: selected ? "primary.contrastText" : "text.secondary", wordBreak: "break-all" }} variant="body2">
          {source.sourceDocumentId}
        </Typography>
        <LinearProgress value={progress} variant="determinate" />
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={source.parseStatus} size="small" />
          <Chip label={`${source.confirmedBindingCount}/${source.speakerCount} bound`} size="small" />
          <Chip label={`${source.canonicalMessageCount} messages`} size="small" />
        </Box>
      </Stack>
    </Button>
  );
}

// Renders one source speaker row with user-confirmed binding actions.
function SourceSpeakerBindingRow({
  sourceSpeaker,
  binding,
  roles,
  disabled,
  onConfirmBinding
}: {
  sourceSpeaker: SourceSpeaker;
  binding: SpeakerRoleBinding | undefined;
  roles: WorkspaceRole[];
  disabled: boolean;
  onConfirmBinding(sourceSpeaker: SourceSpeaker, request: ConfirmSpeakerBindingRequest): void;
}): ReactNode {
  return (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.5 }}>
      <Stack spacing={1.5}>
        <Box sx={{ alignItems: "flex-start", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900 }}>{sourceSpeaker.sourceSpeakerLabel}</Typography>
            <Typography sx={{ color: "text.secondary" }}>{sourceSpeaker.messageCount} messages</Typography>
            {sourceSpeaker.sampleText === undefined ? null : (
              <Typography sx={{ color: "text.secondary" }} variant="body2">
                {sourceSpeaker.sampleText}
              </Typography>
            )}
          </Stack>
          <Chip label={bindingLabel(binding, roles)} size="small" />
        </Box>

        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ flexWrap: "wrap" }}>
          {roleClassOptions.map((option) => (
            <Button
              disabled={disabled}
              key={option.profileClass}
              onClick={() =>
                onConfirmBinding(sourceSpeaker, {
                  sourceSpeakerId: sourceSpeaker.id,
                  action: "create_new",
                  newRole: {
                    displayName: sourceSpeaker.sourceSpeakerLabel,
                    aliases: [sourceSpeaker.sourceSpeakerLabel],
                    profileClass: option.profileClass
                  }
                })
              }
              size="small"
              variant="contained"
            >
              {option.label}
            </Button>
          ))}
          <Button
            disabled={disabled}
            onClick={() => onConfirmBinding(sourceSpeaker, { sourceSpeakerId: sourceSpeaker.id, action: "unknown" })}
            size="small"
            variant="outlined"
          >
            Unknown
          </Button>
          <Button
            disabled={disabled}
            onClick={() => onConfirmBinding(sourceSpeaker, { sourceSpeakerId: sourceSpeaker.id, action: "ignore" })}
            size="small"
            variant="outlined"
          >
            Ignore
          </Button>
        </Stack>

        {roles.length === 0 ? null : (
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ flexWrap: "wrap" }}>
            {roles.map((role) => (
              <Button
                disabled={disabled}
                key={role.id}
                onClick={() =>
                  onConfirmBinding(sourceSpeaker, {
                    sourceSpeakerId: sourceSpeaker.id,
                    action: "bind_existing",
                    workspaceRoleId: role.id
                  })
                }
                size="small"
                variant="outlined"
              >
                Bind {role.displayName}
              </Button>
            ))}
          </Stack>
        )}
      </Stack>
    </Box>
  );
}

// Builds a compact human-readable binding status label.
function bindingLabel(binding: SpeakerRoleBinding | undefined, roles: readonly WorkspaceRole[]): string {
  if (binding === undefined) {
    return "Unbound";
  }

  if (binding.workspaceRoleId === undefined) {
    return binding.action;
  }

  const role = roles.find((item) => item.id === binding.workspaceRoleId);
  return role === undefined ? binding.action : `${binding.action}: ${role.displayName}`;
}
