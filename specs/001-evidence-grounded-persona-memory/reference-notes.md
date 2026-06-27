# Reference Notes: Feishu Input

## Source File

Read before parser implementation:

- `docs/reference/input_example/feishu_input.txt`

## Parser Constraints

- Treat the Feishu export as a text transcript with metadata, keywords, a
  transcript heading, speaker labels, timestamps, and message text.
- Preserve original speaker labels such as `说话人 1` and `说话人 2` as source
  labels. Do not infer stable PersonEntity identity from labels alone.
- Convert parsed messages into speaker-neutral canonical input before any
  downstream evidence, binding, or persona module consumes them.
- Preserve source span information so later EvidenceRef records can trace back
  to the original transcript text.
- Preserve timestamps when present. Timestamp parsing failure should create a
  parser warning instead of fabricated time.
- Reply relationships may be captured only when the source gives enough
  structural evidence. The parser must not semantically guess reply edges.
- Import quality must expose speaker coverage, timestamp coverage, duplicate
  risk, reply resolution warnings, and low-quality sections.

## Fixture Coverage

The Phase 1 Feishu fixture keeps representative metadata and several speaker
turns from the reference export. Later parser tests should verify that the
fixture becomes canonical JSONL while preserving speaker-neutral labels, source
span, timestamp, and reply warning behavior.
