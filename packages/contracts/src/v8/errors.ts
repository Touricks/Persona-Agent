import { z } from "zod";

export const v8FoundationErrorCodes = [
  "provider_unavailable",
  "phase_gate_failed",
  "p0_boundary",
  "route_not_implemented"
] as const;

export const v8FoundationErrorCodeSchema = z.enum(v8FoundationErrorCodes);

export type V8FoundationErrorCode = z.infer<typeof v8FoundationErrorCodeSchema>;
