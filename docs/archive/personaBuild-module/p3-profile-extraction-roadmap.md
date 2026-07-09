# P3：ProfileBuild 抽取/验证接入 DeepAgent 编排 —— B1–B6 开发计划

Status: Proposed plan
Owner: Agent/runtime maintainers
Last Updated: 2026-07-04
Applies To: profile-build worker 链路、deepagent-runtime、packages/ai registry、contracts、db、persona chat 消费层、web trace/preview/build 页、eval-harness
Depends On: 同目录 `p2-profile-extraction-analysis.md`（根因与 T1–T6）、`docs/persona_memory_v10/architecture/chat-module/techstack/langchain-deepagent-migration-plan.md`（chat 侧五阶段迁移，已 Completed through Phase 5）、Architecture 04/05/06、ADR-003/005/006/008/009/010/011
Decision State: Implemented direction。进度：**B1 已完成**（2026-07-04：ADR-012~015 落档、成本硬门通过——隐式前缀缓存 100% 命中但需共享前缀布局、整包注入裁决、指针修复上界实测 99.1%、Architecture 05/06 修订；报告 `report/B1-acceptance-20260704.md`）；**B2 已完成**（2026-07-04：判定收窄 + PROFILE_SECTION_EMPTY + langchain_zero_blocks 回退 + 中文歧义；四层证据含 Playwright 复现 image2 场景转 answered；报告 `report/B2-acceptance-20260704.md`）；**B3 已完成**（2026-07-04：completed_partial/sectionStatus 合同与 12 项枚举链、验证纯函数模块 + 指针修复（权威路径生效）+ redaction 守卫 + 中文频率词、0006 迁移 + per-section repository 方法、三 surface/prompt/config/修正指引表、eval 四指标自校准复现 40%/40%；全仓 485 测试通过；报告 `report/B3-acceptance-20260704.md`）；**B4 已完成**（2026-07-04：fixed per-section 通道成为默认 build 路径 + 旧单调用服务/prompt/surface 退役 + emit 契约信号级修正（targetRoleHint）+ relationship 预算校准 16384；基线 `extraction-fixed-baseline`（eval/reports/202607042018-genshin-multisource-build）全损率 0%、chatReadiness 100%、五域覆盖 100%、缓存命中 62.8%、拒绝率 9.8%、pointerRepaired 8/860 实测；completed_partial + retention skip 真 provider 端到端验证；对抗审查 10 项确认、5 项新代码问题修复；全仓 505 测试通过；报告 `report/B4-acceptance-20260704.md`）；**B5 已完成（kill criterion 触发：否决默认切换）**（2026-07-04：`deepagent-runtime/src/profile-build/` 平行实现 + emit 接受语义单函数化进 contracts + config-scoped registry 对称门 + 中文 fixtures + dry-run 反馈闭环集成证明；`extraction-agentic`（eval/reports/202607042207）对基线三维：拒绝率 2.9% PASS、覆盖 recall gate FAIL（relationship 91.7%/topic 94.9%）、成本 2.87× FAIL → **ADR-016 否决默认切换，fixed 保持默认**，agentic 保留 env 开关后；50/50 trace strategy=langchain 零 fallback；全仓 525 测试通过；报告 `report/B5-acceptance-20260704.md`）。**B6 已完成（两项 provider 欠费待补，见报告 §5）**（2026-07-04：B6a relationship v2 原子 slice（契约+迁移 0007 清库+merge 四档位确定性夹紧+per-section 纯函数对+carry-forward 字节级断言+真 provider v2 文档实测）；B6b Trace agent-run 字段/折叠 + Preview 三态徽章 + Postman + 全流程中文 Playwright（五域 extracted、Preview 徽章、chat answered 无舞台腔、负空间通过）+ Architecture 05 §13 留证；全仓 545 测试；报告 `report/B6-acceptance-20260704.md`。待补：drift POST 集补跑 + 最终 UX 测试——provider AccountOverdueError 欠费阻塞，充值后执行）。
版本说明: 本文 v2.1。v2 取代同路径 2026-07-04 上午版（M0–M4 里程碑），变更原因：用户决策——项目未上线不做止血垫片，直接重建目标架构；抽取与验证接入与 chat 同构的 LangChain DeepAgent 编排；merge 不 agent 化（结构化 + 记忆节奏档位）。v2.1 吸收用户六条反馈（处理记录见 §1.5）：relationship 文件式分层、五域节奏四档位、数值指标不引入（ADR-015）、noEvidence 显式 reasoning、拒绝原因修正指引、per-section 纯函数渲染切片。M0–M4 承接对照见 §9。

---

## §0 全局架构立场（各阶段共用，违反任一条即该阶段失败）

1. **模型永不裁决验证结果，workflow 写步骤永不进模型循环**。build agent loop 的 toolAllowlist 只含 read_tool（`dbWritePermission: none`）与 policy_tool（`trace_only`）；`save_persona_version`、`persona.head.update`、`write_trace` 等 workflow_control 步骤留在 worker handler 确定性编排。registry 护栏延续 `findWorkflowChatLeaks` 模式（`packages/ai/src/registry.ts:143-147`），新增 build caller 的对称断言。与 ADR-006（deepagent 是编排器不是真值）一致。
2. **dry-run 与权威 verify 共用同一纯函数体**。确定性验证逻辑从 repository 抽出为无 DB 依赖的纯函数模块；循环内 dry-run 工具与终局权威 verify 调同一函数，parity 单测钉死（防两套验证漂移）。模型只拿到 accept/reject + rejectionReason 反馈，永不拿到 backend id。
3. **运行时开关 + 永久确定性 fallback（仓库第三次同构落地）**。`PROFILE_BUILD_RUNTIME=fixed|langchain`，初始默认 `fixed`；fixed = per-section 结构化单调用通道，是永久熔断路径 + agentic 的归因基线。前两次落地：`PERSONA_CHAT_RUNTIME`（`apps/worker/src/dev-worker.ts:142-149`）、`PROFILE_MERGE_RUNTIME`（`dev-worker.ts:152-159`）。
4. **agentic 带 kill criterion 上场**（复刻 ADR-011 纪律）：B5 对比报告在覆盖/拒绝率/成本三维不优于 B4 基线 → ADR 否决循环、fixed 保持默认。缓存经济性在 B1 设硬门。
5. **chat 已验收路径零触碰**。deepagent-runtime 采用平行实现 `src/profile-build/`；仅共享 `ArkResponsesChatModel`（`langchain/model.ts:29-124`，零改动）、抽出的 `shared.ts` 纯函数、registry 消费模式。`fixed-plan-parity.test.ts` characterization 断言不得修改。
6. **幂等以 section 为最小重放单元**。per-section 权威 verify 提前到该 section emit 成功当刻——`evidence_refs`/`observation_records` 已是确定性 id + `ON CONFLICT` upsert（`packages/db/src/profile-build-repository.ts:1609,1664`），重放已成功 section 为无操作。不把含原文的 signals 塞 step.outputSummary（redaction 纪律）；无轮内 checkpoint（对齐 ADR-010 trace_only）。
7. **失败保持既有状态**（论文 T4 后半，god.py 年度 profile 更新失败保留原 profile 的对应物）：某域 `failed_*` 时，新 PersonaDocument 该域 carry-forward 上一版本内容，不产出空域；`role_profile` 抽取失败 → 整 run failed（宁可失败也不产出 chat 必拒答的版本）；存在 `failed_*` 域 → 跳过 retention 丢源（handler 不调 + repository 守卫双保险，`retain_for_debug_window` 见 `packages/contracts/src/core.ts:21-25`）。
8. 未上线阶段允许 breaking 迁移与契约变更（不做兼容垫片），但保留 append-only 表纪律与 `data/` 评测数据集锁定约束（CLAUDE.md：checksum 失配的评估运行结果一律无效）。
9. **模型不产出数值人格维度**（用户决策，ADR-015）：PersonaDocument 不引入 0-100 类模型打分——证据红线无法 ground 数值（`unsupported_numeric_or_frequency_claim` 拒绝原因即该立场的既有体现）；消费端如需强度分档，从 `person_evidence_index` 的证据计数/跨源复现**在渲染侧确定性派生**强/中/弱标签，**不写入 PersonaDocument**（不污染 document hash、no_delta 判定与 drift 指标）。

