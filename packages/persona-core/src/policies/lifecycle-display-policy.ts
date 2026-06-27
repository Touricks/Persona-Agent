import type { PatternLifecycle } from "@persona-agent/contracts";

export type LifecycleTone = "neutral" | "success" | "warning" | "critical" | "muted";

export interface LifecycleDisplay {
  state: PatternLifecycle;
  label: string;
  description: string;
  tone: LifecycleTone;
}

export const lifecycleDisplayPolicy: Record<PatternLifecycle, Omit<LifecycleDisplay, "state">> = {
  candidate: {
    label: "Candidate",
    description: "Newly observed pattern waiting for additional support or contradiction.",
    tone: "neutral"
  },
  active: {
    label: "Active",
    description: "Currently used pattern with sufficient supporting evidence.",
    tone: "success"
  },
  mixed: {
    label: "Mixed",
    description: "Pattern has both supporting and counter evidence.",
    tone: "warning"
  },
  needs_more_evidence: {
    label: "Needs more evidence",
    description: "Pattern remains visible but requires more grounded observations before use.",
    tone: "warning"
  },
  disabled: {
    label: "Disabled",
    description: "Pattern is retained for audit history and excluded from current use.",
    tone: "muted"
  }
};

export function renderPatternLifecycle(state: PatternLifecycle): LifecycleDisplay {
  return {
    state,
    ...lifecycleDisplayPolicy[state]
  };
}
