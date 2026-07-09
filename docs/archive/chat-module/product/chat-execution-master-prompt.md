# Persona Chat 自然对话 E1–E7 · 总提示词

Status: In Progress（2026-07-05 计划批准；E1–E6 done，仅余 E7 收口）
Scope: 驱动 `chat-execution-plan.md` 七阶段的逐阶段执行提示词
Usage: 一轮对话只执行一个 Phase；把对应 Phase 提示词块整体作为 /goal 输入
Depends On: `./chat-execution-plan.md`、`./chat-product-requirements.md`、`../p7-voice-core-and-memory-recall-design.md`、`../p8-memory-rag-and-tool-surface-v2.md`、ADR-003 Addendum、ADR-017/018/019（含 2026-07-05 晚 Addendum）、`../CLAUDE.md`（验收成本约束）

## 0. 使用方式

1. 查看 §1 进度看板，确认当前应执行的 Phase 与其前置门槛是否满足。
2. 将该 Phase 的提示词块（§3–§9 中的 ```text 块```）整体投喂给 /goal；每个块已内嵌公共段要点，可独立使用。
3. Phase 完成后：回写 §1 进度看板（状态、验收报告路径、真实 trace id/截图路径）；验收报告存 `docs/persona_memory_v10/architecture/chat-module/report/`（命名 `e{N}-acceptance-{YYYYMMDD}.md`）。
4. 任何 Phase 中发现文档间矛盾：停下向用户提问，不自行裁决；发现本文件与 chat-execution-plan.md 冲突时以后者为准并回报。

## 1. 进度看板

| Phase | 内容 | 状态 | 验收报告 | 关键证据 |
|---|---|---|---|---|
| E1 | prompt v3 + 机器指标脚本 | done (2026-07-05) | report/e1-acceptance-20260705.md | fixture: workspace_cccbb041-a4d4-4bdf-a0c9-8572153469c4 / 「博士」persona_commit_1267c15e24349c0207eca09aea577380 + 少女 persona_commit_a5c853cfeb4592407803951cd5015c2c；盲测 40 轮零臂污染（prompt_version v2×20/v3×20）；v3 寒暄 trace chat_trace_be005ed0-d620-470f-8d1d-a21722d4a558、澄清 trace chat_trace_4ff4bde7-5963-4892-9425-938bca39826d；judge/指标 JSON 同目录 e1-*.json |
| E2 | PersonaDocument v12 + NL 回忆笔记渲染 | done (2026-07-05) | report/e2-acceptance-20260705.md | v12 commits：「博士」persona_commit_a1446ff8fc692d2daaabceaf4bf8fbc3 / 少女 persona_commit_0267ca71a4d444cdaee28ab7372a3baf（run 787cd831）；双向视角 SQL+截图（evidence/e2-preview-*.png）；补跑盲测 v3+NL 过拟合率 0、judge 五维全胜；断言改写清单见报告 §2 |
| E3 | 工具面 v2 + Voice-Core 常开注入 | done (2026-07-05) | report/e3-acceptance-20260705.md | 七工具面 + personaIdentity 三卡恒注入（system 位）+ status 两修订 + zero_blocks 回退废除；寒暄零检索 answered trace chat_trace_5f423160-3758-43c5-b45d-eddda2a56da5、langchain 自选 search_topic_memory 命中 trace chat_trace_39a378aa-d0ba-4f9f-8f83-8e7226ce53db、循环前 insufficient trace chat_trace_5dcbe147-6d2d-4279-8bdb-a66d133c34bb；两缺陷修复（personaIdentity 接线 + PRD C4 会话历史未入生成，历史修复 trace chat_trace_5ee80cd6）；newman 21/21；Playwright 故事1-4 截图 evidence/e3-story*.png；断言重冻清单见报告 §2 |
| E4 | RAG 真分支（qdrant + 字节嵌入） | done (2026-07-05) | report/e4-acceptance-20260705.md | packages/embedding 新包 + qdrant compose + build 侧同步索引（run b0a4c166 trace embeddingIndex 16/17 条）+ backfill/reconcile CLI；计数不变量 16=16/17=17、二跑零新增；RAG on 真实 trace chat_trace_aabf987d（三 search strategy=rag 语义命中+score+endpoint 入 trace）；宕机演练 chat_trace_fb6abdf0（answered + embedding_unavailable 成对证据）；off 态字节一致断言；指标回归过拟合 0；E3 冻结断言零改动 |
| E5 | 会话情景记录 + 导入时摘要（扩展：+identity_kind 用户人格闭环 +synthetic 排除前移） | done (2026-07-05) | report/e5-acceptance-20260705.md | 0009 迁移（summary+identity_kind+origin+E6 预埋两列）；导入三段式事务外摘要+防复制守卫（阈值 12 备案）；PRD 故事5 trace chat_trace_eb9febeb（list_history_sessions 摘要头→get_history_messages→接话头）；「枫（我本人）」闭环截图；synthetic 证据=0 + 博士 head 不动 SQL 证据；newman 11/11；585 tests 全绿。E6 范围收缩为 roleplay 语义/身份组件/C2 真值/定向供给 |
| E6 | 对话者身份 + roleplay 语义（收缩后：身份组件/双重拒绝/C2 真值/定向供给；identity_kind+synthetic 已随 E5） | done (2026-07-06) | report/e6-acceptance-20260706.md | 身份选择组件接线 0009 预埋列（self 自动绑 user_self）；roleplay 双重拒绝成对证据（UX 不可见截图 + HTTP 403 ROLEPLAY_SESSION_IMPORT_FORBIDDEN）；C2 对话者真值双模式；定向供给真实 trace chat_trace_6ee5662b + 含 PCV 供给 chat_trace_f7d6c81b（B1）；newman 10/10；597 tests 全绿 |
| E7 | 收口（终局盲测 + 默认切换） | pending | — | — |