每阶段统一**回归尾栏**：`pnpm typecheck`、`pnpm test`、`pnpm lint`、`git diff --check`、`rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy"` 生产路径扫描（test-only 边界 mock 逐条解释）、受影响模块 README 更新、Screen-to-Contract Matrix 同步。验收报告格式：逐条"标准 → 命令 → 输出摘录/trace id/截图路径"，未满足项显式列出，禁止综述式"全部通过"。provider-backed 阶段开工前先过 `TEXT_BASE_URL`/`TEXT_ENDPOINT_ID`/`TEXT_API_KEY` preflight（External Provider Gate）。

---

## §1 论文纪律 T1–T6 → 抽取/验证/合并三阶段映射

| 纪律（p2 §3.3） | 抽取阶段落点 | 验证阶段落点 | 合并阶段落点 | 阶段 |
| --- | --- | --- | --- | --- |
| T1 记忆模块独立更新 | per-section 独立通道（五路 fan-out、独立 prompt/预算/重试/终态）。注意：T1 的量化收益全部由 **fixed 通道**兑现，agentic 是通道内部实现替换 | per-section 权威 verify 提前化 | merge 本就 per-target，不变 | B4 |
| T2 节奏分层 + 防漂移夹紧 | — | — | **四档位**：role_profile 修订式（per-build 修订上限硬夹紧，对应论文 ±5/±3）；topic_memory 追加式；dialogue_style/decision_action **追加 + 去重 + 修改上限**（merge_into 确定性丢弃 revisedSummary 只吸收 examples，conflict_* 受 per-build 上限、超限降级 conflict_keep_existing）；relationship_memory **文件式**（per-counterpart append-only entries，导入序分层，旧 entry 永不改写）。全部是 `applyMergeDecisions` 确定性后校验规则，prompt 档位只是软辅助 | B6 |
| T3 缺失不阻塞 | **空出口**：per-section prompt 明确"无证据 → emit noEvidence + warning 为合法输出"，`empty_no_evidence` 是抽取产物而非 chat 推断 | dry-run 对空候选集直接放行 | — （chat 消费侧：仅 role_profile 缺失/全空才拒答） | B2/B4 |
| T4 错误带反馈重试 + 失败保持原状 | fixed：域级一次重试；agentic：dry-run 拒绝原因作 ToolMessage 回喂修正（论文 §B.3 error-feedback 的在环版） | 确定性指针修复（quote 唯一命中反查修 messageId，零模型成本）先于一切反馈 | **carry-forward**：域 failed 时新 snapshot 该域与上一版本完全一致。已接受的不对称性（显式写明）：终轮强制 emit 的候选可能未经 dry-run，权威 verify 拒绝后无再试 | B3/B4/B5/B6 |
| T5 read-before-write | 增量 build 注入当前文档摘要 → **标记 out of scope**（§10） | — | 已实现：当前 PersonaDocument 渲染进 merge prompt（`profile-merge-service.ts:491-525`），保持。**防提示词膨胀**：重构为 per-section 纯函数对 `renderSectionForMerge(document, scope)` / `applySectionDecisions(document, decisions)`——topic 渲染全量 topicKey 索引 + 命中条目全文、relationship 只渲染 scope 内 counterpart 最新 N entries；document 仍是唯一真值载体（不引入有状态 store 对象，保重放"同输入同输出"）；未来 RAG 在 renderSectionForMerge 接缝替换 | B6 |
| T6 增长控制 | — | — | — （**非本 roadmap**，触发条件 = 同角色 ≥3 版本后另立计划） | §10 |
---

## §1.5 反馈处理记录（2026-07-04，用户六条反馈）

| # | 反馈点 | 判定 / 用户决策 | 落点 | 红队修正要点 |
| --- | --- | --- | --- | --- |
| 1 | messageId 多源处理复核 | 采纳复核。现状已是 `src{N}:{id}` 限定（按 sourceDocumentId 字典序、run 内确定，`contracts/profile-build.ts:204-214`）；指针修复的"唯一命中"判定本就横跨全部源，非新增逻辑 | B1 Spike D、B3 | 新增量是反向单测（跨源重复原文/裸 id）；修复只认 `matchQuote` exact 分支（`:1581`，normalized `:1585` 命中不修复）；Spike D 回收率按 quote 长度分桶（短引文 includes 多重命中 → 修复率趋 0）；dry-run 注入消息集恒为全量 run 消息 |
| 2 | relationship memory 文件式落地（学论文 characters/<who>，以导入顺序分层，乱序导入暂不考虑） | 采纳。**entry 粒度 = 每次 build 一个**（用户确认；entry 记录 sourceDocumentIds 明细，"一文档一层"用法走"一文档一 build"产品引导） | **B6a 原子 slice**（契约 v2 + 全部读写者一次改齐；B3 不碰 persona-document.ts——strict schema 提前落会 typecheck 炸穿 merge/render/blocks/web 全链） | importOrdinal = previousDocument 该 counterpart entries max+1（纯函数；不能用 commitNumber——save 时才分配 `:2104` 而 merge 前要算 hash）；entryId 从 profileBuildRunId+counterpartRoleId 派生（重放同 hash）；≥1 条 add 实际落地才建 entry（保 no_delta 语义）；渲染在 save 时 `insertPersonaProfileBlocks`（build 侧），非 chat 动态 |
| 3 | 五域节奏：relationship 文件式 / topic 追加 / role_profile 修订 / dialogue+decision 追加 | 同意，dialogue+decision 采用**追加 + 去重 + per-build 修改上限**（用户确认）——纯追加会积累近重复与新旧矛盾噪声 | §1 T2、B6a | 代码级规则见 B6a：merge_into 丢 revisedSummary 只吸收 examples、超限 conflict_replace 降级 conflict_keep_existing、observationRecordId 排序先到先得、文本级去重、mergePolicyVersion bump |
| 4 | 数值指标是否值得维护 | **不引入模型产出数值**（用户确认，ADR-015）——证据红线无法 ground 打分；论文数值前提（创作期设定/全年周记修订/reward 需标量）均不具备 | §0 立场 9、B1 ADR-015 | 强度标签在消费/渲染侧从 `person_evidence_index` 确定性派生，不进 PersonaDocument；ADR-015 附带中文频率词红线补丁（`hasUnsupportedNumericOrFrequencyClaim :1589-1599` 词表全英文） |
| 5 | noEvidence 强制显式 reasoning 落日志；拒绝原因定义不清致 recall 过低 | 采纳（两个 runtime 同步强制） | B3/B4/B5 | noEvidenceReason 配确定性 redaction 守卫（schema 挡不住逐字引用）；修正指引表按可修正/不可修正分类（绑定/角色类硬规则重试必败，指示换证据或放弃 pointer）；recall 门槛用数据集聚合口径（≥ fixed 基线 95%）+ 新增 per-section acceptedCount evaluator |
| 6 | read-before-write：merge 注入之前 profile；topicMemory 增大致提示词膨胀；五域对象化备 RAG | merge 已注入当前文档（`renderDocumentForModel :491-525`），成立；采纳切片渲染与函数化 | §1 T5、B6a | 不引入有状态 store 对象（与重放纯函数要求冲突），用 per-section 纯函数对；切片渲染的已接受代价（语义近邻 duplicate 判定丢失 → topic 碎片化/relationship 重复）写入 ADR，由文本级去重兜底 |

