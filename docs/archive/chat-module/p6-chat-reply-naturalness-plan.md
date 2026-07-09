# P6：Chat 回复自然度改进 —— 功能开发计划（C1–C4 分层方案）

Status: Proposed plan（待用户裁决边界与批准）
Date: 2026-07-05
Owner: Agent/runtime maintainers
Depends On: B4–B6 验收报告（`personaBuild-module/0704-product-analysis/report/`）、`UX-test-account-20260705.md` 残留观察 §4、chat P1–P5（langchain-deepagent-migration-plan，已 Completed）
触发问题（用户，2026-07-05）：当前 chat 拟合不佳、信息密度过大，是否与初始 prompt 内容过多有关？若只塞 dialogueStyle、或什么都不塞让模型自选工具调用，会不会好很多？

---

## §0 现状机制（先校准假设的事实地基）

最终回复是**两阶段**架构（`packages/deepagent-runtime/src/orchestrator.ts`）：

1. **检索阶段**：默认 langchain 路径下，**模型已经在自选工具**（六工具 allowlist：roles/role block/relationship block/topic search/history/emit signals，`langchain/agent.ts` 有界循环）——本次 UX 实测 Memory used 显示模型自选了 3 域。fixed 路径（kill switch）才是固定检索计划。
2. **生成阶段**：一次结构化调用，输入 = `{lockedReplyStatus, profileBlocks: 全部检索块原文, historyBlocks, userMessage}`（`personaReplyGenerateInputSchema`，chat.ts:101）。每个 profileBlock 是 save 时预渲染的 `[ProfileBlock]` 字符串，**正文为 stableStringify 的 JSON**（facts/patterns 全量含 examples，db `formatProfileBlock`）。prompt v2 指令为 "respond in the target persona style **using only retrieved profile and history blocks**"。

**对两个假设的直接判定**：

| 用户假设 | 判定 | 依据 |
| --- | --- | --- |
| "初始 prompt 内容过多导致密度过大" | **方向正确，但病灶更精确地在'形态'而非仅'数量'**：生成调用拿到的是 JSON 形态的全量块 + "只用检索块"指令——模型把背景材料理解为"需要展示的内容"→ 背诵/信息倾泻/口头禅过采样（UX 报告 §4 两条残留观察的机制解释） | §0 机制 + 实测轮 2 |
| "只塞 dialogueStyle 会不会好很多" | **部分正确但裸用有险**：voice 确实是唯一需要"常开"的域；但丢弃已检索的 role/topic 块会造成 status(answered) 与生成证据脱节——status 在生成前由策略锁定，检索到但不注入 = 模型在"该回答"的指令下失去事实接地 → 幻觉与越界风险上升。正确形态是 **C3 分层注入**（dialogue 全文 + 其余域摘要头） | reply-status 前置锁定机制 |
| "什么都不塞让模型自选工具" | **检索层已经是这样**；把"生成"也并入工具循环（单阶段 agentic chat）= C4，需重排 status-before-final 与 trace 顺序两条已验收不变量，是最大爆炸半径的选项，不应作第一杠杆 | §0 机制 + fixed-plan-parity 冻结断言 |

## §1 方案分层（C1→C4 递进，独立可停）

### C1 — reply prompt v3：对话经济学约束（纯 prompt，零编排改动）
- 新注册 `prompt.persona.reply.generate.v3`（surfaceId 不变，AI_PROMPT_OVERRIDES 切换/回滚），在 v2 基础上追加软约束：
  - **answer-first**：先回应当前话轮，长度与问题体量匹配（寒暄≤2-3 句）；未被问及的人设事实不主动铺陈；
  - **块是背景不是台词**：profileBlocks 是"你知道的关于自己的事"，不是"需要向用户展示的内容"；
  - **口头禅节流**：同一标志性短语每回复至多一次，跨轮避免逐字重复（对应实测"重新捋一捋吧"×3）；
  - 保留 v2 全部 status 语义（clarification 单问号/insufficient 边界陈述不变——不触碰 reasonCode 与 status 政策）。
- 边界：注册模板 + binding 切换，架构预留通道；**不触碰工具循环与 fixed-plan-parity**。
- 工作量 S；风险低；可即时 A/B。

