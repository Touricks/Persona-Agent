# Implementation Plan: Restore and Retention

**Branch**: `014-restore-retention` | **Date**: 2026-06-30 | **Spec**: `specs/014-restore-retention/spec.md`

## Summary

Extend contracts and DB repository behavior for restore and retention. Add restore/head movement DTOs, retention cleanup DTOs, repository methods to restore an existing commit and discard retained source/canonical text after successful merge, tests, docs, scans, validation, and commit.

## Constraints

- No provider calls.
- Restore must not create commits/documents.
- Retention must preserve PersonaDocument and version history readability.
