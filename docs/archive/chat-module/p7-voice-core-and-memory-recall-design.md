# P7：Voice-Core 常开 + 记忆按需回想 —— Chat 模块自然对话设计方案

Status: Proposed design（待用户裁决 §8 决策点后进入实施）
Date: 2026-07-05
Owner: Agent/runtime maintainers
Depends On: `p6-chat-reply-naturalness-plan.md`（C1–C4 分层）、`personaBuild-module/report/UX-test-account-20260705.md`（§4 残留观察）、chat P1–P5（已 Completed）
Supersedes: 不推翻 p6；本方案是 p6 C 系列在"产品需求还原"视角下的具体化与收敛，C 编号保留可引用。

---

## §0 产品需求还原（本设计的唯一验收北极星）

用户与虚拟人格自然聊天，需求拆成三条可判定的性质：

| # | 性质 | 正例 | 反例（当前实测已出现） |
| --- | --- | --- | --- |
| R1 | **像这个人在说话**：语气、节奏、口头禅倾向恒定存在，不依赖某次检索是否命中 | 三轮实测语气贴角色 | ui-example.png 病灶期 Memory used 仅 2/5 域时语气时有时无 |
| R2 | **能回忆起过去**：对话触及往事时，人格能带出正确的人物/事件/立场 | 轮 2 提及努昂诺塔、雅珂达等真实剧情实体 | —（回忆本身没丢） |
| R3 | **回忆不过直白（不过拟合）**：往事以"本人在回想"的口吻带出——有取舍、有模糊、用自己的话；不逐字复读源文本，不做自述小结式信息倾泻 | — | 轮 2 信息密度偏高、接近自述小结；"重新捋一捋吧"等口头禅三轮逐字复用（UX 报告 §4） |

R1 与 R3 之间存在张力：加大 dialogue_style 供给会强化 R1 但恶化 R3（examples 被逐字采样）。本设计的核心就是**把"身份"和"证据"拆开供给，让两者各自有正确的形态**。

## §1 问题诊断（代码事实 → 病灶机制）

现状（P5 默认 langchain 路径，`packages/deepagent-runtime/src/orchestrator.ts`）是两阶段：检索循环（六工具自选，`langchain/agent.ts`）→ status 前置锁定 → 单次结构化生成（`buildPersonaReplyGenerateInput`，orchestrator.ts:573）。逐条病灶：

### Q1 身份与证据混装（R1 的结构性风险）
`dialogue_style` 只是 `persona_profile_blocks` 五 section 之一（`packages/db/src/profile-build-repository.ts:2444`），必须被检索循环**碰巧选中**才进入生成输入。voice 是否在场取决于模型某轮的工具选择——身份层被当成了证据层。B6 后实测三轮恰好都命中，但这是概率行为不是架构保证；反例即 ui-example.png 时期"Memory used 2/5"的语气漂移。

### Q2 examples 被当台词库（R3 病灶 A：口头禅过拟合）
dialogue_style 块正文是 stableStringify JSON，patterns/examples 全量原句。生成 prompt v2 指令 "respond in the target persona style **using only retrieved profile and history blocks**"（`packages/ai/src/prompts/persona-reply-generate.v2.ts:13`）——模型被明示"只能用块里的话"，于是把 examples 理解为**可引用台词**而非**语感样本**。结果："重新捋一捋吧"×3、"别磨蹭了"×3。

### Q3 记忆无"回想距离"（R3 病灶 B：信息倾泻）
topic/relationship 块同样以 JSON 全量注入，且无任何"按相关性取舍"的指令。模型把背景材料理解为"需要展示的内容"→ 轮 2 对一句寒暄铺陈三个剧情实体，接近自述小结。人真正的回忆是 gist（要点 + 情绪 + 模糊细节），不是数据库 dump——当前架构在**渲染形态**（JSON 全量）与**指令语义**（"用上检索到的"）两处都把回忆推向 verbatim。

### Q4 跨轮重复零抑制
生成输入含 historyBlocks，但 prompt 对"避免与自己之前的回复逐字重复"零约束。口头禅在同一轮至多出现是风格，跨三轮逐字复现是复读机。

### Q5 结构判定：检索已 agent 化，缺的不是"更 agent"
用户讨论的"chat 模块 agent 化"需要校准：**检索层已经是 agentic 的**（六工具有界循环，模型自选，本次实测自选 3 域）。真正未 agent 化的只有"生成"这一发。而把生成并入循环（单阶段，p6 C4）要重排 status-before-final、trace 顺序、reply-status enforcement 三套已验收不变量，且有 B5 的 2.87× 成本教训。**诊断结论：R1–R3 的病灶都在"供给形态"（什么内容、什么形态、放在 prompt 的什么位置）而非"编排形态"（几阶段）**。因此本设计选择：改供给分层，不改阶段数。

## §2 设计原则

