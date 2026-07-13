---
type: fix
scope: chat
layers: [deepagent-runtime]
status: completed
date: 2026-07-11
---

# 101-B（原 099）— 检索循环 provider 请求整形缺陷：回显 assistant 项缺 `partial` 致 Ark 400

> 归档说明：本文保留该运行时缺陷的原始 Trace、根因与修复 provenance。其编号随最终交付统一并入 101；当前运行时与提示词身份以代码、ADR-017/022 及本目录 GOAL 为准。

- 类型: fix（`packages/deepagent-runtime` LangChain→Ark 适配器；无契约、无 DB、无提示词改动）
- 分支: `claude/gracious-shirley-e79cdc`（worktree），与 098 同分支、独立提交
- 来源: 098 运行时 Trace 复现时发现——检索循环第二轮 provider 调用 HTTP 400
  `MissingParameter … missing 'partial' parameter`（模型 `doubao-seed-2-1-pro-260628`）。
  经定位与 098 中文化**无关**，是既有 provider 适配器请求整形缺陷。

## 证据（真机 Trace，session 3325ce2a / message 8049f34b）

| call_seq · kind | prompt | HTTP | 关键 |
|---|---|---|---|
| 1 · retrieval_loop | v3 | 200 | 组装并发送 v3 中文系统提示词；模型对英文寒暄回**纯文本**「Hello there! How's your day going so far?」，未调 `emit_persona_reply_signals` |
| 2 · retrieval_loop | v3 | **400** | ReAct 循环把该纯文本 assistant 回复压回 messages 再请求 → 本轮 input **尾部是 assistant `message` 项** → Ark 判续写模式要 `partial` → 缺失即 400 |
| 3 · final_reply | v4 | 200 | orchestrator 捕获 capability error → fixed 回退 → 用户仍有回复 |

round1 vs round2 唯一差异：round1 input 以 `user` 结尾（200）；round2 末尾多一个
`{type:"message", role:"assistant", status:"completed"}`（400）。MinIO payload 逐项比对确认。

## 根因

- `packages/deepagent-runtime/src/langchain/model.ts:189`：回显的 assistant 文本渲染为
  `{ type:"message", role:"assistant", status:"completed", content:[{type:"output_text", text}] }`
  —— **未带 `partial`**。同文件 184-188 行注释记录了同类历史修复（Ark 曾因缺
  `input.type`/`input.status` 报 400，补齐才过）；该模型现在对**尾部** assistant 项额外要求 `partial`。
  参考契约 `docs/reference/responseAPI_example/POST.md:220`：`partial` 是 InputItem 的
  「assistant 续写模式」布尔字段。
- `packages/deepagent-runtime/src/langchain/agent.ts:115-117`：round 返回纯文本（无 tool call）时
  `messages.push(response)` 后 `continue`，把 assistant 文本留在下轮请求尾部。

与 098 无关：round1 用 `prompt.persona.chat_agent.system.v3` 且 200，中文化运行时已生效；报 400 的
请求整形代码与提示词文本无关，v2 同样会中招，仅因模型对寒暄回纯文本触发第二轮才暴露。

## 影响

- 非致命：fixed 回退兜底；但该模型下检索循环一旦进第二轮即挂，工具检索拿不到结果 → 检索质量退化。
- 附带观察（不在本 fix 内、非缺陷）：`doubao-seed-2-1-pro-260628` 寒暄轮未按指令调
  `emit_persona_reply_signals` 而直接闲聊；单样本，不归因中英文。

## 真机 provider 契约（用捕获的失败请求对 doubao-seed-2-1-pro-260628 重放确证）

| 尾部 assistant `message` 项 | HTTP | provider 反馈 |
|---|---|---|
| 不带 partial | 400 | MissingParameter（原始故障） |
| `partial:false` | 400 | InvalidParameter：「must be **true** for the last assistant message」 |
| `partial:true`（留 status） | 200 | 但语义=续写/prefill：模型接着把那句寒暄续写下去，非重新决策调工具 → 对检索循环错误 |
| 去掉尾部 assistant 项（末项回 user） | 200 | ✓ 正确形状 |

结论：请求整形层无正确解（partial:true 能过但语义错）。真正的 bug 在**循环层**。

## 修法（循环层，非请求整形层）

`packages/deepagent-runtime/src/langchain/agent.ts` 检索循环：某轮模型返回纯文本（无 tool call）时，
不再把该 response 压进**发给 provider 的 `messages`**（避免下一轮尾部 assistant 续写项），改为
**升级**：令下一轮强制 `tool_choice: "emit_persona_reply_signals"`（`forceEmitNext` 标志）；若强制 emit
轮仍无 tool call 则 break 走既有 max_rounds fallback。trace 记录（loopMessages）照旧保留该纯文本轮。
有 tool call 的轮照旧把 response 压进 messages（ReAct 续接）。

目标行为：寒暄轮 = round1(auto)→纯文本→round2(强制 emit，请求末项是 user→200)→模型必调
emit_persona_reply_signals→以 signals 正常收尾（不再 400、不退 fixed fallback、不空转到 6 轮）。

`model.ts` 侧首版 `partial:false` 尝试（provider 证伪）已回退，`messageToResponseInputItems` 保持原样。

## 门禁

- `pnpm deepagent-runtime:check`（含 langchain model 测）
- 全量 `pnpm typecheck`、`pnpm lint`
- 运行时复现（硬）：重启 worker 加载改动后，对 0711TraceFix / 度小满面试官 再发一条寒暄消息，
  Trace 确认检索循环第二轮（若触发）返回 200、不再 `missing partial`；或直接查
  `persona_chat_model_call_refs` 无新的 400。

## 边界

- 只动 `packages/deepagent-runtime` provider 适配器；不碰 098 的提示词/绑定，不碰契约/DB。
</content>
