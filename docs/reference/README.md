# Reference Inputs And Provider API Examples

Status: active
Owner: Project team
Last Updated: 2026-06-27
Applies To: ingestion, parser, provider integration
Depends On: `../prd/PRD_v8.md`
Decision State: accepted

This directory contains implementation references for real input material and
external model/API calls. Treat these files as examples and protocol references,
not as product requirements. Product intent remains in `docs/prd/PRD_v8.md` and
`docs/prd/Appendix_v8.md`.

## Contents

- `input_example/feishu_input.txt`: Feishu transcript-style source input sample.
- `responseAPI_example/`: external Responses API request/response examples.
- `responseAPI_example/json_schema/`: JSON schema request and response examples.

## Usage Rules

Before changing Feishu parsing, canonical input conversion, provider request
construction, or provider response parsing, read the relevant file in this
directory and cite it in the implementation plan or module README update.

Do not copy real credentials into repository files or logs. Provider availability
checks must read local environment configuration and report only redacted status.
