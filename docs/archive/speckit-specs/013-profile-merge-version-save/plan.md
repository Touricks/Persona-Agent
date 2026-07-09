# Implementation Plan: Profile Merge and PersonaDocument Version Save

**Branch**: `013-profile-merge-version-save` | **Date**: 2026-06-30 | **Spec**: `specs/013-profile-merge-version-save/spec.md`

## Summary

Implement a DB transaction for backend-owned PersonaDocument version save. Extend contracts with save-version input/result DTOs, add `ProfileBuildRepository.savePersonaVersion`, write commit/document/profile blocks/head/audit/run summary atomically, add DB tests, update READMEs, scans, validation, and commit.

## Constraints

- No provider calls.
- No model-authored document fields.
- Restore remains out of scope.
- Verification/merge policy internals can feed this save operation later; Task 13 owns persistence transaction boundaries.
