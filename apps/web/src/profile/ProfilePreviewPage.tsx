// Client-rendered Profile Preview dashboard backed by active PersonaDocument read models.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import RestoreIcon from "@mui/icons-material/Restore";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { profileBuildDomainMetadataMap, profileSectionSchema } from "@persona-memory/contracts";
import type {
  DecisionRecord,
  PersonaDocument,
  ProfileBuildSectionStatus,
  ProfileFact,
  ProfilePattern,
  ProfilePreviewResponse,
  ProfilePreviewTargetRole,
  ProfilePreviewVersionTimelineItem,
  RelationshipMemory,
  RelationshipMemoryEntry,
  TopicMemory,
  TopicMemoryEntry
} from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
import { BoundedScrollPane } from "../shell/BoundedScrollPane";
import { ExpandableListSection } from "../shell/ExpandableListSection";
import { PageScrollShell } from "../shell/PageScrollShell";
import { ScrollFillPane } from "../shell/ScrollFillPane";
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
  expandListsForServerRender?: boolean;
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

const previewListDisplayLimit = 10;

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
      <PageScrollShell
        header={
          <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
            Profile Preview
          </Typography>
        }
        screenLabel="Profile Preview"
      >
        <ProfilePreviewContent
          onCommitSelect={handleCommitSelect}
          onRestoreCommit={handleRestoreCommit}
          onTargetRoleChange={handleTargetRoleChange}
          restoreState={restoreState}
          state={viewState}
          workspaceId={workspaceId}
        />
      </PageScrollShell>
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
  restoreState,
  expandListsForServerRender = false
}: ProfilePreviewContentProps): ReactNode {
  if (state.status === "loading") {
    return (
      <Box sx={{ ...glassPanelSx, mt: 3 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <CircularProgress size={20} />
          <Typography>Loading profile preview</Typography>
        </Stack>
      </Box>
    );
  }

  if (state.status === "error") {
    return <ProfilePreviewErrorState error={state} />;
  }

  return (
    <ProfilePreviewReadyContent
      expandListsForServerRender={expandListsForServerRender}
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
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(248, 113, 113, 0.34)", mt: 3 }}>
      <Alert severity="error" sx={{ bgcolor: "transparent" }}>
        <Typography component="p" sx={{ fontWeight: 800 }}>
          {error.errorCode}
        </Typography>
        <Typography component="p">{error.message}</Typography>
      </Alert>
    </Box>
  );
}

// Renders the selector, empty states, metadata, and five-domain dashboard.
function ProfilePreviewReadyContent({
  preview,
  workspaceId,
  onTargetRoleChange,
  onCommitSelect,
  onRestoreCommit,
  restoreState,
  expandListsForServerRender = false
}: {
  expandListsForServerRender?: boolean;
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
  const isHistorical =
    preview.activeCommit !== undefined &&
    selectedTargetRole?.activeCommitId !== undefined &&
    preview.activeCommit.personaCommitId !== selectedTargetRole.activeCommitId;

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
    <Stack spacing={{ xs: 2.25, lg: 1.5 }} sx={{ height: { xs: "auto", lg: "100%" }, minHeight: 0, overflow: { xs: "visible", lg: "hidden" } }}>
      <Box sx={{ flexShrink: 0 }}>
        <ProfilePreviewTargetSelector
          onTargetRoleChange={onTargetRoleChange}
          selectedTargetRoleId={preview.selectedTargetRoleId}
          targetRoles={preview.targetRoles}
        />
      </Box>

      {restoreState.status === "error" ? (
        <Alert severity="error" sx={{ bgcolor: "transparent", border: "1px solid rgba(248, 113, 113, 0.34)", borderRadius: 2 }}>
          <Typography component="p" sx={{ fontWeight: 800 }}>
            {restoreState.error.errorCode}
          </Typography>
          <Typography component="p">{restoreState.error.message}</Typography>
        </Alert>
      ) : null}

      {restoreState.status === "success" ? (
        <Box sx={{ ...noticePanelSx, borderColor: "rgba(45, 212, 191, 0.34)", color: "#5eead4" }}>
          Version #{restoreState.commitNumber} is now the active Persona version.
        </Box>
      ) : null}

      {preview.personaDocument === undefined || preview.activeCommit === undefined ? (
        <ProfilePreviewEmptyState
          body={emptyStateBody(preview.emptyStateReason)}
          title={emptyStateTitle(preview.emptyStateReason)}
          workspaceId={workspaceId}
        />
      ) : (
        <>
          {isHistorical ? (
            <HistoricalVersionBanner
              activeCommitNumber={selectedTargetRole?.activeCommitNumber}
              selectedCommitNumber={preview.activeCommit.commitNumber}
            />
          ) : null}
          <Grid container spacing={2.25} sx={{ alignItems: { xs: "flex-start", lg: "stretch" }, flex: { lg: 1 }, minHeight: 0 }}>
            <Grid size={{ xs: 12, lg: 8 }} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
              <Stack spacing={{ xs: 2.25, lg: 1.5 }} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
                <Box sx={{ flexShrink: 0 }}>
                  <ProfilePreviewCommitCard
                    isHistorical={isHistorical}
                    preview={preview}
                    selectedTargetRole={selectedTargetRole}
                    workspaceId={workspaceId}
                  />
                </Box>
                <Box sx={{ flexShrink: 0 }}>
                  <ProfilePreviewDomainStatusBadges noEvidenceReasons={preview.noEvidenceReasons} sectionStatuses={preview.sectionStatuses} />
                </Box>
                <ScrollFillPane dataTestId="profile-preview-domain-scroll" fillMode="flex">
                  <ProfilePreviewDomainAccordionList
                    personaDocument={preview.personaDocument}
                    roleDisplayNames={preview.roleDisplayNames}
                  />
                </ScrollFillPane>
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, lg: 4 }} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
              <ScrollFillPane as="stack" dataTestId="profile-preview-side-column" spacing={2.25}>
                <ProfilePreviewVersionTimelineCard
                  expandListsForServerRender={expandListsForServerRender}
                  isRestoring={restoreState.status === "restoring"}
                  onCommitSelect={onCommitSelect}
                  onRestoreCommit={onRestoreCommit}
                  selectedTargetRole={selectedTargetRole}
                  versionTimeline={preview.versionTimeline ?? []}
                />
                <PreviewReadModelPanel activeCommit={preview.activeCommit} workspaceId={workspaceId} />
              </ScrollFillPane>
            </Grid>
          </Grid>
        </>
      )}
    </Stack>
  );
}

