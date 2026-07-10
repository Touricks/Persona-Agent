# GOAL: Chat 主 agent Message 格式统一（sender 词表 / channel / content union / 中间轮落库 / 投影适配对）

Status: 待执行
Last Updated: 2026-07-09
Task dir: docs/draft/084-chat-agent-message-format/

## 目标

把 Persona Chat 消息收敛为"一张表 + 两个纯函数投影"：
1. sender 词表全链路改为 `user | assistant | system | tool`（废除 `persona_agent` / `assistant_system`），存量一次性 SQL 迁移 + CHECK 约束。
2. 新增 `channel: "chat" | "trace"` 承载可见性；检索环中间轮（assistant tool_use 轮、tool 结果轮）落库为 trace-channel 消息行，与最终回复同事务。
3. `text` 演进为 `content` discriminated union（text / tool_use / tool_result）；tool 结果存结构化 payload，UI 走 t() 双语渲染。
4. deepagent-runtime 新增 `toBaseMessages` / `fromAIMessage` 纯函数适配对，替代 `formatRecentMessages` 字符串拍平；loop 使用真多轮历史（仅 chat-channel，20 轮 + 16k 字符 drop-oldest 护栏）。
5. 顺带收口：4 份 DB row 接口合一、tool-call id 内部统一 `toolCallId`（删 `tool_call_id ?? toolCallId` 双猜）、model.ts 手写 cast 收窄、worker `Promise<unknown>` 接缝类型化、同事务消息排序 `turn_index`。

## 运行上下文

- 仓库根：`/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent`（pnpm monorepo）。
- 正式技术方案：`docs/draft/084-chat-agent-message-format/design.md`（**每个切片开工前先读对应章节**，schema/DDL/签名全文在该文档，本 GOAL 不重复贴全文）。上游裁决：同目录 `sender-vocab-alignment-note.md`（D1–D6，不得复议）。ADR 草案：`adr-021-draft.md`。
- DB 迁移：`pnpm db:migrate`（`packages/db/scripts/migrate.ts`，journal 表 `persona_schema_migrations`，逐文件事务化）；本仓惯例（见 `packages/db/migrations/0011_*.sql` 头注释）：**新增增量迁移的同时，把常青 `0000_persona_memory_v10.sql` 改成相同最终形态**（fresh test schema 用 0000）。
- 全局验收命令（每切片必跑）：`pnpm typecheck && pnpm test && pnpm lint && git diff --check`。
- No-mock 纪律：最终链路禁止 mock/降级捷径；测试仅可 mock 真系统边界（外部 provider、时间/随机、不可避免 fs）。每切片收尾跑 `rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" <本切片实现文件>` 并解释允许的 test-only 边界。
- External Provider Gate（标注了的切片）：开工前检查 `.env.local` 的 `TEXT_BASE_URL` / `TEXT_ENDPOINT_ID` / `TEXT_API_KEY` 并实测 endpoint 可用；缺失/不健康时**暂停并向用户求助**，禁止 mock 替代。
- 浏览器验证测试用户：`f36meng@gmail.com` / `hm06050821`。
- UI 文案纪律：所有新增/修改的用户可见文案走 `t()` 且**同步补 en 与 zh**（`apps/web/src/i18n/locales/{en,zh}/`），禁止 tsx 内联字面量。
- 模块 README 纪律：切片改了某模块的代码，同切片内核对并更新该模块 `README.md`（文件清单/行为/依赖/消费方）。
- 旧词表残留验收基线：完成后 `rg -n "persona_agent|assistant_system" apps packages scripts` 仅允许命中——迁移 SQL 的 UPDATE 语句、`purge.ts:21` 的 `persona_agents` 表名、import 仓库中关于历史 provenance 标签的注释。

## 锁定决策（不得在实施中翻案）

