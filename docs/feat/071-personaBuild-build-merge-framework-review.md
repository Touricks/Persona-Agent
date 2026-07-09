---
type: feat
scope: personaBuild
layers: [docs]
status: completed
date: 2026-07-05
---

# Build/Merge 框架评审：merge 策略、status 判定标准与编排图化复杂度

Status: Review（2026-07-05；分析报告，非裁决——§4 为讨论稿，落地需另立 ADR）。current（audited 2026-07-06）：§3 「E1–E7 期间不建议编排图化」仍为现行有效指导
Scope: profileBuild merge 策略现状、chat insufficient_profile 判定标准、外层编排迁移 LangGraph/deepagent 的复杂度评估、版本回滚与 checkpointer 的关系
Sources: 代码侦察（apps/worker、packages/deepagent-runtime、packages/contracts、packages/db）、`chat-execution-plan.md`、`chat-execution-master-prompt.md`、ADR-017/018/019

---

## §1 Build 链路的 merge 策略

写死的只是**编排骨架**（域顺序、并发、失败决策表）；merge 本身是"**LLM 出决策、策略代码执行决策**"的双层结构，LLM 完全可降级。

### 1.1 决策来源（`apps/worker/src/profile-merge-service.ts:268 computeTargetMerge`）

- runtime=llm：把「上一版文档分域渲染 + 本次 accepted 观测」发给 merge surface，模型对每条观测输出决策：`add / merge_into / duplicate / conflict_keep_existing / conflict_replace`（`contracts/profile-build.ts:537`）+ 目标 item + 可选 revisedSummary。
- 模型输出 schema 解析失败重试 1 次；两次失败 → 整体降级确定性 merge（`buildFallbackComputation`，fallbackReason 入 trace）。
- redelivery 重放已存决策（`:394 replayPersistedMergeDecisions`），保证每 run 每 target 模型至多调一次。
- runtime 非 llm：直接确定性 merge——按域默认子域 append + id/文本双去重（`profile-merge-sections.ts:401`）。

### 1.2 决策执行的分域纪律（`profile-merge-sections.ts:253 applyOneMergeDecision`）

模型决策不直接生效，每域有铁律：

| 域 | 层级规则 | 每 build 修订上限（`mergePolicyCaps :28`） |
|---|---|---|
| role_profile | 修订式：merge_into/conflict_replace 均可改写 item 文本 | 5 |
| dialogue_style / decision_action | 吸收式：merge_into 只吸收证据引句进 examples 不改 summary；conflict_replace 才改 summary | 各 3（只计 conflict_replace） |
| relationship_memory | **旧 entry 永不改写**：任何写决策一律降级 keep_existing；观点演化只能作为本 build pending entry 新增（`:288-293`） | — |
| topic_memory | append（E2 后 `topicKey→{currentSummary, entries[]}`） | — |

- 超上限修订确定性降级为 `conflict_keep_existing`（no-op；绝不降级为 add，避免冲突文本变成新条目）。
- 决策目标不存在 / 子域越界 → degraded，回落确定性 append；全部 add 做文本级去重。
- 这套 per-build 修订预算是 agentopia「年度 ±5 有界人格演化」的现成对应物；缺的是**跨 build 累计漂移约束**（见 chat 侧评审报告提升点 8）。

## §2 Chat `insufficient_profile` 判定标准

`assessReplyStatusDecision`（`packages/deepagent-runtime/src/orchestrator.ts:623`）级联短路：歧义 → needs_clarification 优先；`insufficient_profile` 是收窄后的兜底（B2 narrowing），当前恰好三种触发（`:637-649`）：

1. **role_profile 核心域缺失**：missing 信号命中 "role"（且非 dialogue/decision/relationship/topic 的 miss，`includesCoreProfileMiss :673`）；
2. **policy 阻断**：信号含 "policy"/"blocked"（reasonCode = `policy_blocked_from_profile_use`）；
3. **整轮检索为空**：`retrievedProfileBlockIds.length === 0`。

**不触发**的情形：dialogue_style / decision_action / relationship / topic 任一域缺失或为空 → 降级 `answered` + boundaryNote（`:651-661`）。

E3 后（ADR-017）修订两处：
- 第 3 条收紧：Voice-Core 常开直取后，零检索寒暄轮改判 `answered(ok_profile_context)`；空判定改为**循环前 core 直取（role_profile+dialogue_style）失败**时判定；
- identity 注入块 id 不进 status 信号输入（`retrievedProfileBlockIds` 只含检索命中）。

E3 后一句话标准：**连身份卡都取不出来（core 直取失败）或 policy 阻断才 insufficient，其余一律 answered 带边界说明**。

## §3 外层编排迁移 LangGraph/deepagent 的复杂度评估

结论：**图本身 3–5 天可跑通；与现有 worker 等价的生产纪律要 2–3 周；净收益接近零，且与已冻结边界相抵**。E1–E7 期间不建议做。