// Renders active commit metadata without exposing source text.
function ProfilePreviewCommitCard({
  preview,
  selectedTargetRole,
  isHistorical,
  workspaceId
}: {
  isHistorical: boolean;
  preview: ProfilePreviewResponse;
  selectedTargetRole: ProfilePreviewTargetRole | undefined;
  workspaceId: string;
}): ReactNode {
  const activeCommit = preview.activeCommit;
  if (activeCommit === undefined) {
    return null;
  }
  const isActiveCommit = !isHistorical;
  const displayName = selectedTargetRole?.displayName ?? "Selected target";

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(129, 140, 248, 0.32)", p: { xs: 2, md: 2.35 } }}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.6} sx={{ alignItems: { xs: "flex-start", md: "center" } }}>
        <Box sx={{ ...targetAvatarSx(true), height: 58, width: 58 }}>{initialsFromName(displayName)}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography component="h2" sx={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.35rem", fontWeight: 900 }}>
            {displayName}
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.55, mt: 0.35 }}>
            Active Persona memory · version #{activeCommit.commitNumber} · updated {formatIsoDateTime(activeCommit.createdAt)}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <Chip label={isActiveCommit ? "Active profile" : "Historical preview"} size="small" sx={isActiveCommit ? successChipSx : warningChipSx} />
          <Button
            LinkComponent={Link}
            endIcon={<ArrowForwardIcon />}
            href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`}
            size="small"
            variant="outlined"
          >
            Open Trace
          </Button>
        </Stack>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", mt: 1.6 }}>
        <Chip label={`Version #${activeCommit.commitNumber}`} size="small" sx={infoChipSx} />
        <Chip label={isActiveCommit ? "Head points here" : "Head points elsewhere"} size="small" sx={isActiveCommit ? successChipSx : warningChipSx} />
        {activeCommit.sourceDocumentCount === undefined ? null : (
          <Chip label={`${activeCommit.sourceDocumentCount} source document(s)`} size="small" sx={neutralChipSx} />
        )}
        {activeCommit.changedSections === undefined || activeCommit.changedSections.length === 0 ? null : (
          <Chip label={`${activeCommit.changedSections.length} changed section(s)`} size="small" sx={neutralChipSx} />
        )}
      </Stack>
    </Box>
  );
}

// Renders the five-domain tri-state extraction badges for the previewed version (B6b). Each domain shows
// exactly one of: 有内容 (extracted), 无证据 (empty_no_evidence, with the persisted noEvidenceReason as a
// native tooltip so no popper/id is emitted into the initial render), 抽取失败 (failed_provider|failed_validation),
// or the neutral 未构建 fallback when the previewed commit has no per-section outcome. Domains render in the
// canonical profileSectionSchema order with labels from profileBuildDomainMetadataMap; fully SSR-stable.
function ProfilePreviewDomainStatusBadges({
  sectionStatuses,
  noEvidenceReasons
}: {
  noEvidenceReasons: ProfilePreviewResponse["noEvidenceReasons"];
  sectionStatuses: ProfilePreviewResponse["sectionStatuses"];
}): ReactNode {
  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(34, 211, 238, 0.24)", p: { xs: 1.6, md: 1.8 } }}>
      <Stack spacing={1.2}>
        <Typography component="h3" data-testid="preview-domain-status-title" sx={panelEyebrowSx}>
          Domain extraction status
        </Typography>
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
          {profileSectionSchema.options.map((section) => {
            const status = sectionStatuses?.[section];
            const badge = resolveDomainStatusBadge(status);
            const reason = status === "empty_no_evidence" ? noEvidenceReasons?.[section] : undefined;

            return (
              <Chip
                data-testid={`preview-domain-status-${section}`}
                key={section}
                label={`${profileBuildDomainMetadataMap[section].label}: ${badge.text}`}
                size="small"
                sx={badge.sx}
                {...(reason === undefined ? {} : { title: reason })}
              />
            );
          })}
        </Stack>
      </Stack>
    </Box>
  );
}

// Maps one persisted per-section extraction status to its tri-state badge text and chip styling. An
// absent status (never attempted, short-circuited, or a commit not tied to a run) is the neutral 未构建
// fallback so the row renders for every previewed version without crashing.
function resolveDomainStatusBadge(status: ProfileBuildSectionStatus | undefined): { sx: { bgcolor: string; color: string }; text: string } {
  if (status === "extracted") {
    return { sx: successChipSx, text: "有内容" };
  }
  if (status === "empty_no_evidence") {
    return { sx: warningChipSx, text: "无证据" };
  }
  if (status === "failed_provider" || status === "failed_validation") {
    return { sx: dangerChipSx, text: "抽取失败" };
  }

  return { sx: neutralChipSx, text: "未构建" };
}