### C2 — chat 块渲染改自然语言（build 侧写者，本 roadmap 自有领地）
- `packages/db formatProfileBlock`：chat 消费的块正文从 stableStringify JSON 改为**紧凑自然语言人设笔记**——每域数行中文短句；dialogue_style 块保留 examples 原句作"语音样本"标注；relationship 块沿用 B6a 的 currentSummary+最新 entries 但同样去 JSON 化。
- 机理：从源头消除"JSON 形态引致背诵"；chat 消费路径零改动（块字符串对 chat 不透明，仅 `[ProfileBlock]`/`section:`/方向行三个锚点需保留——persona-chat-read 测试所钉）。
- 注意：save 时渲染 → 需 rebuild 生效；与 Preview 的"不含原始文档"红线独立（chat 块允许 examples，本就如此）。
- 工作量 S–M；风险低（build 侧变更 + 既有锚点保留断言）。

### C3 — 生成输入分层注入（进入 chat 模块编排文件，需用户批准）
- `buildPersonaReplyGenerateInput`/orchestrator：dialogue_style 块恒全文注入（voice 常开）；role_profile 注入摘要头 + 与本话轮相关条目；topic 块仅在 topic search 命中当前话题时全文，否则摘要；relationship 块仅当对话涉及该 counterpart。
- **明确警示**：`fixed-plan-parity.test.ts` characterization 钉的是 fixed 路径"exact ordered tool plan + status decision + **final provider input**"——C3 改变 final provider input 即需修改该冻结断言 → **依 p3 §0.5 属禁区，必须由用户显式解冻批准**（这正是"零触碰"约束的边界所在：C1/C2 不触碰，C3 触碰）。
- 工作量 M；风险中（status-证据一致性需新增断言：注入摘要化后 answered 状态的回复不得引用未注入内容——加负空间测试）。

### C4 — 单阶段 agentic 生成（用户假设 2 的完整形态）：**暂不建议**
- 生成并入工具循环、模型按需拉取后经工具 emit 回复。需重排 status-before-final 不变量、trace 顺序、reply-status enforcement 全套断言；成本上循环轮次×全上下文（参照 B5 kill criterion 的 2.87× 教训）。
- 建议触发条件：C1–C3 落地后 E4 盲测仍不达标，另立 ADR 走 kill-criterion 纪律（复刻 B5 姿态：并行实现 + env 开关 + 三维对比）。

## §2 评测设计（先定尺再动刀）

- **E4 盲测启用**（evaluation 模块预留编号）：固定问题集（复用 `data/genshin-multisource/ground-truth/reply-status-questions/` + 增补 8-12 条寒暄/追问/假设题），同一 persona 版本下 A/B 双配置生成，LLM-judge 盲评五维 rubric：拒答正确性/舞台腔/口头禅重复率/单轮信息密度（答长比）/答非所问。
- **成本控制**：persona 用 `data/genshin-smoke` 构建（每配置一次 build ~60-80k tokens），每配置 12 题 ×2 轮 ≈ 每次 A/B 全程 < 0.5M tokens。
- 硬门槛建议：C1/C2 各自对基线在"信息密度"与"口头禅重复"两维显著改善且"拒答正确性"零回归，才推进 C3 决策。

## §3 实施顺序与决策点

```text
C1 (prompt v3) ──┐
                  ├─→ E4 A/B（vs 现状基线）─→ 达标? ──否──→ C3（需用户解冻 fixed-plan-parity）─→ E4 A/B ─→ 仍不达标 → C4 另立 ADR
C2 (块渲染 NL) ──┘                              │
                                                是 → 收口（切默认 binding + 报告）
```
- C1 与 C2 可并行（互不触碰）；建议一次 A/B 同时测 {基线, C1, C2, C1+C2} 四臂。
- **需用户裁决的两点**：① C3 是否解冻 fixed-plan-parity final-input 断言；② E4 judge 用哪个端点（同一 TEXT 端点自评有偏，建议备用端点或人工抽检 20%）。

## §4 与既有纪律的关系

- 不触碰：reply-status 政策与 8 枚举、工具 allowlist、trace 只读、普通聊天零长期记忆写入。
- C1/C2 完全在已验收通道内（prompt 注册切换 + build 侧块渲染）；C3 是唯一需要解冻的点，已显式标出。
- 每步落地随 A/B 报告写入 `chat-module/report/`；模板/渲染版本号进 trace（延续"新旧语义不混版本"纪律）。