## §2 B1 — 决策校准 + build 侧 spike + ADR-012~014（复杂度 M，硬门）

### 目标

在任何生产代码变更前排除 build 侧特有未知：缓存经济性、长输入形态、并发限流、dry-run 回收率。chat P1 已证明的结论（Ark `/responses` function calling、strict json_schema、ArkResponsesChatModel、createReactAgent/手写循环、zod v4 pin）**不重复验证**。

### In scope

- Spike 脚本（`scripts/spikes/profile-build-agentic/`，非生产，不入 lint/test 生产扫描）：
  - **Spike A 缓存命中**：同一 canonical 消息前缀连续两次 `generateStructuredJson` → 采集 `cachedInputTokens`。E2 基线为 0（`eval/reports/202607031350-e2baseline-drift`），若仍为 0 触发**成本硬门**：五域 × 多轮共享 ~70k token 前缀，缓存不中则 input 成本较单调用可达 15–30×，须启用逃生门（见关键决策）。
  - **Spike B 长输入形态**：1450 消息源（E1 实测最大集）payload token 数 vs 上下文上限对照 → 裁决"整包注入（与 fixed 共享同一 payload/缓存前缀，循环工具仅 dryrun+emit）vs 分页读工具（`read_source_messages`）"。这是 ADR-012 的核心问题；分页设计蓝图已备（§6）。
  - **Spike C 并发限流**：5 路并发打 Ark → 429/5xx 行为记录 + 建议并发上限（预设四域并发 2 + role_profile 先行）。
  - **Spike D dry-run 回收率**（不调模型）：对 E2 历史被拒候选（67 条，`message_outside_build_scope` 26 条）重放确定性指针修复 → 实测可回收比例，**按 quote 长度分桶**（短引文经 `matchQuote` 的 includes 语义几乎必然多重命中 → 修复率趋 0；不分桶则 B3 验收对照数字无法解释），作 B3 验收预期值。
- ADR（`docs/persona_memory_v10/adr/` 编号顺延）：
  - **ADR-012**：ProfileBuild 抽取 agentic runtime 采用与 chat 同构的 LangChain 组件（手写有界循环，沿用 ADR-011 对 deepagents 包的否决与静态门禁）；裁决整包 vs 分页；落包归属 `packages/deepagent-runtime/src/profile-build/`（deepagent-runtime 不依赖 @persona-memory/db，verifier 与消息由 worker 注入，同 `PersonaChatProfileReadToolReader` 模式）。**记录已接受代价**：merge 切片渲染使语义近邻的 duplicate 判定丢失（topic 碎片化、relationship 旧 entry 重复累积），由确定性文本级去重兜底（B6a）。
  - **ADR-013**：确定性 verify 以 dry-run policy tool 进循环；模型永不裁决 accept/reject；dry-run 与权威 verify 共用纯函数体；"dry-run 通过 ≠ 最终必然接受"语义；dry-run 注入消息集恒为全量 run 消息（与权威基准一致，即使循环走分页读）。
  - **ADR-014**：merge 不 agent 化——结构化调用 + 记忆节奏四档位 + 确定性硬夹紧；理由：输入有界（已验证观察 + 当前文档）、单决策输出，agent 循环无增量价值。**记录 relationship v2 代价**：B4 基线报告用 v1 relationship 结构，B6a 切换后 drift 基线可比性打折（relationship 域单列口径补救）。
  - **ADR-015**：数值人格指标决策（用户已确认，ADR 做记录）——不引入模型产出的 0-100 类数值维度；强度分档在消费/渲染侧从 `person_evidence_index` 确定性派生（强/中/弱），不写入 PersonaDocument；随附**中文频率词红线补丁**（`hasUnsupportedNumericOrFrequencyClaim` 词表补"每天/总是/从不"等中文 token，`profile-build-repository.ts:1589-1599` 现全英文）。
- 文档校准：Architecture 05（`docs/persona_memory_v10/architecture/techstack/05-profile-build-workflow.md` §3 状态枚举加 completed_partial、§4 step 序列 per-section 化、§5 extraction contract、§11 gates）；Architecture 06（retention 与 sectionStatus 联动）。

### Out of scope

任何 `packages/*`/`apps/*` 生产源码变更。

### 关键决策与逃生门

| 决策 | 推荐 | 逃生门 |
| --- | --- | --- |
| 缓存不命中（成本硬门） | 暂停 agentic 主案，向用户同步 | agentic 降格为"权威 verify 后单轮带反馈补抽"（p2 §4 P3 第 1 级形态），单独成 ADR 后续 |
| 整包 vs 分页 | Spike B 数据裁决；倾向整包注入（覆盖风险低、共享缓存前缀），分页留给超长源 | 按源大小自适应：≤N 消息整包，>N 分页 |
| 端点异常（tool-use 回归） | 硬门：暂停求助（Provider Gate），禁 mock 绕过 | fixed 通道不受影响，可先行 B4 |

### 交付物

spike 脚本 + 数据报告（原始响应摘录）、ADR-012~014、Architecture 05/06 修订。

### 验收标准

- 静态：`rg -n "spikes/profile-build-agentic" apps/ packages/ --glob '!*.md'` → 零命中（spike 不被生产 import）。
- 运行时：Spike A 输出摘录含两次调用的 cachedInputTokens 数字；Spike B 输出 1450 消息源实测 token 对照表；Spike C 输出并发-限流行为表；Spike D 输出回收比例数字。
- 强制暴露：每份 ADR 含"未验证项"小节。

### 回滚与复杂度

回滚 = 删 spike 目录，零生产影响。**主风险**：缓存硬门不过 → 全计划改形（这正是把它放 B1 的原因）。

---

## §3 B2 — Chat 消费判定收窄（复杂度 S，与 B1 同期并行）

### 目标

五域不全的 Persona 版本可以聊天；拒答仅保留给核心域缺失。这是 chat 消费层的**目标语义**（不是垫片，无后续丢弃），零依赖于 build 侧改造，直接修复 referenceImage/image2、image3 的用户可见故障（`insufficient_profile` 拒答 + `retrievedProfileBlockCount: 0`）。

### In scope

- `packages/db/src/persona-chat-read-repository.ts:391-398`：类型化空读——section 无行返回 `PROFILE_SECTION_EMPTY`（新错误码/空块），与真实读失败（`PERSONA_HEAD_NOT_FOUND` `:184` 等）区分。
- `packages/deepagent-runtime/src/orchestrator.ts`：
  - `:382-410` 固定检索：空 section 不计入 `missingProfileSignals`，记入 `emptySections` 观测字段（进 toolCall outputSummary 供 trace）；
  - `:584-614` `assessReplyStatusDecision`：`insufficient_profile` 收窄为——role_profile 缺失/为空，或全部检索为空；其余域缺失 → `answered` + 降级 `shortBoundaryNote`；
  - `:305-351` langchain 路径：模型检索 0 block → 先回退固定检索计划再判定（现有 fallback 骨架扩一个触发条件），检索策略波动不再放大为拒答。
