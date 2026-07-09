# Implementation Plan: Persona Chat Trace Persistence

**Branch**: `017-persona-chat-trace-persistence` | **Date**: 2026-06-30 | **Spec**: `specs/017-persona-chat-trace-persistence/spec.md`

## Summary

Add contracts and a DB repository for Persona Chat sessions, messages, tool calls, and traces. Persist a complete chat turn atomically and enforce that saved reply status matches the reply-status tool call.

## Constraints

- No provider endpoint calls.
- No long-term profile memory writes.
- Chat persistence may write only `persona_agents`, `persona_chat_sessions`, `persona_chat_messages`, `persona_chat_tool_calls`, and `persona_chat_traces`.
- Trace Console UI/API remains out of scope until Task 19.
