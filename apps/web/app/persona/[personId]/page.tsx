"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Container,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography
} from "@mui/material";
import { PersonaProfilePanel } from "@persona-agent/ui";
import {
  personaCommitBuildResponseSchema,
  personaDocumentBuildResponseSchema,
  personaRestoreResponseSchema,
  type CommitTrigger,
  type PersonaCommitBuildRequest,
  type PersonaCommitBuildResponse,
  type PersonaDocument
} from "@persona-agent/contracts";

import { PersonaCorrections } from "./corrections";
import { PersonaEvidenceDrawer, type PersonaEvidenceTrace } from "./evidence-drawer";
import { PersonaVersions } from "./versions";
import { useWorkspace, WorkspaceTextField } from "../../workspace-context";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";
const commitTriggerOptions: CommitTrigger[] = ["source_merge", "user_correction", "pattern_disable", "restore", "no_change"];

type CommitBuildData = PersonaCommitBuildResponse["data"];
type WorkspaceId = PersonaCommitBuildRequest["currentHead"]["workspaceId"];
type SourceDocumentId = PersonaCommitBuildRequest["sourceManifest"]["sourceDocumentIds"][number];
type PersonId = PersonaCommitBuildRequest["snapshotSeeds"][number]["personId"];
type EvidenceRefId =
  PersonaCommitBuildRequest["snapshotSeeds"][number]["coreProfile"]["identityFacts"][number]["assertionEvidenceRefIds"][number];
type ObservationTrace = PersonaEvidenceTrace["observationRecords"][number];
type EvidenceRefTrace = PersonaEvidenceTrace["evidenceRefs"][number];
type EvidenceWindowTrace = PersonaEvidenceTrace["evidenceWindows"][number];
type TimelineMessageTrace = PersonaEvidenceTrace["timelineMessages"][number];