- `needs_clarification` 中文歧义覆盖顺带修复（现兜底只认 7 个英文短语、中文零覆盖，docs/logs/issues/needs_clarification_module_ambiguous；chat P4 已把主信号源换成模型署名 signals，此处只修 regex_fallback 路径）。
- reasonCode 8 枚举不变；`personaReplyStatusSchema`（`packages/contracts/src/core.ts:35-39`）不变。

### Out of scope

empty_no_evidence 与 failed 的展示区分（依赖 build 侧 sectionStatus，B6）；build 侧一切。

### 交付物

上述改动 + 单测/集成/Playwright + Postman 版本化集合（chat fail-soft envelope 用例）。

### 验收标准

- 单测：仅 role_profile+topic_memory 有内容 → `answered` + 降级标记；role_profile 空 → `insufficient_profile`（reasonCode 枚举断言不变）；反向：空 section 不进 missingProfileSignals。
- 集成（真 Postgres）：langchain 检索 0 block → 回退固定检索，trace 含 fallbackReason；status toolcall 先于最终生成（既有 reply-status-enforcement 断言不得修改）。
- 运行时/浏览器（Playwright，服务重启后）：复现 image2 场景——2/5 域版本发"Hi，好久不见" → 非拒答、Memory used 显示实际使用 section（截图 + trace id 入报告）。
- 反向/负空间：Playwright 全程前后 `SELECT count(*) FROM persona_profile_blocks` 不变（普通聊天零长期记忆写入不回归）。
- 回归尾栏全套。

### 回滚与复杂度

判定函数纯 TS，回滚 = revert。**主风险**：产品语义变化（拒答→降级回答）的边界文案需产品确认；trace 读模型断言同步更新。

---

## §4 B3 — 合同 + registry + DB + 确定性指针修复 + eval 指标底座（复杂度 S–M）

### 目标

两个 runtime（fixed/langchain）所需的合同、注册表、DB 层、验证纯函数全部备齐；**本阶段唯一的活行为变更是确定性指针修复**（零 provider 成本回收 `message_outside_build_scope` 中 quote 可唯一定位的部分，约占全部拒绝的 32%）；eval 新指标先对 E2 历史报告重算自校准。

### In scope

- `packages/contracts/src/profile-build.ts`：
  - `profileBuildRunStatusSchema`（`:70-77`）加 `completed_partial`；
  - 新增 `profileBuildSectionStatusSchema = z.enum(["extracted","empty_no_evidence","failed_provider","failed_validation"])` 与 `profileBuildSectionStatusMapSchema`（进 run.resultSummary，`:125` z.record 透传免 schema 变更）；
  - per-section 步骤名 `profileBuildSectionStepName(section)` → `extract_profile_patch:{section}` + 常量数组；**explainability 枚举链一次改齐**：`profileBuildExplainabilityStepNames`（`:91`）→ `packages/db/src/trace-console-repository.ts`（含 `:940-951` 状态归一化 switch）→ `apps/web/src/profile/profile-build-explainability.ts` → `ProfileBuildPage.tsx` TimelineStepRow；`profileBuildStepMetadataMap`（`:22-51`）补五个 section 步骤的 label/description；
  - 新增 `profileSectionExtractionEmitSchema`（signals 非空 XOR noEvidence，复用 `:171-187` candidateObservation）与 dry-run 输入/输出 schema；**noEvidence=true 时强制 `noEvidenceReason`**（有界长度；fixed 单调用输出 schema 同构强制——"无证据"必须给显式理由并落日志，两个 runtime 一致）；
  - **completed_no_delta × completed_partial 决策表**（状态机补洞）：全域 ∈ {extracted, empty_no_evidence} 且 merge 无变化 → `completed_no_delta`；存在 failed 域且 role_profile 成功 → `completed_partial`（无论 delta 有无——部分失败必须让用户可见）；role_profile 失败 → `failed`。
- `packages/ai`：
  - `tools/profile-build-tools.ts` 用 `readTool`/`policyTool` 工厂（`factories.ts:60,84`）追加三 surface（allowedCallers 含 `profile_build_workflow`）：`profile.extract.messages.read.v1`（`read_source_messages`，是否启用由 ADR-012 裁决，未启用则登记但不入 allowlist）、`profile.extract.verify.dryrun.v1`（`verify_section_candidates_dryrun`，dbWritePermission none）、`profile.extract.section_signals.emit.v1`（`emit_profile_section_signals`，trace_only，仿 `persona.reply_signals.emit.v1` 先例）；`types.ts:43` SurfaceId 字面量联合同步；
  - `prompts/profile-extract-section.v1.ts`：`prompt.profile.extract.section.v1`（循环 system/task）+ `profileSectionGuidance: Record<ProfileSection, string>` 五域指引（该域抽取标准/正反例/target-vs-context 主体规则/messageId 逐字回抄/空出口），运行时拼接不做五模板；fixed 通道复用同一 guidance 组装单调用 prompt；
  - `configs/profile-extraction-agent.v1.ts`：`deepagent.profile_extraction_agent.v1` `{modelRef, systemPromptTemplateId, maxToolRounds: 8, toolAllowlist, runtime: "fixed", checkpointMode: "trace_only", perSection: {maxOutputTokens, reasoningEffort}}`；**reasoningEffort 合同化进 config**（替代 `profile-extraction-provider.ts:69` 硬编码 "minimal"，client 类型放宽）；
  - ~~旧 prompt `profile-extract-signal.v1.ts` 直接删除~~ **执行序修正（2026-07-04 B3 开工时发现）：顺延到 B4**——旧抽取服务（B4 才退役）运行时仍 `resolveActivePrompt("profile.extract.signal.v1")` 解析该 prompt，B3 删除会打断现行 build 链。B3 新旧 surface/prompt 并存，B4 随旧 service 退役一并删除（breaking 已获准；其 promptVersion 字符串 "profile-extract-signal-v2" 是命名 quirk，见 p2 §1.2 更正）。
