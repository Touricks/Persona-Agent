# E3 验收报告 — 工具面 v2 + Voice-Core 常开注入（2026-07-05）

Phase: E3（chat-execution-master-prompt §5）
Status: 完成
前置：E2 验收报告存在（e2-acceptance-20260705.md）；TEXT_* 最小请求可调通（验收链全程真 provider）；开工时三件套全绿。

---

## 1. 实现总览（按 §5 范围八文件链）

### E3-1 registry 工具面 v2 + contracts
- `packages/ai/src/types.ts`：废止 `profile.read.role_block.v1` / `profile.read.relationship_block.v1` / `profile.read.topic_block.v1` / `persona.chat_history.read.v1`；新增 `profile.search.relationship_memory.v1` / `profile.search.topic_memory.v1` / `profile.search.decision_memory.v1` / `persona.chat_sessions.list.v1` / `persona.chat_messages.read.v1`（两处 required 列表同步）。
- `packages/ai/src/schemas/profile-read.ts` / `chat-history.ts`：三 search 输入 schema（统一 `{workspaceId, roleId, personaCommitId?, 对象键?, query}`）+ history 双工具 schema；输出 `{profileBlock}` 不变。
- `packages/ai/src/prompts/persona-chat-agent-system.v2.ts`：新注册 v2 循环系统提示（v2 工具路由、寒暄免检索、指代先消解规则、中文示例）；默认 binding 指向 v2，`AI_PROMPT_OVERRIDES` 可回 v1。
- `packages/ai/src/configs/persona-chat-orchestrator.v2.ts`：七工具 allowlist（6 读 + emit）；v1 config 删除。
- `packages/ai/src/schemas/persona-reply.ts`：`schema.persona.reply.generate.input.v3`（+optional `personaIdentity`）；v2/v3 prompt 均配对 input.v3（回退臂同样收到 identity，对照实验诚实）。
- `packages/contracts/src/chat.ts`：三 search + 双 history 输入 schema；`personaReplyGenerateInputSchema` + `personaIdentity`（optional min(1)）；`roleProfileBlockSectionSchema` 收窄为 `["role_profile","dialogue_style"]`（decision_action 退出直读面）。
- `packages/contracts/src/gate-metadata.ts`：新五工具 DTO 门条目（workspaceId/roleId/personaCommitId owner=orchestrator，对象键与 query owner=tool）；`PersonaReplyGenerateInput` topLevelFields += historyBlocks(orchestrator)、personaIdentity(orchestrator)；`GetRoleProfileBlockInput` 全字段改 orchestrator（直读契约，模型不再触达）。

### E3-2 db 读仓库（packages/db，e3-db 交付）
- `searchRelationshipMemory`：counterpartRoleId 命中 → 现状 B6a 块；否则 `content ILIKE query` 降级取 1 块。
- `searchTopicMemory`：topicKey 词面定位 key（exact-first 排序）；否则 (topic_key|content) ILIKE query。
- `searchDecisionMemory`：subject/query 过滤，零命中回退 `ORDER BY topic_key DESC LIMIT 3` 记录列表尾部最新 N 条，多记录块 `\n\n` 拼接。
- `listHistorySessions`（排除当前会话 + deleted，messageCount join，summary 字段按契约 optional 留待 E5）；`getHistoryMessages`（原分页语义 + targetRoleId 越域 `CHAT_HISTORY_SCOPE_VIOLATION`）。
- `readMemoryIndex`：单 CTE 扫 persona_documents jsonb → 三列表（counterpart displayName join，decisions importOrdinal DESC）。
- decision 按记录拆块：`topic_key = decision:{importOrdinal 六位左补零}:{entryId}`（唯一索引 COALESCE 约束 + 事务内 generated_at 不可区分 → 排序键必须落在 key 上，字典序=数值序）。
- 【声明·错误码统一】relationship 空结果由 `PROFILE_BLOCK_NOT_FOUND` 统一为 `PROFILE_SECTION_EMPTY`（可降级空域语义）；`PROFILE_BLOCK_NOT_FOUND` 仅保留为错误码 union 成员。

