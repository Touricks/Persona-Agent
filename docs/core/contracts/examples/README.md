# Contract Examples

Status: Draft
Owner: API + QA
Last Updated: 2026-06-27
Applies To: Request/response examples for behavior-level API contracts
Depends On: `../contract_mapping_v1.md`
Blocks: OpenAPI examples and Postman fixtures
Decision State: Proposed

## 1. Executive Summary

Examples are deferred until `contract_mapping_v1.md` is accepted and the first
DB import slice starts. The first examples should cover source import, import
quality, and validation errors.

## 2. Initial Example Set

| Example | Purpose |
| --- | --- |
| source import JSONL request | DB import foundation |
| source import Feishu request | parser fixture coverage |
| source import success response | staged durable state |
| source import validation error | API envelope and error code |
| readiness redaction response | security gate |

## 3. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Example format | API + QA | Use JSON files when OpenAPI generation begins |
