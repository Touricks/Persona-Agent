# Implementation Plan: Reply Status Toolcall Enforcement

**Branch**: `016-reply-status-toolcall-enforcement` | **Date**: 2026-06-30 | **Spec**: `specs/016-reply-status-toolcall-enforcement/spec.md`

## Summary

Add contracts and DeepAgent runtime enforcement for the Persona Chat reply-status toolcall. The runtime will assess status from resolved roles/profile blocks/signals, require that tool result before final reply provider input construction, and parse final output through the status-free final reply schema.

## Constraints

- No provider endpoint calls.
- Final response input must use locked status from the policy tool result.
- Final response output must not include `replyStatus`.
- Persistence of chat traces belongs to Task 17.