// Renders the five PersonaDocument dashboard domain areas as Observatory accordions.
function ProfilePreviewDomainAccordionList({
  personaDocument,
  roleDisplayNames
}: {
  personaDocument: PersonaDocument;
  roleDisplayNames: Record<string, string>;
}): ReactNode {
  const ownerName = roleDisplayNames[personaDocument.targetRoleId] ?? personaDocument.targetRoleId;
  const domains: { children: ReactNode; key: string; summary: string; title: string }[] = [
    {
      key: "role",
      title: "Role Profile",
      summary: personaDocument.roleProfile.summary,
      children: (
        <>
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
        </>
      )
    },
    {
      key: "dialogue",
      title: "Dialogue Style",
      summary: personaDocument.dialogueStyleProfile.summary,
      children: (
        <>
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
        </>
      )
    },
    {
      key: "decision",
      title: "Decision / Action",
      summary: personaDocument.decisionActionProfile.currentSummary,
      children: <DecisionRecordList emptyText="No decision records recorded." records={personaDocument.decisionActionProfile.records} />
    },
    {
      key: "relationships",
      title: "Relationship Memory",
      summary:
        personaDocument.relationshipMemories.length === 0
          ? "No relationship memory recorded."
          : `${personaDocument.relationshipMemories.length} relationship memory set(s) recorded.`,
      children: (
        <RelationshipList
          emptyText="No relationship memory recorded."
          ownerName={ownerName}
          relationshipMemories={personaDocument.relationshipMemories}
          roleDisplayNames={roleDisplayNames}
        />
      )
    },
    {
      key: "topics",
      title: "Topic Memory",
      summary:
        personaDocument.topicMemories.length === 0
          ? "No topic memory recorded."
          : `${personaDocument.topicMemories.length} topic memory set(s) recorded.`,
      children: <TopicList emptyText="No topic memory recorded." topicMemories={personaDocument.topicMemories} />
    }
  ];

  return (
    <Stack spacing={{ xs: 1.2, lg: 0.8 }}>
      {domains.map((domain) => (
        <MemoryDomainAccordion
          defaultExpanded={false}
          key={domain.key}
          summary={domain.summary}
          title={domain.title}
        >
          {domain.children}
        </MemoryDomainAccordion>
      ))}
    </Stack>
  );
}

// Renders one accordion section for a PersonaDocument domain.
function MemoryDomainAccordion({
  children,
  defaultExpanded,
  summary,
  title
}: {
  children: ReactNode;
  defaultExpanded: boolean;
  summary: string;
  title: string;
}): ReactNode {
  return (
    <Accordion defaultExpanded={defaultExpanded} disableGutters slotProps={{ heading: { component: "h3" } }} sx={domainAccordionSx}>
      <AccordionSummary
        aria-controls={`${title.replace(/\W+/g, "-").toLowerCase()}-content`}
        expandIcon={<ExpandMoreIcon sx={{ color: "#67e8f9" }} />}
        id={`${title.replace(/\W+/g, "-").toLowerCase()}-header`}
        sx={{ minHeight: 52, px: { xs: 2, md: 2.35 }, "& .MuiAccordionSummary-content": { my: 0.75 } }}
      >
        <Stack spacing={0.3} sx={{ minWidth: 0, pr: 1 }}>
          <Typography sx={{ color: "#F5F7FB", fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.02rem", fontWeight: 900 }}>
            {title}
          </Typography>
          <Typography sx={{ color: "text.secondary", fontSize: "0.83rem", lineHeight: 1.5 }}>
            {summary}
          </Typography>
        </Stack>
      </AccordionSummary>
      <AccordionDetails
        sx={{
          borderTop: "1px solid rgba(255, 255, 255, 0.08)",
          maxHeight: { lg: "38vh" },
          overflowY: { lg: "auto" },
          px: { xs: 2, md: 2.35 },
          py: 1.8
        }}
      >
        <Stack spacing={1.35}>{children}</Stack>
      </AccordionDetails>
    </Accordion>
  );
}

// Renders the warning state for historical PersonaDocument previews.
function HistoricalVersionBanner({
  activeCommitNumber,
  selectedCommitNumber
}: {
  activeCommitNumber: number | undefined;
  selectedCommitNumber: number;
}): ReactNode {
  return (
    <Box sx={{ ...noticePanelSx, borderColor: "rgba(251, 191, 36, 0.34)", color: "#fcd34d" }}>
      Viewing historical version {selectedCommitNumber}. Active memory is version {activeCommitNumber ?? "unknown"}.
    </Box>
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

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(244, 114, 182, 0.28)", p: { xs: 1.6, md: 1.8 } }}>
      <Stack spacing={1.4}>
        <Typography component="h2" data-testid="preview-target-selector-title" sx={panelEyebrowSx}>
          Target role
        </Typography>
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1, maxHeight: { lg: 96 }, overflowY: { lg: "auto" }, pr: { lg: 0.5 } }}>
          {targetRoles.map((role) => {
            const isSelected = role.id === selectValue;
            const label = `${role.displayName}: ${role.hasActivePersonaDocument ? "active version" : "no active version"}`;

            return (
              <Button
                aria-pressed={isSelected}
                key={role.id}
                onClick={() => onTargetRoleChange(role.id)}
                sx={{
                  background: isSelected ? "rgba(244, 114, 182, 0.14)" : "rgba(255, 255, 255, 0.04)",
                  border: `1px solid ${isSelected ? "rgba(244, 114, 182, 0.45)" : "rgba(255, 255, 255, 0.10)"}`,
                  borderRadius: 999,
                  color: isSelected ? "#F5F7FB" : "#c7cede",
                  gap: 1,
                  justifyContent: "flex-start",
                  px: 1.2,
                  py: 0.75,
                  textTransform: "none"
                }}
                variant="text"
              >
                <Box sx={targetAvatarSx(role.hasActivePersonaDocument)}>{initialsFromName(role.displayName)}</Box>
                <Stack spacing={0} sx={{ alignItems: "flex-start" }}>
                  <Typography sx={{ fontSize: "0.8rem", fontWeight: 900, lineHeight: 1.2 }}>{role.displayName}</Typography>
                  <Typography sx={{ color: "#8a93a8", fontSize: "0.68rem", lineHeight: 1.2 }}>
                    {role.hasActivePersonaDocument ? `v${role.activeCommitNumber ?? "?"} active` : "No profile yet"}
                  </Typography>
                </Stack>
                <Box component="span" sx={visuallyHiddenSx}>
                  {label}
                </Box>
              </Button>
            );
          })}
        </Stack>
      </Stack>
    </Box>
  );
}

