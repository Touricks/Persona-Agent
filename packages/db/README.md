# packages/db

Status: v8 Phase 0 shell
Owner: Backend/Contracts/Data
Last Updated: 2026-06-27

## Purpose

Database package placeholder for future Drizzle/Postgres persistence. Current
behavior intentionally rejects database access because v8 schema and migrations
have not been initialized after the cleanup.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map and typecheck script. | None beyond root install | Workspace package resolution |
| `src/client.ts` | Exposes `getDb()` placeholder that throws until DB schema exists. | None | Future API/worker persistence code |
| `src/index.ts` | Public export barrel and Phase 0 status constant. | `src/client.ts` | Future API/worker imports |
| `tsconfig.json` | TypeScript project configuration for DB package. | Root TS config | Root `tsc -b` |

## Update Rule

When database clients, schema files, migrations, dependencies, or consumers
change, update this README in the same change.