- 图小的原因：现有编排天然 DAG——`markStarted → role_profile 抽取(fail-fast) → 四域并发 → 逐 target merge → savePersonaVersion → retention → 终态 trace`（`profile-build-handler.ts:44`）≈ 6 节点 + Send fan-out + 条件边（B3 失败决策表）。
- 成本主体：
  1. **幂等/重放双真值冲突**：现有断点续跑是 DB 业务层真值（redelivery 后 `write_trace`/`verify_candidate_signals` 跳过 `:56/:66`；merge 决策重放 `:394`）。LangGraph 对应能力 = checkpointer，但全局硬边界禁"checkpointer 作产品真值 / PostgresSaver"。不用 checkpointer → LangGraph 退化为控制流 DSL，零功能增益；用 → 双真值，每个恢复场景需仲裁。
  2. **回归面**：B3 失败决策表、双重放路径、caps 计数、trace request-hash 纪律要在图节点边界重验；BullMQ 生命周期（cancel/超时/重投/多进程分抢队列）与图执行器对齐需专门设计。
  3. **deepagents 方向性错配**：面向"模型决定下一步"的开放任务 harness；profileBuild 恰被设计为模型无权决定流程（`profile-build/agent.ts:3-5`）。
- 何时值得：build streaming 进度、HITL 中断（merge 冲突人工裁决）、动态 build 计划（模型选择重建域）。届时正确形态 = 外层 LangGraph 只做控制流（无 checkpointer）+ 内层现有手写有界循环 + DB 唯一真值："图管流程、循环管工具、DB 管状态"。

## §4 讨论：四个追问（2026-07-05，讨论稿非裁决）

### 4.1 "Chat 引入 langchain，Build/Merge 为何不复用 Chat 框架？"

**能复用的部分已经复用了**。B5 的 agentic 抽取循环即从 chat 检索循环拷贝的同一骨架（`profile-build/agent.ts:1-8` 注释明说；共享 `langchain/shared.ts` 的 normalizeToolCalls/summarizeError）。两条链路的"langchain 框架"都只存在于**内层工具循环**；Chat 的外层 `PersonaChatOrchestrator.generateReply` 同样是确定性 TS 固定序列，**不存在一个 langchain 形态的外层编排可供 Build 复用**。因此该问题实际归约为"外层编排要不要图化"，即 §3 的结论。

### 4.2 批次版本管理与回滚

回滚是**业务数据版本**问题，与执行态 checkpoint 无关，且基础设施已在：`persona_version_commits` 按 (workspace, targetRole, commitNumber) append-only 链（`packages/db/src/schema.ts:322-324`），`persona_documents`/`persona_profile_blocks` 均挂 personaCommitId，chat trace 记 `usedPersonaCommitIds`（`schema.ts:464`）。"回调至历史批次之前" = 读头指向历史 commit（或 append 一个指向旧文档 hash 的新 commit），**不需要 checkpointer**——checkpointer 保存的是"单次 run 跑到图哪个节点、中间变量是什么"，不是 profile 历史版本。

回滚的两个真实工程点：
1. 回滚语义建议 **append 式**（新 commit 指向旧 hash）而非删行，与 append-only 纪律和 trace 引用完整性一致；
2. E4 后 qdrant 索引须与回滚后 commit 对齐——backfill CLI 兼作 reconcile 已在 E4 规划内，回滚动作应触发一次 reconcile。

### 4.3 大文件/多模态分块

这是 durable execution 的最强论据，但结论是"**要 checkpoint，不必要 checkpointer**"：分块后每 chunk 抽取做成幂等步骤 + 每 chunk 完成落 DB 进度行，redelivery 从未完成 chunk 续跑——与现有 per-section 跳过重放（`profile-build-handler.ts:56/:66`）同构，是现有模式从 per-section 到 per-chunk 的自然延伸（typed、可查询、可随 schema 迁移）。多模态引入的是新 provider surface 与解析器工作量，不改变编排层结论。

### 4.4 "checkpointer 与 DB 结合是否更稳定？"

**更不稳定，症结是双真值**。框架 checkpointer（含 PostgresSaver——它只是把 blob 存进 Postgres，不等于"与 DB 结合"）持久化的是不透明序列化图状态：代码升级/合同变更后旧 blob 可能不可重放；恢复时"信 blob 还是信业务表"需逐场景仲裁；schema 迁移工具管不到 blob 内部。而 DB 业务表本身就是显式 checkpoint（typed、可审计、可迁移）——**"checkpointer 与 DB 结合"的正确形态就是现在的设计**：业务表即检查点。全局硬边界禁 PostgresSaver 正是为封死双真值路径。

将来若需要 HITL 中断恢复 / 任意图位置自动续跑 / 跨进程 streaming，再重新评估；届时 checkpointer 也应定位为 **ephemeral 执行缓存**（可随时丢弃、由 DB 重建）——与 E4 对 qdrant "可重建缓存、不入 document hash" 是同一设计原则。