export default function PersonaPage() {
  const params = useParams<{ personId: string }>();
  const personId = params.personId;
  const { validationError, workspaceId } = useWorkspace();
  const [sourceDocumentId, setSourceDocumentId] = useState("src_test");
  const [sourceHash, setSourceHash] = useState("hash_source");
  const [trigger, setTrigger] = useState<CommitTrigger>("source_merge");
  const [identityStatement, setIdentityStatement] = useState("Prefers source-linked summaries.");
  const [evidenceRefId, setEvidenceRefId] = useState("evref_profile");
  const [quote, setQuote] = useState("source-linked summaries");
  const [sourceMessageId, setSourceMessageId] = useState("source_profile");
  const [messageText, setMessageText] = useState("Prefers source-linked summaries.");
  const [createdAt, setCreatedAt] = useState("2026-06-27T06:00:00.000Z");
  const [commitBuilds, setCommitBuilds] = useState<CommitBuildData[]>([]);
  const [personaDocument, setPersonaDocument] = useState<PersonaDocument | undefined>();
  const [status, setStatus] = useState<"empty" | "loading" | "ready" | "failed">("empty");
  const [errorMessage, setErrorMessage] = useState("");
  const [commitMessage, setCommitMessage] = useState("");
  const [restoreMessage, setRestoreMessage] = useState("");
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [evidenceTrace, setEvidenceTrace] = useState<PersonaEvidenceTrace | undefined>();
  const [activeSection, setActiveSection] = useState(0);

  const commits = useMemo(() => commitBuilds.map((build) => build.commit), [commitBuilds]);
  const latestBuild = commitBuilds.at(-1);
  const commitRequest = buildCommitBuildRequest({
    createdAt,
    evidenceRefId,
    identityStatement,
    personId,
    sourceDocumentId,
    sourceHash,
    trigger,
    workspaceId
  });
  const generatedEvidenceTrace = buildEvidenceTrace({
    createdAt,
    evidenceRefId,
    identityStatement,
    messageText,
    personId,
    quote,
    sourceDocumentId,
    sourceMessageId,
    workspaceId
  });

  async function buildCommit() {
    await runAction(async () => {
      const latest = commitBuilds.at(-1);
      const requestBody =
        latest && !("parentCommit" in commitRequest)
          ? {
              ...commitRequest,
              parentCommit: {
                id: latest.commit.id,
                commitNumber: latest.commit.commitNumber
              },
              currentHead: latest.head
            }
          : commitRequest;

      const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/persona-commits/build`, requestBody);
      const parsed = personaCommitBuildResponseSchema.parse(response).data;
      setCommitBuilds((current) => [...current, parsed]);
      setEvidenceTrace(generatedEvidenceTrace);
      setCommitMessage(`commit ${parsed.commit.id}`);
      setRestoreMessage("");
      await buildPersonaDocumentFrom(parsed);
    });
  }

  async function buildPersonaDocument() {
    await runAction(async () => {
      if (!latestBuild) {
        throw new Error("Build a commit before building a persona document.");
      }
      await buildPersonaDocumentFrom(latestBuild);
    });
  }

  async function restoreFirstVersion() {
    await runAction(async () => {
      const first = commitBuilds[0];
      const latest = commitBuilds.at(-1);
      if (!first || !latest || commitBuilds.length < 2) {
        throw new Error("At least two commits are required before restore.");
      }

      const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/persona-commits/restore`, {
        targetCommitId: first.commit.id,
        restoredAt: new Date().toISOString()
      });
      const restored = personaRestoreResponseSchema.parse(response).data;
      setCommitBuilds((current) => [...current, restored]);
      setRestoreMessage(`restore ${restored.commit.id}`);
      await buildPersonaDocumentFrom(restored);
    });
  }

  async function buildPersonaDocumentFrom(build: CommitBuildData) {
    const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/persona-documents/build`, {
      personId,
      personaCommitId: build.commit.id,
      generatedAt: new Date().toISOString()
    });
    const document = personaDocumentBuildResponseSchema.parse(response).data.personaDocument;
    setPersonaDocument(document);
  }

  async function runAction(action: () => Promise<void>) {
    setStatus("loading");
    setErrorMessage("");
    try {
      await action();
      setStatus("ready");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Persona request failed.");
      setStatus("failed");
    }
  }

  return (
    <Container component="main" maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
      <Stack spacing={3}>
        <Box>
          <Typography color="text.secondary" sx={{ fontWeight: 700 }} variant="overline">
            Persona
          </Typography>
          <Typography component="h1" variant="h4">
            Persona Profile
          </Typography>
        </Box>

        {commitMessage ? <Alert severity="success">{commitMessage}</Alert> : null}
        {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}

        <Tabs
          aria-label="Persona profile sections"
          onChange={(_event, value) => setActiveSection(value)}
          value={activeSection}
        >
          <Tab label="Build" />
          <Tab label="Document" />
          <Tab label="Versions" />
        </Tabs>

        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Stack spacing={2.5}>
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
              <WorkspaceTextField autoSave />
              <TextField label="Person" slotProps={{ input: { readOnly: true } }} value={personId} />
            </Box>

            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" } }}>
              <TextField
                label="Source document"
                onChange={(event) => setSourceDocumentId(event.target.value)}
                value={sourceDocumentId}
              />
              <TextField label="Source hash" onChange={(event) => setSourceHash(event.target.value)} value={sourceHash} />
              <TextField
                label="Trigger"
                onChange={(event) => setTrigger(event.target.value as CommitTrigger)}
                select
                value={trigger}
              >
                {commitTriggerOptions.map((option) => (
                  <MenuItem key={option} value={option}>
                    {option}
                  </MenuItem>
                ))}
              </TextField>
            </Box>

            <TextField
              label="Identity statement"
              minRows={3}
              multiline
              onChange={(event) => {
                setIdentityStatement(event.target.value);
                setMessageText(event.target.value);
              }}
              value={identityStatement}
            />

            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(4, 1fr)" } }}>
              <TextField label="Evidence ref" onChange={(event) => setEvidenceRefId(event.target.value)} value={evidenceRefId} />
              <TextField label="Source message" onChange={(event) => setSourceMessageId(event.target.value)} value={sourceMessageId} />
              <TextField label="Quote" onChange={(event) => setQuote(event.target.value)} value={quote} />
              <TextField label="Created at" onChange={(event) => setCreatedAt(event.target.value)} value={createdAt} />
            </Box>

            <TextField
              label="Evidence message"
              minRows={2}
              multiline
              onChange={(event) => setMessageText(event.target.value)}
              value={messageText}
            />

            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <Button
                disabled={status === "loading" || !identityStatement.trim() || Boolean(validationError)}
                onClick={buildCommit}
                variant="contained"
              >
                Build Commit
              </Button>
              <Button
                disabled={status === "loading" || !latestBuild || Boolean(validationError)}
                onClick={buildPersonaDocument}
                variant="outlined"
              >
                Build Persona Document
              </Button>
              <Button disabled={status === "loading"} onClick={() => setEvidenceTrace(generatedEvidenceTrace)} variant="outlined">
                Refresh Evidence Trace
              </Button>
              <Button disabled={!personaDocument} onClick={() => setEvidenceOpen(true)} variant="outlined">
                Open Evidence
              </Button>
            </Stack>

            <Accordion>
              <AccordionSummary>Developer payload preview</AccordionSummary>
              <AccordionDetails>
                <Stack spacing={2}>
                  <PayloadPreview label="personaCommitBuildRequest" value={commitRequest} />
                  <PayloadPreview label="evidenceTrace" value={generatedEvidenceTrace} />
                </Stack>
              </AccordionDetails>
            </Accordion>
          </Stack>
        </Paper>

        <PersonaProfilePanel
          commits={commits}
          errorMessage={errorMessage}
          personaDocument={personaDocument}
          status={status}
        />

        <PersonaVersions
          commits={commits}
          onRestoreFirstVersion={restoreFirstVersion}
          restoreDisabled={status === "loading"}
          restoreMessage={restoreMessage}
        />

        <PersonaCorrections apiBaseUrl={apiBaseUrl} disabled={Boolean(validationError)} workspaceId={workspaceId} />
        <PersonaEvidenceDrawer
          evidenceTrace={evidenceTrace}
          onClose={() => setEvidenceOpen(false)}
          open={evidenceOpen}
          personaDocument={personaDocument}
        />
      </Stack>
    </Container>
  );
}

async function postJson(path: string, body: unknown) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const json = await response.json();
  if (!response.ok) {
    throw new Error(json?.error?.message ?? "Request failed.");
  }
  return json;
}

function buildCommitBuildRequest(input: {
  createdAt: string;
  evidenceRefId: string;
  identityStatement: string;
  personId: string;
  sourceDocumentId: string;
  sourceHash: string;
  trigger: CommitTrigger;
  workspaceId: string;
}): PersonaCommitBuildRequest {
  const workspaceId = input.workspaceId as WorkspaceId;
  const personId = input.personId as PersonId;
  const sourceDocumentId = input.sourceDocumentId as SourceDocumentId;
  const evidenceRefId = input.evidenceRefId as EvidenceRefId;
  return {
    currentHead: {
      workspaceId,
      updatedAt: input.createdAt
    },
    trigger: input.trigger,
    sourceManifest: {
      sourceDocumentIds: [sourceDocumentId],
      sourceHashes: [input.sourceHash]
    },
    pipelineManifest: {
      parserVersion: "parser-v1",
      windowPolicyVersion: "window-v1",
      extractorSchemaVersions: {
        core: "core-v1",
        dialogue: "dialogue-v1",
        decision: "decision-v1",
        relationship: "relationship-v1",
        topic: "topic-v1"
      },
      aggregationPolicyVersion: "aggregation-v1"
    },
    snapshotSeeds: [
      {
        personId,
        coreProfile: {
          id: `core_${input.personId}`,
          workspaceId,
          personId,
          snapshotId: "snap_seed",
          identityFacts: [
            {
              statement: input.identityStatement,
              assertionEvidenceRefIds: [evidenceRefId]
            }
          ],
          valueSystem: {},
          generatedAt: input.createdAt
        },
        dialogueProfile: {
          personId,
          snapshotId: "snap_seed",
          patterns: {},
          generatedAt: input.createdAt
        },
        decisionProfile: {
          personId,
          snapshotId: "snap_seed",
          patterns: {},
          generatedAt: input.createdAt
        },
        relationshipMemories: [],
        topicMemories: [],
        evidenceGaps: []
      }
    ],
    createdAt: input.createdAt
  };
}

function buildEvidenceTrace(input: {
  createdAt: string;
  evidenceRefId: string;
  identityStatement: string;
  messageText: string;
  personId: string;
  quote: string;
  sourceDocumentId: string;
  sourceMessageId: string;
  workspaceId: string;
}): PersonaEvidenceTrace {
  const workspaceId = input.workspaceId as WorkspaceId;
  const personId = input.personId as PersonId;
  const sourceDocumentId = input.sourceDocumentId as SourceDocumentId;
  const evidenceRefId = input.evidenceRefId as EvidenceRefId;
  return {
    observationRecords: [
      {
        id: "obs_profile",
        workspaceId,
        personId,
        sourceDocumentId,
        evidenceWindowId: "win_profile",
        domain: "core",
        patternKey: { domain: "core", key: "core_motivation" },
        claim: input.identityStatement,
        evidenceRefIds: [evidenceRefId],
        counterEvidenceRefIds: [],
        firstObservedAt: input.createdAt,
        lastObservedAt: input.createdAt,
        validationStatus: "validated",
        createdAt: input.createdAt
      } satisfies ObservationTrace
    ],
    evidenceRefs: [
      {
        id: evidenceRefId,
        workspaceId,
        sourceDocumentId,
        evidenceWindowId: "win_profile",
        canonicalMessageId: "msg_profile",
        sourceMessageId: input.sourceMessageId,
        speakerPersonId: personId,
        timestamp: input.createdAt,
        quote: input.quote,
        sourceSpan: { startOffset: 0, endOffset: input.messageText.length },
        quoteMatchStatus: "exact",
        dedupeKey: `dedupe_${input.evidenceRefId.replace(/^evref_/, "")}`,
        createdAt: input.createdAt
      } satisfies EvidenceRefTrace
    ],
    evidenceWindows: [
      {
        id: "win_profile",
        workspaceId,
        sourceDocumentId,
        policyVersion: "window_policy_v1",
        messageIds: ["msg_profile"],
        participantPersonIds: [personId],
        unresolvedSpeakerLabels: [],
        startTimestamp: input.createdAt,
        endTimestamp: input.createdAt,
        buildReason: "max_messages",
        createdAt: input.createdAt
      } satisfies EvidenceWindowTrace
    ],
    timelineMessages: [
      {
        id: "msg_profile",
        sourceDocumentId,
        sourceMessageId: input.sourceMessageId,
        orderIndex: 0,
        timestamp: input.createdAt,
        sourceSpeakerLabel: "Speaker",
        text: input.messageText,
        replyTo: [],
        sourceSpan: { startOffset: 0, endOffset: input.messageText.length },
        parserQuality: "exact",
        messageType: "human_message"
      } satisfies TimelineMessageTrace
    ]
  };
}

function PayloadPreview(props: { label: string; value: unknown }) {
  return (
    <Box>
      <Typography component="h3" variant="subtitle2">
        {props.label}
      </Typography>
      <Box
        component="pre"
        sx={{
          bgcolor: "grey.100",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1,
          m: 0,
          mt: 1,
          overflowX: "auto",
          p: 2,
          whiteSpace: "pre-wrap"
        }}
      >
        {JSON.stringify(props.value, null, 2)}
      </Box>
    </Box>
  );
}
