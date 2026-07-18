---
schema: rd-document/v1
document: VERIFICATION_PLAN
task_manifest: SET_BY_EXECUTION_SKILL
document_status: draft
---

# <任务标题> — Verification Plan

> 当主实施计划无法清楚承载跨层、浏览器、provider 或部署验证时使用。验证计划定义实施后要产生的证据，不要求在实施前伪造交付证据。

## 1. 验证范围

- 对应要求与计划：<路径 / ID>
- In scope：<填写>
- N/A 面及理由：<填写>

## 2. 要求到证据矩阵

| 要求 / 验收项 | 层级 | 验证步骤 / 命令 | 预期信号 | 证据位置 | owner |
|---|---|---|---|---|---|
| <填写> | <unit / integration / e2e / UI / deploy> | <填写> | <填写> | <填写> | <executor / reviewer> |

## 3. 项目 gates

- 通用 gates：pnpm lint；pnpm typecheck；pnpm test
- UI 验证：Browser validation required for UI-facing work per CLAUDE.md Browser Testing Policy (built-in browser against web :3000 / api :8787; checkout match gate before trusting evidence)
- 外部依赖健康检查：<填写或 N/A + 理由>

## 4. 测试数据与环境

- fixture / seed 来源：<填写>
- 环境准备：<填写>
- 禁止的 mock / fake：<填写>
- 清理方式：<填写>

## 5. 独立验收

- reviewer 输入：<原始目标、批准计划、改动清单、executor 自报>
- reviewer 需亲自重跑：<填写>
- blocked 判据：<缺少哪些证据时不得判 pass>
- 最终放行裁决者：<填写；不得与用户批准计划的权限混淆>
