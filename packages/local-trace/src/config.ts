import { isAbsolute } from "node:path";

export type LocalTraceCaptureMode = "full" | "metadata_only";

export interface LocalTraceConfiguration {
  enabled: boolean;
  captureModelInputOutput: LocalTraceCaptureMode;
  workspaceDirectory?: string;
}

export function readLocalTraceConfig(env: Record<string, string | undefined> = process.env): LocalTraceConfiguration {
  const enabled = parseBoolean(env.PERSONA_LOCAL_TRACE_ENABLED);
  const captureModelInputOutput = parseCaptureMode(env.PERSONA_LOCAL_TRACE_CAPTURE);
  if (!enabled) {
    return { enabled: false, captureModelInputOutput };
  }

  const workspaceDirectory = env.PERSONA_LOCAL_WORKSPACE_DIR;
  if (!workspaceDirectory) {
    throw new Error("PERSONA_LOCAL_WORKSPACE_DIR is required when local trace is enabled.");
  }
  if (!isAbsolute(workspaceDirectory)) {
    throw new Error("PERSONA_LOCAL_WORKSPACE_DIR must be an absolute path when local trace is enabled.");
  }

  return {
    enabled: true,
    captureModelInputOutput,
    workspaceDirectory
  };
}

function parseBoolean(value: string | undefined): boolean {
  return value === "true" || value === "1" || value === "yes";
}

function parseCaptureMode(value: string | undefined): LocalTraceCaptureMode {
  if (value === "metadata_only") {
    return "metadata_only";
  }
  return "full";
}