已完成的前置决策（不得在任何 Phase 重新讨论）：

- ADR-017：工具面 v2 七工具终形态（roles + 三 search + history 双工具 + emit signals）；fixed-plan-parity 三项限定解冻，重写后重新冻结；get_decision_block 过渡形态取消；
- ADR-018（含 Addendum）：RAG = 字节 Ark embedding（.env.local `EMBEDDING_*`）+ qdrant docker；EmbeddingClient 提炼为新包 `packages/embedding`；向量不入 document hash；降级分支 = 真实数据非 RAG 检索；
- ADR-019（含 Addendum）：v12 三域形状——relationship 不变、topic append 化（topicKey→{currentSummary,entries[]}）、decision 扁平 append 记录列表（带 subject 标签，无 per-key merge）；v12 插入 E2，迁移 0008 wipe；
- ADR-003 Addendum：interlocutorMode self/roleplay + 记忆资格矩阵 + 会话情景记录（E6 实施）；
- ADR-019 Addendum B（2026-07-05 深夜）：relationship 双向视角子域 `perceivedCounterpartView` 入 v12（仅有文本证据时填写，禁弱推断）；dialogue_style 承载会话情绪（E2 读侧"近期语气基调"渲染 + E3 C2 卡"当前情绪基调"字段）；数值化人格演化不做（ADR-015）；会话沉淀维持 E6 既有设计；
- E4 盲测仅两道（E1 后 + E7 收口），中间阶段只跑机器指标；judge = 纯 LLM judge；
- 文档语言：中文为主，代码标识符/路径/命令/surface id 保持英文。

## 2. 全局公共段（每个 Phase 提示词已内嵌，此处为权威原文）

**全局硬边界**（违反任一条即该 Phase 失败，不接受"稍后修复"）：

- reply-status 8 枚举与 reasonCode 集合不动；status 决策保持策略代码（模型只供信号）；`personaChatFinalOutputSchema` 不得加入 replyStatus；
- 工具面严格 = 该 Phase 生效的 registry 白名单；每次调用过 registry 校验 + zod 解析并写 toolcall trace；`emit_persona_reply_signals` 是检索循环唯一正常出口，不得拆分或绕过；
- 普通聊天路径除 trace 外零 DB 写；trace 只读；Preview 不含原始文档；
- fixed-plan-parity 只能在 ADR-017 三项限定范围内改动，改后同 Phase 重新冻结；
- 不引入 checkpointer 作产品真值；禁 PostgresSaver / LangSmith；callback 内零 DB 写；
- 不得为使测试通过而修改既有测试断言（本计划各 Phase 显式列出的除外，须在报告逐条说明）。

