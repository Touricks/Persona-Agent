"use client";

import { useState } from "react";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography
} from "@mui/material";
import { EvidenceAuditPanel } from "@persona-agent/ui";
import {
  evidenceWindowBuildResponseSchema,
  observationValidationResponseSchema,
  windowExtractionParseResponseSchema,
  type CandidateObservation,
  type CanonicalTimelineMessage,
  type EvidenceRef,
  type EvidenceWindow,
  type ObservationRecord,
  type PersonaDomain,
  type SpeakerPersonBinding
} from "@persona-agent/contracts";

import { useWorkspace, WorkspaceTextField } from "../../workspace-context";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";

const patternOptions: Record<PersonaDomain, string[]> = {
  core: [
    "core_motivation",
    "value_priority",
    "tradeoff_preference",
    "responsibility_boundary",
    "truth_integrity_norm",
    "relationship_norm",
    "growth_learning_norm",
    "risk_safety_norm",
    "resource_time_norm"
  ],
  dialogue: [
    "directness",
    "hedging",
    "warmth",
    "supportiveness",
    "boundary",
    "initiative",
    "conflict_style",
    "repair_style",
    "evidence_orientation",
    "emotional_disclosure",
    "memory_usage"
  ],
  decision: [
    "problem_framing",
    "decision_criteria",
    "evidence_threshold",
    "risk_handling",
    "uncertainty_handling",
    "tradeoff_style",
    "responsibility_boundary",
    "time_horizon",
    "stakeholder_consideration",
    "action_orientation"
  ],
  relationship: ["attitude", "trust", "closeness", "role_expectation", "interaction_pattern", "conflict_repair", "stage_change"],
  topic: ["stance", "preference", "recurring_concern", "risk_boundary", "relevant_experience"]
};

