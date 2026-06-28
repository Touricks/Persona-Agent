import { Box, Chip, Container, Divider, Paper, Stack, Typography } from "@mui/material";

import { WorkspaceSelector } from "./workspace-selector";

const contractSurface = [
  "SourceDocument",
  "CanonicalInputMessage",
  "PersonEntity",
  "AnalysisLens",
  "EvidenceWindow",
  "CandidateObservation",
  "EvidenceRef",
  "ObservationRecord",
  "PersonEvidenceIndex",
  "EvidenceGap",
  "PersonaSnapshot",
  "PersonaRepositoryCommit",
  "PersonaDocument",
  "PersonaAnswer",
  "AnswerTrace"
];

export default function HomePage() {
  return (
    <Container component="main" maxWidth="lg" sx={{ py: { xs: 4, md: 7 } }}>
      <Stack spacing={4}>
        <Box>
          <Typography color="text.secondary" gutterBottom sx={{ fontWeight: 700 }} variant="overline">
            v8 Phase 0
          </Typography>
          <Typography component="h1" sx={{ maxWidth: "820px" }} variant="h2">
            Persona Agent
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 2, maxWidth: "860px" }} variant="h5">
            Evidence-grounded persona memory built from canonical conversation evidence, local observations,
            validation, and immutable snapshot commits.
          </Typography>
        </Box>

        <Paper sx={{ borderRadius: 1, p: { xs: 2.5, md: 3 } }} variant="outlined">
          <Stack divider={<Divider flexItem />} spacing={3}>
            <Box>
              <Typography component="h2" variant="h6">
                Active Source
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 1 }}>
                The current product direction is the v8 evidence-grounded persona memory roadmap. Runtime surfaces
                expose implementation status and contract boundaries without coupling UI text to planning file paths.
              </Typography>
            </Box>

            <Box>
              <Typography component="h2" variant="h6">
                Contract Surface
              </Typography>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 1.5 }}>
                {contractSurface.map((name) => (
                  <Chip key={name} label={name} size="small" />
                ))}
              </Box>
            </Box>
          </Stack>
        </Paper>

        <WorkspaceSelector />
      </Stack>
    </Container>
  );
}