**验收成本约束**（`chat-module/CLAUDE.md`）：真实接口验收单源 `TestData/1607-chapter1-feishu.txt` + 双 target「博士」/少女（余者 context）+ 单次提取不测漂移；同周期复用已建 commit（build 侧代码变更才触发一次新构建）；突破限定先报成本获批；provider 健康检查用最小请求。

**回归尾栏**（每 Phase 验收报告固定末节）：`pnpm typecheck`、`pnpm test`、`pnpm lint`、`git diff --check`、`rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy"` 生产路径扫描（test-only 边界 mock 逐条解释）、涉及模块 README 更新。

**报告格式**：逐条"标准 → 命令 → 输出摘录/trace id/截图路径"；未满足项显式列"未满足 + 原因"；不可自动判定项诚实列为人工检查项；禁止综述式"全部通过"。

## 3. Phase E1 提示词 — prompt v3 + 机器指标脚本

```text
阅读 docs/persona_memory_v10/architecture/chat-module/product/chat-execution-plan.md（§3 E1 节）、
chat-product-requirements.md §5（回答规范十四条）、../p7-voice-core-and-memory-recall-design.md §3 L3。
本次只实现 E1（prompt v3 注册切换 + 机器指标脚本）。E2–E7 一律不做；零编排/工具面/合同改动。
发现文档间矛盾时停下来问我。

前置决策（已定，不得重新讨论）：
- v3 在 v2 基础上重写供给语义：废除"using only retrieved profile blocks"的展示暗示，改为
  事实边界约束；answer-first 长度匹配；回忆用自己的话；口头禅单轮至多一次且跨轮不逐字复用；
  clarification 单问号 / insufficient 边界陈述等 status 输出规则逐字继承 v2；
- 机器指标两项：①回忆过拟合率 = 回复与该轮注入块（profileBlocks+historyBlocks）的字符级
  n-gram(≥8) 重叠字符数 ÷ 回复长度，实体白名单（workspace_roles 显示名 + topic keys，来自 DB
  非自由文本）剔除专名；②口头禅跨轮重复率 = 同 session 相邻人格回复间 ≥4 字重复短语计数。

开工前门槛（任一不满足即暂停求助，禁止 mock 绕过）：
1. TEXT_BASE_URL / TEXT_ENDPOINT_ID / TEXT_API_KEY 存在且最小请求可调通；
2. 当前分支 pnpm typecheck / test / lint 全绿。

范围：
- packages/ai：注册 prompt.persona.reply.generate.v3（surfaceId 不变 persona.reply.generate.v1，
  AI_PROMPT_OVERRIDES 可切换/回滚）+ active-versions binding 更新 + registry 测试；
- 机器指标脚本（scripts/eval/ 或 packages/eval-harness，provider-gated 不入 CI 单测通道）：
  输入 = session 的逐轮回复 + 对应 trace 的注入块引用；输出 = 两指标的逐轮值与会话汇总；
- 盲测#1：{基线(v2), v3} 两臂，复用同一已建 persona commit（不重建），固定题集（寒暄/回忆/
  假设/追问 8–12 题）× 2 轮，纯 LLM judge 五维评分 + 两机器指标对照。

硬边界（违反任一条即失败）：
- 不动 orchestrator/工具面/contracts/DB；status 语义与 8 枚举零变化；
- prompt 全部经 registry，生产不得出现库外 prompt 字面量；
- 盲测走验收成本约束（单源已建 commit 复用；本阶段零 build）。

验收标准：
- registry 测试证明 v3 已注册且 binding 生效可回滚（两方向切换断言）；
- 机器指标脚本对至少一个真实 session 产出两指标（附输出摘录）；
- 盲测#1 报告：v3 臂在信息密度/口头禅重复/过拟合率上不劣于基线且拒答正确性零回归
  （judge 评分表 + 机器指标表并列，样本对话原文附录）；
- 回归尾栏全套。报告存 report/e1-acceptance-{日期}.md 并回写进度看板。
```