- `packages/db`：
  - **`src/profile-build-verification.ts`（新增）**：验证纯函数抽出——`buildVerificationContext`（原 `:1406-1434`）、`verifyCandidateObservation`（`:1464-1529`）、`resolveCanonicalMessage`/`matchQuote` 等（`:1532-1599`）原样搬移（无 PoolClient 依赖）；新增导出 `dryRunVerifyCandidates(...)`（每次调用重建 context，零 DB 零写库；**注入消息集恒为全量 run 消息**，与权威基准一致）；**确定性指针修复**并入本模块：quote 在 build 范围内**唯一**精确命中而 messageId 失真 → 修复指针后再验证，verification trace 记 `pointerRepaired: true`，修复后指针以 qualified 形式参与 `deterministicEvidenceRefId`（重放一致）；**只认 `matchQuote` exact 分支**（`:1581`；normalized 分支 `:1585` 命中不修复——防跨源"同义不同字"误修复）；多重命中/零命中 → 维持拒绝（红线不放松）；repository 改 import 本模块，权威 verify 与 dry-run 共用同一函数体；**noEvidenceReason 确定性 redaction 守卫**：对 reason 文本跑 matchQuote 式扫描（对该 section 消息文本），命中原文即替换占位符 + warning（schema 挡不住逐字引用，靠确定性守卫落实 §0.6 redaction 纪律）；
  - repository 新方法：`ensureSectionExtractionSteps`（幂等 upsert 5 行 queued 步骤，deterministicStepId 复用 `:1046` 模式）、`recordProfileSectionExtractionResult`（单事务：per-section provider_trace + 步骤终态 + **append 语义** toolcall 行，新键形 `profile-build:{runId}:{section}:{seq}:{toolName}` ON CONFLICT DO NOTHING——现有键形 `profile-build:{runId}:{toolName}` `:2594` 是 upsert 覆盖，不适用于循环多次调用）、`verifyProfileSectionCandidates`（复用 `:1333-1392` 内部，不写聚合步骤）、`markVerifyCandidateSignalsSucceeded`（全 section 终态后写聚合步骤，拆自 `:544-562`）；`updateProfileBuildRunFinalStatus`（`:2339`）与 `finalizeProfileBuildTrace`（`:766`）放宽支持 completed_partial + sectionStatuses；聚合 `extract_profile_patch` 步骤保留为 rollup（Trace UI 兼容，skeleton `:1038` 不变）；
  - `migrations/0006_profile_build_completed_partial.sql`：重建 `profile_build_runs.status` CHECK（`0000_persona_memory_v10.sql:157`）加 completed_partial；`profile_build_steps.step_name` 是自由文本（`:174`）无 DDL。
- `packages/eval-harness`：新增 evaluators `sectionCoverage`（每域 accepted>0 的 run 占比）、`buildTotalLossRate`（候选数 0 的 run 占比）、`chatReadiness`（role_profile 非空版本占比）、**`perSectionAcceptedCount`**（每域接受观察数，数据集聚合口径——B5 recall 护栏的数据基础）；**对 E2 历史报告（`202607031350-e2baseline-drift`）重算自校准：必须复现 buildTotalLossRate=40%、chatReadiness=40%**（指标先自证再用于验收）。命名注意：报告标签用 `extraction-fixed-baseline`/`extraction-agentic`，**不占用评测模块已保留的 E3（忠实度）/E4（A/B 盲测）编号**（evaluation_e1_e4_implementation_plan_v1.md）。
- **拒绝原因语义与修正指引表**（新交付物，注册进 registry 工具 description 元数据）：10 枚举 × {定义、常见误判、修正动作}，并按**可修正/不可修正**分类——`quote_mismatch`、`message_outside_build_scope` 可修正（改引文/改 messageId）；`speaker_binding_missing`、`other_role_excluded`、`context_role_only_counterpart`、`target_role_not_target` 是绑定/角色类硬规则（`profile-build-repository.ts:1544-1577`），模型重试必败——指引明确"换证据或放弃该 pointer"，防止 agentic 循环把轮次烧在必败重试上（recall 未升、成本先升，反触 kill criterion）。prompt 统一写明："被拒 ≠ 放弃该事实，按指引修正而非删除"。
- `apps/api`：run status 枚举经 contracts 传导（typecheck 驱动），openapi.ts 重新生成，api.test.ts 同步。

### Out of scope

worker 行为改造（B4）；deepagent-runtime 新模块（B5）；UI 展示（B6）；**persona-document.ts 一律不碰**——relationship v2 是 strict 契约，必须与全部读写者（merge apply/render、profile blocks 渲染、web、drift）作为原子 slice 整体落 B6a，提前落契约会 typecheck 炸穿且 B4/B5 无法在 v2 契约上跑 v1 merge 代码。

### 交付物

上述四包改动 + 迁移 + vitest 套件 + Postman（per-section trace 读取用例）+ 模块 README。

### 验收标准

- 静态：`pnpm typecheck` exit 0（completed_partial 全链路传导）；registry gate（一 tool 一 active 条目、必需 surface 全注册）通过。
- 单测：指针修复——quote 唯一命中仅 messageId 错 → 修复 + `pointerRepaired: true`；**反向：quote 多重命中 → 维持拒绝**（红线断言）；**反向：quote 仅 normalized 命中（exact 不中）→ 不修复**；**多源反向：跨源重复原文 → 不修复；跨源重复裸 sourceMessageId（`src{N}` 限定后不同）→ 各自正确解析**；noEvidenceReason 含原文逐字片段 → 被 redaction 守卫替换 + warning；dry-run/权威 parity——同 fixtures 两路径逐条判定一致；表驱动反向：`profile.extract.verify.dryrun.v1` 的 dbWritePermission 为 none；任何 workflow_control surface 的 allowedCallers 不含 build agent 循环 caller。
- 集成（真 Postgres）：对 E2 历史被拒候选重放 → `message_outside_build_scope` 回收数字入报告（对照 Spike D 预期）；既有验证红线用例（quote_mismatch/context_role_only_counterpart/去重）全部仍通过。
- eval 校准：新指标对 E2 报告重算 → 复现 40%/40%（命令 + 输出摘录）。
- 回归尾栏全套。

### 回滚与复杂度

指针修复外全部惰性增量；指针修复回滚 = revert 单模块。**主风险**：completed_partial 扩散遗漏（DB CHECK/contracts/openapi/web/eval/Trace 读模型）——contracts 枚举改起靠 typecheck 传导 + 全仓 `rg "completed_no_delta"` 逐点核对（其出现处基本即需加 completed_partial 处）。

---

## §5 B4 — fixed per-section 通道成为真实 build 路径 + 基线报告（复杂度 L）

### 目标

per-section 结构化单调用通道取代五域单调用，成为默认 build 路径；独立兑现主要量化收益（全损 40%→<10%、chatReadiness 40%→>90%）；产出 `extraction-fixed-baseline` 报告作为 B5 的归因基线。

### In scope

- `apps/worker/src/profile-section-extraction-service.ts`（新增，**两 runtime 共用骨架**）：`prepareProfileExtractionInput` 一次（`profile-build-repository.ts:451-470`，`src{N}:` 源限定逻辑从旧 service `:173-189` 抽出共享）→ `ensureSectionExtractionSteps` → **role_profile 先行 fail-fast**（失败 → 整 run failed，短路省四域费用）→ 其余四域并发 2（`PROFILE_BUILD_SECTION_CONCURRENCY` 可调，Spike C 数据定）→ 每 section：已 succeeded 跳过；`markProfileBuildStepRunning`（`:586-593`）→ fixed 路径 = `generateStructuredJson` 单调用（`profile-extraction-provider.ts:62-95`；per-section `maxOutputTokens: 8192` 取代共享 32768；reasoningEffort 从 config 读；输出 schema 为 signals XOR noEvidence+**noEvidenceReason**——"无证据"必须显式给理由，经 redaction 守卫后落 step outputSummary/trace）+ **域级一次有界重试**（schema 失败不再直接终态——对比现状 `profile-extraction-service.ts:80-101` 的 `WorkerFinalValidationError` 终态，E2 四次全损全是这类）→ `recordProfileSectionExtractionResult` → **成功域立即权威 verify**（`verifyProfileSectionCandidates`）。
- `apps/worker/src/profile-build-handler.ts`（`:65-81` 替换）：聚合终态按 B3 决策表；role_profile failed → 抛终态错（`onJobExhausted` → `markProfileBuildRunFailed` 现成，`dev-worker.ts:77-90`）；存在非关键失败域 → `completed_partial` 且**跳过 retention**（`profile-merge-service.ts:1204-1226` 加 retentionAllowed 参数 + repository 守卫双保险）。
- `apps/worker/src/dev-worker.ts`：`loadProfileBuildRuntime()`（仿 `:142-149`），默认 `fixed`；`createQueueWorker` handler 签名扩 `attemptContext {attemptsMade, maxAttempts}`（末次尝试 `failed_provider` 不抛、记状态走 partial 聚合；非末次抛 `WorkerProviderError` 走 BullMQ 重试，已成功 section 被跳过只重试失败域）。
- worker 错误分类映射表（`apps/worker/src/errors.ts`）：新域级错误 → retryable/failed_final 审计表（仿 chat P5）。
- 旧 `profile-extraction-service.ts` 五域单调用退役删除；**038 权宜参数回收**（32768 输出预算、300s 超时被 per-section 预算替代，显式清理）；BullMQ job lock/timeout 对新墙钟重估。
- `apps/api`/`apps/web`：completed_partial 透传；**Build 页轮询终态**（`apps/web/src/profile/profile-build-explainability.ts` `shouldPollProfileBuildRun` 认得 completed_partial，否则永久轮询）；Trace Console 五域步骤行可见（读模型 B3 已备）。
- merge 消费边界：merge 只消费 `extracted` 域的已验证观察；`failed_*` 域触发 carry-forward（本阶段先落"该域无观察 → 不产出变更"的保守版，完整 carry-forward 断言在 B6）。