- 顶层 `text` 字段从 DTO 删除，clean break，不留兼容双字段（design.md §2.2）。
- tool 结果只存结构化 summary，不存 profile block 原文、不存渲染文案（§2.1、§9#3）。
- `persona_chat_tool_calls` 审计表与消息行并存，不合并、无 FK（§6）。
- 中间轮与最终回复同事务批量落库（幂等重放不重复插入），非流式逐条写（§9#5）。
- 过往轮次的 trace-channel 行不回灌 loop prompt（loop 历史只取 `channel === "chat"`）（§4.2）。
- chat 流可见性按 sender 细分（D2 修订版"可见性按 sender 细分"，用户原始需求，非产品待裁决项）：`assistant`+trace 思考轮在 chat 流完全不可见、仅 trace 面板显示；`tool`+trace 结果轮在 chat 流渲染为本地化摘要 chips（"已搜索xxx记忆"样式，非气泡，走 t() 补 en/zh），trace 面板显示完整结构（design.md §7）。
- 历史 canonical/source_speakers 的 `persona_agent` 标签不迁移（provenance 历史事实）（§5）。
- `as never`×3（model.ts:52、agent.ts:61-62）保留不动（§4.4）。
- problem-survey 方向 F（静默 `{}` 降级）排除在外，不顺手修。

---

## Slice S1 — 词表 + channel + content union 全仓机械迁移（行为等价，不写中间轮）

**依赖**：无。**并行**：否（跨切面 rename 波，独占执行）。

**范围**（read design.md §1–§3、§5、§7 前半、§8 eval 部分）：

1. `packages/contracts/src/chat.ts`：按 §2.1 全文替换 `personaChatMessageSchema`（:179-186）为 sender/channel/content union + superRefine + `personaChatMessageText` helper + 新类型导出。`personaChatToolCallSchema`（:240）不动。`packages/contracts/src/contracts.test.ts` 断言同步。
2. 迁移：新建 `packages/db/migrations/0012_chat_message_sender_channel_content.sql`（§3.1 提供全文 DDL）；同步改写 `0000_persona_memory_v10.sql:369-380`（persona_chat_messages DDL + `:380` 注释）；`packages/db/src/schema.ts:443-456` drizzle 定义加 `channel/contentKind/payload/turnIndex`。对 dev DB 跑 `pnpm db:migrate` 验证幂等（跑两遍第二遍 no-op）。
3. Row 合一（§3.4）：新建 `packages/db/src/persona-chat-message-row.ts`（`PersonaChatMessageDbRow` + `personaChatMessageSelectColumns` + `mapPersonaChatMessageDbRow`，含 payload 经契约 union parse 的映射逻辑），从 `packages/db/src/index.ts` 导出；替换四处手写接口：
   - `persona-chat-trace-repository.ts:181-188`（`mapPersonaChatMessageRow` :1001-1010 移入新模块）
   - `persona-chat-read-repository.ts:107-112`（改 `Pick<...>`）
   - `trace-console-repository.ts:191-198`
   - `agent-chat-transcript-import-repository.ts:74-79`（改 `Pick<...>`，含 channel）