## 4. Phase E2 提示词 — PersonaDocument v12 + NL 回忆笔记渲染

```text
阅读 docs/persona_memory_v10/architecture/chat-module/product/chat-execution-plan.md（§1 + §3 E2 节）、
docs/persona_memory_v10/adr/ADR-019-memory-layout-object-content-map.md（含 Addendum）。
本次只实现 E2（v12 三域形状 + 五域 NL 块渲染 + 迁移 0008）。E3–E7 一律不做——特别地：
不动工具面、不动 orchestrator、不拆多块。发现文档间矛盾时停下来问我。

前置决策（已定，不得重新讨论）：
- v12 形状（ADR-019 Addendum A2）：relationship 不变；topic 改 topicKey→{currentSummary,
  entries[]}（merge 键 = 既有 normalizedTopic，append 机制参数化复用 B6a：
  profile-merge-sections.ts getOrCreatePendingEntry/importOrdinal/pendingEntryId/finalize）；
  decision 改扁平 append 记录列表（entryId 确定性 hashId、importOrdinal、sourceDocumentIds、
  subject 标签、summary、记录正文；无 per-key merge）；
- 双向视角（ADR-019 Addendum B1）：v12 relationship entry 增 perceivedCounterpartView 子域
  （"对方眼中的目标人物"）；抽取 schema 同一次调用加一字段，仅在有文本证据时填写并引
  evidenceRefs，禁无证据弱推断；mergeSubsectionSections 增一行映射 → relationship_memory，
  自动继承旧 entry 永不改写等全部铁律，零新 merge 逻辑；
- 近期语气基调（ADR-019 Addendum B2）：NL 渲染 dialogue_style 分"近期（最近 build 触及的
  tonePatterns，排前标注）/ 一贯"两层，按观测 build 溯源确定性派生；零 schema 改动、
  零额外 LLM 调用；
- 迁移 0008 照抄 0007 wipe 模式 + persona_profile_blocks.topic_key 列 COMMENT 改通用 memory key；
- E2 仍写单一聚合 decision 块与现有 topic 块布局（getRoleSectionProfileBlock 是无 ORDER BY 的
  LIMIT 1，多行会引入非确定读）；按记录/按 key 拆多块属 E3；
- formatProfileBlock 一遍过改中文 NL 回忆笔记：每域数行短句 gist；dialogue_style examples 保留
  原句并标注"语感样本——模仿节奏用词，禁止逐字照搬"；dialogue_style 增"近期语气基调/一贯基调"
  两层结构（B2）；relationship 段渲染双向视角行（B1，有该子域数据时）；[ProfileBlock] 头/
  section:/方向行三锚点保留；渲染版本号进块或 trace 元数据。

开工前门槛：
1. E1 验收报告存在；2. TEXT_* 最小请求可调通；3. 当前分支三件套全绿。

范围：
- packages/contracts/src/persona-document.ts（v12 schema + version 字符串 + relationship entry
  perceivedCounterpartView 子域）+ contracts.test.ts fixture；relationship 抽取 schema 加该
  候选字段 + 抽取提示词证据纪律一句；
- apps/worker/src/profile-merge-sections.ts / profile-merge-service.ts（§3 E2 列出的行位）；
- packages/db：profile-build-repository.ts（insertPersonaDocument :2434、insertPersonaProfileBlocks
  :2449、formatProfileBlock :2802、buildPersonaDocumentHash :2332）、migrations/0008、schema.ts 注释；
- 同步 persona-chat-read-repository.test.ts:356-401 的本地渲染副本（防与生产渲染静默漂移）；
- apps/web ProfilePreviewPage.tsx:509-522（decision 域改按记录列表，仿 RelationshipMemoryList）
  及关联测试；packages/eval-harness/src/evaluators/drift.ts:242-247 decision 分支容错化
  （仿 relationship :267-311 先例）；
- 一次重建（合法例外：build 侧代码变更）+ 盲测#1 补跑 {NL, v3+NL} 两臂（新 commit，
  与 E1 基线可比性下降如实入报告）。

硬边界：
- 向量/嵌入/qdrant 一概不碰（属 E4）；工具面与 fixed-plan-parity 不碰（属 E3）；
- document hash 只含文档数据（向量等 provider 输出禁止入 hash）；
- Preview 不含原始文档红线不变；replay 确定性：同输入重放产出同 document hash。

验收标准：
- 迁移 0008 幂等执行证明；rebuild 后五域 extracted，decision 记录条目与 topic entries 在
  persona_documents 可见（SQL 摘录）；
- 双向视角：rebuild 后 perceivedCounterpartView 在有证据的 relationship entry 可见（SQL/
  preview 摘录），且每条带 evidenceRefs（无证据不编造断言）；dialogue_style NL 渲染两层
  基调结构断言；
- Preview 页 decision 域按记录渲染截图；三锚点断言通过；
- drift.ts 对 v11/v12 双形状容错测试；机器指标回归（对 E1 值）；
- 回归尾栏全套。报告存 report/e2-acceptance-{日期}.md 并回写进度看板。
```

