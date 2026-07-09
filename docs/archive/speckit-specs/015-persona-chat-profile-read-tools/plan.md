# Implementation Plan: Persona Chat Profile Read Tools

**Branch**: `015-persona-chat-profile-read-tools` | **Date**: 2026-06-30 | **Spec**: `specs/015-persona-chat-profile-read-tools/spec.md`

## Summary

Add contract parsers, DB read repository methods, and DeepAgent runtime bindings for Persona Chat profile read tools. Return string block wrappers from derived profile blocks and workspace role summaries. Keep the slice provider-free and read-only.

## Constraints

- No provider endpoint calls.
- No writes from profile read tools.
- Do not query or expose full PersonaDocument rows.
- Keep workflow-control tools out of ordinary Persona Chat.
