---
type: feat
scope: chat
layers: [docs]
status: completed
date: 2026-07-05
---

# Chat 模块执行计划（E1–E7）—— 裁决整编与阶段定义

Status: Approved（2026-07-05 用户批准）；E1–E6 completed（验收报告见 docs/archive/chat-module/report/），E7 未开始（audited 2026-07-06）。本文是 chat E 系列的权威执行记录
Date: 2026-07-05
Owner: chat-module maintainers
Companion: `chat-execution-master-prompt.md`（本计划各阶段的可投喂执行提示词）
Sources: p6/p7/p8 设计文档、`chat-product-requirements.md`（PRD）、`chat-roadmap.md`、ADR-003 Addendum、ADR-017/018/019（含 2026-07-05 晚 Addendum）、两轮代码侦察 + 架构压力测试（判定 APPROVE_WITH_CHANGES，四项必改已并入）

---

## §0 本计划整编的裁决（2026-07-05，全部已批）

1. **decision 变更直接插入当前任务流**：原 roadmap 的 M-B 外部轨（personaBuild 另立计划）解散，PersonaDocument v12 落 E2 阶段（ADR-019 Addendum A3）。
2. **RAG 采用字节 Ark embedding**（.env.local `EMBEDDING_*`，doubao-embedding-vision-251215，实测健康）；ADR-018 的"本地模型 + 宿主 sidecar"半边撤销；**qdrant 维持**（二次确认）。
3. **工具调用接口保持清晰**：三个记忆域统一 `search_*_memory({对象键?, query})` 形态；`get_decision_block` 过渡形态取消（ADR-017 补注）。
4. **E4 盲测只两道**：E1 后 + E7 收口；中间阶段只跑机器指标（n-gram 过拟合率 + 口头禅跨轮重复率，零 provider 成本）。
5. 验收成本约束沿用 `chat-module/CLAUDE.md`：单源 `fixtures/chat-acceptance/1607-chapter1-feishu.txt`、双 target（「博士」/少女）、单次提取、同周期复用已建 commit、突破先获批。
6. **Agentopia 借鉴第二轮裁决（2026-07-05 深夜，ADR-019 Addendum B）**：relationship 双向视角子域 `perceivedCounterpartView` 入 v12（E2，仅有文本证据时填写）；dialogue_style 承载会话情绪——读侧"近期语气基调"渲染（E2）+ C2 卡"当前情绪基调"字段（E3）；数值化人格演化不做（ADR-015）；会话沉淀维持 E6 既有设计。

## §1 Agentopia 源码校准（`../agentopia/src/agents/data_manager.py`）

三域形状按源码（非仅 paper）校准，v12 最终形（ADR-019 Addendum A2）：

| 域 | Agentopia 实现 | v12 形状 |
| --- | --- | --- |
| relationship | `characters/<who>.jsonl`（按人具体文件，append） | 不变（B6a 已对齐） |
| topic | `others/<thing>.jsonl` 目录 = HashMap<string, Array> | **`topicKey → {currentSummary, entries[]}`**（append，merge 键 = normalizedTopic） |
| decision | `general.jsonl` flat append list | **扁平 append 记录列表**（每条带 subject 标签，**无 per-key merge**） |

统一原语 = append-only 条目（每条 `{时间/ordinal, summary, content}`）；供给哲学 = 最新摘要常开索引 + 全文按需（与 P7 L1/L2 分层一致）。语义差异保留：我们的 entries 是逐 build 增量分层（非 Agentopia 的整体版本历史），build 溯源需要。嵌入粒度三域统一为**条目级**。

## §2 阶段总览与依赖

```text
E1 (prompt v3 + 机器指标脚本) ──→ 盲测#1{基线,v3} ──→ E2 (v12 + NL渲染, 含一次重建) ──→ 补跑{NL,v3+NL}两臂
     ──→ E3 (工具面v2 + Voice-Core + status修订 + fixed重冻) ──→ E4 (RAG真分支, qdrant+字节嵌入)
     ──→ E5 (会话情景记录+导入摘要) ──→ E6 (对话者身份+沉淀+synthetic排除) ──→ E7 (收口, 盲测#2)
中间阶段（E2–E6）质量回归线 = 机器指标（零 provider 成本）
```