## 5. Phase E3 提示词 — 工具面 v2 + Voice-Core 常开注入（风险中心）

```text
阅读 docs/persona_memory_v10/architecture/chat-module/product/chat-execution-plan.md（§3 E3 + §4 工具接口规范）、
chat-product-requirements.md §3–§4（上下文组成与表单）、ADR-017（含补注）。
本次只实现 E3。E4 的 RAG 真分支一律不做（三 search 工具只出降级分支）。
发现文档间矛盾时停下来问我。

前置决策（已定，不得重新讨论）：
- 七工具终形态：list_workspace_roles / search_relationship_memory / search_topic_memory /
  search_decision_memory / list_history_sessions / get_history_messages / emit_persona_reply_signals；
  统一输入形态 {对象键?, query}，输出 {profileBlock} 不变；旧 surface
  （profile.read.role_block.v1 等被替代者）废止；
- 降级分支语义（本阶段即最终降级行为）：relationship = currentSummary+最新 entries（现状 B6a）；
  topic = 词面匹配定位 key → currentSummary+最新 entries；decision = 记录列表尾部最新 N 条；
- decision/topic 块本阶段按检索单元拆行（decision 按记录、topic 按 key，key 列复用 topic_key）；
- Voice-Core：retrieveForRuntime 分流前确定性直取 role_profile+dialogue_style →
  personaIdentity（身份卡片 + 会话世界观 + 记忆索引三卡；索引 = counterpart currentSummary 一句
  + topic/decision 键位摘要，上限 30，当前会话近用优先）；会话世界观卡增"当前情绪基调"
  optional 字段（ADR-019 Addendum B2：从 dialogue_style 近期语气基调确定性派生，零额外检索）；
  identity 块 id 计入 usedProfileBlockIds
  （trace 真实性）但不计入 status 信号输入（retrievedProfileBlockIds 维持只含检索命中）；
- status 两处修订：core 直取失败 → 循环前判 insufficient_profile；零检索寒暄轮 → answered
  （ok_profile_context）；langchain_zero_blocks→fixed 回退触发器废除（orchestrator.ts:337-348）；
- list_history_sessions 契约 summary 字段自本阶段定义为 optional（E5 才有值）。

开工前门槛：
1. E2 验收报告存在（v12 已落库且有可用 commit）；2. TEXT_* 最小请求可调通；3. 三件套全绿。

范围（按八文件链 + 压测补全的改名爆炸面）：
- packages/ai：types.ts:27 surfaceIds 增删（含 :50/:63 required 列表）、persona-chat-tools.ts、
  schemas/profile-read.ts、factories.ts:113 description、persona-chat-agent-system v2 模板注册
  （替换 :14 硬编码旧工具名）+ active-versions binding；
- packages/contracts：chat.ts 三 search 工具 input schema + personaReplyGenerateInputSchema 加
  personaIdentity + gate-metadata.ts:695-738 新工具 DTO 门条目；
- packages/deepagent-runtime：langchain/tools.ts:25/:115、orchestrator.ts（:38/:148 工具名单、
  :290 分流前 Voice-Core 直取、:365 fixed 计划重写、:580 personaIdentity 填充、:623 status 修订、
  :337-348 回退触发器废除、inferTopicHint :785 重指向 search_topic_memory 的降级 query 或退役）；
- apps/worker/src/persona-chat-reply-provider.ts:85（personaIdentity 拼进 instructions——
  真正的 system 位）；
- packages/db/src/persona-chat-read-repository.ts 新查询方法（三 search 降级查询 +
  list_history_sessions，排除当前会话，限同 workspace+targetRoleId）；
- apps/web：PersonaChatPage.tsx:1426-1451 工具名→记忆域解析更新 + trace UI 及其测试；
- 测试网重冻：fixed-plan-parity 按新计划重写（三项限定内）+ 三件负空间断言（personaIdentity
  恒非空于有 commit 会话 / 零检索 answered / status 决策输入在 identity 注入前后逐字节一致）+
  profile-read-tools.test.ts:37 名单 + chat-consumption-narrowing.test.ts:128 +
  persona-chat-signal-fixtures.ts。

硬边界：
- 检索循环白名单恰 7 工具且全部经 registry；emit signals 出口机制不动；
- personaChatFinalOutputSchema 不得改动；callback 内零 DB 写；
- 修改冻结断言仅限 ADR-017 三项范围，逐条在报告说明并重新冻结；
- 本阶段零嵌入调用（EMBEDDING_* 不读）。

验收标准：
- fixed/langchain 双路径 parity 重冻通过（新固定计划 = roles → 三 search 降级 → history?
  的确定序列，附断言摘录）；
- 真 provider 下 strategy=langchain 且工具自选含至少一个 search_* 的 trace id；
- 寒暄轮零检索 answered 的真实 trace（对照 ui-example 病灶：不得拒答）；identity 恒注入断言
  （含"当前情绪基调"字段在 dialogue_style 有近期基调数据时非空的断言）；
- Playwright 覆盖 PRD 用户故事 1–4（截图 + trace id）；Postman 版本化集合覆盖 chat 全 API 路径
  （成功 + typed error envelopes）；机器指标回归；
- 回归尾栏全套。报告存 report/e3-acceptance-{日期}.md 并回写进度看板。
```