export default function EvidenceAuditPage() {
  const { validationError, workspaceId } = useWorkspace();
  const [sourceDocumentId, setSourceDocumentId] = useState("src_test");
  const [personId, setPersonId] = useState("person_test");
  const [domain, setDomain] = useState<PersonaDomain>("core");
  const [patternKey, setPatternKey] = useState("core_motivation");
  const [sourceSpeakerLabel, setSourceSpeakerLabel] = useState("说话人 1");
  const [messageText, setMessageText] = useState("结论必须回到原文引用。");
  const [contextText, setContextText] = useState("如果引用缺失，就先标记证据不足。");
  const [claim, setClaim] = useState("说话人要求结论必须回到原文引用。");
  const [quote, setQuote] = useState("结论必须回到原文引用");
  const [timestamp, setTimestamp] = useState("2026-06-27T00:00:00.000Z");
  const [evidenceWindows, setEvidenceWindows] = useState<EvidenceWindow[]>([]);
  const [rawOutput, setRawOutput] = useState<unknown>(null);
  const [observationRecord, setObservationRecord] = useState<ObservationRecord | undefined>();
  const [evidenceRefs, setEvidenceRefs] = useState<EvidenceRef[]>([]);
  const [status, setStatus] = useState<"empty" | "loading" | "ready" | "failed" | "rejected">("empty");
  const [errorMessage, setErrorMessage] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");

  const timelineMessages = buildTimelineMessages({
    contextText,
    messageText,
    sourceDocumentId,
    sourceSpeakerLabel,
    timestamp
  });
  const speakerBindings = buildSpeakerBindings({
    personId,
    sourceDocumentId,
    sourceSpeakerLabel,
    timestamp,
    workspaceId
  });
  const candidate = buildCandidateObservation({ claim, quote });
  const providerOutput = buildProviderOutput({ candidate, domain, patternKey });

  async function buildWindows() {
    await runAction(async () => {
      const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/evidence-windows/build`, {
        sourceDocumentId,
        timelineMessages,
        speakerBindings,
        policy: {
          version: "window_policy_v1",
          maxMessages: 3,
          overlapMessages: 1,
          maxTimeGapMinutes: 30
        }
      });
      const parsed = evidenceWindowBuildResponseSchema.parse(response);
      setEvidenceWindows(parsed.data.evidenceWindows);
      setStatus("ready");
    });
  }

  async function parseOutput() {
    await runAction(async () => {
      const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/window-extractions`, {
        domain,
        output: providerOutput
      });
      const parsed = windowExtractionParseResponseSchema.parse(response);
      setRawOutput(parsed.data.parsedOutput);
      setStatus("ready");
    });
  }

  async function validateObservation() {
    await runAction(async () => {
      const firstWindow = evidenceWindows[0];
      if (!firstWindow) {
        throw new Error("Build an evidence window before validation.");
      }
      const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/observations/validate`, {
        sourceDocumentId,
        personId,
        evidenceWindow: firstWindow,
        timelineMessages,
        candidate,
        domain,
        patternKey: { domain, key: patternKey }
      });
      const parsed = observationValidationResponseSchema.parse(response);
      setObservationRecord(parsed.data.observationRecord);
      setEvidenceRefs(parsed.data.evidenceRefs);
      setRejectionReason(parsed.data.rejected?.reason ?? "");
      setStatus(parsed.data.rejected ? "rejected" : "ready");
    });
  }

  async function runAction(action: () => Promise<void>) {
    setStatus("loading");
    setErrorMessage("");
    setRejectionReason("");
    try {
      await action();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Evidence audit request failed.");
      setStatus("failed");
    }
  }

  return (
    <Container component="main" maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
      <Stack spacing={3}>
        <Box>
          <Typography color="text.secondary" sx={{ fontWeight: 700 }} variant="overline">
            Test Audit
          </Typography>
          <Typography component="h1" variant="h4">
            Evidence Audit
          </Typography>
        </Box>

        {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}

        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Stack spacing={2.5}>
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(5, 1fr)" } }}>
              <WorkspaceTextField autoSave />
              <TextField
                label="Source document"
                onChange={(event) => setSourceDocumentId(event.target.value)}
                value={sourceDocumentId}
              />
              <TextField label="Person" onChange={(event) => setPersonId(event.target.value)} value={personId} />
              <TextField
                label="Domain"
                onChange={(event) => {
                  const nextDomain = event.target.value as PersonaDomain;
                  setDomain(nextDomain);
                  setPatternKey(patternOptions[nextDomain][0] ?? "");
                }}
                select
                value={domain}
              >
                <MenuItem value="core">Core</MenuItem>
                <MenuItem value="dialogue">Dialogue</MenuItem>
                <MenuItem value="decision">Decision</MenuItem>
                <MenuItem value="relationship">Relationship</MenuItem>
                <MenuItem value="topic">Topic</MenuItem>
              </TextField>
              <TextField label="Pattern key" onChange={(event) => setPatternKey(event.target.value)} select value={patternKey}>
                {patternOptions[domain].map((key) => (
                  <MenuItem key={key} value={key}>
                    {key}
                  </MenuItem>
                ))}
              </TextField>
            </Box>

            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
              <TextField
                label="Source speaker"
                onChange={(event) => setSourceSpeakerLabel(event.target.value)}
                value={sourceSpeakerLabel}
              />
              <TextField label="Timestamp" onChange={(event) => setTimestamp(event.target.value)} value={timestamp} />
            </Box>

            <TextField
              label="Primary message"
              minRows={3}
              multiline
              onChange={(event) => {
                setMessageText(event.target.value);
                if (!event.target.value.includes(quote)) {
                  setQuote(event.target.value);
                }
              }}
              value={messageText}
            />
            <TextField
              label="Context message"
              minRows={2}
              multiline
              onChange={(event) => setContextText(event.target.value)}
              value={contextText}
            />
            <TextField label="Claim" onChange={(event) => setClaim(event.target.value)} value={claim} />
            <TextField
              error={Boolean(quote && !messageText.includes(quote))}
              helperText={
                quote && !messageText.includes(quote)
                  ? "Quote must appear in the primary message before validation."
                  : "Used as the evidence quote for validation."
              }
              label="Quote"
              onChange={(event) => setQuote(event.target.value)}
              value={quote}
            />

            <Paper sx={{ borderRadius: 1, p: 2 }} variant="outlined">
              <Stack spacing={1.5}>
                <Typography component="h2" variant="subtitle1">
                  Generated evidence input
                </Typography>
                <Table aria-label="Generated timeline" size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Message</TableCell>
                      <TableCell>Speaker</TableCell>
                      <TableCell>Text</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {timelineMessages.map((message) => (
                      <TableRow key={message.id}>
                        <TableCell>{message.id}</TableCell>
                        <TableCell>{message.sourceSpeakerLabel}</TableCell>
                        <TableCell>{message.text}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Stack>
            </Paper>

            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <Button disabled={status === "loading" || Boolean(validationError)} onClick={buildWindows} variant="contained">
                Build Windows
              </Button>
              <Button disabled={status === "loading" || Boolean(validationError)} onClick={parseOutput} variant="outlined">
                Parse Output
              </Button>
              <Button
                disabled={status === "loading" || evidenceWindows.length === 0 || Boolean(validationError)}
                onClick={validateObservation}
                variant="contained"
              >
                Validate Observation
              </Button>
            </Stack>

            <Accordion>
              <AccordionSummary>Developer payload preview</AccordionSummary>
              <AccordionDetails>
                <Stack spacing={2}>
                  <PayloadPreview label="timelineMessages" value={timelineMessages} />
                  <PayloadPreview label="speakerBindings" value={speakerBindings} />
                  <PayloadPreview label="providerOutput" value={providerOutput} />
                  <PayloadPreview label="candidate" value={candidate} />
                </Stack>
              </AccordionDetails>
            </Accordion>
          </Stack>
        </Paper>

        <EvidenceAuditPanel
          errorMessage={errorMessage}
          evidenceRefs={evidenceRefs}
          evidenceWindows={evidenceWindows}
          rawOutput={rawOutput}
          rejectionReason={rejectionReason}
          status={status}
          {...(observationRecord ? { observationRecord } : {})}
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

function buildTimelineMessages(input: {
  contextText: string;
  messageText: string;
  sourceDocumentId: string;
  sourceSpeakerLabel: string;
  timestamp: string;
}): CanonicalTimelineMessage[] {
  const sourceDocumentId = input.sourceDocumentId as CanonicalTimelineMessage["sourceDocumentId"];
  return [
    {
      id: "msg_evidence-primary",
      sourceDocumentId,
      sourceMessageId: "source_evidence-primary",
      orderIndex: 0,
      timestamp: input.timestamp,
      sourceSpeakerLabel: input.sourceSpeakerLabel,
      text: input.messageText,
      replyTo: [],
      sourceSpan: { startOffset: 0, endOffset: input.messageText.length },
      parserQuality: "exact",
      messageType: "human_message"
    },
    {
      id: "msg_evidence-context",
      sourceDocumentId,
      sourceMessageId: "source_evidence-context",
      orderIndex: 1,
      timestamp: input.timestamp,
      sourceSpeakerLabel: input.sourceSpeakerLabel,
      text: input.contextText,
      replyTo: [],
      sourceSpan: { startOffset: input.messageText.length + 1, endOffset: input.messageText.length + 1 + input.contextText.length },
      parserQuality: "exact",
      messageType: "human_message"
    }
  ];
}

function buildSpeakerBindings(input: {
  personId: string;
  sourceDocumentId: string;
  sourceSpeakerLabel: string;
  timestamp: string;
  workspaceId: string;
}): SpeakerPersonBinding[] {
  const personId = input.personId as NonNullable<SpeakerPersonBinding["personId"]>;
  const sourceDocumentId = input.sourceDocumentId as SpeakerPersonBinding["sourceDocumentId"];
  const workspaceId = input.workspaceId as SpeakerPersonBinding["workspaceId"];
  return [
    {
      id: "bind_evidence-primary",
      workspaceId,
      sourceDocumentId,
      sourceSpeakerId: "speaker_evidence-primary",
      sourceSpeakerLabel: input.sourceSpeakerLabel,
      personId,
      action: "bind_existing",
      status: "confirmed",
      confirmedByUser: true,
      confirmedAt: input.timestamp
    }
  ];
}

function buildCandidateObservation(input: { claim: string; quote: string }): CandidateObservation {
  return {
    claim: input.claim,
    evidence: [{ messageId: "msg_evidence-primary" as CandidateObservation["evidence"][number]["messageId"], quote: input.quote }]
  };
}

function buildProviderOutput(input: { candidate: CandidateObservation; domain: PersonaDomain; patternKey: string }) {
  if (input.domain === "core") {
    return { status: "ok", valueObservations: { [input.patternKey]: [input.candidate] } };
  }
  if (input.domain === "dialogue") {
    return { status: "ok", dialoguePatterns: { [input.patternKey]: [input.candidate] } };
  }
  if (input.domain === "decision") {
    return { status: "ok", decisionPatterns: { [input.patternKey]: [input.candidate] } };
  }
  if (input.domain === "relationship") {
    return { status: "ok", relationshipPatterns: { [input.patternKey]: [input.candidate] } };
  }
  return { status: "ok", topicPatterns: { [input.patternKey]: [input.candidate] } };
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