一轮对话只执行一个阶段；每阶段验收报告入 `chat-module/report/`（`e{N}-acceptance-{YYYYMMDD}.md`）；进度看板在 master prompt §1 回写。

## §3 阶段定义要点（压测四项必改已并入；完整执行提示词见 master prompt）

### E1 — prompt v3 + 机器指标脚本
- `prompt.persona.reply.generate.v3` 注册（PRD §5 十四条 + 回忆礼仪）+ AI_PROMPT_OVERRIDES binding 切换；零编排改动。
- **机器指标脚本为隐藏建设量**（现不存在）：字符级 n-gram(≥8) 回复↔注入块重叠率 + 口头禅跨轮（≥4 字）重复率；实体白名单（workspace_roles 显示名 + topic keys）剔除专名撞车；provider-gated 脚本，不入 CI。
- 验收：两臂盲测 {基线, v3}（纯 LLM judge）+ 机器指标基线。回滚 = binding 切回 v2。

### E2 — PersonaDocument v12 + 五域 NL 回忆笔记渲染
- contracts：decision 扁平 append 记录列表 + topic append 化（§1 表）；version v11→v12；确定性 entryId 沿用 hashId 模式。
- **双向视角（ADR-019 Addendum B1）**：v12 relationship entry 增 `perceivedCounterpartView` 子域；抽取 schema 同调用加一字段（仅有文本证据时填写并引 evidenceRefs，禁无证据弱推断）；`mergeSubsectionSections` 增一行映射，继承 relationship append 铁律；NL 渲染 relationship 段含双向视角行。
- **近期语气基调（ADR-019 Addendum B2）**：NL 渲染 dialogue_style 分"近期（最近 build 触及的 tonePatterns，排前标注）/ 一贯"两层，按观测 build 溯源确定性派生；零 schema 改动、零额外 LLM 调用。
- merge：topic 参数化复用 B6a append 机制（profile-merge-sections.ts:461-516/803-817）；decision 仅"每 build 追加记录"；merge-service :588-676/:744/:927 联动。
- `formatProfileBlock`（profile-build-repository.ts:2802）一遍过改中文 NL 回忆笔记（锚点三件套保留）；迁移 `0008` 照抄 0007 wipe + topic_key COMMENT。
- **分界钉死（压测①）**：E2 仍写单一聚合 decision 块与现有 topic 块布局（`getRoleSectionProfileBlock` 是无 ORDER BY 的 LIMIT 1）；拆多块推迟到 E3 与 search 工具同批。
- **同步 read 测试本地渲染副本**（persona-chat-read-repository.test.ts:356-401 自插自查会静默漂移）。
- Preview UI decision 域改按记录列表（ProfilePreviewPage.tsx:509-522 仿 RelationshipMemoryList）；eval drift.ts:242-247 decision 分支容错化。
- **成本显式化（压测②）**：0008 wipe 删 commit → E2 含一次重建（CLAUDE.md"build 侧代码变更"合法例外）；补跑两臂与 E1 基线可比性下降如实入报告。

### E3 — 工具面 v2 + Voice-Core 常开注入
- 七工具终形态（ADR-017 补注）：roles + 三 search（降级分支语义统一"最新摘要+最新 N 条"）+ history 双工具 + emit signals；新增 surface 走八文件链（ai/types.ts:27 → persona-chat-tools.ts → schemas/profile-read.ts → factories.ts:113 → langchain/tools.ts:25/:115 → orchestrator.ts:38/:148 → 读仓库 → contracts/chat.ts）；旧 surface 废止；decision/topic 块按检索单元拆行（key 列复用 topic_key）。
- Voice-Core：`retrieveForRuntime`(:290) 分流前确定性直取 → `personaIdentity`（身份卡片 + 会话世界观 + 记忆索引三卡，索引上限 30）；contracts/chat.ts:101 加字段 + ai/schemas/persona-reply.ts 镜像 + orchestrator.ts:580 填充 + **persona-chat-reply-provider.ts:85 拼进 instructions（真正的 system 位）**。
- **当前情绪基调（ADR-019 Addendum B2）**：C2 会话世界观卡增"当前情绪基调"optional 字段，从 dialogue_style 近期语气基调确定性派生（直取已含 dialogue_style，零额外检索）。
- status 两处修订 + **langchain_zero_blocks→fixed 回退触发器废除（压测④；orchestrator.ts:337-348、chat-consumption-narrowing.test.ts:128 同批）**。
- **改名爆炸面（压测③）**：persona-chat-agent-system.v1.ts:14（硬编码旧工具名 → v2 模板+binding）、gate-metadata.ts:695-738、PersonaChatPage.tsx:1426-1451 与 trace UI 测试、profile-read-tools.test.ts:37、persona-chat-signal-fixtures.ts；inferTopicHint(:785) 重指向或退役。
- fixed plan 重写重冻（ADR-017 三项限定内）+ 三件负空间断言（personaIdentity 恒非空 / 零检索 answered / status 输入隔离）。
- `list_history_sessions` 契约自本阶段起 summary 为 optional（E5 防返工）。