## 6. Phase E4 提示词 — RAG 真分支

```text
阅读 docs/persona_memory_v10/architecture/chat-module/product/chat-execution-plan.md（§3 E4）、
ADR-018（含 Addendum）。本次只实现 E4。E5–E7 一律不做。发现矛盾停下来问我。

前置决策（已定，不得重新讨论）：
- embedding = 字节 Ark 端点（.env.local EMBEDDING_*）；向量库 = qdrant（docker）；
- 新包 packages/embedding：EmbeddingClient（自 eval-harness 提炼）+ qdrant 适配 + env 解析；
  磁盘缓存可注入——产品运行时不写 eval/ 目录，eval-harness 注入其既有缓存路径；
- 嵌入索引挂 savePersonaVersion（profile-merge-service.ts:162）之后同步执行、失败非致命
  （try/catch 记 pending，不建新 queue；completed_no_delta 跳过）；backfill CLI 兼作 reconcile；
- 嵌入粒度 = 条目级（relationship entry / topic entry / decision record）；
- PERSONA_CHAT_RAG 开关默认 off；向量不入 document hash（qdrant 数据视为可重建缓存）。

开工前门槛（任一不满足即暂停求助，禁止 mock 绕过）：
1. E3 验收报告存在；2. EMBEDDING_* 最小请求可调通（真实向量返回）；3. docker qdrant 可起
  （本阶段内加入 compose）；4. 三件套全绿。

范围：
- packages/embedding 新包 + .env.example EMBEDDING_* 注释改写（产品运行时+eval 共用）+ QDRANT_URL；
- docker-compose.yml qdrant 服务与数据卷 + packages/local-dev 起停纳管；
- apps/worker：savePersonaVersion 后嵌入索引步骤 + backfill/reconcile CLI；
- packages/db / deepagent-runtime：三 search 工具真分支（query 一次嵌入 → qdrant top-k →
  按 refIds 取块）；trace 记录 query 原文/命中 refIds/相似度/embedding_endpoint_id。

硬边界：
- PERSONA_CHAT_RAG=off 时与 E3 行为逐字节一致（回归断言，非口头确认）；
- 嵌入失败/qdrant 不可用 → 降级分支 + trace fallbackReason=embedding_unavailable，绝不 mock；
- 聊天轮内除 trace 外零 DB 写不变（嵌入写发生在 build 侧）；
- 机器指标脚本与盲测断言不因 RAG 改变语义。

验收标准：
- 开关双态回归证明；build 后 qdrant 中条目计数 = 文档条目计数（增量断言：二次 no_delta build
  零新增）；
- RAG on 下真实 trace：模型 query → 命中 refIds 与相似度入 trace（摘录）；
- qdrant 宕机演练：停容器 → 对话仍 answered（降级）→ trace fallbackReason 可见（成对证据）；
- 机器指标回归（重点：过拟合率不因 RAG 注入更多条目而上升）；
- 回归尾栏全套。报告存 report/e4-acceptance-{日期}.md 并回写进度看板。
```

