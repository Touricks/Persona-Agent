// Client-rendered Profile Preview dashboard backed by active PersonaDocument read models.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import RestoreIcon from "@mui/icons-material/Restore";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControl,
  Grid,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  Typography,
  type SelectChangeEvent
} from "@mui/material";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type {
  PersonaDocument,
  ProfileFact,
  ProfilePattern,
  ProfilePreviewResponse,
  ProfilePreviewTargetRole,
  ProfilePreviewVersionTimelineItem,
  RelationshipMemory,
  TopicMemory
} from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
import {
  loadProfilePreview,
  restoreProfilePreviewHead,
  type LoadProfilePreviewParams,
  type ProfilePreviewApiErrorState,
  type ProfilePreviewViewState,
  type RestoreProfilePreviewHeadResult
} from "./profile-preview-client";

interface ProfilePreviewPageProps {
  initialCommitId?: string | undefined;
  initialTargetRoleId?: string | undefined;
  workspaceId: string;
}

interface ProfilePreviewContentProps {
  onCommitSelect(commitId: string): void;
  onRestoreCommit(targetRoleId: string, version: ProfilePreviewVersionTimelineItem): Promise<boolean>;
  onTargetRoleChange(targetRoleId: string): void;
  restoreState: ProfilePreviewRestoreState;
  state: ProfilePreviewViewState;
  workspaceId: string;
}

type ProfilePreviewRestoreState =
  | { status: "idle" }
  | { status: "restoring" }
  | { status: "success"; commitNumber: number }
  | { status: "error"; error: ProfilePreviewApiErrorState };