4. 写路径（§3.5 前半）：`persona-chat-trace-repository.ts` insert 站点 `:469`/`:508` 的 `"persona_agent"` → `"assistant"`；`insertChatMessage`（:716-751）签名加 `channel`（默认 `"chat"`）、`contentKind`/`payload`/`turnIndex`（本切片恒 text/NULL；`recordPersonaChatTurn` 内 user=0、persona=1，`recordPersonaChatReplyForUserMessage` 的 reply turn_index 取 1）；SQL 字面量 `:431` 与 `:932` 的 `sender='persona_agent'` → `sender='assistant' AND channel='chat'`。
5. 读路径 channel 过滤 + 排序（§3.3）：所有消息列表 ORDER BY 统一 `created_at ASC, turn_index ASC, id ASC`（trace repo :368、read repo :773、import :554、trace-console 对应查询）；`persona-chat-read-repository.ts` 的 `listChatHistoryMessages`（:754-779）与 `listHistorySessionRows` 的 messageCount（:711）加 `channel='chat'` 过滤；`formatChatHistoryMessageLine`（:833）继续输出 sender+text（新词表值）。
6. Import 管线（§5 全部）：skip 规则改 `channel !== "chat"`（:566）、`skippedTraceMessageCount` rename、`sourceSpeakerLabel` 词表 `"user"|"assistant"`、manifest 键 `assistantMessageCount`、summarizer 过滤（:275-276）、warnings 文案（:722-725）。存量 provenance 标签不迁移，加一行注释说明。
7. deepagent-runtime 机械适配（不改行为）：`orchestrator.ts` `requireUserMessage`（:964-971）补 channel 谓词 + content 收窄；`composeRecentHistoryBlock`（:1013-1034）过滤 chat + 改 `personaChatMessageText`；`agent.ts` `formatRecentMessages`（:198-204）暂时改为消费 content（S2 才删除）；`userMessage.text` 各站点改 content 取文。
8. apps/api、apps/worker：测试字面量更新（`api.test.ts`、`queue-runtime.test.ts`）；`persona-chat-service.ts` 透传无逻辑改动，核对 openapi.ts 是否内嵌消息 shape（`rg -n "sender" apps/api/src/openapi.ts`）。
9. apps/web 机械改动（§7）：`PersonaChatPage.tsx` 气泡流先以 `channel === "chat"` 过滤（:1124 map 前；S1 阶段尚无 trace 行落库，行为等价——S3 会把该过滤细化为"assistant-trace 跳过 / tool_result 渲染 chips"的三路分流，本切片不实现 chips）、`.text` → content（:1153/:1161）、`persona_agent` 字面量（:1833）、latest-message 签名基于 chat-channel 列表（:1059-1076）、:641/:661 校验逻辑；`TraceConsoleChatDetailView.tsx:435` 改 `assistant`；`persona-chat-client.test.ts`、`PersonaChatPage.test.tsx`、`TraceConsoleChatDetailView.test.tsx`、`trace-console-client.test.ts` fixtures 更新；`apps/web/scripts/check-p5-chat-langchain-runtime.ts:12/:217` 词表更新。本切片**不新增 UI 文案**（senderUser/persona 标签沿用既有 key）。
10. eval 脚本 SQL（§8）：`scripts/eval/persona-chat-topichint-sampling.ts:268`、`persona-chat-signal-eval.ts:278`、`persona-chat-blindtest-e1.ts:209`、`persona-chat-machine-metrics.ts:180`（:346/:406 的 sender 插值自然跟随新值）改 `sender='assistant' AND channel='chat'`，排序补 turn_index。
11. 其余测试字面量清扫：`rg -ln "persona_agent|assistant_system" apps packages scripts` 逐一处理（workspace-repository.test、persona-chat-*.test、fixed-plan-parity.test、chat-consumption-narrowing.test、persona-chat-orchestrator.test、agent-chat-transcript-import-repository.test、trace-console-repository.test、schema.test 等）。

**验收门**：
- `pnpm db:migrate` 成功且幂等；psql 抽查：`SELECT DISTINCT sender, channel FROM persona_chat_messages` 只含新词表、全部 channel='chat'（存量库）。
- `pnpm typecheck && pnpm test && pnpm lint && git diff --check` 全绿。
- 残留基线：`rg -n "persona_agent|assistant_system" apps packages scripts` 仅剩允许命中（见运行上下文）。
- 行为等价冒烟：`pnpm test --filter @persona-memory/db --filter @persona-memory/deepagent-runtime` 中既有 chat 回复链路测试通过（无中间轮行为变化）。
- README 更新：`packages/contracts/README.md`、`packages/db/README.md`、`packages/deepagent-runtime/README.md`、`apps/web/README.md`（如存在对应文件，核对后更新；缺失则补建）。

---

## Slice S2 — message-bridge 适配对 + loop 真多轮历史 + 中间轮落库 + cast 收窄 + worker 类型化