### Out of scope

agentic 循环（B5）；merge 档位（B6）；Preview 徽章（B6）。

### 关键决策

fixed 通道也走 `deepagent.profile_extraction_agent.v1` config 的 perSection 预算/effort（单一配置源，两 runtime 只差执行形态）。

### 交付物

新 service + handler/dev-worker 接线 + 错误映射表 + api/web 透传 + `extraction-fixed-baseline` eval 报告 + Postman（build 触发/轮询含 partial 分支）。

### 验收标准

- 单测：单域 schema 失败 → 域级重试一次，仍失败标 failed_provider、run 不失败；role_profile 失败 → run failed；非核心域失败 → completed_partial；决策表全分支覆盖；emit noEvidence 无 noEvidenceReason → schema 拒绝；noEvidenceReason 经守卫后落 step outputSummary（trace 可查，Preview 徽章 tooltip 的数据基础）。
- 集成幂等（真 Postgres + 真队列）：重投递已 succeeded 域 → **provider 调用计数为 0**（重放为无操作）；聚合 verify succeeded → 直入 merge（handler `:54-63` 语义保持）。
- 集成反向（retention 硬约束）：存在 failed_* 域 → retention_cleanup 未执行，源文档仍在且标 `retain_for_debug_window`。
- 运行时（真 provider，锁定数据集 `genshin-multisource` checksum 与 E2 一致）：`extraction-fixed-baseline` 报告——buildTotalLossRate <10%、chatReadiness >90%、cachedInputTokens > 0、墙钟 ≤ 预算（对比现状 90–160s，数字入报告）。
- 浏览器（Playwright）：Build 页轮询 completed_partial 正确终止并渲染；Trace Console 五域步骤行展示（截图）。
- 运维前置：运行时证据脚本先断言 worker 存活（已知坑：本地多 worker 进程分抢队列、test:restart 被 8787 卡住遗留无 worker 状态——避免"轮询永远 running"误判为新 bug）。
- 回归尾栏全套。

### 回滚与复杂度

回滚 = handler 指回旧 service（保留一个 tag/分支点）；DB 迁移只增不破坏旧行。**主风险**：延迟——五域串并混合（role_profile 先行 + 四域并发 2）+ 域级重试的最坏墙钟；缓解：per-section 预算远小于 32768、并发可调、墙钟入报告断言。

---

## §6 B5 — agentic extraction runtime + 对比报告 + kill criterion（复杂度 L，风险中心）

### 目标

agentic 循环端到端存在但躲在 `PROFILE_BUILD_RUNTIME`（默认仍 fixed）后面；dry-run 反馈在环工作；中文 fixtures 通过；`extraction-agentic` 报告对 `extraction-fixed-baseline` 三维增量验收，不达标走 kill criterion。

### In scope

- `packages/deepagent-runtime/src/profile-build/`（平行实现，chat 零触碰）：
  - `types.ts`：`ProfileSectionAgentRunSummary {strategy, section, rounds, stopReason: "completed"|"empty"|"max_rounds"|"fallback", fallbackReason?}`、`ProfileBuildAgentToolCallInput {seq, toolName, toolKind: "extract_read"|"extract_verify"|"extract_emit", ...}`、`ProfileSectionDryRunVerifier`（worker 注入）；
  - `trace-buffer.ts`：append 自动编 seq / drain（仿 `PersonaChatTraceBuffer`，`trace-bridge.ts:14-26`）；
  - `message-reader.ts`（若 ADR-012 采纳分页）：静态分页 + `[SourceMessagesBlock]` 字符串块（`page: 2/7`、每行 `messageId | speaker | text`，单条 >2000 字符截断加尾标——quote 取截断前缀仍是原文子串，能过 `matchQuote` exact 分支 `:1580-1586`）；trace outputSummary 只存计数不存原文；
  - `tools.ts`：从 `deepagent.profile_extraction_agent.v1` toolAllowlist 构造（surface 校验：caller 含 profile_build_workflow、写权限约束），复用 chat `tools.ts:56-67,101-194` 模式；dry-run 工具单次上限 30 条候选，section 由循环注入不让模型自报，输出 accept/reject + rejectionReason（10 枚举 `profile-build.ts:218-229`）+ **每条被拒候选附 remediationHint**（B3 修正指引表：可修正类给具体修正动作，绑定/角色类硬规则给"换证据或放弃该 pointer"——防循环烧轮次在必败重试上）+ 不返回任何 backend id；
  - `agent.ts`：`runProfileSectionExtraction(...)` 有界循环（复制 chat `agent.ts:81-156` 结构不复制代码；`normalizeToolCalls` 等纯函数抽 `langchain/shared.ts` 共享）；maxToolRounds=8，非终轮 maxOutputTokens 4096、终轮 8192，终轮 `tool_choice` 强制 `emit_profile_section_signals`（`normalizeToolChoice` `model.ts:207-219` 已支持任意函数名）；
  - 失败 → sectionStatus 映射表：provider 传输/能力错误（`model.ts:127-136`）→ failed_provider；未知工具/zod 拒绝累计>2/终轮无合法 emit → failed_validation；emit 非空 → extracted；emit noEvidence → empty_no_evidence；**能力探针失败 → 该 section 降级走 fixed 单调用完成**（summary 记 `strategy:"fixed", fallbackReason:"capability_probe_failed"`），对齐 chat 熔断姿态。
- worker：`profile-section-extraction-service.ts` 的 langchain 分支接入（骨架/幂等/verify 提前化全复用 B4）；dev-worker langchain 时复用已建 ArkResponsesChatModel 实例（`dev-worker.ts:51-59` 模式）。
- 中文 fixtures（`packages/deepagent-runtime/src/profile-build/__fixtures__/`，合成/脱敏，Architecture 08 §8 语料红线）：五域各至少一条 + 空证据域 fixture（emit noEvidence 路径）+ dry-run 修正路径 fixture（首轮候选带错 messageId → 反馈 → 二轮修正被接受）；**若新增数据集进 `data/` → 必须重生成 dataset.manifest.json 并同步 eval-harness 路径与计划文档引用**（CLAUDE.md 锁定约束）。
- `extraction-agentic` eval 报告 + kill criterion 判定。

