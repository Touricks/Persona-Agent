# Implementation Plan: Agent Chat Transcript Import

**Branch**: `018-agent-chat-transcript-import` | **Date**: 2026-06-30 | **Spec**: `specs/018-agent-chat-transcript-import/spec.md`

## Summary

Add contract, DB, API, and worker support for explicit Persona Chat transcript import. The import transforms chat session messages into an `agent_chat_transcript` source, binds `user` to the allowed user-owned target role, binds `persona_agent` to the simulated chat target as context, and starts the existing Profile Build workflow for only the allowed owner role.

## Constraints

- No provider endpoint calls in the import action.
- No direct long-term memory writes from chat import.
- Only user-owned target roles can be profile-build targets.
- Persona-agent messages are context only and cannot update the simulated target profile.
- The import path writes durable Postgres state and queue outbox rows; Redis/BullMQ remains transport only.