**依赖**：S1。**并行**：可与 S3 并行（文件域不相交：本片 packages/deepagent-runtime + packages/db + apps/worker；S3 仅 apps/web。同时派单时 S3 用 `isolation: worktree`）。
**External Provider Gate：是**（改 loop 消息构造，必须 live 验证；`.env.local` 的 TEXT_* 三项检查 + endpoint 实测，不可用即暂停问用户）。

**范围**（read design.md §4、§3.5 后半、§6、§9#3/#5/#7）：

1. 新建 `packages/deepagent-runtime/src/langchain/message-bridge.ts`（§4.1 签名全文）：`senderByMessageType` 映射表、`toBaseMessages`（channel 过滤 + excludeMessageId + limit 20 默认 + charBudget 16000 drop-oldest + 空白归一）、`fromAIMessage`、`buildToolResultMessage`、`renderToolResultText`（确定性紧凑投影，唯一 tool 结果文本化点）。纯函数、无 IO，配套单测（往返性质：user/assistant 文本与 toolCall 结构字节级往返；tool_result → renderToolResultText 确定性）。
2. `packages/db/src/persona-chat-trace-repository.ts`（§3.5 后半）：`RecordPersonaChatReplyForUserMessageInput` / `RecordPersonaChatTurnInput` 加 `loopMessages?: PersonaChatLoopMessageInput[]`；事务内 trace 插入后批量插入（channel `'trace'`、traceId 挂当前 trace、turn_index 从 1 递增、final reply 排最后）；幂等路径（`getExistingReplyForUserMessage` 命中）不插入。repo 测试补：中间轮落库行 shape/顺序/幂等重放不重复。
3. `packages/deepagent-runtime/src/langchain/agent.ts`（§4.2）：删除 `formatRecentMessages`（:198-204）；`buildLoopPrompt`（:176-190）去 `recentMessages:` 行；初始 messages 改 `[SystemMessage(loopPrompt), ...toBaseMessages(recent, {channel:"chat", excludeMessageId}), HumanMessage(current)]`（:79）；loop 内新增 `loopMessages` buffer——`:92` push `fromAIMessage(response)`，`:116`/`:146` push `buildToolResultMessage(...)`（成功分支 summary 用结构化字段+blockIds，rejected 分支 status `"rejected"`+error；ToolMessage `tool_call_id` 与行内 `toolCallId` 同源）；`PersonaChatLangChainRetrievalResult` 与 `finishLangChainRetrieval` 透传 `loopMessages`。
4. `packages/deepagent-runtime/src/orchestrator.ts`（§4.3）：`PersonaChatReplyPersistenceInput`（:129-146）加 `loopMessages?`；`generateReply` 持久化调用（:309）传入 langchain 分支的 loopMessages（fixed/纯 fallback 传 `[]`；langchain 跑过再 fallback 时把已产生的 loopMessages 一并落库，对齐 :475 的 toolCalls 合并行为）。
5. `packages/deepagent-runtime/src/langchain/model.ts`（§4.4）：`extractMessageToolCalls`（:173-180）改 `isAIMessage` 守卫 + 类型化 `tool_calls`，删 `as unknown as`；`extractToolMessageCallId`（:183-187）改 `isToolMessage` 守卫 + 类型化 `tool_call_id`，**删除 `?? toolCallId` 双猜**。`as never` 三处不动。
6. `apps/worker/src/chat-response-handler.ts:7-9/:17`（§4.5）：返回类型改 `Promise<PersonaChatOrchestratorResult>`（import from `@persona-memory/deepagent-runtime`）；`dev-worker.ts` 组合根无改动预期，核对编译。
7. 单测：orchestrator/agent 既有测试更新（loop prompt 不再含 recentMessages 行、SystemMessage 开头、loopMessages 断言）；`fixed-plan-parity.test.ts` 确认 fixed 分支零中间轮。

