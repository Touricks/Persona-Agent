# Implementation Plan: Trace Console Read-Only UI/API

**Branch**: `019-trace-console-readonly-ui-api` | **Date**: 2026-06-30 | **Spec**: `specs/019-trace-console-readonly-ui-api/spec.md`

## Summary

Add read-only Trace Console contracts, DB read repository, Fastify GET routes, and a MUI App Router surface. The slice reads persisted Postgres trace tables and renders audit summaries without write controls or fixture builders.

## Constraints

- No provider endpoint calls.
- No write routes or write SQL in Trace Console code.
- No `/test` routes.
- No manual DTO construction UI.
- MUI MCP docs were requested but not exposed by available tools; implementation follows existing local MUI patterns.
