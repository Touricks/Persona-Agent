---
schema: rd-document/v1
document: API_CONTRACT
task_manifest: SET_BY_EXECUTION_SKILL
document_status: draft
---

# <任务标题> — API Contract

> 仅在任务包含网络或进程间 API 时使用。若不适用，不复制本模板，并在主计划写明范围理由。

## 1. 契约权威与兼容性

- 权威 schema / spec：<路径>
- 版本策略：<填写>
- 兼容性承诺：<填写>

## 2. 操作清单

| Operation ID | 方法 / 通道 | 路径 / 主题 | owner | 调用方 |
|---|---|---|---|---|
| <填写> | <填写> | <填写> | <填写> | <填写> |

## 3. 请求、响应与错误

| Operation ID | 请求 schema | 成功响应 | 错误码 / 错误体 | 幂等 / 重试 |
|---|---|---|---|---|
| <填写> | <路径或定义位置> | <填写> | <填写> | <填写> |

## 4. 身份、权限与数据保护

- 认证：<填写>
- 授权：<填写>
- 敏感字段与日志规则：<填写>

## 5. 验证与证据

- 契约测试：<命令 / 集合 / consumer-provider 检查>
- 端到端验证：<步骤>
- 需保留证据：<输出位置>