// Renders an empty-state card with a build CTA.
function ProfilePreviewEmptyState({ title, body, workspaceId }: { body: string; title: string; workspaceId: string }): ReactNode {
  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(244, 114, 182, 0.26)", mx: "auto", my: 6, maxWidth: 460, textAlign: "center" }}>
      <Stack spacing={1.8} sx={{ alignItems: "center" }}>
        <Box sx={{ ...targetAvatarSx(false), height: 60, width: 60 }}>PM</Box>
        <Box>
          <Typography component="h2" sx={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.15rem", fontWeight: 900 }}>
            {title}
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.7, mt: 1 }}>{body}</Typography>
        </Box>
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
    </Box>
  );
}

// Renders historical and active version choices for one target role.
function ProfilePreviewVersionTimelineCard({
  versionTimeline,
  selectedTargetRole,
  onCommitSelect,
  onRestoreCommit,
  isRestoring,
  expandListsForServerRender = false
}: {
  expandListsForServerRender?: boolean;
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

  const newestVersion = versionTimeline.find((version) => version.isActive) ?? versionTimeline[0];

  // Renders one version row; used by both the collapsed view and the expanded dialog.
  function renderVersionItem(version: ProfilePreviewVersionTimelineItem): ReactNode {
    return (
      <Box
        key={version.personaCommitId}
        sx={{
          ...nestedPanelSx,
          borderColor: version.isSelected ? "rgba(34, 211, 238, 0.32)" : "rgba(255, 255, 255, 0.08)"
        }}
      >
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
            <Typography sx={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 900 }}>Version #{version.commitNumber}</Typography>
            <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
              <Chip label={version.isActive ? "Active version" : "Historical version"} size="small" sx={version.isActive ? successChipSx : warningChipSx} />
              {version.isSelected ? <Chip label="Previewing" size="small" sx={infoChipSx} /> : null}
            </Stack>
          </Stack>
          <Typography sx={{ color: "text.secondary", fontSize: "0.8rem", lineHeight: 1.6 }}>
            {versionTimelineSecondaryText(version)}
          </Typography>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <Button disabled={version.isSelected} onClick={() => onCommitSelect(version.personaCommitId)} size="small" variant="outlined">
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
        </Stack>
      </Box>
    );
  }

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(251, 191, 36, 0.26)" }}>
      <Stack spacing={1.5}>
        <Stack spacing={0.5}>
          <Typography component="h3" data-testid="preview-version-timeline-title" sx={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.1rem", fontWeight: 900 }}>
            Version timeline
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
            Active and historical Persona versions for this target. Restore moves only the active pointer.
          </Typography>
        </Stack>
        <ExpandableListSection
          count={versionTimeline.length}
          dialogTitle="Version timeline"
          disablePortalForServerRender={expandListsForServerRender}
          expandLabel="Expand all versions"
          initialExpanded={expandListsForServerRender}
          latest={newestVersion === undefined ? null : renderVersionItem(newestVersion)}
        >
          <Stack spacing={1.1}>{versionTimeline.map((version) => renderVersionItem(version))}</Stack>
        </ExpandableListSection>
      </Stack>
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
    </Box>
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
      slotProps={{
        backdrop: {
          sx: {
            backdropFilter: "blur(5px)",
            backgroundColor: "rgba(2, 6, 23, 0.72)"
          }
        },
        paper: {
          sx: {
            background: "rgba(12, 16, 32, 0.96)",
            border: "1px solid rgba(251, 191, 36, 0.28)",
            borderRadius: 3,
            boxShadow: "0 30px 90px rgba(0, 0, 0, 0.62)",
            maxWidth: 560,
            width: "calc(100% - 32px)"
          }
        }
      }}
    >
      <DialogTitle id="restore-persona-version-title" sx={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 900, pb: 1 }}>
        Restore version #{commitNumber ?? "selected"}?
      </DialogTitle>
      <DialogContent sx={{ pb: 2.5 }}>
        <DialogContentText id="restore-persona-version-description" sx={{ color: "text.secondary", lineHeight: 1.7 }}>
          Restore selects this historical Persona version as the active version. Existing version records are kept. Restore does not recover discarded source
          files or create a new memory version.
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ borderTop: "1px solid rgba(255, 255, 255, 0.08)", gap: 1, px: 3, pb: 2.5, pt: 1.5 }}>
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

