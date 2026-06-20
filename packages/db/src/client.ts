export function getDb() {
  throw new Error("Database schema is not initialized in restart mode.");
}
