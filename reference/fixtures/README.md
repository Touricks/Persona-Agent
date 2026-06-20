# Demo Fixture Guide

Fixtures in this directory support the Judgment Transfer Console MVP validation
loop. Keep raw private transcripts local unless the user explicitly asks to
commit sanitized examples.

## Expected Fixture Types

- WeChat-style `.txt` transcript.
- Feishu-style `.txt` transcript.
- Meeting-style `.txt` transcript.
- Transfer-question fixture JSON for answer-mode and citation evaluation.

Each committed fixture should document its source format, expected speaker labels,
and whether timestamps are present.
