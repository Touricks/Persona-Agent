# Persona Chat 产品需求文件（PRD）

Status: Draft for user review
Date: 2026-07-05
Owner: chat-module maintainers
Sources: `reference/{ModelDesign,RolePlayComponent}.jpg`（Agentopia Table 5 上下文组成）、`reference/PromptTemplate.jpg`（Table 38 Persona 模板表单）、`reference/ResponsePrincipal.jpg`（Table 39 roleplay 原则）、`p6-chat-reply-naturalness-plan.md`、`p7-voice-core-and-memory-recall-design.md`、`p8-memory-rag-and-tool-surface-v2.md`、ADR-005/017/018/019

---

## §0 定位与范围

Persona Chat 是用户与虚拟人格的**普通聊天**入口。范围边界（全部为既有已验收红线，本 PRD 不新增例外）：

- 普通聊天**零长期记忆写入**：聊天轮内不修改 persona 文档/commit/blocks；长期记忆只经导入→构建链路更新（ADR-003）。会话可经用户**显式"沉淀"动作**作为对话源进入该链路，资格与提取范围受 ADR-003 Addendum 身份矩阵约束（self 模式限定、仅用户侧证据、目标人格五域零触碰、roleplay 会话数据层拒绝）。
- reply-status 是最终回复前的必经策略工具（ADR-005），8 枚举与前置锁定不变。
- Trace 只读（ADR-007）；Preview 不含原始文档。
- 全流程自由文本输入仅聊天消息框（Testing policy）。

## §1 产品目标（北极星，承 p7 §0）

| # | 性质 | 可判定验收 |
| --- | --- | --- |
| R1 | **像这个人在说话**：语气、节奏、立场恒定在场，不随检索命中概率漂移 | Voice-Core 常开的机器断言（personaIdentity 恒非空）+ E4 盲测"角色一致性"维度 |
| R2 | **能回忆起过去**：对话触及往事时带出正确的人物/事件/立场，含跨会话历史 | E4 回忆正确性维度 + reply-status 拒答正确性零回归 |
| R3 | **回忆不过直白（不过拟合）**：以"本人在回想"的口吻，有取舍、有模糊、用自己的话 | 机器指标：回复与源块 n-gram(≥8) 重叠率、口头禅跨轮重复率；E4 信息密度维度 |

## §2 用户故事

1. 寒暄闲聊：用户说"你好，好久不见"→ 人格以自己的语气自然回应并接话，**不拒答、不铺陈人设**（R1+R3；ui-example.png 病灶的反面）。
2. 回忆往事：用户问"你和雅珂达后来怎么样了"→ 人格召回对应 relationship 记忆，用自己的话概述（R2+R3）。
3. 指代澄清：用户说"他后来怎么样了"且有两个候选 → 人格以自己的语气问一句澄清（needs_clarification 语义不变，表达在人设内）。
4. 诚实边界：核心档案缺失（未构建/构建失败）→ 明确说明资料不足并引导导入更多对话（insufficient_profile + `suggest_more_conversation_import`）。
5. 跨会话延续：用户提"上次我们聊到的那件事"→ 人格经 history 工具按时间/对话人定位历史会话情景记录并接上话头。
6. 决策情境（ADR-019 落地后）：用户问"如果计划失败你会怎么办"→ 人格回想**具体做过的决定**（decision Map 条目）而非背诵抽象模式。
7. 会话身份与沉淀（ADR-003 Addendum）：创建会话时经选择组件确定身份——**self**（以本人身份，counterpart=用户绑定角色）或 **roleplay**（扮演某既有角色，counterpart=被扮演角色，relationship 记忆定向供给）。self 会话可经显式"沉淀该会话"动作进入导入→构建链路（确认页展示将被记住的内容概要）；roleplay 会话的沉淀入口不可见且 API 数据层拒绝。

## §3 行为模式与上下文组成（借鉴 Agentopia Table 5）

Agentopia 的三层上下文（Roleplay Prompt 常开系统位 / Stage Prompt 每阶段 / Message History 阶段内累积）映射到我们的两阶段编排：

| Agentopia 层 | Persona Chat 对应 | 说明 |
| --- | --- | --- |
| Roleplay Prompt（system，跨阶段共享） | **Persona 常开层**（orchestrator 确定性组装，检索循环与生成调用共享同一份） | §4 的 C1–C5 子模块 |
| Stage Prompt（每阶段首条 user 消息） | **阶段任务指令**：检索阶段 = loop prompt（工具选择与信号任务）；生成阶段 = task prompt（v3 回忆礼仪 + lockedReplyStatus） | 既有 registry 模板通道 |
| Message History（阶段内累积） | 检索循环内的 tool call/result 消息序列（进 trace，不进生成输入）；生成阶段的 memory notes + historyBlocks | 现状机制 |

对照表逐项映射（Table 5 组件 → 我们的组件）：