// Renders read-model provenance without exposing raw commit ids or provider traces.
function PreviewReadModelPanel({
  activeCommit,
  workspaceId
}: {
  activeCommit: ProfilePreviewVersionTimelineItem | NonNullable<ProfilePreviewResponse["activeCommit"]>;
  workspaceId: string;
}): ReactNode {
  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(45, 212, 191, 0.24)" }}>
      <Stack spacing={1.35}>
        <Typography component="h3" data-testid="preview-read-model-title" sx={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.05rem", fontWeight: 900 }}>
          Read model state
        </Typography>
        <MetricRow label="Version" value={`#${activeCommit.commitNumber}`} />
        <MetricRow label="Created" value={formatIsoDateTime(activeCommit.createdAt)} />
        <MetricRow label="Source documents" value={activeCommit.sourceDocumentCount === undefined ? "—" : String(activeCommit.sourceDocumentCount)} />
        <MetricRow label="Profile hash" value={"profileDocumentHash" in activeCommit && activeCommit.profileDocumentHash !== undefined ? "recorded" : "unknown"} />
        <Typography sx={{ color: "text.secondary", fontSize: "0.78rem", lineHeight: 1.6 }}>
          Preview is read-only. Use Trace for explainability records and Profile Build to create a new Persona version.
        </Typography>
        <Button
          LinkComponent={Link}
          endIcon={<ArrowForwardIcon />}
          href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`}
          size="small"
          variant="outlined"
        >
          Open Trace
        </Button>
      </Stack>
    </Box>
  );
}

// Renders one compact data-backed metric row.
function MetricRow({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <Box sx={nestedPanelSx}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Typography sx={{ color: "#8a93a8", fontSize: "0.72rem", fontWeight: 800 }}>{label}</Typography>
        <Typography sx={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 900 }}>{value}</Typography>
      </Stack>
    </Box>
  );
}

// Renders fact statements without source summaries or evidence quotes.
function FactList({ title, facts, emptyText }: { emptyText: string; facts: readonly ProfileFact[]; title: string }): ReactNode {
  const [showAll, setShowAll] = useState(false);
  const dedupedFacts = dedupeProfileFacts(facts);
  const visibleFacts = showAll ? dedupedFacts : dedupedFacts.slice(0, previewListDisplayLimit);
  const hiddenFactCount = dedupedFacts.length - visibleFacts.length;

  return (
    <Stack spacing={0.75}>
      <Typography sx={{ fontWeight: 800 }}>{title}</Typography>
      {dedupedFacts.length === 0 ? (
        <Typography sx={{ color: "text.secondary" }}>{emptyText}</Typography>
      ) : (
        <Stack spacing={0.75}>
          <Box data-testid={`profile-fact-list-${slugForTestId(title)}`} sx={showAll && dedupedFacts.length > previewListDisplayLimit ? boundedPreviewListSx : undefined}>
            <Stack spacing={0.75}>
              {visibleFacts.map((fact) => (
                <Box key={fact.factId} sx={memoryRowSx}>
                  {fact.statement}
                </Box>
              ))}
            </Stack>
          </Box>
          {hiddenFactCount > 0 ? (
            <Button onClick={() => setShowAll(true)} size="small" sx={{ alignSelf: "flex-start" }} variant="outlined">
              View all {dedupedFacts.length}
            </Button>
          ) : null}
          {showAll && dedupedFacts.length > previewListDisplayLimit ? (
            <Button onClick={() => setShowAll(false)} size="small" sx={{ alignSelf: "flex-start" }} variant="text">
              Show fewer
            </Button>
          ) : null}
        </Stack>
      )}
    </Stack>
  );
}

// Renders pattern summaries and limits without examples or raw source text.
function PatternList({ title, patterns, emptyText }: { emptyText: string; patterns: readonly ProfilePattern[]; title: string }): ReactNode {
  const [showAll, setShowAll] = useState(false);
  const dedupedPatterns = dedupeProfilePatterns(patterns);
  const visiblePatterns = showAll ? dedupedPatterns : dedupedPatterns.slice(0, previewListDisplayLimit);
  const hiddenPatternCount = dedupedPatterns.length - visiblePatterns.length;

  return (
    <Stack spacing={0.75}>
      <Typography sx={{ fontWeight: 800 }}>{title}</Typography>
      {dedupedPatterns.length === 0 ? (
        <Typography sx={{ color: "text.secondary" }}>{emptyText}</Typography>
      ) : (
        <Stack spacing={0.75}>
          <Box data-testid={`profile-pattern-list-${slugForTestId(title)}`} sx={showAll && dedupedPatterns.length > previewListDisplayLimit ? boundedPreviewListSx : undefined}>
            <Stack spacing={0.75}>
              {visiblePatterns.map((pattern) => (
                <Box key={pattern.patternId} sx={memoryRowSx}>
                  <Typography sx={{ fontSize: "0.86rem", fontWeight: 750 }}>{pattern.summary}</Typography>
                  {pattern.limits === undefined || pattern.limits.length === 0 ? null : (
                    <Typography sx={{ color: "text.secondary", fontSize: "0.76rem", lineHeight: 1.5, mt: 0.4 }}>
                      Limits: {pattern.limits.join("; ")}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>
          </Box>
          {hiddenPatternCount > 0 ? (
            <Button onClick={() => setShowAll(true)} size="small" sx={{ alignSelf: "flex-start" }} variant="outlined">
              View all {dedupedPatterns.length}
            </Button>
          ) : null}
          {showAll && dedupedPatterns.length > previewListDisplayLimit ? (
            <Button onClick={() => setShowAll(false)} size="small" sx={{ alignSelf: "flex-start" }} variant="text">
              Show fewer
            </Button>
          ) : null}
        </Stack>
      )}
    </Stack>
  );
}

// Renders the decision domain as a flat append-only record list (ADR-019 v12): the deterministic
// currentSummary lives in the accordion header, and each situational record renders newest-first (by
// importOrdinal, entryId tiebreak) inside a bounded scroll pane with its import segment, source-document
// provenance chips, subject title, summary, and body content. No per-key merge — later builds only
// append higher-ordinal records. Raw source text never renders here (evidence quotes are stripped
// server-side before Preview). SSR-stable.
function DecisionRecordList({ records, emptyText }: { emptyText: string; records: readonly DecisionRecord[] }): ReactNode {
  if (records.length === 0) {
    return <Typography sx={{ color: "text.secondary" }}>{emptyText}</Typography>;
  }

  const recordsNewestFirst = [...records].sort((left, right) => right.importOrdinal - left.importOrdinal || left.entryId.localeCompare(right.entryId));

  return (
    <BoundedScrollPane dataTestId="profile-decision-record-list-scroll" maxHeight={420}>
      <Stack spacing={1}>
        {recordsNewestFirst.map((record) => (
          <DecisionRecordCard key={record.entryId} record={record} />
        ))}
      </Stack>
    </BoundedScrollPane>
  );
}

// Renders one append-only decision record card with its import segment order, source-document chips,
// subject title, deterministic summary, and body content.
function DecisionRecordCard({ record }: { record: DecisionRecord }): ReactNode {
  return (
    <Box sx={nestedPanelSx}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap", gap: 0.5, mb: 0.5 }}>
        <Chip label={`段序 #${record.importOrdinal}`} size="small" sx={infoChipSx} />
        {record.sourceDocumentIds.map((sourceDocumentId) => (
          <Chip key={sourceDocumentId} label={shortSourceDocumentId(sourceDocumentId)} size="small" sx={neutralChipSx} />
        ))}
      </Stack>
      <Typography sx={{ fontWeight: 800 }}>{record.subject}</Typography>
      <Typography sx={{ color: "text.secondary", fontSize: "0.84rem", lineHeight: 1.55 }}>{record.summary}</Typography>
      <Typography sx={{ color: "#dbe3f5", fontSize: "0.84rem", lineHeight: 1.55, mt: 0.5 }}>{record.content}</Typography>
    </Box>
  );
}

