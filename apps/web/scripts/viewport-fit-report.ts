// Keeps the viewport gate's stdout report small enough for CI and terminal transports to retain.

export interface ViewportFitSummary {
  checked: number;
  failures: number;
}

export function createViewportFitSummary(checked: number, failures: number): ViewportFitSummary {
  return { checked, failures };
}

export function serializeViewportFitSummary(summary: ViewportFitSummary): string {
  return `${JSON.stringify(summary)}\n`;
}