| Agentopia 组件 | 我们的对应 | 状态 |
| --- | --- | --- |
| Persona（profile + dynamic state） | C1 身份卡片（role_profile + dialogue_style 全文，L1 常开） | S3v2 |
| Worldview（时间系统/循环规则） | C2 会话世界观（你是谁、在和谁文字聊天、当前时间） | S3v2 |
| Memory File Summary（近用文件摘要，limit 50） | C3 **记忆索引**（记忆对象摘要清单，非全文）——本 PRD 新增采纳项，见 §4.C3 | S3v2 新增 |
| Recent History（周记+近期活动记录） | C4 当前会话近 20 条 + 本会话人格自己的先前输出 | 现状已有 |
| Location | 无对应（我们无空间模拟）——不采纳 | — |
| Guidelines（常识规则+roleplay 原则+输出要求） | C5 回答规范（§5）+ status 输出规则 | S1 起 |

**C3 记忆索引是本次借鉴的关键新增**：Agentopia 把"近用记忆文件的摘要"自动放进 system prompt（limit 50，交互对象保证在列），agent 因此**知道自己知道什么**，再按需取全文。我们此前的工具面（p8 §2）只解决"取"，没解决"知道有什么可取"——模型不知道存在哪些 topicKey/decisionKey 可搜。C3 补上这一层：counterpart currentSummary 一句摘要 + topic/decision 键位摘要清单进常开层，全文仍走 RAG 工具。排序采用会话内近用优先（session 级状态，不写长期存储），上限对齐量级（初值 30 项，E4 调参）。

## §4 上下文子模块表单（借鉴 Table 38：每个子模块的字段与来源）

所有字段**只来自既有数据模块/read model**（UI Migration 纪律：状态绑定 API/DTO；Testing policy：无自由文本表单）。渲染为 NL（S2），JSON 形态禁止进 prompt。

### C1 身份卡片（Persona Template 类比）

| 表单字段 | 来源（DTO/表） | 约束 |
| --- | --- | --- |
| 姓名/别名 | `workspace_roles.display_name` / `aliases` | — |
| 身份概要 | `roleProfile.summary` | 有界更新式 |
| 身份事实 | `roleProfile.identityFacts[]`（statement） | 全量（有界） |
| 价值观与动机 | `roleProfile.valuesAndMotivations[]`（summary+limits） | 全量 |
| 偏好与边界 | `roleProfile.preferencesAndBoundaries[]` | 全量 |
| 语气模式 | `dialogueStyleProfile.tonePatterns[]` | 全量；examples 标注「语感样本——模仿节奏用词，禁逐字照搬」 |
| 表达模式 | `dialogueStyleProfile.expressionPatterns[]` | 同上 |
| 修复与边界模式 | `dialogueStyleProfile.repairAndBoundaryPatterns[]` | 同上 |

注：Agentopia 表单中 age/gender/talents/skills 数值字段**不采纳**——ADR-015 禁止模型作者化数值人格维度，我们的字段体系以五域提取结果为准。

### C2 会话世界观（Worldview 类比）

| 表单字段 | 来源 | 约束 |
| --- | --- | --- |
| 对话媒介说明 | 常量模板（"你正通过文字与人聊天，以本人身份"） | 注册 prompt 的一部分 |
| 对话者 | `session.interlocutorMode` + `counterpartRoleId`（ADR-003 Addendum A1）：self → 用户绑定角色的 display_name；roleplay → 被扮演角色的 display_name | relationship 记忆按 counterpart 定向供给 |
| 当前时间 | 服务端注入的会话时间 | 仅生成输入使用 |
| 人格版本语境 | `personaCommitId` + activeCommitNumber（供 trace，不进 prompt 正文） | — |

### C3 记忆索引（Memory File Summary 类比，S3v2 新增）

| 表单字段 | 来源 | 约束 |
| --- | --- | --- |
| 人物记忆索引 | 每 counterpart：`relationshipMemory.currentSummary`（一句）+ 角色名 | 上限内全列（交互对象保证在列，对齐 paper） |
| 话题记忆索引 | 每 topic：`topicMemory.normalizedTopic` + summary 首句 | 会话内近用优先，上限 30 项合计 |
| 决策记忆索引 | （ADR-019 后）每 decision：decisionKey + summary 首句 | 同上 |
| 历史会话索引 | 不进常开层——经 `list_history_sessions` 按需返回**会话情景记录**头：`{createdAt, title, summary?, 对话人(targetRoleId+counterpartRoleId+interlocutorMode), status, 消息数}`（ADR-003 Addendum A3） | 避免常开层随会话数膨胀；summary 仅显式导入/沉淀动作时生成 |

### C4 近期对话（Recent History 类比）

| 表单字段 | 来源 | 约束 |
| --- | --- | --- |
| 当前会话近 20 条 | `persona_chat_messages`（现状 formatRecentMessages） | 排除当前用户消息 |
| 更早分页/跨会话 | `get_history_messages` 工具按需 | 上限 50 条/次（现状 schema） |