### Out of scope

默认切换（B6）；merge 档位（B6）；UI。

### 关键决策

沿用 B1 ADR-012 的整包/分页裁决；**禁并行工具调用**（顺序执行保 trace 顺序确定性，对齐 chat P3）。

### 交付物

profile-build/ 模块 + fixtures + parity 测试 + `extraction-agentic` 报告 + kill criterion 判定记录（达标 → 进 B6；不达标 → ADR 否决 + fixed 保持默认，B6 仍执行其余内容）。

### 验收标准

- 静态反向：`rg` 断言循环工具集恰为 allowlist 白名单、零任何写库工具名；`PROFILE_BUILD_RUNTIME` 默认 fixed 由测试断言；`rg "deepagents" packages/ apps/ --glob '!*test*' --glob '!*.md'` 零命中（ADR-011 门禁覆盖新目录）。
- 单测：永不 emit 的 fake model → maxRounds 强制停 + stopReason='max_rounds' 落 trace；dry-run/权威 parity（B3 基建上加循环端断言）。
- 集成反向（真 Postgres，fake model）：fake model 发出 `save_persona_version`/未注册工具调用 → trace rejected 行 + **全流程前后 persona 相关表行数不变**（DB 后果断言）；zod 拒绝 2 次 → failed_validation。
- 集成：dry-run 拒绝反馈回喂 → 脚本化第二轮修正候选被权威 verify 接受（在环反馈闭环的结构性证明）；幂等同 B4（重投递已成功 section 零 provider 调用）。
- 运行时（真 provider，显式 `PROFILE_BUILD_RUNTIME=langchain`）：`extraction-agentic` 报告，每条 trace 断言 `strategy='langchain'` 且 `fallbackReason IS NULL`（**防 fallback 静默成为主路径**）；对基线三维增量门槛——验证拒绝率（基线 38.5% 起）、覆盖（**数据集聚合口径**：per-section acceptedCount 聚合 ≥ fixed 基线 95%，逐 run 逐 section 硬压会因方差误杀；稀疏域 sectionCoverage 即 dialogue_style/decision_action/relationship_memory 单列观察）、per-build token 成本 ≤ 上限。
- **kill criterion 显式判定**：三维不优于 `extraction-fixed-baseline` → ADR 否决循环、fixed 保持默认（判定记录入 ADR，复刻 ADR-011 纪律）。
- 回归尾栏全套。

### 回滚与复杂度

env 默认 fixed；删 `profile-build/` 目录即回 B4 行为。**主风险**（评审 Top2/Top3）：① 延迟 × 429 交织——最坏每域 6-8 轮，墙钟可能进 5–10 分钟量级，连锁 BullMQ lock/Build 页轮询 UX；缓解：轮次上限入 config、per-round 超时、墙钟入报告断言；② agentic 覆盖回归——循环可能比整包注入产出更少候选（提前收手/分页未读全，"读全了"无法负空间断言）；缓解：优先整包注入形态 + 覆盖硬门 + kill criterion 保 fixed。

---

## §7 B6 — 默认切换 + merge 节奏档位 + UI/观测收口（复杂度 M，可拆 B6a/B6b）

### 目标

（若 B5 达标）langchain 成为 build 默认路径；merge 落记忆节奏档位与确定性夹紧；全链路可观测；本文 v1 的 M3 展示层内容（Preview 徽章等，见 §9）在此收口。

### In scope

- **B6a merge 节奏四档位 + relationship v2 原子 slice**（ADR-014/015 落地，效果由 drift 指标独立归因报告，不与切换混报）：
  - **relationshipMemorySchema v2 原子 slice**（契约 + 全部读写者一次改齐，B3 明确未碰）：per-counterpart 增加 append-only `entries[]`，entry = {entryId（从 profileBuildRunId+counterpartRoleId 确定性派生——重放必须复现同一 document hash，`replayPersistedMergeDecisions :386-417`）, importOrdinal（= previousDocument 该 counterpart entries max+1，纯函数；**不用 commitNumber**——save 时才分配 `:2104` 而 merge 前就要算 hash）, sourceDocumentIds 明细, summary（确定性拼接，不让模型写——保 deterministic_fallback 与 llm 两路径结构一致）, knownFactsAboutCounterpart[], interactionPatterns[], relationshipBoundaries[]}；**该 counterpart 本 build 有 ≥1 条 add 实际落地才建 entry**（否则 hash 必变、`completed_no_delta` 对 relationship 永不成立，hasDelta `:618`）；currentSummary 默认确定性派生（最新 entry.summary + entry 计数尾注），模型 sectionSummaries 仅可选覆写（沿用 changed-section 守卫 `:841-843`）；读写者改齐清单：`cloneOrCreateDocument`（`:1104` schema.parse 会拒 v1 存量行——**存量 persona_documents 清库/迁移步骤 + `personaDocumentVersion` bump（`:30`）进交付物**）、`applyRelationshipObservation`/`findOrCreateRelationshipMemory`（`:991,:756`）、`renderDocumentForModel`（`:511-517`）、`applyModelSectionSummaries` relationship 分支（`:861-869`）、`insertPersonaProfileBlocks`/`formatProfileBlock`（`packages/db/src/profile-build-repository.ts:2165-2200`，**save 时渲染 currentSummary + 最新 N entries 新近优先**——chat 读预渲染 blocks，非消费时动态选择）、web Preview、drift 工具；**乱序导入（后导入文档对话时间更早）out of scope**；
  - **四档位代码级规则**（主落点 `applyOneMergeDecision:624-665` + `applyAddDecision:668-689`，确定性后校验）：
    - relationship（文件式）：决策空间收窄为 add/duplicate——add 进本 build 新 entry；只读动作（duplicate/conflict_keep_existing）可指旧 entry item（`findDocumentItem :792-830` 扫描范围扩到全部 entries；item id 从 observationRecordId hash 派生跨 entry 天然唯一）；**可写动作（merge_into/conflict_replace）指旧 entry item 一律确定性降级**——"旧 entry 永不改写"铁律，观点演化 = 新 entry 条目与旧共存；
    - dialogue_style/decision_action（追加 + 约束）：merge_into **确定性丢弃 revisedSummary、只追加 examples**（现行为会覆写 summary，`:655-659`；不新增 action 枚举避免连锁 openapi/api.test）；conflict_* 受 per-build 上限；
    - role_profile（修订式）：conflict_replace/merge_into 的 per-build 变更条目数/比例上限（上限常量进 merge policy 配置）；
    - 上限通用规则：只计**实际应用成功**的修订决策（degraded 不计）；超限 conflict_replace → 降级 **conflict_keep_existing**（降级为 add 会把冲突文本当新条目留下，更差）；按 observationRecordId 排序先到先得（可测：K+1 条修订 → 恰 K 生效、被降级那条可预测 + warning）；
    - **确定性文本级去重**：normalize 后同文即 skip（现仅按 id 去重，`appendUniqueById :1265-1272`）——同时是切片渲染 duplicate 判定丢失的兜底；
    - bump `mergePolicyVersion`（`:28-29`），trace 里新旧语义不混版本；
  - **per-section 纯函数对重构**：`renderSectionForMerge(document, scope)` / `applySectionDecisions(document, decisions)`（topic 渲染全量 topicKey 索引 + 命中条目全文；relationship 渲染 scope 内 counterpart 最新 N entries；其余三域全量）；**不引入有状态 store 对象**——changedSections 聚合/sectionSummaries/sortDocumentCollections/全文档 hash（`:605-618`）均为 document 级全局操作，重放要求同输入同输出；document 仍是唯一真值载体；RAG 在 renderSectionForMerge 接缝替换（非目标）；
  - prompt：`profile-merge-patch` per-section 档位版本（档位倾向作软辅助），走 AI_PROMPT_OVERRIDES 注册切换；
  - **不动**：`mergeSubsectionSections` 路由表（`:242-257`）、`applyObservation` 家族主体、deterministic_fallback 底座（`:368-427`）；
  - **carry-forward 完整断言**：某域 failed_* → 新 snapshot 该域内容与上一版本完全一致（集成反向测试，T4 后半的合并侧落点）；
  - **drift 报告 relationship 域单列口径**：追加 entry 每次 build 天然计入 content drift，不单列会呈现"档位让 drift 变差"的假阳性。