// Renders the stateful Profile Preview page inside the workspace shell.
export function ProfilePreviewPage({ workspaceId, initialTargetRoleId, initialCommitId }: ProfilePreviewPageProps): ReactNode {
  const [viewState, setViewState] = useState<ProfilePreviewViewState>({ status: "loading" });
  const [targetRoleId, setTargetRoleId] = useState(initialTargetRoleId);
  const [commitId, setCommitId] = useState(initialCommitId);
  const [refreshKey, setRefreshKey] = useState(0);
  const [restoreState, setRestoreState] = useState<ProfilePreviewRestoreState>({ status: "idle" });

  useEffect(() => {
    let cancelled = false;
    const params: LoadProfilePreviewParams = {};
    if (targetRoleId !== undefined) {
      params.targetRoleId = targetRoleId;
    }
    if (commitId !== undefined) {
      params.commitId = commitId;
    }

    setViewState({ status: "loading" });
    void loadProfilePreview(workspaceId, params).then((nextState) => {
      if (!cancelled) {
        setViewState(nextState);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [commitId, refreshKey, targetRoleId, workspaceId]);

  // Reloads preview state for the selected target role and defaults to the active commit.
  function handleTargetRoleChange(nextTargetRoleId: string): void {
    setTargetRoleId(nextTargetRoleId);
    setCommitId(undefined);
    setRestoreState({ status: "idle" });
  }

  // Loads a historical version without moving the active head.
  function handleCommitSelect(nextCommitId: string): void {
    setCommitId(nextCommitId);
    setRestoreState({ status: "idle" });
  }

  // Restores the active head through Product API and then refreshes active preview state.
  async function handleRestoreCommit(targetRoleIdToRestore: string, version: ProfilePreviewVersionTimelineItem): Promise<boolean> {
    setRestoreState({ status: "restoring" });
    const result = await restoreProfilePreviewHead(workspaceId, {
      workspaceId,
      targetRoleId: targetRoleIdToRestore,
      toCommitId: version.personaCommitId,
      requestedBy: "user"
    });
    if (isProfilePreviewApiErrorState(result)) {
      setRestoreState({ status: "error", error: result });
      return false;
    }

    setTargetRoleId(targetRoleIdToRestore);
    setCommitId(undefined);
    setRestoreState({ status: "success", commitNumber: version.commitNumber });
    setRefreshKey((current) => current + 1);
    return true;
  }

  return (
    <AppShell activeRoute="profilePreview" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Profile Preview
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Inspect the active five-domain PersonaDocument for a target role.
          </Typography>
        </Stack>

        <ProfilePreviewContent
          onCommitSelect={handleCommitSelect}
          onRestoreCommit={handleRestoreCommit}
          onTargetRoleChange={handleTargetRoleChange}
          restoreState={restoreState}
          state={viewState}
          workspaceId={workspaceId}
        />
      </Stack>
    </AppShell>
  );
}

// Narrows Profile Preview restore results to typed API errors.
function isProfilePreviewApiErrorState(result: RestoreProfilePreviewHeadResult): result is ProfilePreviewApiErrorState {
  return "status" in result && result.status === "error";
}

// Renders loading, error, empty, and data-ready Profile Preview states.
export function ProfilePreviewContent({
  state,
  workspaceId,
  onTargetRoleChange,
  onCommitSelect,
  onRestoreCommit,
  restoreState
}: ProfilePreviewContentProps): ReactNode {
  if (state.status === "loading") {
    return (
      <Card>
        <CardContent>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <CircularProgress size={20} />
            <Typography>Loading profile preview</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  if (state.status === "error") {
    return <ProfilePreviewErrorState error={state} />;
  }

  return (
    <ProfilePreviewReadyContent
      onCommitSelect={onCommitSelect}
      onRestoreCommit={onRestoreCommit}
      onTargetRoleChange={onTargetRoleChange}
      preview={state.preview}
      restoreState={restoreState}
      workspaceId={workspaceId}
    />
  );
}

// Renders a typed API error envelope for Profile Preview failures.
function ProfilePreviewErrorState({ error }: { error: ProfilePreviewApiErrorState }): ReactNode {
  return (
    <Alert severity="error">
      <Typography component="p" sx={{ fontWeight: 800 }}>
        {error.errorCode}
      </Typography>
      <Typography component="p">{error.message}</Typography>
    </Alert>
  );
}

// Renders the selector, empty states, metadata, and five-domain dashboard.
function ProfilePreviewReadyContent({
  preview,
  workspaceId,
  onTargetRoleChange,
  onCommitSelect,
  onRestoreCommit,
  restoreState
}: {
  onCommitSelect(commitId: string): void;
  onRestoreCommit(targetRoleId: string, version: ProfilePreviewVersionTimelineItem): Promise<boolean>;
  onTargetRoleChange(targetRoleId: string): void;
  preview: ProfilePreviewResponse;
  restoreState: ProfilePreviewRestoreState;
  workspaceId: string;
}): ReactNode {
  const selectedTargetRole = useMemo(
    () => preview.targetRoles.find((role) => role.id === preview.selectedTargetRoleId),
    [preview.selectedTargetRoleId, preview.targetRoles]
  );

  if (preview.targetRoles.length === 0) {
    return (
      <ProfilePreviewEmptyState
        body="No target roles are available for this workspace."
        title="No target roles"
        workspaceId={workspaceId}
      />
    );
  }

  return (
    <Stack spacing={2}>
      <ProfilePreviewTargetSelector
        onTargetRoleChange={onTargetRoleChange}
        selectedTargetRoleId={preview.selectedTargetRoleId}
        targetRoles={preview.targetRoles}
      />

      {restoreState.status === "error" ? (
        <Alert severity="error">
          <Typography component="p" sx={{ fontWeight: 800 }}>
            {restoreState.error.errorCode}
          </Typography>
          <Typography component="p">{restoreState.error.message}</Typography>
        </Alert>
      ) : null}

      {restoreState.status === "success" ? (
        <Alert severity="success">Version #{restoreState.commitNumber} is now the active Persona version.</Alert>
      ) : null}

      {preview.personaDocument === undefined || preview.activeCommit === undefined ? (
        <ProfilePreviewEmptyState
          body={emptyStateBody(preview.emptyStateReason)}
          title={emptyStateTitle(preview.emptyStateReason)}
          workspaceId={workspaceId}
        />
      ) : (
        <>
          <ProfilePreviewCommitCard
            preview={preview}
            selectedTargetRole={selectedTargetRole}
            workspaceId={workspaceId}
          />
          <ProfilePreviewVersionTimelineCard
            isRestoring={restoreState.status === "restoring"}
            onCommitSelect={onCommitSelect}
            onRestoreCommit={onRestoreCommit}
            selectedTargetRole={selectedTargetRole}
            versionTimeline={preview.versionTimeline ?? []}
          />
          <ProfilePreviewDomainGrid
            personaDocument={preview.personaDocument}
            roleDisplayNames={preview.roleDisplayNames}
          />
        </>
      )}
    </Stack>
  );
}

// Renders the target selector from backend-owned target role rows.
function ProfilePreviewTargetSelector({
  targetRoles,
  selectedTargetRoleId,
  onTargetRoleChange
}: {
  onTargetRoleChange(targetRoleId: string): void;
  selectedTargetRoleId?: string | undefined;
  targetRoles: readonly ProfilePreviewTargetRole[];
}): ReactNode {
  const selectValue = selectedTargetRoleId ?? targetRoles[0]?.id ?? "";

  // Handles target role changes without introducing free-form profile selection state.
  function handleChange(event: SelectChangeEvent<string>): void {
    onTargetRoleChange(event.target.value);
  }

  return (
    <Card>
      <CardContent>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ alignItems: { xs: "stretch", md: "center" } }}>
          <FormControl fullWidth size="small" sx={{ maxWidth: { md: 420 } }}>
            <InputLabel id="profile-preview-target-label">Target role</InputLabel>
            <Select
              label="Target role"
              labelId="profile-preview-target-label"
              onChange={handleChange}
              value={selectValue}
            >
              {targetRoles.map((role) => (
                <MenuItem key={role.id} value={role.id}>
                  {role.displayName}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
            {targetRoles.map((role) => (
              <Chip
                color={role.hasActivePersonaDocument ? "success" : "default"}
                key={role.id}
                label={`${role.displayName}: ${role.hasActivePersonaDocument ? "active version" : "no active version"}`}
                size="small"
              />
            ))}
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders an empty-state card with a build CTA.
function ProfilePreviewEmptyState({ title, body, workspaceId }: { body: string; title: string; workspaceId: string }): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Alert severity="info">
            <Typography component="p" sx={{ fontWeight: 800 }}>
              {title}
            </Typography>
            <Typography component="p">{body}</Typography>
          </Alert>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25}>
            <Button
              LinkComponent={Link}
              endIcon={<ArrowForwardIcon />}
              href={`/workspaces/${encodeURIComponent(workspaceId)}/profile/build`}
              variant="contained"
            >
              Open Profile Build
            </Button>
            <Button
              LinkComponent={Link}
              endIcon={<ArrowForwardIcon />}
              href={`/workspaces/${encodeURIComponent(workspaceId)}/roles`}
              variant="outlined"
            >
              Open Roles
            </Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders active commit metadata without exposing source text.
function ProfilePreviewCommitCard({
  preview,
  selectedTargetRole,
  workspaceId
}: {
  preview: ProfilePreviewResponse;
  selectedTargetRole: ProfilePreviewTargetRole | undefined;
  workspaceId: string;
}): ReactNode {
  const activeCommit = preview.activeCommit;
  if (activeCommit === undefined) {
    return null;
  }
  const isActiveCommit = activeCommit.personaCommitId === selectedTargetRole?.activeCommitId;

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Stack
            direction={{ xs: "column", md: "row" }}
            spacing={1.25}
            sx={{ alignItems: { xs: "flex-start", md: "center" }, justifyContent: "space-between" }}
          >
            <Box>
              <Typography component="h3" variant="h2">
                {selectedTargetRole?.displayName ?? "Selected target"}
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>
                {isActiveCommit ? "Active PersonaDocument version for this target role." : "Historical PersonaDocument version for this target role."}
              </Typography>
            </Box>
            <Button
              LinkComponent={Link}
              endIcon={<ArrowForwardIcon />}
              href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`}
              variant="outlined"
            >
              Open Trace
            </Button>
          </Stack>
          <Divider />
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
            <Chip color="primary" label={`Version #${activeCommit.commitNumber}`} size="small" />
            <Chip color={isActiveCommit ? "success" : "default"} label={isActiveCommit ? "Active version" : "Historical version"} size="small" />
            <Chip label={`Created ${formatIsoDateTime(activeCommit.createdAt)}`} size="small" />
            {activeCommit.sourceDocumentCount === undefined ? null : (
              <Chip label={`${activeCommit.sourceDocumentCount} source document(s)`} size="small" />
            )}
          </Stack>
          {activeCommit.changedSections === undefined || activeCommit.changedSections.length === 0 ? null : (
            <Typography sx={{ color: "text.secondary" }}>
              Changed sections: {activeCommit.changedSections.join(", ")}
            </Typography>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders historical and active version choices for one target role.
function ProfilePreviewVersionTimelineCard({
  versionTimeline,
  selectedTargetRole,
  onCommitSelect,
  onRestoreCommit,
  isRestoring
}: {
  isRestoring: boolean;
  onCommitSelect(commitId: string): void;
  onRestoreCommit(targetRoleId: string, version: ProfilePreviewVersionTimelineItem): Promise<boolean>;
  selectedTargetRole: ProfilePreviewTargetRole | undefined;
  versionTimeline: readonly ProfilePreviewVersionTimelineItem[];
}): ReactNode {
  const [pendingRestoreVersion, setPendingRestoreVersion] = useState<ProfilePreviewVersionTimelineItem>();
  if (selectedTargetRole === undefined || versionTimeline.length === 0) {
    return null;
  }

  // Confirms a restore request and closes the dialog only after the Product API succeeds.
  async function handleConfirmRestore(): Promise<void> {
    if (pendingRestoreVersion === undefined || selectedTargetRole === undefined) {
      return;
    }

    const didRestore = await onRestoreCommit(selectedTargetRole.id, pendingRestoreVersion);
    if (didRestore) {
      setPendingRestoreVersion(undefined);
    }
  }

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Stack spacing={0.5}>
            <Typography component="h3" variant="h2">
              Version timeline
            </Typography>
            <Typography sx={{ color: "text.secondary" }}>
              Active and historical Persona versions for this target. Restore moves only the active pointer.
            </Typography>
          </Stack>
          <List disablePadding>
            {versionTimeline.map((version) => (
              <ListItem
                disableGutters
                key={version.personaCommitId}
                sx={{
                  alignItems: "flex-start",
                  borderTop: 1,
                  borderColor: "divider",
                  gap: 1,
                  py: 1.25
                }}
              >
                <ListItemText
                  primary={`Version #${version.commitNumber}`}
                  secondary={versionTimelineSecondaryText(version)}
                  slotProps={{
                    primary: { sx: { fontWeight: 900 } },
                    secondary: { sx: { overflowWrap: "anywhere" } }
                  }}
                />
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { xs: "stretch", sm: "center" }, flexShrink: 0 }}>
                  <Chip color={version.isActive ? "success" : "default"} label={version.isActive ? "Active version" : "Historical version"} size="small" />
                  {version.isSelected ? <Chip color="primary" label="Previewing" size="small" /> : null}
                  <Button
                    disabled={version.isSelected}
                    onClick={() => onCommitSelect(version.personaCommitId)}
                    size="small"
                    variant="outlined"
                  >
                    Preview version
                  </Button>
                  <Button
                    color="warning"
                    disabled={version.isActive || isRestoring}
                    onClick={() => setPendingRestoreVersion(version)}
                    size="small"
                    startIcon={<RestoreIcon />}
                    variant="outlined"
                  >
                    Restore version
                  </Button>
                </Stack>
              </ListItem>
            ))}
          </List>
        </Stack>
      </CardContent>
      <RestorePersonaVersionDialog
        commitNumber={pendingRestoreVersion?.commitNumber}
        isRestoring={isRestoring}
        onClose={() => {
          if (!isRestoring) {
            setPendingRestoreVersion(undefined);
          }
        }}
        onConfirm={() => {
          void handleConfirmRestore();
        }}
        open={pendingRestoreVersion !== undefined}
      />
    </Card>
  );
}

// Renders the destructive confirmation copy for safe Persona head restore.
export function RestorePersonaVersionDialog({
  open,
  commitNumber,
  disablePortalForServerRender,
  isRestoring,
  onClose,
  onConfirm
}: {
  commitNumber?: number | undefined;
  disablePortalForServerRender?: boolean | undefined;
  isRestoring: boolean;
  onClose(): void;
  onConfirm(): void;
  open: boolean;
}): ReactNode {
  return (
    <Dialog
      aria-describedby="restore-persona-version-description"
      aria-labelledby="restore-persona-version-title"
      disablePortal={disablePortalForServerRender}
      onClose={isRestoring ? undefined : onClose}
      open={open}
      role="alertdialog"
    >
      <DialogTitle id="restore-persona-version-title">Restore version #{commitNumber ?? "selected"}?</DialogTitle>
      <DialogContent>
        <DialogContentText id="restore-persona-version-description">
          Restore selects a historical Persona version as active. Existing versions remain. Restore does not recover discarded source files or create a new
          memory version.
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button disabled={isRestoring} onClick={onClose}>
          Cancel
        </Button>
        <Button color="warning" disabled={isRestoring} onClick={onConfirm} startIcon={<RestoreIcon />} variant="contained">
          {isRestoring ? "Restoring" : "Restore version"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Renders the five PersonaDocument dashboard domain areas.
function ProfilePreviewDomainGrid({
  personaDocument,
  roleDisplayNames
}: {
  personaDocument: PersonaDocument;
  roleDisplayNames: Record<string, string>;
}): ReactNode {
  const ownerName = roleDisplayNames[personaDocument.targetRoleId] ?? personaDocument.targetRoleId;

  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, lg: 6 }}>
        <ProfilePreviewDomainCard title="Role & Identity">
          <DomainSummary summary={personaDocument.roleProfile.summary} />
          <FactList emptyText="No identity facts recorded." facts={personaDocument.roleProfile.identityFacts} title="Identity facts" />
          <PatternList
            emptyText="No values or motivations recorded."
            patterns={personaDocument.roleProfile.valuesAndMotivations}
            title="Values and motivations"
          />
          <PatternList
            emptyText="No preferences or boundaries recorded."
            patterns={personaDocument.roleProfile.preferencesAndBoundaries}
            title="Preferences and boundaries"
          />
        </ProfilePreviewDomainCard>
      </Grid>
      <Grid size={{ xs: 12, lg: 6 }}>
        <ProfilePreviewDomainCard title="Dialogue Style">
          <DomainSummary summary={personaDocument.dialogueStyleProfile.summary} />
          <PatternList emptyText="No tone patterns recorded." patterns={personaDocument.dialogueStyleProfile.tonePatterns} title="Tone" />
          <PatternList
            emptyText="No expression patterns recorded."
            patterns={personaDocument.dialogueStyleProfile.expressionPatterns}
            title="Expression"
          />
          <PatternList
            emptyText="No repair or boundary patterns recorded."
            patterns={personaDocument.dialogueStyleProfile.repairAndBoundaryPatterns}
            title="Repair and boundaries"
          />
        </ProfilePreviewDomainCard>
      </Grid>
      <Grid size={{ xs: 12, lg: 6 }}>
        <ProfilePreviewDomainCard title="Decision Logic">
          <DomainSummary summary={personaDocument.decisionActionProfile.summary} />
          <PatternList emptyText="No goal patterns recorded." patterns={personaDocument.decisionActionProfile.goalPatterns} title="Goals" />
          <PatternList
            emptyText="No tradeoff patterns recorded."
            patterns={personaDocument.decisionActionProfile.tradeoffPatterns}
            title="Tradeoffs"
          />
          <PatternList
            emptyText="No risk or evidence patterns recorded."
            patterns={personaDocument.decisionActionProfile.riskAndEvidencePatterns}
            title="Risk and evidence"
          />
        </ProfilePreviewDomainCard>
      </Grid>
      <Grid size={{ xs: 12, lg: 6 }}>
        <ProfilePreviewDomainCard title="Relationships">
          <RelationshipList
            emptyText="No relationship memory recorded."
            ownerName={ownerName}
            relationshipMemories={personaDocument.relationshipMemories}
            roleDisplayNames={roleDisplayNames}
          />
        </ProfilePreviewDomainCard>
      </Grid>
      <Grid size={{ xs: 12 }}>
        <ProfilePreviewDomainCard title="Topics">
          <TopicList emptyText="No topic memory recorded." topicMemories={personaDocument.topicMemories} />
        </ProfilePreviewDomainCard>
      </Grid>
    </Grid>
  );
}

// Renders one dashboard card for a PersonaDocument domain.
function ProfilePreviewDomainCard({ title, children }: { children: ReactNode; title: string }): ReactNode {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h3" variant="h2">
            {title}
          </Typography>
          {children}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders the domain summary line.
function DomainSummary({ summary }: { summary: string }): ReactNode {
  return <Typography sx={{ color: "text.secondary" }}>{summary}</Typography>;
}

// Renders fact statements without source summaries or evidence quotes.
function FactList({ title, facts, emptyText }: { emptyText: string; facts: readonly ProfileFact[]; title: string }): ReactNode {
  return (
    <Stack spacing={0.75}>
      <Typography sx={{ fontWeight: 800 }}>{title}</Typography>
      {facts.length === 0 ? (
        <Typography sx={{ color: "text.secondary" }}>{emptyText}</Typography>
      ) : (
        <List dense disablePadding>
          {facts.map((fact) => (
            <ListItem disableGutters key={fact.factId}>
              <ListItemText primary={fact.statement} />
            </ListItem>
          ))}
        </List>
      )}
    </Stack>
  );
}

// Renders pattern summaries and limits without examples or raw source text.
function PatternList({ title, patterns, emptyText }: { emptyText: string; patterns: readonly ProfilePattern[]; title: string }): ReactNode {
  return (
    <Stack spacing={0.75}>
      <Typography sx={{ fontWeight: 800 }}>{title}</Typography>
      {patterns.length === 0 ? (
        <Typography sx={{ color: "text.secondary" }}>{emptyText}</Typography>
      ) : (
        <List dense disablePadding>
          {patterns.map((pattern) => (
            <ListItem disableGutters key={pattern.patternId}>
              <ListItemText
                primary={pattern.summary}
                secondary={pattern.limits === undefined || pattern.limits.length === 0 ? undefined : `Limits: ${pattern.limits.join("; ")}`}
              />
            </ListItem>
          ))}
        </List>
      )}
    </Stack>
  );
}

// Renders directed relationship memories from owner target to counterpart.
function RelationshipList({
  relationshipMemories,
  roleDisplayNames,
  ownerName,
  emptyText
}: {
  emptyText: string;
  ownerName: string;
  relationshipMemories: readonly RelationshipMemory[];
  roleDisplayNames: Record<string, string>;
}): ReactNode {
  if (relationshipMemories.length === 0) {
    return <Typography sx={{ color: "text.secondary" }}>{emptyText}</Typography>;
  }

  return (
    <Stack spacing={1.25}>
      {relationshipMemories.map((memory) => {
        const counterpartName = roleDisplayNames[memory.counterpartRoleId] ?? memory.counterpartRoleId;

        return (
          <Box key={memory.counterpartRoleId}>
            <Typography sx={{ fontWeight: 800 }}>
              {ownerName} -&gt; {counterpartName}
            </Typography>
            <Typography sx={{ color: "text.secondary" }}>{memory.summary}</Typography>
            <FactList emptyText="No counterpart facts recorded." facts={memory.knownFactsAboutCounterpart} title="Known facts" />
            <PatternList emptyText="No interaction patterns recorded." patterns={memory.interactionPatterns} title="Interaction patterns" />
            <PatternList emptyText="No relationship boundaries recorded." patterns={memory.relationshipBoundaries} title="Boundaries" />
          </Box>
        );
      })}
    </Stack>
  );
}

// Renders topic memory summaries.
function TopicList({ topicMemories, emptyText }: { emptyText: string; topicMemories: readonly TopicMemory[] }): ReactNode {
  if (topicMemories.length === 0) {
    return <Typography sx={{ color: "text.secondary" }}>{emptyText}</Typography>;
  }

  return (
    <Stack spacing={1.25}>
      {topicMemories.map((memory) => (
        <Box key={memory.topicKey}>
          <Typography sx={{ fontWeight: 800 }}>{memory.normalizedTopic}</Typography>
          <Typography sx={{ color: "text.secondary" }}>{memory.summary}</Typography>
          <PatternList emptyText="No stance or preference recorded." patterns={memory.stanceOrPreference} title="Stance or preference" />
          <PatternList emptyText="No ongoing threads recorded." patterns={memory.ongoingThreads} title="Ongoing threads" />
        </Box>
      ))}
    </Stack>
  );
}

// Returns an empty-state title for a preview reason.
function emptyStateTitle(reason: ProfilePreviewResponse["emptyStateReason"]): string {
  if (reason === "target_not_found") {
    return "Target role not found";
  }
  if (reason === "commit_not_found") {
    return "PersonaDocument commit not found";
  }

  return "No active PersonaDocument";
}

// Returns an empty-state body for a preview reason.
function emptyStateBody(reason: ProfilePreviewResponse["emptyStateReason"]): string {
  if (reason === "target_not_found") {
    return "Selected role is not a target role for this workspace.";
  }
  if (reason === "commit_not_found") {
    return "The requested PersonaDocument commit could not be found for this target.";
  }

  return "Run Profile Build after importing and binding source speakers to create an active PersonaDocument.";
}

// Formats one version timeline row without exposing commit ids or source manifests.
function versionTimelineSecondaryText(version: ProfilePreviewVersionTimelineItem): string {
  const parts = [`Created ${formatIsoDateTime(version.createdAt)}`];
  if (version.sourceDocumentCount !== undefined) {
    parts.push(`${version.sourceDocumentCount} source document${version.sourceDocumentCount === 1 ? "" : "s"}`);
  }
  if (version.changedSections !== undefined && version.changedSections.length > 0) {
    parts.push(`Changed ${version.changedSections.join(", ")}`);
  }

  return parts.join(" | ");
}

// Formats an ISO datetime deterministically without locale-dependent rendering.
function formatIsoDateTime(value: string): string {
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}