## 7. Phase E5 提示词 — 会话情景记录 + 导入时摘要

```text
阅读 docs/persona_memory_v10/architecture/chat-module/product/chat-execution-plan.md（§3 E5）、
ADR-003 Addendum A3、chat-product-requirements.md §4 C3（历史会话索引行）。
本次只实现 E5。E6–E7 一律不做。发现矛盾停下来问我。

前置决策（已定，不得重新讨论）：
- 摘要只在用户显式导入动作时生成（外部 chat 文件导入链路，事务内一次性）；原生会话零摘要
  （E6 沉淀动作才补第二个生成点）；永不自动/定时生成；
- list_history_sessions 返回情景记录头 {createdAt, title, summary?, 对话人, status, 消息数}
  （契约已在 E3 定 summary optional，本阶段只是有值）。

开工前门槛：1. E3 验收报告存在（history 工具已上线）；2. TEXT_* 可调通；3. 三件套全绿。

范围：
- packages/db 迁移 0009（persona_chat_sessions.summary 列）+ schema.ts + contracts 会话 schema；
- 导入链路（agent-chat-imports 路径）事务内生成摘要 + 存库；
- list_history_sessions 返回含摘要的情景记录头。

硬边界：
- 摘要生成仅由导入动作触发（负空间：普通聊天/归档/定时零摘要写入）；
- 摘要不得整段复制原文（断言：摘要与任一原始消息的 n-gram(≥8) 零重叠或阈值内）；
- trace 只读、聊天轮零写不变。

验收标准：
- 导入 E2E：导入含多轮对话的 chat 文件 → 会话入库带摘要 → 新会话中模型经
  list_history_sessions 看到该情景记录头并可 get_history_messages 取原文（trace id）；
- 摘要防复制断言 + 负空间断言证据；Playwright 覆盖 PRD 用户故事 5；
- 回归尾栏全套。报告存 report/e5-acceptance-{日期}.md 并回写进度看板。
```

## 8. Phase E6 提示词 — 对话者身份 + 沉淀 + synthetic 排除