- **B6b 切换与收口**：
  - `PROFILE_BUILD_RUNTIME` 默认切 `langchain`（保留 env kill switch 永久有效 + 季度 fixed 演练姿态，对齐 chat P5）；worker preflight 扩展（TEXT_* gate 覆盖 build runtime + `LANGCHAIN_TRACING_V2` 未设断言沿用 `dev-worker.ts:162-166`）；
  - Trace Console：per-section 步骤行 + build 侧 agent-run 字段（strategy/rounds/stopReason/fallbackReason，chat 已有同构读模型可复用）+ 按 section 折叠 toolcall 行；
  - Preview：五域三态徽章（extracted/无证据/抽取失败）SSR 稳定（日期/ID 政策），"无证据"徽章 tooltip 展示 noEvidenceReason（数据来自 step outputSummary）；relationship 卡片按 entries 分层展示（导入序新近优先，含 sourceDocumentIds 明细）；Chat 的 Memory used 面板与 B2 降级说明打通（relationship 块为 save 时预渲染的 currentSummary + 最新 N entries，非消费时动态选择）；
  - Postman：`docs/logs/postman/version/{YYYYMMDDHHmm}-profile-build-agentic.json`（build 触发/轮询含 partial/per-section trace/chat fail-soft envelope 全套，变量通用零密钥）；
  - Playwright 全流程中文场景：import → build（观察 per-section 进度）→ preview（徽章）→ chat（非拒答 + Memory used）；断言全程无聊天输入框外的新自由文本输入（Testing policy）；
  - 文档收口：本文件状态更新、Architecture 05 §11 gates 执行留证、模块 README（contracts/db/ai/worker/deepagent-runtime/web）、Screen-to-Contract Matrix。

### Out of scope

T6 增长控制；跨 build 记忆演进策略。

### 验收标准

- 单测：merge 四档位——relationship 可写动作指旧 entry → 降级断言（"旧 entry 永不改写"）；entryId/importOrdinal 重放同 hash；≥1 add 才建 entry（无 add 的 build 对 relationship 保持 no_delta）；dialogue/decision merge_into 丢 revisedSummary 只追加 examples；**修订上限：K+1 条修订 → 恰 K 生效、超限 conflict_replace 降级 conflict_keep_existing、被降级那条按 observationRecordId 序可预测 + warning**；文本级去重（normalize 同文 skip）；v1 存量文档迁移后可正常 parse（`personaDocumentVersion` bump）。
- 集成反向：carry-forward——failed 域新旧版本该域字节级一致；merge 档位不影响 deterministic_fallback 路径（既有断言不得修改）。
- 运行时（真 provider，**默认配置无 env 覆盖**——证明 default-on）：完整 build → trace `strategy='langchain'`、`fallbackReason IS NULL`（trace id 留档）；成对故障演练：强制探针失败 → build 仍经 fixed 完成 + fallbackReason 入 trace（证据成对入报告）。
- 浏览器（Playwright）：三态徽章截图；全流程逐步截图 + trace id 存档。
- drift 归因：merge 档位前后 drift 指标对比独立报告（structure/content/evidence 三维，工具已有 `202607031350` 报告雏形）。
- 回归尾栏 + 强制暴露全套。

### 回滚与复杂度

切换回滚 = env 单翻转；merge 档位回滚 = prompt 版本回退 + 后处理开关。**主风险**：B6 过载——若执行中体量超预期，按 B6a/B6b 拆分独立验收。

---

## §8 排序与依赖

```text
B1（硬门：缓存经济性 + 整包/分页裁决 + ADR-012~014）
 ├────────────────────────────┐
 B2（chat 判定收窄，零依赖）   │ ← 与 B1 同期并行
                              ▼
                        B3（合同/registry/DB/指针修复/eval 底座）
                              ▼
                        B4（fixed per-section 通道 + 基线报告）
                              ▼
                        B5（agentic runtime + 对比报告 + kill criterion）
                              ▼
                        B6（默认切换 + merge 档位 + UI 收口；B5 被否决时仍执行，仅去掉切换项）
```

建议执行方式：一阶段一提示词、一次一阶段（参照 `docs/audit/claude/验收标准提示词指导/20260702_2227.md` 骨架）；

## §9 与 M0–M4（本文 v1）承接对照

| v1 里程碑 | 承接位置 | 变化说明 |
| --- | --- | --- |
| M0 Chat fail-soft 止血 | **B2** | 重新定性：不是垫片，是 chat 消费层目标语义，前置为独立阶段 |
| M1 五域独立抽取通道 | **B4**（fixed 通道）+ B3（合同底座） | 从"最终形态"改为"永久 fallback + 归因基线"，agentic 在其上加层 |
| M2 验证反馈补抽 | **B3**（确定性指针修复前置）+ **B5**（补抽改为 dry-run 在环反馈） | 二级补抽调用被 agentic 循环内 ToolMessage 反馈取代；指针修复不调模型、最早落地 |
| M3 记忆节奏分层 + Preview 徽章 | **B6** | 增加确定性硬夹紧（T2 勘误）与 carry-forward 断言（T4 勘误） |
| M4 增长控制 | **§10 非目标** | 触发条件 = 同角色 ≥3 版本，另立计划 |

## §10 明确非目标

- T6 增长控制（subsection 容量/压缩/topicKey 上限、relationship entries 数量上限）；
- 抽取侧增量 build 注入当前 PersonaDocument（T5 的抽取侧扩展）；
- 跨 build 记忆演进与多版本合并策略；
- **乱序导入时间重排**（后导入文档的对话时间早于先导入文档——relationship entries 只按 build 序分层，用户已确认暂不考虑）；
- **每源文档一个 relationship entry**（用户已选 per-build 粒度；"一文档一层"用法走"一文档一 build"产品引导，entry 内记录 sourceDocumentIds 明细）；
- **RAG 检索式 merge 上下文**（per-section 纯函数对 `renderSectionForMerge` 接缝已备，替换实现即可，本轮不做）；
- 模型产出数值人格维度（ADR-015 永久立场，非延期项）；
- checkpointer 持久化、LangSmith/观测 SaaS（沿 ADR-010）；
- 评测模块自身的 E3（忠实度评估）/E4（A/B 盲测）实施（`evaluation_e1_e4_implementation_plan_v1.md` 独立推进；B2 的判定收窄将直接改善其拒答评测的前提）。