**验收门**：
- Provider Gate 通过后，live 端到端：起本地栈（DB/Redis/api/worker，`PERSONA_CHAT_RUNTIME=langchain`），用测试用户走一次**两轮**对话（第二轮验证多轮历史注入），然后：
  - `psql`：该 session 存在 `channel='trace'` 的 `tool_use`/`tool_result` 行，turn_index 严格递增，final reply 排最后；
  - 消息列表 API（curl/OpenAPI）返回 trace 行且 chat 行 content.kind='text'；
  - 幂等：重发同一 outbox job（或重跑 worker 重试路径）不产生重复 trace 行。
  - `apps/web/scripts/check-p5-chat-langchain-runtime.ts` 跑通。
- `pnpm typecheck && pnpm test && pnpm lint && git diff --check` 全绿；rg mock 扫描并解释。
- README 更新：`packages/deepagent-runtime/README.md`、`packages/db/README.md`、`apps/worker/README.md`。

---

## Slice S3 — Web：chat 流 tool chips + trace 面板中间轮渲染 + i18n + 浏览器验证

**依赖**：S1（编译依赖）；最终浏览器验收依赖 S2 已合入（真实 trace 行）。**并行**：代码可与 S2 并行（`isolation: worktree`），浏览器验收门在 S2 合入后执行。

**范围**（read design.md §7、D2 修订版/D5）：

1. `apps/web/src/chat/PersonaChatPage.tsx` chat 流三路分流（把 S1 的整体 `channel === "chat"` 过滤细化，design.md §7 表格）：`channel === "chat"` → 既有气泡；`sender === "assistant" && channel === "trace"`（tool_use 思考轮）→ 完全不渲染；`content.kind === "tool_result"` → 新增 `renderToolActivityChip(message, t)`——与 persona 气泡同侧的一行小号 Chip（非气泡、无边框背景、低于正文的字号/透明度），文案按 payload 分派：成功检索 `chat:conversation.toolActivity.searched`（zh `已搜索「{{name}}」记忆` / en `Searched "{{name}}" memory`，`{{name}}` 走 toolName→本地化名词映射，映射放 locale 文件）、history 工具 `toolActivity.history`、空域 `toolActivity.empty`、rejected/failed `toolActivity.failed`（warning 配色，沿用 `warningChipSx` 体系）。轮询签名保持基于 chat-channel 行（:1059-1076，S1 已做，回归确认）。
2. `apps/web/src/trace/TraceConsoleChatDetailView.tsx`：新增"检索中间轮"区块——按 `created_at, turn_index` 顺序渲染该 userMessage 关联 trace 的**全部** `channel === "trace"` 消息行：`tool_use` 行显示工具名（+可选 args 摘要 chips）；`tool_result` 行显示完整结构化 summary（status/blockIds/query/emptySection chips），文案用 `t()`（`trace:chatDetail.loop.*`）。数据源：trace console 已有的会话消息读模型（同源，无新 API；若 trace console service 的消息查询过滤了 channel，放开为全量并在视图层分流）。
3. i18n：`apps/web/src/i18n/locales/{en,zh}/chat.json`（`conversation.toolActivity.*` + 工具名词映射）与 `{en,zh}/trace.json`（`chatDetail.loop.*`）全部新 key en/zh 同步补齐，共享名词走 `common` namespace；不得内联字面量（`react/jsx-no-literals` 棘轮覆盖 chat 与 trace 模块确认）。
4. 组件测试：PersonaChatPage 对含 trace 行列表断言——assistant-trace 行零渲染、tool_result 行渲染为 chips（成功/空域/失败三态文案 key 断言）、chat 行气泡正常；TraceConsoleChatDetailView 对 tool_use/tool_result/失败态渲染断言。
5. Playwright 浏览器验证（S2 合入后）：登录 → 进入 chat 会话 → 发消息等待回复 → 断言气泡流无 assistant-trace 泄漏、tool chips 可见且文案为"已搜索…"样式（zh 与 en 各验一次语言切换）→ 打开 Open Trace → 断言中间轮区块渲染完整条目。若 Playwright 阻塞，按 Browser Testing Policy 升级并在报告中说明证据。

