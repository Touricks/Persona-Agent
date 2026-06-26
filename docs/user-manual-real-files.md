# Persona Agent 真实文件使用手册

本手册用于本地演示：用真实 `.txt` 对话文件创建工作区，绑定说话人，然后向系统提问。回答文本必须由已配置的 LLM provider 生成；如果 provider 不可用，界面会显示 `provider-unavailable`，不会用 hardcoded mock answer 兜底。

## 1. 配置 LLM provider

在项目根目录创建 `.env.local`，填入真实 provider 接口：

```bash
TEXT_BASE_URL=https://your-provider.example/api/v3
TEXT_ENDPOINT_ID=your-model-or-endpoint-id
TEXT_API_KEY=your-secret-key
```

不要提交 `.env.local`。如果 `.env.local` 缺失 `TEXT_BASE_URL`、`TEXT_ENDPOINT_ID` 或 `TEXT_API_KEY`，provider-backed 提问会明确失败。

## 2. 启动系统

```bash
pnpm install
pnpm dev
```

打开：

```text
http://127.0.0.1:3000
```

API health 可检查：

```text
http://localhost:8787/health
```

## 3. 准备真实文件

P0 支持 `.txt` 文本。建议每段消息包含说话人、时间、正文，例如：

```text
Mentor
2026/06/19 10:00
先看证据，再给建议。

Student
2026/06/19 10:01
我会整理材料。
```

保持原始说话人标签，不要在文件里预先写 `ideal_role`、`user` 或 `others`。

## 4. 上传并规范化

1. 点击首页的 `Open workspace`。
2. 创建 workspace。
3. 在 `Transcript text` 区域点击 `Load .txt file`，选择真实 `.txt` 文件。
4. 点击 `Normalize timeline`。
5. 检查 timeline 中的说话人和原文顺序。

## 5. 绑定说话人

在 Speaker Binding 区域把原始说话人绑定到产品角色：

- 学习对象绑定为 `ideal_role`
- 当前用户绑定为 `user`
- 其他人绑定为 `others`

点击 `Confirm binding` 后，系统才允许进入提问。

## 6. 提问并检查回答来源

1. 在 Transfer Question 中输入问题。
2. 点击 `Ask`。
3. 如果 `.env.local` provider 正常，页面会显示 `Transfer answer`，并展示 evidence boundary 和 citation。
4. 如果 provider 不可用，页面会显示 `provider-unavailable`。这是预期保护行为，表示系统没有使用 mock answer。

回答中的自然语言 `summary` 来自 API runtime 注入的 LLM provider；evidence ids、answer mode、引用和 no-answer 边界仍由本地 evidence-first 策略控制。

## 7. 验证命令

```bash
pnpm typecheck
pnpm test
pnpm test:e2e
```

provider-aware E2E 规则：

- `.env.local` 健康时必须调用配置的 provider。
- `.env.local` 不健康时必须 skip 或显示明确 `provider-unavailable`。
- 生产和 demo runtime 不允许导入 `tests/utils/test-llm-provider.ts`。

## 8. Demo 和测试数据管理

LLM request builders、prompt templates、demo fixtures、eval questions 统一放在：

```text
packages/ai/
```

常用入口：

- `packages/ai/src/prompts/transfer-answer.ts`
- `packages/ai/src/prompts/attitude-card-extraction.ts`
- `packages/ai/src/prompts/correction-guidance.ts`
- `packages/ai/src/prompts/memory-patch.ts`
- `packages/ai/src/demo/workspace-demo.ts`
- `packages/ai/src/eval/transfer-questions.ts`

修改 demo 场景或 eval 问题时，优先改 `packages/ai`，不要在页面里重新 hardcode。