```text
阅读 docs/persona_memory_v10/architecture/chat-module/product/chat-execution-plan.md（§3 E6）、
docs/persona_memory_v10/adr/ADR-003-conversation-only-memory-update.md（Addendum 全文）、
chat-product-requirements.md §2 用户故事 7 与 §7。
本次只实现 E6。E7 一律不做。发现矛盾停下来问我。

前置决策（已定，不得重新讨论）：
- session 增 interlocutorMode('self'|'roleplay') + counterpartRoleId；创建会话经 role registry
  选择组件确定（零自由文本，Testing policy）；
- self 会话可经显式"沉淀该会话"动作进导入→构建链路（复用 agent-chat-imports 确认门；沉淀时生成
  摘要——摘要第二生成点）；roleplay 会话双重拒绝（UX 入口不可见 + API typed error）；
- 提取资格矩阵（ADR-003 Addendum A2）：只动用户 profile + user-owned RelationshipMemory；
  目标人格五域零触碰；persona 合成发言不作任何域事实证据（消息级 synthetic/origin 标记 +
  提取资格验证器）；
- roleplay 读侧增强：counterpartRoleId 确定后 relationship 记忆定向供给。

开工前门槛：1. E5 验收报告存在；2. TEXT_* 可调通；3. 三件套全绿。

范围：
- 迁移（sessions 两列 + canonical messages synthetic/origin 标记列）+ schema.ts:408 +
  contracts/chat.ts:115/:213/:140 + 两处 repo parse（persona-chat-trace-repository.ts:926 /
  trace-console-repository.ts:1235）；
- 创建会话 UX（身份选择）+ 会话详情身份徽章；沉淀动作 UX + 确认页（展示将被记住的内容概要）；
- 沉淀 API（self 校验 + roleplay typed error）；提取资格验证器（personaBuild 侧过滤器：
  synthetic 发言仅作上下文、评估目标限用户侧）；
- C2 会话世界观的"对话者"字段接真值（PRD §4 C2）。

硬边界：
- roleplay 拒绝必须是数据层（API typed error），UX 隐藏只是第一层；
- 沉淀触发的 build 中目标人格五域 diff 必须为空（负空间断言，非口头确认）；
- 全流程自由文本输入仍仅聊天消息框；
- 默认不沉淀：无任何自动/静默沉淀路径。

验收标准：
- Playwright 用户故事 7 全路径：self 创建→对话→沉淀成功（确认页截图）；roleplay 创建→对话→
  沉淀入口不可见 + 直连 API 得 typed error（成对证据）；
- 沉淀 build 后：用户侧记忆更新可见、目标人格五域 diff 为空（SQL/preview 对照摘录）、
  无 persona 侧发言被引为证据（evidence 引用扫描）；
- roleplay 会话中 relationship 定向供给的真实 trace（供给块含双向视角行，有该子域数据时，
  ADR-019 Addendum B1）；
- 回归尾栏全套。报告存 report/e6-acceptance-{日期}.md 并回写进度看板。
```

## 9. Phase E7 提示词 — 收口

```text
阅读 docs/persona_memory_v10/architecture/chat-module/product/chat-execution-plan.md（§3 E7）、
CLAUDE.md 的 Browser Testing / Postman API Testing 政策、chat-module/CLAUDE.md 成本约束。
本次只实现 E7（终局盲测 + 默认切换 + 运维收口 + 全门验收）。发现矛盾停下来问我。

前置决策（已定，不得重新讨论）：
- 默认配置终态：PERSONA_CHAT_RUNTIME=langchain（既有）+ PERSONA_CHAT_RAG=on + prompt v3 binding；
  PERSONA_CHAT_RAG 开关永久保留为运维 kill switch；
- 终局盲测（第二道）：全维度 LLM judge（拒答正确性/舞台腔/口头禅重复/信息密度/答非所问 +
  回忆正确性）+ 两机器指标，对 E1 基线与各阶段回归线出总对比。

开工前门槛：1. E1–E6 验收报告齐备；2. TEXT_* 与 EMBEDDING_* 可调通；3. qdrant 运行中；
4. 服务可完整重启（DB/Redis/API/worker/web/qdrant）。

范围：
- worker readiness 纳入 qdrant 健康检查；RAG-on 下 provider/qdrant 宕机降级链文档化 + 演练；
- 默认配置切换（无 env 覆盖下产生运行时证据，证明 default-on）；
- 终局盲测执行与总报告；模块 README 全量更新（chat-module + 触及的 packages/apps README）+
  Screen-to-Contract Matrix（docs/persona_memory_v10/ui/）更新；
- Postman 终版集合（docs/logs/postman/version/{YYYYMMDDHHmm}-chat-e7-final.json）。

硬边界：
- 运行时证据必须在默认配置（无 env 覆盖）下产生；
- 最终链路 rg mock/stub/fake 零命中（非测试路径）；
- 整个 Playwright 运行前后 persona_profile_blocks 行数不变（普通聊天零写终验）。

验收标准：
- 终局盲测总报告（对 E1 基线的五维 + 机器指标对比表，达标判定逐维给出）；
- 默认配置三轮真实对话 trace（寒暄 answered / 记忆检索命中 / 澄清单问号，各附 trace id）；
- qdrant 宕机 + provider 宕机两个降级演练成对证据；
- 回归尾栏全套 + 进度看板收口 + 本文件 Status 更新为 Done。
```