**验收门**：
- `pnpm typecheck && pnpm test && pnpm lint && git diff --check` 全绿。
- Playwright 脚本通过（附截图/输出）；en/zh key 数量对齐（无缺翻）。
- 自由输入检查：本切片不新增任何自由文本输入（chat 输入框除外）；若发现例外按纪律记 `docs/core/testing/free-input-exceptions.md`。
- README 更新：`apps/web/README.md`；`docs/core/architecture/modules/i18n.md` 若约定要求登记新 namespace 用法则同步。

---

## Slice S4 — Postman 版本化集合 + 端到端收口验证

**依赖**：S1+S2+S3 全部合入。**并行**：否（收口）。
**External Provider Gate：是**（端到端链路含 provider）。

**范围**（read design.md §8、§10）：

1. Postman：复制 `docs/core/testing/postman/root.json` → `docs/core/testing/postman/version/{YYYYMMDDHHmm}-chat-message-format-unification.json`（**禁改 root.json**），变量保持通用（`baseUrl`/`workspaceId`/`sessionId` 等，无密钥/令牌/原文），新增 case：
   - 发送消息：断言 `message.content.kind === "text"`、`channel === "chat"`、`sender === "user"`；
   - 轮询 response status 至 completed；
   - 消息列表：断言存在 `sender === "assistant" && channel === "chat"` 回复行、（langchain runtime 下）存在 `channel === "trace"` 且 `content.kind === "tool_result"` 行、无 `persona_agent` 值；
   - 典型错误 envelope（会话不存在等）照 root 模板补齐；
   - 用 newman 或 Postman 实跑一遍（参考 `docs/core/testing/postman/postman_newman.md`）。
2. 端到端链条复验（Browser Testing Policy 全路径）：页面状态 → Next proxy → Product API 直连 → 服务进程状态；chat 发送/回复/trace 打开全流程一次。
3. Import 回归：对一个含 trace 行的会话执行 transcript import，断言 canonical 只含 chat 行、speaker label 为 `user`/`assistant`、quality warning 计数为 trace 行数。
4. eval 冒烟：任选一个 eval 脚本（如 `scripts/eval/persona-chat-machine-metrics.ts`）对新数据跑通（不要求跑全量数据集；`eval/data` 未变更，manifest 不动）。
5. 收口清扫：`rg -n "persona_agent|assistant_system" apps packages scripts` 复核基线；`rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy"` 对 084 全部改动文件复扫；全模块 README 终核。

**验收门**：
- newman/Postman 集合全 case 通过；`pnpm typecheck && pnpm test && pnpm lint && git diff --check` 全绿。
- 浏览器全链路证据（截图/日志）齐备。
- 输出偏差清单（如有）供主会话裁决。

---

## 端到端 Verification（主会话验收时重跑）

1. `pnpm db:migrate` 幂等 → `pnpm typecheck && pnpm test && pnpm lint && git diff --check`。
2. Live 双轮对话（langchain runtime）：气泡流无 assistant-trace 泄漏、tool chips 以"已搜索…"样式可见（en/zh 各一次）、trace 面板显示完整中间轮、DB 行 CHECK 全过、turn_index 定序、幂等重放无重复行。
3. newman 跑版本化集合。
4. `rg "persona_agent|assistant_system"` 基线；`rg "tool_call_id \?\? |toolCallId \?\?" packages` 零命中（双猜已删）。

## 风险与后续项（摘自 design.md §10）

- 风险：Ark 多轮 transcript 行为差异（S2 live gate 兜底）；迁移 CHECK 撞脏行（UPDATE 先行 + 事务回滚）；trace 行膨胀（rounds≤6 + 新索引）；rename 波及面（S1 全量门 + rg 基线）。
- 后续项（不做）：方向 F 静默 `{}` 降级治理；消息列表分页；toolCall 审计表 inputSummary/outputSummary 松散袋类型化。
- finalize 提醒：`adr-021-draft.md` 由主会话定夺后落 `docs/core/decisions/`；`docs/core/architecture/modules/chat.md`、`docs/core/contracts/dto_index.md` 同步消息形态描述。
