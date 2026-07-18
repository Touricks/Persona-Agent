---
schema: rd-document/v1
document: DATA_CONTRACT
task_manifest: SET_BY_EXECUTION_SKILL
document_status: draft
---

# <任务标题> — Data Contract

> 仅在任务改变持久化模型、数据交换、迁移或保留策略时使用。

## 1. 数据权威与 owner

- 数据源：<填写>
- canonical owner：<填写>
- 消费者：<填写>

## 2. Schema 与不变量

| 实体 / 事件 | Schema 位置 | 主键 / 标识 | 不变量 | 兼容性 |
|---|---|---|---|---|
| <填写> | <路径> | <填写> | <填写> | <填写> |

## 3. 生命周期

- 创建 / 更新：<填写>
- 保留 / 删除：<填写>
- 隐私与敏感字段：<填写>
- 审计要求：<填写>

## 4. 迁移与回滚

| 阶段 | 操作 | 前置检查 | 成功证据 | 回滚 |
|---|---|---|---|---|
| <填写> | <填写> | <填写> | <填写> | <填写> |

## 5. 验证与证据

- Schema / migration checks：<填写>
- 样本或 fixture 来源：<真实来源路径>
- 需保留证据：<输出位置>