### E3-3 orchestrator（packages/deepagent-runtime + apps/worker）
- Voice-Core：`fetchPersonaIdentity` 在分流前确定性直取 role_profile + dialogue_style → `composePersonaIdentity` 三卡（身份卡片 = role_profile 块原文；会话世界观 = 本人身份陈述 + 当前时间（可注入时钟）+ optional 当前情绪基调（从 dialogue 块"近期语气基调"层确定性解析，零额外检索）+ 对话风格块；记忆索引 = counterpart 一句 currentSummary + topic/decision 键位摘要首句，上限 30）。
- trace 真实性/信号隔离：identity 块 id 计入 `usedProfileBlockIds`（∪ 检索命中去重），**不**进 status 的 `retrievedProfileBlockIds`；直取记录为 `fetch_persona_identity` trace 行（succeeded/failed）。
- status 两处修订：core（role_profile）直取失败或无 commit → 循环前 `emptyRetrievalForCoreMiss()` 判 insufficient_profile（零循环行）；`assessReplyStatusDecision` 删除"零检索块 → insufficient"条件（寒暄轮 → answered/ok_profile_context）。dialogue_style 缺失不致命（身份卡降级）。
- `langchain_zero_blocks` → fixed 回退触发器废除（仅真实 run failure 仍回退）。
- fixed 计划重写：roles → search_relationship → search_topic → search_decision（query=用户原文，空域软降级）；history 不在固定序列。`inferTopicHint` 退役删除。
- `langchain/tools.ts`：七工具 wrapper；history 双工具的运行时 scope（当前会话排除 + targetRoleId）由 orchestrator 上下文注入，不来自模型输入；"six-tool"报错文案改 seven-tool；config id v2。
- `apps/worker/persona-chat-reply-provider.ts`：`personaIdentity` 拼接进 `instructions`（systemPrompt 与 taskPrompt 之间——真正 system 位），并从 user 侧 providerInput JSON 剥离（身份与证据物理分离）。

### E3-4 web（apps/web，e3-web 交付）
- `PersonaChatPage.tsx`：`parseMemorySections` 多域解析（`sections` 数组透传 + toolName 分支：relationship/topic/decision/fetch_persona_identity；history 双工具刻意不映射记忆五域）。
- `TraceConsoleChatDetailView.tsx` 源码零改动（assess/generate 工具名未变，核验确认）；测试 fixture 更新为 v2 工具名。

---

## 2. 测试网重冻（ADR-017 三项限定 + 三件负空间断言）

e3-tests 交付，全部断言变更逐条归类（①最终输入形状 / ②固定计划重冻 / ③status 修订 / 负空间 / 机械改名）：

- **fixed-plan-parity**：新固定序列重冻 `[fetch_persona_identity, list_workspace_roles, search_relationship_memory, search_topic_memory, search_decision_memory, assess, generate]`（②）；删除"英文关键词触发 topic hint 追加"测试（②，条件追加机制废除）；usedProfileBlockIds = identity ∪ 检索命中（②/③）；英文歧义澄清断言逐字节冻结不动。
- **负空间断言**（ADR-017 :24 要求 3 件，实交 4 件）：#1 有 commit 会话 personaIdentity 恒非空（含【身份卡片】【会话世界观】）；#2 零检索寒暄 → answered/ok_profile_context；#3 status 决策输入不含 identity 块 id 而 trace usedProfileBlockIds 含之（注入前后 status 输入不变）；#4 dialogue 块有"近期语气基调"时 personaIdentity 含"当前情绪基调："。
- **chat-consumption-narrowing**：role_profile 空 → 循环前 insufficient 路径重写（③a）；删除 langchain_zero_blocks 回退测试（③b）；中文指代歧义 needs_clarification 冻结不动。
- **reply-status-enforcement**：零检索 → answered 重写（③b）；**8 reasonCode 集合相等断言逐字节未动**，全 8 码覆盖核验通过。
- **signal-fixtures**：`zh_missing_domain` 期望 insufficient→answered（③b，已记录）；expectedToolName 联合改 v2 名（机械）。
- **queue-runtime（真 DB 集成）**：零块 langchain run 维持 strategy=langchain / fallbackReason=null / answered（③b）；能力失败回退序列改 v2 固定序列（②机械）。
- **reply-provider 测试**：inputSchemaId v2→v3 双处（binding 配对）；新增 identity 进 instructions 且不进 provider input 的断言。