### E4 — RAG 真分支
- 新包 `packages/embedding`（EmbeddingClient 提炼 + qdrant 适配 + env 解析；缓存可注入，产品运行时不写 eval/）；docker-compose 加 qdrant + `QDRANT_URL`；local-dev.ts 纳管。
- 嵌入索引：savePersonaVersion（profile-merge-service.ts:162）后**同步执行、失败非致命**（记 pending；不建新 queue——避开 worker 多进程分抢坑；completed_no_delta 跳过）；backfill CLI 兼作 reconcile。
- search 真分支：query 一次嵌入 + qdrant top-k；条目级粒度；`PERSONA_CHAT_RAG` 开关，off 与 E3 逐字节一致回归断言；trace 记录 query/命中 refIds/相似度/endpoint id。
- 验收含 qdrant 宕机演练（降级分支 + fallbackReason 可见）。

### E5 — 会话情景记录 + 导入时摘要
- 迁移 0009 加 sessions.summary 列；外部导入链路事务内一次性生成摘要；`list_history_sessions` 返回情景记录头。
- 验收：导入 E2E + 摘要不整段复制断言 + PRD 用户故事 5。

### E6 — 对话者身份 + 沉淀 + synthetic 排除
- session 表 `interlocutorMode`/`counterpartRoleId`（迁移 + schema.ts:408 + contracts/chat.ts:115/:213/:140 + 两处 repo parse:926/:1235）；创建会话身份选择 UX（role registry 选择组件）；self 沉淀显式动作（复用 agent-chat-imports 确认门，沉淀时生成摘要）；roleplay 双重拒绝。
- **synthetic 标记为最大隐藏 schema 工作**：canonical messages 仅有 origin_source_speaker_id（0000:112），需消息级标记 + 提取资格验证器（合成发言不作任何域证据；只动用户 profile + user-owned RelationshipMemory，ADR-003 Addendum A2）。
- 验收：PRD 用户故事 7 全路径 + 沉淀 build 产物中目标人格五域 diff 为空断言 + **roleplay 定向供给块含双向视角行（有该子域数据时）的真实 trace**（ADR-019 Addendum B1）。

### E7 — 收口
- 终局盲测（第二道，全维度 + 机器指标对 E1 基线）；默认配置切换；qdrant 健康检查纳入 worker readiness + RAG-on 宕机降级链定义；验收报告 + 模块 README / Screen-to-Contract Matrix 更新。

## §4 工具接口规范（"接口保持清晰"的落点）

统一形态——对象键可选（有键→定向）、query 必填（RAG/降级匹配）、输出维持 `{profileBlock: string}` 单一约定：

```text
search_relationship_memory({workspaceId, roleId, personaCommitId?, counterpartRoleId?, query})
search_topic_memory({workspaceId, roleId, personaCommitId?, topicKey?, query})
search_decision_memory({workspaceId, roleId, personaCommitId?, subject?, query})
list_history_sessions({workspaceId, targetRoleId})           → 情景记录头列表（当前会话除外）
get_history_messages({workspaceId, sessionId, beforeMessageId?, limit})   → 分页原文（现状改名）
```

## §5 与既有文档的关系

- roadmap（M 系列）保留为产品里程碑视图，本计划（E 系列）是其执行序列化：M1→E1、M-B+M4 前半→E2、M2→E3、M3→E4、M4→E5、M-ID→E6、M6→E7。
- p8 §2 工具面表以 ADR-017 补注的七工具终形态为准；p8 §3.1-3.2 以 ADR-018 Addendum 为准。
