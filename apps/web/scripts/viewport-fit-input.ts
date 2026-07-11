// Serializable inputs passed into the browser realm by the viewport-fit gate.
// Keeping this mapping pure makes every page.evaluate dependency explicit.

export interface ViewportFitRouteInput {
  label: string;
}

export interface ViewportEvaluationInput {
  anchors: string[];
  criticals: string[];
  expectsWorkspaceCanvas: boolean;
  routeLabel: string;
}

export function createViewportEvaluationInput(
  route: ViewportFitRouteInput,
  anchors: string[],
  criticals: string[],
  expectsWorkspaceCanvas: boolean
): ViewportEvaluationInput {
  return {
    anchors,
    criticals,
    expectsWorkspaceCanvas,
    routeLabel: route.label
  };
}
