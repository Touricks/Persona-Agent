// Transfer Import page: 3-step Stepper「上传与校验 → 落地裁决 → 完成」 (frontend decision #7).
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

const stepLabels = ["上传与校验", "落地裁决", "完成"] as const;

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
  const [state, setState] = useState<ImportWizardState>(initialWizardState);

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
          message: "文件超过 20MB 传输上限。"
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
        applyPlan({ ...current, isBusy: false, replanNotice: "情况已变化：工作区角色在分析后发生了变动，请复核并补充决策。" }, result.plan, false)
      );
      return;
    }
    if (result.status === "error") {
      if (result.errorCode === "role_name_conflict") {
        setState((current) => ({ ...current, isBusy: false, personNameServerError: "该名字已被本工作区其他角色占用，请换一个。" }));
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
            Transfer Import
          </Typography>
          <Typography sx={{ color: "text.secondary", fontSize: 14 }}>
            上传单人物导出文件，人物将以新角色（或升格已有 context 角色）落地为可绑定、可构建、可聊天的一等公民。
          </Typography>
        </Stack>

        <Stepper activeStep={state.step} data-testid="transfer-import-stepper">
          {stepLabels.map((label, index) => (
            <Step key={label}>
              <StepLabel error={index === 1 && personBlocked && state.step === 1}>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {state.step === 0 ? renderUploadStep(state, handleFileSelected) : null}
        {state.step === 1 && state.plan !== undefined
          ? renderDecisionStep({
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
        {state.step === 2 && state.result !== undefined ? renderResultStep(workspaceId, state.result) : null}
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
function renderUploadStep(state: ImportWizardState, onFileSelected: (event: ChangeEvent<HTMLInputElement>) => Promise<void>): ReactNode {
  return (
    <Card data-testid="transfer-import-upload-step">
      <CardContent>
        <Stack spacing={2}>
          <Typography sx={{ fontWeight: 600 }}>选择单人物导出文件（.persona-transfer.json）</Typography>
          <Typography sx={{ color: "text.secondary", fontSize: 13.5 }}>
            选择文件后自动校验：格式、schema 版本与内容完整性（hash）。文件大小上限 20MB。
          </Typography>
          <Box>
            <Button component="label" disabled={state.isBusy} startIcon={<FileUploadOutlinedIcon />} variant="contained">
              {state.isBusy ? "校验中…" : "选择文件"}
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
                {state.fileName ?? ""}：{describeFileError(state.fileError)}
              </Typography>
              <Typography sx={{ fontSize: 13 }}>
                {state.fileError.errorCode}: {state.fileError.message}
              </Typography>
            </Alert>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

interface RenderDecisionStepInput {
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
  const { state, plan } = input;
  const resolution = plan.person.resolution;
  if (resolution.kind === "blocked_person_already_exists") {
    return (
      <Card data-testid="transfer-import-blocked">
        <CardContent>
          <Stack spacing={2}>
            <Alert severity="error">
              人物「{plan.person.displayName}」已作为 target 角色存在于本工作区（person_already_exists）。 v1
              不支持向已有人物合并记忆 —— 请换一个文件，或在另一个工作区导入。
            </Alert>
            <Box>
              <Button onClick={input.onChangeFile} variant="outlined">
                换文件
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
      ? "该名字与本工作区已有角色同名，请修改后再导入。"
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
          {state.executeError.errorCode}: {state.executeError.message}
        </Alert>
      )}

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Typography sx={{ fontWeight: 600 }}>人物落地</Typography>
            {plan.person.wasUserSelf ? (
              <Alert data-testid="transfer-import-was-user-self" severity="info">
                此人物是原工作区导出者本人（user_self）。导入后将作为普通人物落地，请确认或修改名称。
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
                  label={
                    resolution.kind === "upgrade_suggested"
                      ? `升格已有角色（同源匹配）：在同一角色上接通记忆，关系记忆自动对齐`
                      : `升格同名 context 角色（请确认确为同一人）`
                  }
                  value="upgrade"
                />
                <FormControlLabel control={<Radio size="small" />} label="新建人物（可改名）" value="create" />
              </RadioGroup>
            )}

            {state.personChoice === "create" ? (
              <TextField
                data-testid="transfer-import-person-name"
                error={personNameError !== undefined}
                fullWidth
                helperText={personNameError ?? "落地后的人物名称；与已有角色同名时须修改。"}
                label="人物名称"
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
            <Typography sx={{ fontWeight: 600 }}>关系对象（counterpart）落地审阅</Typography>
            {plan.counterparts.length === 0 ? (
              <Typography sx={{ color: "text.secondary", fontSize: 13.5 }}>该人物没有携带关系对象。</Typography>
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
              <Typography sx={{ color: "text.secondary", fontSize: 12.5 }}>
                同名仅是建议，绑定会把包内人物的关系记忆挂到所选已有角色上 —— 请确认是否同一人。
              </Typography>
            ) : null}
          </Stack>
        </CardContent>
      </Card>

      <Stack direction="row" spacing={1.25}>
        <Button data-testid="transfer-import-start" disabled={submitDisabled} onClick={input.onStartImport} variant="contained">
          {state.isBusy ? "导入中…" : "开始导入"}
        </Button>
        <Button disabled={state.isBusy} onClick={input.onChangeFile} variant="outlined">
          换文件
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
  if (counterpart.resolution.kind === "origin_match") {
    return (
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Typography sx={{ fontWeight: 600 }}>{counterpart.displayName}</Typography>
        <Chip color="success" label="已自动接通（同源角色复用）" size="small" variant="outlined" />
      </Stack>
    );
  }
  if (counterpart.resolution.kind === "auto_create") {
    return (
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Typography sx={{ fontWeight: 600 }}>{counterpart.displayName}</Typography>
        <Chip label="将自动新建 context 角色" size="small" variant="outlined" />
      </Stack>
    );
  }

  const renameError = choice.action === "create_renamed" ? validateRoleDisplayName(choice.newName) : undefined;

  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Typography sx={{ fontWeight: 600 }}>{counterpart.displayName}</Typography>
        <Chip color="warning" label="同名建议，请确认是否同一人" size="small" variant="outlined" />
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
          label="绑定已有同名角色（默认建议）"
          value="bind_existing"
        />
        <FormControlLabel control={<Radio size="small" />} label="改名新建 context 角色" value="create_renamed" />
      </RadioGroup>
      {choice.action === "create_renamed" ? (
        <TextField
          data-testid={`transfer-import-counterpart-rename-${counterpart.packageRoleId}`}
          error={renameError !== undefined}
          fullWidth
          helperText={renameError ?? "新建 context 角色的名称。"}
          label="新名称"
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
function renderResultStep(workspaceId: string, result: TransferPersonImportResponse): ReactNode {
  const encodedWorkspaceId = encodeURIComponent(workspaceId);

  return (
    <Card data-testid="transfer-import-result-step">
      <CardContent>
        <Stack spacing={2}>
          <Alert data-testid="transfer-import-success" severity="success">
            导入完成：人物已{result.personAction === "upgraded" ? "升格并接通记忆" : "落地为新角色"}（roleId: {result.personRoleId}
            ），memory_import commit：{result.commitId}。
          </Alert>
          {result.counterparts.length > 0 ? (
            <Stack spacing={0.75}>
              <Typography sx={{ fontWeight: 600, fontSize: 14 }}>关系对象落地结果</Typography>
              {result.counterparts.map((counterpart) => (
                <Typography key={counterpart.packageRoleId} sx={{ color: "text.secondary", fontSize: 13.5 }}>
                  {counterpart.roleId} — {describeCounterpartOutcome(counterpart.outcome)}
                </Typography>
              ))}
            </Stack>
          ) : null}
          <Alert data-testid="transfer-import-embedding" severity={result.embeddingIndexing === "queued" ? "info" : "warning"}>
            {result.embeddingIndexing === "queued"
              ? "记忆检索预热中：短时间内召回可能不完整，聊天与画像不受影响。"
              : "本部署未配置检索索引（EMBEDDING/QDRANT）：人物可聊，但没有记忆召回。"}
          </Alert>
          <Stack direction="row" spacing={1.25}>
            <Button LinkComponent={Link} href={`/workspaces/${encodedWorkspaceId}/roles`} variant="contained">
              查看角色注册表
            </Button>
            <Button LinkComponent={Link} href={`/workspaces/${encodedWorkspaceId}/chat`} variant="outlined">
              去聊天
            </Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Maps typed file-level error codes to the step-1 headline text.
function describeFileError(error: TransferApiErrorState): string {
  switch (error.errorCode) {
    case "schema_version_mismatch":
      return "schema 版本不匹配，请用当前版本系统重新导出。";
    case "document_hash_mismatch":
      return "内容完整性校验失败，文件在导出后被修改过。";
    case "file_too_large":
      return "文件过大。";
    case "invalid_transfer_file":
      return "文件无效或类型不符。";
    default:
      return "校验失败。";
  }
}

// Maps counterpart landing outcomes to review text.
function describeCounterpartOutcome(outcome: TransferPersonImportResponse["counterparts"][number]["outcome"]): string {
  switch (outcome) {
    case "reused_origin":
      return "已复用同源角色";
    case "bound_existing":
      return "已绑定既有角色";
    case "created_renamed":
      return "已改名新建 context 角色";
    default:
      return "已新建 context 角色";
  }
}
