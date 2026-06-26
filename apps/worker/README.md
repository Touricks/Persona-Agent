# apps/worker

Status: v8 Phase 0 shell
Owner: AI/Evidence/Evaluation
Last Updated: 2026-06-27

## Purpose

Worker process shell for v8 background queues. Current behavior lists canonical
queue names and exposes a dispatcher abstraction; it does not yet connect to
BullMQ or implement queue handlers.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines worker package scripts and workspace dependency. | `@persona-agent/contracts` | Root `pnpm dev`, worker startup/typecheck |
| `src/env.ts` | Reads worker database and Redis connection URLs from environment defaults. | Runtime env | Future worker startup |
| `src/index.ts` | Worker executable entry that starts the worker. | `src/worker.ts` | `pnpm --filter @persona-agent/worker start` |
| `src/observability/logger.ts` | Configures Pino worker logger and job-scoped child logger helper. | `pino` | Future queue handlers |
| `src/queues.ts` | Exposes registered v8 queue names from shared contracts. | `@persona-agent/contracts` | `src/worker.ts`, tests |
| `src/worker.ts` | Creates Phase 0 dispatcher and logs registered queues on startup. | `src/queues.ts` | `src/index.ts`, tests |
| `tsconfig.json` | TypeScript project configuration for worker compilation. | Root TS config | Root `tsc -b` |

## Update Rule

When worker source files, queue names, handler behavior, runtime dependencies,
or consumers change, update this README in the same change.
