import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

const requiredFiles = [
  "specs/001-evidence-grounded-persona-memory/implementation-notes.md",
  "specs/001-evidence-grounded-persona-memory/reference-notes.md",
  "specs/001-evidence-grounded-persona-memory/provider-notes.md",
  "specs/001-evidence-grounded-persona-memory/phase1-alignment-review.md",
  "tests/fixtures/v8/README.md",
  "tests/fixtures/v8/import/feishu-reference.txt",
  "tests/fixtures/v8/import/canonical-input.accepted.jsonl",
  "tests/fixtures/v8/import/canonical-input.rejected.jsonl",
  "tests/fixtures/v8/provider/forbidden-fields.json",
  "tests/fixtures/v8/evidence/quote-validation.json",
  "tests/fixtures/v8/persona/commit-answer-seed.json"
];

function readRequired(path) {
  try {
    const content = readFileSync(join(root, path), "utf8");
    if (content.trim().length === 0) {
      throw new Error(`${path} is empty`);
    }
    return content;
  } catch (error) {
    if (error && error.code === "ENOENT") {
      throw new Error(`Missing required Phase 1 artifact: ${path}`);
    }
    throw error;
  }
}

for (const file of requiredFiles) {
  readRequired(file);
}

const implementationNotes = readRequired("specs/001-evidence-grounded-persona-memory/implementation-notes.md");
const referenceNotes = readRequired("specs/001-evidence-grounded-persona-memory/reference-notes.md");
const providerNotes = readRequired("specs/001-evidence-grounded-persona-memory/provider-notes.md");
const alignmentReview = readRequired("specs/001-evidence-grounded-persona-memory/phase1-alignment-review.md");
const fixtureGuide = readRequired("tests/fixtures/v8/README.md");

for (const phrase of [
  "canonical conversation evidence",
  "CandidateObservation",
  "EvidenceRef",
  "ObservationRecord",
  "PersonaRepositoryCommit",
  "PersonaDocument"
]) {
  if (!implementationNotes.includes(phrase)) {
    throw new Error(`implementation-notes.md must mention ${phrase}`);
  }
}

for (const phrase of ["Feishu", "speaker-neutral", "source span", "reply"]) {
  if (!referenceNotes.includes(phrase)) {
    throw new Error(`reference-notes.md must mention ${phrase}`);
  }
}

for (const phrase of ["TEXT_BASE_URL", "TEXT_ENDPOINT_ID", "TEXT_API_KEY", "confidence", "Provider Trace"]) {
  if (!providerNotes.includes(phrase)) {
    throw new Error(`provider-notes.md must mention ${phrase}`);
  }
}

for (const phrase of ["accepted JSONL", "rejected JSONL", "provider", "evidence", "commit"]) {
  if (!fixtureGuide.includes(phrase)) {
    throw new Error(`fixtures README must mention ${phrase}`);
  }
}

for (const phrase of ["PRD_v8.md", "Appendix_v8.md", "No drift found", "Phase 1 does not implement runtime behavior"]) {
  if (!alignmentReview.includes(phrase)) {
    throw new Error(`phase1-alignment-review.md must mention ${phrase}`);
  }
}

const acceptedLines = readRequired("tests/fixtures/v8/import/canonical-input.accepted.jsonl")
  .trim()
  .split("\n");
for (const [index, line] of acceptedLines.entries()) {
  const record = JSON.parse(line);
  for (const field of ["message_id", "timestamp", "speaker", "text"]) {
    if (!(field in record)) {
      throw new Error(`accepted JSONL line ${index + 1} missing ${field}`);
    }
  }
}

const rejectedLines = readRequired("tests/fixtures/v8/import/canonical-input.rejected.jsonl")
  .trim()
  .split("\n");
for (const [index, line] of rejectedLines.entries()) {
  const record = JSON.parse(line);
  if (!record.expectedRejection) {
    throw new Error(`rejected JSONL line ${index + 1} missing expectedRejection`);
  }
}

for (const jsonFile of [
  "tests/fixtures/v8/provider/forbidden-fields.json",
  "tests/fixtures/v8/evidence/quote-validation.json",
  "tests/fixtures/v8/persona/commit-answer-seed.json"
]) {
  JSON.parse(readRequired(jsonFile));
}

const packageJson = JSON.parse(readRequired("package.json"));
for (const scriptName of ["check:provider", "validate:phase1"]) {
  if (!packageJson.scripts?.[scriptName]) {
    throw new Error(`package.json must define ${scriptName}`);
  }
}

console.log("Phase 1 artifacts are present and structurally valid.");