## 3. 缺陷记录（两项，均已修复）

1. **测试先行发现的运行时接线缺陷**：`buildPersonaReplyGenerateInput` 的类型缺 `personaIdentity` 字段且 parse 对象未展开该字段——spread 被 TS 静默丢弃，Voice-Core 身份组装后从未抵达 provider。负空间断言 #1/#4 先行暴露，orchestrator 侧 2 行修复后转绿（测试网零弱化）。
2. **用户实测发现的 PRD C4 违背（会话历史未入生成）**：`recentMessages` 只进检索 loop prompt，最终生成输入的 `historyBlocks` 仅来自 history 工具调用（fixed 恒空）→ 人格生成回复时看不到本会话历史（跨轮指代失败、v3 prompt 跨轮口头禅节流指令悬空、E1 盲测 q07 追问澄清同根）。修复三件：
   - orchestrator `composeRecentHistoryBlock`：当前会话最近 20 条（排除当前用户消息）恒注入生成输入 historyBlocks 首位（确定性 blockId `history:{sessionId}:recent:limit:20`）；
   - `generate_persona_reply` trace 行 historyBlockCount 改记 finalInput 实际值（原记检索变量，计数失真）；
   - agent-system v2 信号规则强化：指代先对照近期对话消解，可消解者非歧义（配中文示例）。
   - 修复验证（真实链路）：轮1「旅行者在那场战斗里表现如何？」→ answered 调取记忆评价；轮2「他后来怎么样了？」→ answered 指代消解接上文（trace `chat_trace_5ee80cd6-73a7-4ea3-b6a2-4112e0151918`，historyBlockCount=1）。修复前同场景两轮均误判澄清（trace `chat_trace_7e7014a6`/`chat_trace_ac1fbfec` 留档对照）。
   - 影响说明：E1/E2 盲测两臂对称无历史，相对结论不受影响；机器指标脚本已同步重算 recent 块（`recomputeRecentHistoryBlock`）。

## 4. 验收标准 → 命令 → 输出摘录