1. **身份常开，证据按需**：voice 是人格的存在方式，必须确定性注入（deterministic fetch），不经过工具选择的概率通道；事实/往事才走 agentic 检索。
2. **回忆有距离**：检索到的记忆以 gist 形态供给、以"本人回想"的口吻输出；examples 只做语感校准，不做可引用文本。
3. **不动已验收政策**：reply-status 8 枚举与前置锁定、工具 allowlist、trace 只读、普通聊天零长期记忆写入——全部保持。
4. **每步可独立回滚**：prompt 走 registry+AI_PROMPT_OVERRIDES；渲染走 build 侧版本化；编排改动走显式解冻+新增断言。

## §3 目标架构：三层供给（two-phase 编排不变）

```text
┌─ 生成阶段（一次结构化调用，编排不变）─────────────────────────┐
│  L1 Voice-Core（常开身份层，system 位）                        │
│     dialogue_style 卡片（NL 渲染）+ role_profile 摘要头        │
│     ← orchestrator 确定性直取，不依赖检索循环命中               │
│  L2 Memory Recall（按需记忆层，context 位）                    │
│     检索循环命中的 topic/relationship/decision 块，             │
│     以"回忆笔记"gist 形态注入 + historyBlocks                  │
│  L3 回忆礼仪（约束层，prompt v3 指令）                          │
│     answer-first / 用自己的话回忆 / 相关才提 / 口头禅节流        │
└──────────────────────────────────────────────────────────────┘
   ↑ status 仍在生成前由策略锁定（不变量保持）
┌─ 检索阶段（现状保留，已是 agentic）───────────────────────────┐
│  六工具有界循环自选：roles / role block / relationship /       │
│  topic search / history / emit signals                        │
└──────────────────────────────────────────────────────────────┘
```

### L1 Voice-Core（解 Q1，落实"dialogueStyle 直接注入核心提示词"）

- `PersonaChatOrchestrator.generateReply` 在检索循环**之外**，经 `profileReader` 确定性读取当前 commit 的 `dialogue_style` 块与 `role_profile` 块，编译为 **persona identity card**：
  - dialogue_style：全文（NL 渲染后），examples 显式标注为「语感样本——模仿其节奏与用词习惯，禁止逐字照搬」；
  - role_profile：仅摘要头（我是谁/处境/立场，数行），全文仍走 L2 按需。
- identity card 经 `personaReplyGenerateInputSchema` 新增字段（如 `personaIdentity`）进入生成调用，由 provider adapter 放入 system 位——与 `profileBlocks`（证据）物理分离。
- **status 语义保护**：identity card 的确定性注入**不计入** `assess_persona_reply_status` 的 `retrievedProfileBlockIds` 信号输入（否则任何问题都因"检索到了 dialogue_style"而偏向 answered，破坏 insufficient_profile 边界）。status 政策输入维持现状 = 只看检索循环真实命中。trace 的 `usedProfileBlockIds` 则**如实记录** identity card 的 block id（trace 真实性优先）。
- 工具 allowlist 不变：`get_role_profile_block(dialogue_style)` 保留——模型仍可在检索阶段拉取全文 examples 用于信号判断；常开卡片与按需全文并存，去重由 L2 注入时按 block id 完成。

### L2 Memory Recall：回忆笔记渲染（解 Q3，= p6 C2 的收敛形态）

- `packages/db formatProfileBlock`（chat 消费路径）从 stableStringify JSON 改为**中文回忆笔记**：每域数行短句 gist——事件要点、当事人、本人立场/情绪；relationship 沿用 B6a currentSummary+最新 entries 但去 JSON 化。
- dialogue_style 块（同为该函数渲染）保留 examples 原句但加语感样本标注（与 L1 一致）。
- 锚点纪律：`[ProfileBlock]` 头、`section:`、方向行三个锚点保留（persona-chat-read 测试所钉），块字符串对 chat 编排保持不透明。
- save 时渲染 → 需 rebuild 生效；渲染版本号写入块或 trace 元数据（新旧语义不混版本）。

### L3 回忆礼仪 prompt v3（解 Q2/Q4，= p6 C1 扩充）

注册 `prompt.persona.reply.generate.v3`（surfaceId 不变，AI_PROMPT_OVERRIDES 切换/回滚），在 v2 status 语义完整保留的基础上重写供给语义：

- **供给重定义**：identity card 是"你是谁"，memory notes 是"你记得的事"——都不是"需要向用户展示的内容"；废除 v2 "using only retrieved profile and history blocks" 的展示暗示，改为「事实边界：不得编造 memory notes 与对话历史之外的事实」（接地约束保留，展示义务移除）。
- **answer-first**：先回应当前话轮；长度与问题体量匹配（寒暄 ≤2–3 句）；未被问及的往事不主动铺陈。
- **回忆口吻**：提到过去时用自己的话概述，允许自然的模糊与取舍（"那阵子……"），禁止照抄 memory notes 原句结构。
- **口头禅节流**：标志性短语每回复至多一次；对照对话历史中自己的回复，避免跨轮逐字重复同一短语（Q4 的解——historyBlocks 已在输入中，只缺这条指令）。
- clarification 单问号/insufficient 边界陈述等 status 输出规则逐字继承 v2。

