// Compatibility export for worker-local trace writers. The canonical implementation is shared with the
// API capture boundary in @persona-memory/db so both runtime paths apply model-call-redaction.v1.
export { createModelCallRedactor, isSecretKey, redactSecrets, redactSecretText } from "@persona-memory/db";