| 标准 | 命令/操作 | 输出摘录 |
|---|---|---|
| 双路径 parity 重冻 | `pnpm vitest run --root packages/deepagent-runtime` | 7 files, **40 passed**（含 parity 新序列冻结 + 4 件负空间断言） |
| 真 provider langchain 自选 search_* | 真实会话「在人际关系与利益这个话题上…」 | trace `chat_trace_39a378aa-d0ba-4f9f-8f83-8e7226ce53db`：strategy=langchain，`search_topic_memory:succeeded` 命中 1 块 → answered |
| 寒暄零检索 answered（ui-example 病灶反证） | 真实会话「你好，好久不见。」 | trace `chat_trace_5f423160-3758-43c5-b45d-eddda2a56da5`：langchain rounds=1，仅 fetch_persona_identity+emit+assess+generate，**answered**，回复在声线内 |
| identity 恒注入 + 当前情绪基调 | 负空间断言 #1/#4 + 真实 trace | 断言绿（40/40）；每轮 trace 首行均为 `fetch_persona_identity:succeeded` |
| Playwright PRD 故事 1–4 | evidence/e3-story{1..4}-*.png | 1 寒暄 answered（Memory used=Role&Identity+Dialogue Style）；2 话题回忆 answered（+Topics 域）；3 少女首轮歧义单问澄清（trace 见 §5）；4 播种残缺人格 → `fetch_persona_identity:failed` 循环前 insufficient_profile + 引导补料（trace `chat_trace_5dcbe147-6d2d-4279-8bdb-a66d133c34bb`） |
| Postman 全 chat API 路径 | `newman run docs/logs/postman/version/202607052100-chat-e3-toolsurface-v2.json --folder "05 Persona Chat E3 Tool Surface V2"` | **21/21 assertions 通过**（session 创建/详情/消息发送 202/轮询/列表/trace envelope 含 `fetch_persona_identity` 且四个 v1 工具名绝迹/typed errors 404 TARGET_ROLE_NOT_FOUND、400 超长、404 未知会话） |
| 机器指标回归 | `pnpm exec tsx scripts/eval/persona-chat-machine-metrics.ts --workspace … --session ×3` | meanOverfit=0 maxOverfit=0 repeatsPerPair=0，promptVersion 全 v3，第二轮 historyBlocks=1（report/e3-machine-metrics-20260705.json） |
| 普通聊天零 DB 写 | blocks 行数对比 | 基线 28 → 29（+1 为故事4 播种块），全部聊天流量零写 |
| 回归尾栏 | `pnpm typecheck; pnpm test; pnpm lint; git diff --check`（真退出码） | 0 / 0（65 files, 556 tests）/ 0 / 0；修复后复跑 deepagent-runtime 40/40、worker 89/89、ai 45/45、db 108/108、web 179/179 |

## 5. 佐证材料
- 截图：`report/evidence/e3-story1-greeting-answered.png`、`e3-story2-topic-recall.png`、`e3-story3-clarification.png`、`e3-story4-insufficient-boundary.png`
- 指标：`report/e3-machine-metrics-20260705.json`
- Postman：`docs/logs/postman/version/202607052100-chat-e3-toolsurface-v2.json`（root.json 复制加 E3 目录，变量泛化，无密钥）
- 关键 trace：寒暄 `chat_trace_5f423160`；search 命中 `chat_trace_39a378aa`；历史修复 `chat_trace_5ee80cd6`；边界 `chat_trace_5dcbe147`；故事3（少女澄清）`chat_trace_f6a1de92-91c9-4b17-a33c-fe2b43fc074d`（needs_clarification，会话 `chat_session_9f25c2b7`）

## 6. 观察与遗留（不阻塞验收）
1. **langchain 空检索呈现语义**：循环内空域结果（PROFILE_SECTION_EMPTY）在 trace 中记为 `rejected` 行 + 错误反馈给模型（模型可自适应换工具——行为良性），与 fixed 路径的 `succeeded+emptySection` 行语义不一致；建议 E4 检索真分支落地时统一为 `succeeded+emptySection`。
2. `apps/web/scripts/check-p5-chat-langchain-runtime.ts` 与 `apps/web/output/playwright/**` 的 p5 冻结证据仍引用 v1 工具名——历史证据不改写（改写即造假）；p5 校验脚本未接入任何测试通道，E5 触及会话功能时按 v2 重录。
3. `packages/db/persona-chat-trace-repository.test.ts` 两处以 `get_role_profile_block` 作 trace 数据字面量（自由文本列，8/8 绿）——化妆性刷新可选。
4. `PROFILE_BLOCK_NOT_FOUND` 已无抛出点，仅存于错误码 union；确认 deepagent-runtime 无映射后可删（E4 顺手项）。
5. 故事4 播种数据（role_e3story4_broken 等 5 行）保留在 fixture workspace 中作为边界演示；如需清理可按 id 删除。
6. E2 报告遗留观察"status 不匹配升高（NL 块进检索循环）"在 E3 语境下已被状态修订吸收：零检索不再误判 insufficient，实测 4 会话 status 全部符合预期。
