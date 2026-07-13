// Worker compatibility facade for the shared S2 capture boundary. API must consume the same package
// instead of importing this app-local module, preventing runtime-specific redaction or mapping drift.
export {
  buildWorkspaceModelCallCapture,
  createWorkspaceModelCallCaptureCoordinator,
  type CreateWorkspaceModelCallCaptureCoordinatorInput
} from "@persona-memory/db";