// Renders directed relationship memories file-style: one card per counterpart with the deterministic
// currentSummary as its header, then the append-only entries newest-first (by importOrdinal), each
// showing its import segment, source-document chips, and layered facts/patterns/boundaries. Raw source
// text never renders here (evidence quotes are stripped server-side before Preview). SSR-stable.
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
    <BoundedScrollPane dataTestId="profile-relationship-list-scroll" maxHeight={420}>
      <Stack spacing={1.5}>
        {relationshipMemories.map((memory) => {
          const counterpartName = roleDisplayNames[memory.counterpartRoleId] ?? memory.counterpartRoleId;
          const entriesNewestFirst = [...memory.entries].sort((left, right) => right.importOrdinal - left.importOrdinal);

          return (
            <Box key={memory.counterpartRoleId}>
              <Typography sx={{ fontWeight: 800 }}>
                {ownerName} -&gt; {counterpartName}
              </Typography>
              <Typography sx={{ color: "text.secondary", mb: 0.75 }}>{memory.currentSummary}</Typography>
              <Stack spacing={1}>
                {entriesNewestFirst.map((entry) => (
                  <RelationshipEntryCard entry={entry} key={entry.entryId} />
                ))}
              </Stack>
            </Box>
          );
        })}
      </Stack>
    </BoundedScrollPane>
  );
}

// Renders one append-only relationship entry as a stacked memory layer with its import segment order,
// source-document chips, and layered facts/patterns/boundaries reusing the shared list components. When
// the entry carries perceivedCounterpartView items (ADR-019 v12), a 对方眼中的TA section lists each
// statement only — the verbatim evidence quotes are never rendered (redacted before Preview).
function RelationshipEntryCard({ entry }: { entry: RelationshipMemoryEntry }): ReactNode {
  return (
    <Box sx={nestedPanelSx}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap", gap: 0.5, mb: 0.5 }}>
        <Chip label={`段序 #${entry.importOrdinal}`} size="small" sx={infoChipSx} />
        {entry.sourceDocumentIds.map((sourceDocumentId) => (
          <Chip key={sourceDocumentId} label={shortSourceDocumentId(sourceDocumentId)} size="small" sx={neutralChipSx} />
        ))}
      </Stack>
      <Typography sx={{ color: "text.secondary", fontSize: "0.84rem", lineHeight: 1.55 }}>{entry.summary}</Typography>
      <FactList emptyText="No counterpart facts recorded." facts={entry.knownFactsAboutCounterpart} title="Known facts" />
      <PatternList emptyText="No interaction patterns recorded." patterns={entry.interactionPatterns} title="Interaction patterns" />
      <PatternList emptyText="No relationship boundaries recorded." patterns={entry.relationshipBoundaries} title="Boundaries" />
      {entry.perceivedCounterpartView === undefined || entry.perceivedCounterpartView.length === 0 ? null : (
        <Stack spacing={0.5} sx={{ mt: 0.75 }}>
          <Typography sx={{ fontWeight: 800 }}>对方眼中的TA</Typography>
          <Stack spacing={0.5}>
            {entry.perceivedCounterpartView.map((view) => (
              <Box key={view.viewId} sx={memoryRowSx}>
                {view.statement}
              </Box>
            ))}
          </Stack>
        </Stack>
      )}
    </Box>
  );
}

