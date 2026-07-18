---
schema: rd-document/v1
document: TRD
task_manifest: SET_BY_EXECUTION_SKILL
document_status: draft
---

# <任务标题> — Technical Requirements Document

> 填写说明：记录实现必须满足的技术契约、质量属性和运行边界。不要把尚未裁决的偏好写成已锁定决定。

## 1. 技术目标与权威链

- 对应 PRD / MDD：<路径>
- 现行技术真值：<docs/core 路径>
- 适用 ADR / 外部标准：<路径或链接>
- 技术成功定义：<填写>

## 2. 运行上下文

- 仓库定位：<填写仓库内相对路径或 workspace 名；不要写本机绝对路径>
- 产品代码范围：`apps/ and packages/`
- 运行时 / 包 / 服务：<填写>
- 环境与外部依赖：<填写；不适用时写 N/A + 理由>

## 3. 功能与契约要求

| ID | 技术要求 | owner / 边界 | 验证方法 |
|---|---|---|---|
| TR-01 | <填写> | <填写> | <填写> |

## 4. 质量属性

| 属性 | 目标 / 阈值 | 测量口径 | 证据 |
|---|---|---|---|
| 正确性 | <填写> | <填写> | <填写> |
| 安全性 | <填写或 N/A + 理由> | <填写> | <填写> |
| 性能 | <填写或 N/A + 理由> | <填写> | <填写> |
| 可观测性 | <填写或 N/A + 理由> | <填写> | <填写> |
| 兼容性 | <填写或 N/A + 理由> | <填写> | <填写> |

## 5. 真实 / mock / fallback 边界

- 最终运行链路：<填写真实依赖>
- 测试允许 mock 的系统边界：<填写>
- 禁止的假数据、静默 fallback 或内存捷径：<填写>

## 6. 迁移、回滚与失败恢复

- 迁移：<填写或 N/A + 理由>
- 回滚：<填写或 N/A + 理由>
- 部分失败与重试：<填写或 N/A + 理由>

## 7. 验证要求

- 项目 gates：pnpm lint；pnpm typecheck；pnpm test
- UI 验证：Browser validation required for UI-facing work per CLAUDE.md Browser Testing Policy (built-in browser against web :3000 / api :8787; checkout match gate before trusting evidence)
- 需保留的证据：<命令、输出、截图、报告或 trace>

## 8. 未决问题

- <同步登记到 DECISIONS.md>
