---
schema: rd-document/v1
document: IMPLEMENTATION_PLAN
task_manifest: SET_BY_EXECUTION_SKILL
document_status: draft
---

# <任务标题> — Implementation Plan

> 本文件的 `document_status` 只描述文档成熟度。任务执行状态只读取 execution workflow 声明的权威 manifest；agent 不得通过修改本文件 frontmatter 制造任务批准。

## 1. 目标、范围与输入

- 目标：<填写>
- PRD：<路径>
- MDD / TRD：<路径>
- 可选契约：<路径或 N/A + 理由>
- 产品代码范围：`apps/ and packages/`

## 2. 当前状态与目标状态

- 当前实现证据：<file:line、命令输出或运行证据>
- 目标行为 / 结构：<引用已批准设计>
- 保持不变的行为：<填写>

## 3. 锁定决策与批准门

- 锁定决策：<引用 DECISIONS.md 中的 ID，不复制结论>
- 未决事项：<引用 DECISIONS.md 中的 ID>
- 用户批准记录：<DECISIONS.md#批准记录；未批准时写“缺失”>
- 项目附加批准门：Only a human may move awaiting_human_review to approved.

在 execution workflow 要求的用户批准记录缺失时，executor 必须拒绝实施。任务当前状态以权威 manifest 为准。

## 4. 有序实施任务

| ID | 目标与修改范围 | 依赖 | 文件域 | 验收门 | 并行性 |
|---|---|---|---|---|---|
| T-01 | <祈使式任务> | <无 / ID> | <路径> | <可执行验证> | <串行 / 可并行 + 理由> |

## 5. 端到端验证

| 要求 / 验收项 | 验证命令或步骤 | 预期证据 | owner |
|---|---|---|---|
| <PRD/TRD ID> | <填写> | <输出、截图、trace、报告> | <executor / reviewer> |

- 项目 gates：pnpm lint；pnpm typecheck；pnpm test
- UI 验证：Browser validation required for UI-facing work per CLAUDE.md Browser Testing Policy (built-in browser against web :3000 / api :8787; checkout match gate before trusting evidence)

## 6. 迁移、回滚与恢复

- 迁移顺序：<填写或 N/A + 理由>
- 回滚触发条件与步骤：<填写或 N/A + 理由>
- 失败恢复 / 重试：<填写或 N/A + 理由>

## 7. 风险、偏差与变更控制

- 已知风险：<填写>
- 允许偏差：<填写或“无”>
- 发现计划不可行时：停止实施，将偏差写回本任务，并交由设计角色与用户裁决。
- 已批准范围发生实质变化时：停止产品代码修改，更新权威 manifest 与 `DECISIONS.md`，准备 runbook 并等待用户批准明确 revision。

## 8. 状态历史

| 时间 | 从 | 到 | 操作者 | 证据 / 原因 |
|---|---|---|---|---|
| <YYYY-MM-DD HH:mm> | <状态> | <状态> | <user / agent role> | <链接或说明> |