// Shortens a source-document id for a compact provenance chip while keeping it recognizable.
function shortSourceDocumentId(sourceDocumentId: string): string {
  if (sourceDocumentId.length <= 16) {
    return sourceDocumentId;
  }

  return `${sourceDocumentId.slice(0, 8)}…${sourceDocumentId.slice(-4)}`;
}

// Renders topic memory file-style (ADR-019 v12): one card per topic with the deterministic
// currentSummary as its header, then the append-only entries newest-first (by importOrdinal), each
// showing its import segment, source-document chips, entry summary, and layered stance/preference and
// ongoing-thread patterns. topicDisplayName still hides hash-like topic keys. SSR-stable.
function TopicList({ topicMemories, emptyText }: { emptyText: string; topicMemories: readonly TopicMemory[] }): ReactNode {
  if (topicMemories.length === 0) {
    return <Typography sx={{ color: "text.secondary" }}>{emptyText}</Typography>;
  }

  return (
    <BoundedScrollPane dataTestId="profile-topic-list-scroll" maxHeight={420}>
      <Stack spacing={1.25}>
        {topicMemories.map((memory, index) => {
          const entriesNewestFirst = [...memory.entries].sort((left, right) => right.importOrdinal - left.importOrdinal);

          return (
            <Box key={memory.topicKey}>
              <Typography sx={{ fontWeight: 800 }}>{topicDisplayName(memory, index)}</Typography>
              <Typography sx={{ color: "text.secondary", mb: 0.75 }}>{memory.currentSummary}</Typography>
              <Stack spacing={1}>
                {entriesNewestFirst.map((entry) => (
                  <TopicEntryCard entry={entry} key={entry.entryId} />
                ))}
              </Stack>
            </Box>
          );
        })}
      </Stack>
    </BoundedScrollPane>
  );
}

// Renders one append-only topic entry as a stacked memory layer with its import segment order,
// source-document chips, entry summary, and layered stance/preference and ongoing-thread patterns,
// mirroring the relationship entry card visual pattern.
function TopicEntryCard({ entry }: { entry: TopicMemoryEntry }): ReactNode {
  return (
    <Box sx={nestedPanelSx}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap", gap: 0.5, mb: 0.5 }}>
        <Chip label={`段序 #${entry.importOrdinal}`} size="small" sx={infoChipSx} />
        {entry.sourceDocumentIds.map((sourceDocumentId) => (
          <Chip key={sourceDocumentId} label={shortSourceDocumentId(sourceDocumentId)} size="small" sx={neutralChipSx} />
        ))}
      </Stack>
      <Typography sx={{ color: "text.secondary", fontSize: "0.84rem", lineHeight: 1.55 }}>{entry.summary}</Typography>
      <PatternList emptyText="No stance or preference recorded." patterns={entry.stanceOrPreference} title="Stance or preference" />
      <PatternList emptyText="No ongoing threads recorded." patterns={entry.ongoingThreads} title="Ongoing threads" />
    </Box>
  );
}

// Removes duplicate or near-duplicate facts before rendering preview rows.
function dedupeProfileFacts(facts: readonly ProfileFact[]): ProfileFact[] {
  const dedupedFacts: ProfileFact[] = [];
  for (const fact of facts) {
    if (dedupedFacts.some((existingFact) => areSimilarMemoryStatements(existingFact.statement, fact.statement))) {
      continue;
    }

    dedupedFacts.push(fact);
  }

  return dedupedFacts;
}

// Removes duplicate or near-duplicate patterns before rendering preview rows.
function dedupeProfilePatterns(patterns: readonly ProfilePattern[]): ProfilePattern[] {
  const dedupedPatterns: ProfilePattern[] = [];
  for (const pattern of patterns) {
    if (dedupedPatterns.some((existingPattern) => areSimilarMemoryStatements(existingPattern.summary, pattern.summary))) {
      continue;
    }

    dedupedPatterns.push(pattern);
  }

  return dedupedPatterns;
}

// Compares profile statements after punctuation and whitespace normalization.
function areSimilarMemoryStatements(left: string, right: string): boolean {
  const normalizedLeft = normalizeMemoryStatement(left);
  const normalizedRight = normalizeMemoryStatement(right);
  if (normalizedLeft.length === 0 || normalizedRight.length === 0) {
    return false;
  }
  if (normalizedLeft === normalizedRight) {
    return true;
  }
  const shorterLength = Math.min(normalizedLeft.length, normalizedRight.length);
  const longerLength = Math.max(normalizedLeft.length, normalizedRight.length);
  if (shorterLength >= 12 && longerLength > 0 && shorterLength / longerLength >= 0.82) {
    return normalizedLeft.includes(normalizedRight) || normalizedRight.includes(normalizedLeft) || characterBigramSimilarity(normalizedLeft, normalizedRight) >= 0.88;
  }

  return false;
}