## §4 与 p6 C 系列的映射

| 本设计 | p6 编号 | 差异 |
| --- | --- | --- |
| L3 prompt v3 | C1 | 扩充：供给重定义 + 回忆口吻 + 跨轮节流（C1 原案只有 answer-first/块是背景/单轮节流） |
| L2 回忆笔记渲染 | C2 | 一致，明确 gist 取向与渲染版本号 |
| L1 Voice-Core | C3 的子集 | C3 原案是"全域分层注入"（含 topic 相关性门控注入）；L1 收敛为只动 dialogue_style（升为常开 system 位）+ role_profile 摘要头，**topic/relationship 注入策略不动**（相关性取舍交给 L3 指令而非编排硬裁剪）——爆炸半径显著小于原 C3，status-证据脱节风险（p6 §1 假设 2 判定所述）不存在，因为检索命中的块仍全部注入 |
| 单阶段 agentic | C4 | 维持"暂不建议"，触发条件不变（S1–S3 落地后 E4 仍不达标 → 另立 ADR 走 kill-criterion） |

## §5 实施切片（独立可停、逐级审批）

| 切片 | 内容 | 触碰面 | 审批门槛 | 工作量 |
| --- | --- | --- | --- | --- |
| **S1** | L3 prompt v3 注册 + binding 切换 | `packages/ai` prompts/registry，零编排改动 | 无（架构预留通道） | S |
| **S2** | L2 回忆笔记渲染 | `packages/db formatProfileBlock` + 锚点保留断言更新 | 无（build 侧自有领地） | S–M |
| **S3** | L1 Voice-Core：schema 新增 `personaIdentity` 字段、orchestrator 确定性直取、provider adapter system 位注入、status 信号输入隔离 | `contracts` schema、`orchestrator.ts`、**`fixed-plan-parity.test.ts` final-input 冻结断言** | **需用户显式解冻 fixed-plan-parity**（p3 §0.5 禁区）；解冻范围仅限 final provider input 形状，ordered tool plan 与 status decision 断言不动 | M |
| S4 | C4 单阶段 agentic | 全套不变量 | 另立 ADR + kill criterion，本方案不启动 | L |

- S1、S2 可并行（互不触碰），先行落地并 A/B；S3 在 S1+S2 A/B 结果出来后决策。
- S3 新增负空间断言：① 每次生成输入 `personaIdentity` 恒非空（voice 常开的机器保证）；② answered 回复不得引用未注入内容（沿用 p6 C3 提出的接地断言）；③ status 决策输入在 identity card 注入前后逐字节一致（信号隔离的机器保证）。

## §6 评测（E4 扩充，先定尺再动刀）

沿用 p6 §2 的 E4 盲测框架（固定题集 + LLM-judge 五维 rubric + `data/genshin-smoke` 成本控制），扩充两个**机器可测**指标，直接对准 R3：

1. **回忆过拟合率**：回复文本与注入的 memory notes / 源块的字符级 n-gram（n≥8）重叠率——逐字复读源文本的直接度量，无需 judge。
2. **口头禅跨轮重复率**：同一 session 内相邻回复间重复出现的 ≥4 字短语数——"重新捋一捋吧"×3 类病灶的直接度量。

A/B 臂：{基线, S1, S2, S1+S2} 四臂先跑；S3 决策后追加 {S1+S2+S3} 臂。硬门槛：任一推进臂须在"信息密度""口头禅重复""回忆过拟合率"三维显著改善且"拒答正确性"零回归。

## §7 不变量与红线（本方案承诺不动）

- reply-status 政策与 8 枚举、status-before-final 前置锁定；
- 工具 allowlist 六工具、检索有界循环、trace 顺序与只读；
- 普通聊天零长期记忆写入（本方案全部为读侧与 prompt 侧改动）；
- Preview 不含原始文档红线（L2 渲染只改 chat 消费块，与 Preview 通道独立）；
- fixed 路径 kill switch 语义（S3 解冻仅调整断言钉住的 final-input 期望值，fixed 路径本身的固定检索计划不变）。

## §8 留给用户的决策点（2026-07-05 已部分裁决）

1. **S3 解冻批准**：~~待裁决~~ → **已批准**（2026-07-05）：解冻 `fixed-plan-parity.test.ts` 的 final provider input 断言。后续 `p8-memory-rag-and-tool-surface-v2.md` §6 提出解冻范围扩大请求（tool plan 重写 + status 判定局部修订），待用户二次确认。
2. **E4 judge 端点**：~~待裁决~~ → **已裁决**（2026-07-05）：采用纯 LLM judge。
3. **S1/S2 是否即刻启动**：两者零审批门槛，可先行实施并出 A/B 报告。
4. **后续演进**：用户倾向的"工具面 v2 + 记忆 RAG + history 拆分"方案的事实校验与修正设计见 `p8-memory-rag-and-tool-surface-v2.md`（decision_action 非 append 式的修正、session 无 summary 字段的缺口等）。
