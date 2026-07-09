# Postman And Newman Plan

Status: Accepted synthesis
Owner: API/testing maintainers
Last Updated: 2026-07-01
Applies To: Product API smoke collections
Depends On: `docs/logs/postman/`
Blocks: API-backed workflow changes without smoke coverage
Decision State: Accepted

## 1. Collection Policy

Use `docs/logs/postman/root.json` only as a baseline. For feature work, copy it
to:

```text
docs/logs/postman/version/{YYYYMMDDHHmm}-{summary}.json
```

Then add module-specific requests to the copied collection.

## 2. Current Coverage

Current versioned collections cover:

- main workspace/source/roles/profile flow;
- chat session message API;
- chat-response worker smoke;
- trace detail routes;
- explicit chat transcript import.

## 3. Secret Rules

Collections must not contain provider keys, bearer tokens, DB URLs, Redis URLs,
raw source text, or local secrets.
