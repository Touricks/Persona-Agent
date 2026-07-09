// Transfer Import page: 3-step Stepper (upload & verify -> landing decisions -> done) (frontend decision #7).
// File-level errors stay on step 1; person_already_exists blocks step 2 with an error StepLabel;
// a 409 replan re-renders step 2 in place with the fresh plan while keeping still-valid choices;
// the result step renders embeddingIndexing statically and never polls (frontend decision #8).

"use client";

import FileUploadOutlinedIcon from "@mui/icons-material/FileUploadOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import Link from "next/link";
import type { ChangeEvent, ReactNode } from "react";
import { useState } from "react";
import type {
  TransferCounterpartDecision,
  TransferImportPlan,
  TransferImportPlanCounterpart,
  TransferPersonDecision,
  TransferPersonImportResponse
} from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import { AppShell } from "../shell/AppShell";
import { validateRoleDisplayName } from "../roles/RoleRegistryPage";
import {
  executeTransferImport,
  planTransferImport,
  transferImportMaxFileBytes,
  type TransferApiErrorState
} from "./transfer-client";

interface TransferImportPageProps {
  workspaceId: string;
}

type CounterpartChoice = { action: "bind_existing" } | { action: "create_renamed"; newName: string };

interface ImportWizardState {
  step: 0 | 1 | 2;
  fileName: string | undefined;
  fileContent: string | undefined;
  fileError: TransferApiErrorState | undefined;
  plan: TransferImportPlan | undefined;
  personChoice: "create" | "upgrade";
  personName: string;
  personNameServerError: string | undefined;
  counterpartChoices: Record<string, CounterpartChoice>;
  replanNotice: string | undefined;
  executeError: TransferApiErrorState | undefined;
  isBusy: boolean;
  result: TransferPersonImportResponse | undefined;
}

const initialWizardState: ImportWizardState = {
  step: 0,
  fileName: undefined,
  fileContent: undefined,
  fileError: undefined,
  plan: undefined,
  personChoice: "create",
  personName: "",
  personNameServerError: undefined,
  counterpartChoices: {},
  replanNotice: undefined,
  executeError: undefined,
  isBusy: false,
  result: undefined
};

