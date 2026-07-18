---
schema: rd-document/v1
document: AI_CONTRACT
task_manifest: SET_BY_EXECUTION_SKILL
document_status: draft
---

# <任务标题> — AI Contract

> 仅在任务包含模型、prompt、agent、embedding、检索或生成制品时使用。模型与 provider 必须来自项目配置，不在模板中硬编码 ID。

## 1. 用例与边界

- 用户目标：<引用 PRD>
- AI 在链路中的责任：<填写>
- 非 AI fallback / 失败策略：<填写>
- 明确不负责：<填写>

## 2. Provider 与运行配置

| 环境 | Provider / 模型配置来源 | 能力要求 | 超时 / 重试 | 成本边界 |
|---|---|---|---|---|
| <填写> | <配置路径或环境变量名，不写密钥> | <填写> | <填写> | <填写> |

## 3. Prompt、工具与上下文

- Prompt 真值路径：<填写>
- 工具 / agent 边界：<填写>
- 上下文与检索来源：<填写>
- 版本 / trace 关联：<填写>

## 4. 输入、输出与制品契约

| 输入 | 输出 schema | 持久化制品 | 消费者 | 失败表示 |
|---|---|---|---|---|
| <填写> | <路径> | <填写> | <填写> | <填写> |

## 5. 质量、安全与评测

- 质量指标与口径：<填写>
- 数据集 / golden set：<真实来源路径>
- 安全与隐私：<填写>
- 人工复核：<填写>
- 回归与漂移验证：<命令 / 报告>