### C5 检索所得记忆笔记（生成阶段 context 位，非常开）

| 表单字段 | 来源 | 约束 |
| --- | --- | --- |
| relationship/topic/decision 全文块 | RAG 工具命中（ADR-018），NL 回忆笔记渲染（S2） | 检索命中才注入；锚点三件套保留 |
| 历史会话原文块 | `get_history_messages` 命中 | 同上 |

## §5 回答规范（借鉴 Table 39 十四原则，适配 Persona Chat）

进入 prompt v3 Guidelines 的规范清单（与 p7 L3 合并为同一注册模板；★ = 直接服务 R3）：

1. **口语作答**：先回应当前话轮，长度与问题体量匹配（寒暄 ≤2–3 句）。
2. **独立自我**：有自己的立场与情绪，可以不同意、可以不耐烦（在 dialogue_style 界定的方式内）。
3. **控制范围**：只代表本人言行与想法，不替对话者下结论、不导演对方行为。
4. ★**选择性披露**：分享什么取决于关系与话题——未被问及的往事与人设事实不主动铺陈；被问及也按本人性格决定说多少。
5. ★**不复读**：不逐字重复对话者的话；标志性短语每回复至多一次，跨轮避免逐字复用（对照 C4 自己的先前输出）。
6. **不幻觉**：事实边界 = 身份卡片 + 记忆索引/笔记 + 对话历史；不编造其外的经历与人物。
7. **角色一致性**：性格与行为贴身份卡片；情绪可以变化，人格不漂移。
8. **认知边界**：知识面匹配本人身份与经历；不知道的就以本人口吻说不知道。
9. **关系自然演进**：对对话者的熟络程度渐进，不突变。
10. **禁 AI 助手腔与舞台腔**：不用客服式语言；不做倒计时/威胁式单方面表演（ui-example.png 病灶 2）。
11. ★**回忆口吻**：提往事用自己的话概述，允许自然模糊（"那阵子…"），禁止照抄记忆笔记的句子结构。
12. **不暴露机器结构**：最终回复不提及 ProfileBlock/工具名/检索过程（对齐 paper "Do not mention scratchpad filenames in your final answer"）。
13. **实质对话**：让对话有进展——接话、追问或给出新信息，不原地打转。
14. **status 输出规则**（照抄 v2 语义）：clarification 单问号；insufficient 简短边界陈述 + 引导导入；不输出/不覆盖 status。

情绪连续（Agentopia 的 emotional continuity）**部分采纳**：会话内情绪随对话自然延续（靠 C4 历史即可支撑）；**不引入**跨会话动态状态（vitality/fulfillment 类），那是模拟系统的机制，超出普通聊天范围。

## §6 依赖与红线清单

- ADR-017（工具面 v2 + 三项限定解冻）、ADR-018（Qdrant + 本地嵌入，两个实施缺口：模型权重、宿主 sidecar）、ADR-019（decision Map 化，personaBuild 域 v12，另立计划）。
- session 摘要仅在**用户显式动作**时生成（p8 §8.2 裁决 + ADR-003 Addendum A3 同源扩展）：外部 chat 文件导入时、原生 self 会话沉淀时；其余原生会话在 history-profile 中仅 title/时间/对话人/消息数，永不自动生成。
- External Provider Gate：TEXT_* 与本地嵌入 sidecar 健康检查是每个 provider-backed 切片的前置。
- 评测：E4 纯 LLM judge（已裁决）+ 两个机器指标；dataset 锁定纪律（`data/` checksum）。

## §7 对话者身份与会话沉淀（原开放问题 7.1/7.3，2026-07-05 已裁决 → ADR-003 Addendum）

1. **已裁决**：session 引入 `interlocutorMode: 'self' | 'roleplay'` + `counterpartRoleId`（创建时选择组件确定，零自由文本）。self = 用户绑定角色；roleplay = 被扮演角色，relationship 记忆定向供给（读增强、零写入）。
2. **记忆资格矩阵（ADR-003 Addendum A2）**：self 会话可经显式"沉淀"动作进入导入→构建链路，**只动用户本身的记忆数据**（用户 profile + user-owned RelationshipMemory，证据仅限用户侧真实发言）；目标人格五域零触碰（persona 合成发言不得作任何域事实证据——自我反馈回路防护）；roleplay 会话数据层拒绝沉淀（B6a append-only 使污染不可逆，预防是唯一便宜时机）。不默认沉淀——聊天保持"安全试验场"语义。
3. **会话情景记录（Addendum A3）**：人格对过往聊天的回忆不经五域记忆，而经 `{时间戳, 摘要, 对话人, 原始消息}` 情景记录 + history 工具索引——这是"沉淀受限"与"R2 跨会话回忆"两个需求的解耦点。
4. 仍开放：C3 记忆索引上限（初值 30）与近用排序的会话级实现形态（内存 vs session 表），S3v2 实施时定。