// Normalizes multilingual profile rows for UI-only duplicate detection.
function normalizeMemoryStatement(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

// Calculates a small Jaccard score over character bigrams.
function characterBigramSimilarity(left: string, right: string): number {
  const leftBigrams = buildCharacterBigrams(left);
  const rightBigrams = buildCharacterBigrams(right);
  const union = new Set([...leftBigrams, ...rightBigrams]);
  if (union.size === 0) {
    return 0;
  }

  let intersectionCount = 0;
  for (const bigram of leftBigrams) {
    if (rightBigrams.has(bigram)) {
      intersectionCount += 1;
    }
  }

  return intersectionCount / union.size;
}

// Builds character bigrams for short profile-row similarity checks.
function buildCharacterBigrams(value: string): Set<string> {
  if (value.length < 2) {
    return new Set([value]);
  }
  const bigrams = new Set<string>();
  for (let index = 0; index < value.length - 1; index += 1) {
    bigrams.add(value.slice(index, index + 2));
  }

  return bigrams;
}

// Returns a user-facing topic label without exposing hash-like topic keys.
function topicDisplayName(memory: TopicMemory, index: number): string {
  if (memory.normalizedTopic.trim() === "" || memory.normalizedTopic.startsWith("topic_")) {
    return `Topic memory ${index + 1}`;
  }

  return memory.normalizedTopic;
}

// Returns an empty-state title for a preview reason.
function emptyStateTitle(reason: ProfilePreviewResponse["emptyStateReason"]): string {
  if (reason === "target_not_found") {
    return "Target role not found";
  }
  if (reason === "commit_not_found") {
    return "Profile version not found";
  }

  return "No active Persona profile";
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

// Converts a section title into a stable test id fragment.
function slugForTestId(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-|-$/gu, "");
}

// Returns stable initials for a target role avatar.
function initialsFromName(value: string): string {
  const initials = value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return initials === "" ? "PM" : initials;
}

// Builds the target avatar styling used across preview panels.
function targetAvatarSx(isActive: boolean) {
  return {
    alignItems: "center",
    background: isActive
      ? "radial-gradient(circle at 30% 20%, rgba(244, 114, 182, 0.72), rgba(129, 140, 248, 0.42) 52%, rgba(34, 211, 238, 0.22))"
      : "rgba(255, 255, 255, 0.06)",
    border: `1px solid ${isActive ? "rgba(244, 114, 182, 0.48)" : "rgba(255, 255, 255, 0.12)"}`,
    borderRadius: "50%",
    boxShadow: isActive ? "0 0 26px rgba(244, 114, 182, 0.24)" : "none",
    color: "#F5F7FB",
    display: "inline-flex",
    flexShrink: 0,
    fontFamily: "'Space Grotesk', sans-serif",
    fontSize: "0.78rem",
    fontWeight: 900,
    height: 38,
    justifyContent: "center",
    width: 38
  } as const;
}

const glassPanelSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(255, 255, 255, 0.10)",
  borderRadius: 3,
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: { xs: 2.25, md: 2.75 }
} as const;

const nestedPanelSx = {
  background: "rgba(2, 6, 23, 0.24)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: 1.5,
  p: 1.25
} as const;

const domainAccordionSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(255, 255, 255, 0.10)",
  borderRadius: 3,
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.30)",
  color: "#F5F7FB",
  overflow: "hidden",
  "&.Mui-expanded": {
    margin: 0
  },
  "&::before": {
    display: "none"
  },
  "& .MuiAccordionSummary-content": {
    margin: "12px 0"
  },
  "& .MuiAccordionSummary-content.Mui-expanded": {
    margin: "12px 0"
  }
} as const;

const noticePanelSx = {
  background: "rgba(255, 255, 255, 0.035)",
  border: "1px solid rgba(34, 211, 238, 0.18)",
  borderRadius: 1.5,
  color: "text.secondary",
  fontSize: "0.8rem",
  lineHeight: 1.6,
  p: 1.25
} as const;

const panelEyebrowSx = {
  color: "#8a93a8",
  fontSize: "0.72rem",
  fontWeight: 900,
  letterSpacing: "0.06em",
  textTransform: "uppercase"
} as const;

const memoryRowSx = {
  background: "rgba(255, 255, 255, 0.035)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: 1.5,
  color: "#dbe3f5",
  fontSize: "0.86rem",
  lineHeight: 1.55,
  p: 1
} as const;

const boundedPreviewListSx = {
  maxHeight: 360,
  overflowY: "auto",
  pr: 0.5
} as const;

const visuallyHiddenSx = {
  border: 0,
  clip: "rect(0 0 0 0)",
  height: 1,
  margin: -1,
  overflow: "hidden",
  p: 0,
  position: "absolute",
  whiteSpace: "nowrap",
  width: 1
} as const;

const successChipSx = {
  bgcolor: "rgba(52, 211, 153, 0.15)",
  color: "#6ee7b7"
} as const;

const warningChipSx = {
  bgcolor: "rgba(251, 191, 36, 0.14)",
  color: "#fcd34d"
} as const;

const infoChipSx = {
  bgcolor: "rgba(34, 211, 238, 0.14)",
  color: "#67e8f9"
} as const;

const neutralChipSx = {
  bgcolor: "rgba(148, 163, 184, 0.12)",
  color: "#cbd5e1"
} as const;

const dangerChipSx = {
  bgcolor: "rgba(248, 113, 113, 0.16)",
  color: "#fca5a5"
} as const;