// Renders the person transfer import wizard for one workspace.
export function TransferImportPage({ workspaceId }: TransferImportPageProps): ReactNode {
  const { t } = useTranslation("transfer");
  const [state, setState] = useState<ImportWizardState>(initialWizardState);
  const stepLabels = [t("import.step.upload"), t("import.step.decision"), t("import.step.done")] as const;

  // Reads the chosen file with the 20MB pre-check and runs the read-only plan analysis.
  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) {
      return;
    }
    if (file.size > transferImportMaxFileBytes) {
      setState((current) => ({
        ...initialWizardState,
        fileName: file.name,
        fileError: {
          status: "error",
          errorCode: "file_too_large",
          message: t("fileError.oversizeDetail")
        },
        counterpartChoices: current.step === 0 ? {} : {}
      }));
      return;
    }

    const fileContent = await file.text();
    setState({ ...initialWizardState, fileName: file.name, fileContent, isBusy: true });
    const result = await planTransferImport(workspaceId, fileContent);
    if (result.status === "error") {
      setState({ ...initialWizardState, fileName: file.name, fileContent, fileError: result });
      return;
    }

    setState((current) => applyPlan({ ...current, isBusy: false, step: 1 }, result.plan, true));
  }

  // Submits the execute request with the explicit landing decisions.
  async function handleStartImport(): Promise<void> {
    if (state.fileContent === undefined || state.plan === undefined) {
      return;
    }
    const personDecision = buildPersonDecision(state);
    if (personDecision === undefined) {
      return;
    }
    setState((current) => ({ ...current, isBusy: true, executeError: undefined, personNameServerError: undefined, replanNotice: undefined }));

    const result = await executeTransferImport(workspaceId, {
      fileContent: state.fileContent,
      personDecision,
      counterpartDecisions: buildCounterpartDecisions(state)
    });

    if (result.status === "replan") {
      // In-place step-2 rerender with the freshest plan; still-valid choices survive (frontend §2).
      setState((current) =>
        applyPlan({ ...current, isBusy: false, replanNotice: t("import.replanNotice") }, result.plan, false)
      );
      return;
    }
    if (result.status === "error") {
      if (result.errorCode === "role_name_conflict") {
        setState((current) => ({ ...current, isBusy: false, personNameServerError: t("import.person.nameServerConflict") }));
        return;
      }
      setState((current) => ({ ...current, isBusy: false, executeError: result }));
      return;
    }

    setState((current) => ({ ...current, isBusy: false, step: 2, result: result.response }));
  }

  const personBlocked = state.plan?.person.resolution.kind === "blocked_person_already_exists";

  return (
    <AppShell activeRoute="transferImport" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.8}>
          <Typography component="h2" variant="h1">
            {t("common:nav.transferImport")}
          </Typography>
          <Typography sx={{ color: "text.secondary", fontSize: 14 }}>{t("import.subtitle")}</Typography>
        </Stack>

        <Stepper activeStep={state.step} data-testid="transfer-import-stepper">
          {stepLabels.map((label, index) => (
            <Step key={label}>
              <StepLabel error={index === 1 && personBlocked && state.step === 1}>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {state.step === 0 ? renderUploadStep(t, state, handleFileSelected) : null}
        {state.step === 1 && state.plan !== undefined
          ? renderDecisionStep({
              t,
              state,
              plan: state.plan,
              onPersonChoiceChange: (personChoice) => {
                setState((current) => ({ ...current, personChoice }));
              },
              onPersonNameChange: (personName) => {
                setState((current) => ({ ...current, personName, personNameServerError: undefined }));
              },
              onCounterpartChoiceChange: (packageRoleId, choice) => {
                setState((current) => ({
                  ...current,
                  counterpartChoices: { ...current.counterpartChoices, [packageRoleId]: choice }
                }));
              },
              onStartImport: () => {
                void handleStartImport();
              },
              onChangeFile: () => {
                setState(initialWizardState);
              }
            })
          : null}
        {state.step === 2 && state.result !== undefined ? renderResultStep(t, workspaceId, state.result) : null}
      </Stack>
    </AppShell>
  );
}

// Applies a fresh plan to the wizard state; resetChoices=true on first load, otherwise still-valid
// user choices survive the replan and newly appeared conflicts fall back to their defaults.
function applyPlan(state: ImportWizardState, plan: TransferImportPlan, resetChoices: boolean): ImportWizardState {
  const upgradeCandidateRoleId = upgradeCandidateFromPlan(plan);
  const keepUpgrade = !resetChoices && state.personChoice === "upgrade" && upgradeCandidateRoleId !== undefined;
  const personChoice: ImportWizardState["personChoice"] =
    keepUpgrade || (resetChoices && plan.person.resolution.kind === "upgrade_suggested") ? "upgrade" : "create";
  const personName = resetChoices || state.personName.trim().length === 0 ? plan.person.displayName : state.personName;
  const counterpartChoices: Record<string, CounterpartChoice> = {};
  for (const counterpart of plan.counterparts) {
    if (counterpart.resolution.kind !== "name_conflict") {
      continue;
    }
    const previous = resetChoices ? undefined : state.counterpartChoices[counterpart.packageRoleId];
    // Default = bind the suggested same-name role (PRD resolution #3), user may switch to rename.
    counterpartChoices[counterpart.packageRoleId] = previous ?? { action: "bind_existing" };
  }

  return { ...state, plan, personChoice, personName, counterpartChoices };
}

// Reads the current upgrade candidate role id from a plan (suggested or same-name-context option).
function upgradeCandidateFromPlan(plan: TransferImportPlan): string | undefined {
  if (plan.person.resolution.kind === "upgrade_suggested") {
    return plan.person.resolution.roleId;
  }
  if (plan.person.resolution.kind === "name_conflict") {
    return plan.person.resolution.upgradeCandidateRoleId;
  }
  return undefined;
}

// Builds the typed person decision from the wizard state; undefined blocks submission client-side.
function buildPersonDecision(state: ImportWizardState): TransferPersonDecision | undefined {
  if (state.plan === undefined) {
    return undefined;
  }
  if (state.personChoice === "upgrade") {
    const roleId = upgradeCandidateFromPlan(state.plan);
    return roleId === undefined ? undefined : { kind: "upgrade", roleId };
  }
  const displayName = state.personName.trim();
  return displayName.length === 0 ? undefined : { kind: "create", displayName };
}

// Builds explicit decisions for every name_conflict counterpart from the wizard choices.
function buildCounterpartDecisions(state: ImportWizardState): TransferCounterpartDecision[] {
  if (state.plan === undefined) {
    return [];
  }
  const decisions: TransferCounterpartDecision[] = [];
  for (const counterpart of state.plan.counterparts) {
    if (counterpart.resolution.kind !== "name_conflict") {
      continue;
    }
    const choice = state.counterpartChoices[counterpart.packageRoleId] ?? { action: "bind_existing" };
    if (choice.action === "bind_existing") {
      decisions.push({
        packageRoleId: counterpart.packageRoleId,
        action: "bind_existing",
        existingRoleId: counterpart.resolution.suggestedBindRoleId
      });
    } else {
      decisions.push({ packageRoleId: counterpart.packageRoleId, action: "create_renamed", newName: choice.newName.trim() });
    }
  }
  return decisions;
}

// Validates every counterpart rename input; returns true when the decision set is submit-ready.
function counterpartChoicesValid(state: ImportWizardState): boolean {
  if (state.plan === undefined) {
    return false;
  }
  for (const counterpart of state.plan.counterparts) {
    if (counterpart.resolution.kind !== "name_conflict") {
      continue;
    }
    const choice = state.counterpartChoices[counterpart.packageRoleId] ?? { action: "bind_existing" };
    if (choice.action === "create_renamed" && validateRoleDisplayName(choice.newName) !== undefined) {
      return false;
    }
  }
  return true;
}

// Renders step 1: file picker with the 20MB pre-check and inline file-level error envelopes.
function renderUploadStep(
  t: TFunction<"transfer">,
  state: ImportWizardState,
  onFileSelected: (event: ChangeEvent<HTMLInputElement>) => Promise<void>
): ReactNode {
  return (
    <Card data-testid="transfer-import-upload-step">
      <CardContent>
        <Stack spacing={2}>
          <Typography sx={{ fontWeight: 600 }}>{t("import.upload.chooseTitle")}</Typography>
          <Typography sx={{ color: "text.secondary", fontSize: 13.5 }}>{t("import.upload.chooseHint")}</Typography>
          <Box>
            <Button component="label" disabled={state.isBusy} startIcon={<FileUploadOutlinedIcon />} variant="contained">
              {state.isBusy ? t("import.upload.verifying") : t("import.upload.chooseFile")}
              <input
                accept="application/json,.json"
                data-testid="transfer-import-file-input"
                hidden
                onChange={(event) => {
                  void onFileSelected(event);
                }}
                type="file"
              />
            </Button>
          </Box>
          {state.fileError === undefined ? null : (
            <Alert data-testid="transfer-import-file-error" severity="error">
              <Typography sx={{ fontWeight: 600, fontSize: 13.5 }}>
                {t("import.upload.fileErrorHeadline", { fileName: state.fileName ?? "", detail: describeFileError(t, state.fileError) })}
              </Typography>
              <Typography sx={{ fontSize: 13 }}>
                {t("import.upload.codeDetail", { code: state.fileError.errorCode, message: state.fileError.message })}
              </Typography>
            </Alert>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

interface RenderDecisionStepInput {
  t: TFunction<"transfer">;
  state: ImportWizardState;
  plan: TransferImportPlan;
  onPersonChoiceChange: (choice: "create" | "upgrade") => void;
  onPersonNameChange: (name: string) => void;
  onCounterpartChoiceChange: (packageRoleId: string, choice: CounterpartChoice) => void;
  onStartImport: () => void;
  onChangeFile: () => void;
}

// Renders step 2: person landing decision, wasUserSelf hint, and the counterpart review list.
function renderDecisionStep(input: RenderDecisionStepInput): ReactNode {
  const { t, state, plan } = input;
  const resolution = plan.person.resolution;
  if (resolution.kind === "blocked_person_already_exists") {
    return (
      <Card data-testid="transfer-import-blocked">
        <CardContent>
          <Stack spacing={2}>
            <Alert severity="error">{t("import.blocked", { name: plan.person.displayName })}</Alert>
            <Box>
              <Button onClick={input.onChangeFile} variant="outlined">
                {t("import.changeFile")}
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  const upgradeCandidateRoleId = upgradeCandidateFromPlan(plan);
  const nameValidationError = state.personChoice === "create" ? validateRoleDisplayName(state.personName) : undefined;
  const nameConflictHint =
    state.personChoice === "create" && resolution.kind === "name_conflict" && state.personName.trim() === plan.person.displayName.trim()
      ? t("import.person.nameConflictHint")
      : undefined;
  const personNameError = state.personNameServerError ?? nameValidationError ?? nameConflictHint;
  const submitDisabled =
    state.isBusy ||
    (state.personChoice === "create" && (nameValidationError !== undefined || nameConflictHint !== undefined)) ||
    !counterpartChoicesValid(state);
  const conflictCounterparts = plan.counterparts.filter((counterpart) => counterpart.resolution.kind === "name_conflict");

  return (
    <Stack spacing={2.5} data-testid="transfer-import-decision-step">
      {state.replanNotice === undefined ? null : (
        <Alert data-testid="transfer-import-replan-notice" severity="info">
          {state.replanNotice}
        </Alert>
      )}
      {state.executeError === undefined ? null : (
        <Alert data-testid="transfer-import-execute-error" severity="error">
          {t("import.upload.codeDetail", { code: state.executeError.errorCode, message: state.executeError.message })}
        </Alert>
      )}

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Typography sx={{ fontWeight: 600 }}>{t("import.person.sectionTitle")}</Typography>
            {plan.person.wasUserSelf ? (
              <Alert data-testid="transfer-import-was-user-self" severity="info">
                {t("import.person.wasUserSelf")}
              </Alert>
            ) : null}

            {upgradeCandidateRoleId === undefined ? null : (
              <RadioGroup
                onChange={(event) => {
                  input.onPersonChoiceChange(event.target.value === "upgrade" ? "upgrade" : "create");
                }}
                value={state.personChoice}
              >
                <FormControlLabel
                  control={<Radio size="small" />}
                  data-testid="transfer-import-person-upgrade"
                  label={resolution.kind === "upgrade_suggested" ? t("import.person.upgradeSuggested") : t("import.person.upgradeSameName")}
                  value="upgrade"
                />
                <FormControlLabel control={<Radio size="small" />} label={t("import.person.createNew")} value="create" />
              </RadioGroup>
            )}

            {state.personChoice === "create" ? (
              <TextField
                data-testid="transfer-import-person-name"
                error={personNameError !== undefined}
                fullWidth
                helperText={personNameError ?? t("import.person.nameHelper")}
                label={t("import.person.nameLabel")}
                onChange={(event) => {
                  input.onPersonNameChange(event.target.value);
                }}
                size="small"
                value={state.personName}
              />
            ) : null}
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Stack spacing={1.5}>
            <Typography sx={{ fontWeight: 600 }}>{t("import.counterpart.sectionTitle")}</Typography>
            {plan.counterparts.length === 0 ? (
              <Typography sx={{ color: "text.secondary", fontSize: 13.5 }}>{t("import.counterpart.none")}</Typography>
            ) : (
              <Stack divider={<Divider flexItem />} spacing={1.5} data-testid="transfer-import-counterpart-list">
                {plan.counterparts.map((counterpart) => (
                  <CounterpartRow
                    choice={state.counterpartChoices[counterpart.packageRoleId] ?? { action: "bind_existing" }}
                    counterpart={counterpart}
                    key={counterpart.packageRoleId}
                    onChoiceChange={(choice) => {
                      input.onCounterpartChoiceChange(counterpart.packageRoleId, choice);
                    }}
                  />
                ))}
              </Stack>
            )}
            {conflictCounterparts.length > 0 ? (
              <Typography sx={{ color: "text.secondary", fontSize: 12.5 }}>{t("import.counterpart.conflictNote")}</Typography>
            ) : null}
          </Stack>
        </CardContent>
      </Card>

      <Stack direction="row" spacing={1.25}>
        <Button data-testid="transfer-import-start" disabled={submitDisabled} onClick={input.onStartImport} variant="contained">
          {state.isBusy ? t("import.importing") : t("import.start")}
        </Button>
        <Button disabled={state.isBusy} onClick={input.onChangeFile} variant="outlined">
          {t("import.changeFile")}
        </Button>
      </Stack>
    </Stack>
  );
}

interface CounterpartRowProps {
  counterpart: TransferImportPlanCounterpart;
  choice: CounterpartChoice;
  onChoiceChange: (choice: CounterpartChoice) => void;
}

// Renders one counterpart review row: read-only for auto_create/origin_match, radio for conflicts.
function CounterpartRow({ counterpart, choice, onChoiceChange }: CounterpartRowProps): ReactNode {
  const { t } = useTranslation("transfer");
  if (counterpart.resolution.kind === "origin_match") {
    return (
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Typography sx={{ fontWeight: 600 }}>{counterpart.displayName}</Typography>
        <Chip color="success" label={t("import.counterpart.originMatch")} size="small" variant="outlined" />
      </Stack>
    );
  }
  if (counterpart.resolution.kind === "auto_create") {
    return (
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Typography sx={{ fontWeight: 600 }}>{counterpart.displayName}</Typography>
        <Chip label={t("import.counterpart.autoCreate")} size="small" variant="outlined" />
      </Stack>
    );
  }

  const renameError = choice.action === "create_renamed" ? validateRoleDisplayName(choice.newName) : undefined;

  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Typography sx={{ fontWeight: 600 }}>{counterpart.displayName}</Typography>
        <Chip color="warning" label={t("import.counterpart.conflictChip")} size="small" variant="outlined" />
      </Stack>
      <RadioGroup
        onChange={(event) => {
          onChoiceChange(event.target.value === "bind_existing" ? { action: "bind_existing" } : { action: "create_renamed", newName: "" });
        }}
        value={choice.action}
      >
        <FormControlLabel
          control={<Radio size="small" />}
          data-testid={`transfer-import-counterpart-bind-${counterpart.packageRoleId}`}
          label={t("import.counterpart.bindExisting")}
          value="bind_existing"
        />
        <FormControlLabel control={<Radio size="small" />} label={t("import.counterpart.createRenamed")} value="create_renamed" />
      </RadioGroup>
      {choice.action === "create_renamed" ? (
        <TextField
          data-testid={`transfer-import-counterpart-rename-${counterpart.packageRoleId}`}
          error={renameError !== undefined}
          fullWidth
          helperText={renameError ?? t("import.counterpart.renameHelper")}
          label={t("import.counterpart.renameLabel")}
          onChange={(event) => {
            onChoiceChange({ action: "create_renamed", newName: event.target.value });
          }}
          size="small"
          value={choice.newName}
        />
      ) : null}
    </Stack>
  );
}

// Renders step 3: static import result with the typed embedding indexing message.
function renderResultStep(t: TFunction<"transfer">, workspaceId: string, result: TransferPersonImportResponse): ReactNode {
  const encodedWorkspaceId = encodeURIComponent(workspaceId);

  return (
    <Card data-testid="transfer-import-result-step">
      <CardContent>
        <Stack spacing={2}>
          <Alert data-testid="transfer-import-success" severity="success">
            {t(result.personAction === "upgraded" ? "import.result.successUpgraded" : "import.result.successCreated", {
              roleId: result.personRoleId,
              commitId: result.commitId
            })}
          </Alert>
          {result.counterparts.length > 0 ? (
            <Stack spacing={0.75}>
              <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{t("import.result.counterpartTitle")}</Typography>
              {result.counterparts.map((counterpart) => (
                <Typography key={counterpart.packageRoleId} sx={{ color: "text.secondary", fontSize: 13.5 }}>
                  {t("import.result.counterpartLine", { roleId: counterpart.roleId, outcome: describeCounterpartOutcome(t, counterpart.outcome) })}
                </Typography>
              ))}
            </Stack>
          ) : null}
          <Alert data-testid="transfer-import-embedding" severity={result.embeddingIndexing === "queued" ? "info" : "warning"}>
            {result.embeddingIndexing === "queued" ? t("import.result.embeddingQueued") : t("import.result.embeddingUnconfigured")}
          </Alert>
          <Stack direction="row" spacing={1.25}>
            <Button LinkComponent={Link} href={`/workspaces/${encodedWorkspaceId}/roles`} variant="contained">
              {t("import.result.viewRoles")}
            </Button>
            <Button LinkComponent={Link} href={`/workspaces/${encodedWorkspaceId}/chat`} variant="outlined">
              {t("import.result.goChat")}
            </Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Maps typed file-level error codes to the step-1 headline text.
function describeFileError(t: TFunction<"transfer">, error: TransferApiErrorState): string {
  switch (error.errorCode) {
    case "schema_version_mismatch":
      return t("fileError.schemaVersionMismatch");
    case "document_hash_mismatch":
      return t("fileError.documentHashMismatch");
    case "file_too_large":
      return t("fileError.fileTooLarge");
    case "invalid_transfer_file":
      return t("fileError.invalidTransferFile");
    default:
      return t("fileError.default");
  }
}

// Maps counterpart landing outcomes to review text.
function describeCounterpartOutcome(t: TFunction<"transfer">, outcome: TransferPersonImportResponse["counterparts"][number]["outcome"]): string {
  switch (outcome) {
    case "reused_origin":
      return t("counterpartOutcome.reusedOrigin");
    case "bound_existing":
      return t("counterpartOutcome.boundExisting");
    case "created_renamed":
      return t("counterpartOutcome.createdRenamed");
    default:
      return t("counterpartOutcome.createdNew");
  }
}
