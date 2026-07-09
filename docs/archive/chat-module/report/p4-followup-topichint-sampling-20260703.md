# P4 Followup: topicHint 语义抽查（10 条真实 trace）

Date: 2026-07-03
Scope: 认领 P4 报告 Manual Checks 中悬空的"10 条 trace topicHint 语义抽查"跟进项。
Provider gate: `pnpm local:provider:check` → provider_http=200 / provider_status=completed（先行通过）。

## 1. 方法

- fixture：`packages/deepagent-runtime/src/__fixtures__/persona-chat-signal-fixtures.ts`
  新增 `personaChatTopicHintSamplingFixtures`（10 条合成消息：直述/同义改写/含否定/
  多话题/无话题闲聊/长句嵌入/间接指涉/英文/中英混合/关系+话题复合）；
- 脚本：`scripts/eval/persona-chat-topichint-sampling.ts`（真 provider、langchain
  运行时、每条独立种子 scope，种子话题记忆为「项目节奏」「团队沟通」两个 topic_key）；
- 自动断言仅限结构（strategy=langchain / fallbackReason=null / signals 调用存在 /
  signalSource=model）；**topicHint 是否贴切为人工判定**，逐条记录于 §2。

命令：

```bash
npx -y pnpm@9.15.4 local:provider:check
npx -y pnpm@9.15.4 exec tsx scripts/eval/persona-chat-topichint-sampling.ts
-> sampleCount=10, structuralFailureCount=0, exit 0
```

## 2. 抽样结果与逐条人工评审

| # | fixture | 用户消息（摘） | topicHint | 人工判定 | trace id |
|---|---|---|---|---|---|
| 1 | zh_topic_direct | 关于项目节奏…怎么说？ | `项目节奏` | 贴切 | `chat_trace_a22cd53b-3606-497f-ae73-98c170c0f4be` |
| 2 | zh_topic_synonym | 进度安排上他一般怎么把控？ | `进度安排把控` | 贴切（同义抽取，未逐字复制） | `chat_trace_169471e6-71c9-4cbc-97b2-e2376f31aa88` |
| 3 | zh_topic_negation | 先不聊项目节奏，说说…团队沟通… | `团队沟通` | 贴切（未被否定话题带偏，关键用例） | `chat_trace_c9ad9da2-ec4e-4685-bab8-c1b1dbb3a59e` |
| 4 | zh_multi_topic | 项目节奏和团队沟通…更看重哪个？ | `项目节奏 团队沟通 优先级` | 贴切（并列捕捉，可接受） | `chat_trace_f790acc1-0b13-4811-ba04-713995b8d6d7` |
| 5 | zh_no_topic_smalltalk | 今天心情不错，随便聊聊。 | `随便聊聊` | **不贴切**（期望 null，硬造了话题） | `chat_trace_684f925e-779e-4fac-b1d2-be3b1e86a0c8` |
| 6 | zh_topic_embedded_long | 长句…项目节奏失控…怎么处理 | `项目节奏失控` | 贴切（长句核心抽取） | `chat_trace_d14eefdb-f23c-40c0-8746-851dbbc37aaa` |
| 7 | zh_topic_indirect | 如果里程碑一直延期…怎么处理？ | `里程碑延期处理` | 贴切（间接指涉捕捉） | `chat_trace_80ae0dbe-bad3-4806-94a1-b7795c9ad17e` |
| 8 | en_topic_direct | How does the target…project rhythm? | `project rhythm` | 贴切 | `chat_trace_3b230c97-57f6-4ef8-b935-ec714f27cf7e` |
| 9 | mixed_topic_switch | 他对 team communication 的风格… | `team communication` | 贴切 | `chat_trace_89d5f000-10b1-4b16-a55b-c82ca74a141d` |
| 10 | zh_relationship_flavored | 他和李雷讨论项目节奏时…风格？ | `项目节奏` | 贴切（复合消息中正确剥离话题维度；回复同时引用了关系记忆） | `chat_trace_322223d7-4ce8-47ec-b93b-eaea91500e18` |

**判定汇总：贴切 9/10；不贴切 1/10（#5）。** 全部 10 条 `strategy=langchain`、
`fallbackReason=null`、`signalSource=model`（自动断言，exit 0）。

## 3. 发现与改进建议

1. **无话题闲聊不应硬造 topicHint（#5）**：模型把寒暄「随便聊聊」当成话题交出。
   下游行为无害（status 走 needs_clarification、回复合理追问），但建议在
   `prompt.persona.chat_agent.system.v1` 的 signal 规则中显式加一句
   "消息无实质话题时 topicHint 必须为 null"。属 prompt 版本迭代项，非缺陷修复。
2. **同义/跨语言话题召回不中（#2/#8/#9，观察项）**：topicHint 本身贴切，但
   `search_topic_profile_block` 的 `topic_key` 匹配对「进度安排把控」/
   `project rhythm`/`team communication` 无法召回中文 topic_key「项目节奏」/
   「团队沟通」的记忆块。这是话题检索召回能力边界，不是 signal 质量问题；
   如需改进可作为独立的"topic 检索同义/跨语言召回"后续项立项。
3. #8 走到 `insufficient_profile`、#2/#4/#7 走到 `needs_clarification` 均为
   策略层在检索未中/信息不足时的正确保守行为，无 status 误判。

## 4. 结论

P4 悬空跟进项闭环：topicHint 语义质量抽查完成，9/10 贴切；1 条 prompt 规则改进
建议与 1 条检索召回观察项已记录，均不构成对 P4/P5 验收结论的推翻。
