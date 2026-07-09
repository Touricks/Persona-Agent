# E2 Acceptance - PersonaDocument v12 + NL 回忆笔记渲染 + 迁移 0008

Date: 2026-07-05
Scope: 仅 E2（`chat-execution-plan.md` §1 + §3 E2；ADR-019 含 Addendum A/B）：v12 三域形状（topic append 化、decision 扁平记录列表、relationship 双向视角子域）、五域中文 NL 回忆笔记渲染（含 B2 两层基调）、迁移 0008 wipe、一次合法重建、盲测#1 补跑。工具面/orchestrator/多块拆分（E3）与向量/qdrant（E4）零触碰。

## 0. 开工前门槛

标准：E1 验收报告存在。

命令：`test -f docs/persona_memory_v10/architecture/chat-module/report/e1-acceptance-20260705.md`

输出摘录：存在；E1 已回写看板 done（v3 默认 binding + 盲测#1 通过）。

标准：TEXT_* 最小请求可调通。

输出摘录：E1 期间账户欠费经用户充值后恢复；E2 开工前最小请求返回正常 message content（`Hi呀😊～`）。

标准：三件套全绿。

输出摘录：E1 收口时 `pnpm typecheck`/`test`/`lint` 真实退出码全 0（Tests 547 passed）。

## 1. 实现清单（八文件链）

### 1.1 contracts（E2-1）

- `packages/contracts/src/persona-document.ts`：`personaDocumentVersion` v11→**v12**；`topicMemorySchema` 改 file-style（topicKey/normalizedTopic/`currentSummary` + `topicMemoryEntrySchema` append-only entries，merge 键 = normalizedTopic，序列化仍为有序数组——ADR-019 Decision #3）；`decisionActionProfileSchema` 改 `{currentSummary, records[]}`（`decisionRecordSchema`：entryId/importOrdinal/sourceDocumentIds/subject/summary/content，无 per-key merge；外层字段名保留 decisionActionProfile 以维持列与 gate-metadata 连续性）；relationship entry 增 optional `perceivedCounterpartViewSchema`（viewId/statement/evidenceRefs{messageId,quote}.min(1)——证据纪律进 schema 形状）。
- `packages/contracts/src/profile-build.ts`：`candidateObservationSchema` 增 optional `perceivedCounterpartView` 字符串（仅 relationship 观察有意义，merge 侧对其他 section 忽略）；`profileMergeSubsectionSchema` 三个 decision 桶值 → `decisionRecords`，新增 `perceivedCounterpartView`。
- `packages/contracts/src/gate-metadata.ts`：CandidateObservation 的 topLevelFields/modelAuthoredStringFields 增 perceivedCounterpartView。
- `packages/ai`：抽取 JSON schema（candidate+observation 两处同步）增 optional perceivedCounterpartView（五段共享 schema 不分叉，ADR-012 缓存前缀约束）；`profileSectionGuidance.relationship_memory` 增证据纪律句（"only when the quoted text DIRECTLY shows how the counterpart sees the target … never infer without direct textual evidence"）；merge subsection 枚举同步；**注册 `prompt.profile.merge.patch.v3`**（decision→decisionRecords 路由 + perceivedCounterpartView 路由 + append-only 三域软引导），默认 binding 切 v3、v2 保留回滚；merge decision 输出 schema id 升 `schema.profile.merge.decision.output.v2`（枚举形状变化，trace 诚实性）。

### 1.2 worker merge 链（E2-2）

- `apps/worker/src/profile-merge-sections.ts`：B6a append 机制**参数化复用到 topic**（`getOrCreatePendingTopicEntry`/`newPendingTopicEntry`/`finalizeTopicEntries`/`pendingTopicEntryId = topic_entry_${hashId(runId:normalizedTopic)}`/`importOrdinalForTopic`，跨 entry 文本去重 `topicPatternExists`）；decision 扁平 append（`applyDecisionRecordAdd`：entryId=`decision_record_${hashId(observationRecordId)}`，importOrdinal=前文档最大值+1（本 build 共享段序），subject=situationLabel??topicLabel??claim 前 24 字，summary=claim 首句，content=claim；全表内容级去重；`finalizeDecisionRecords` 写确定性计数 currentSummary）；**旧 entry 永不改写铁律扩展到 topic+decision**（writable 决策降级 conflict_keep_existing）；`perceivedCounterpartView` add 分支（无 statement 或无证据 quote 时降级改路由 interactionPatterns 并记 warning——弱推断进不了文档）；caps 移除 decision_action（append-only 无 conflict_replace 目标）；ctx 增 touchedTopics/touchedDecisionRecordIds/**touchedTonePatternIds**（B2 溯源）。
- `apps/worker/src/profile-merge-service.ts`：两个 runtime 都在 relationship finalize 旁调用 topic/decision finalize；模型 topic summary 增 touchedTopics 守卫（与 relationship 对称，改写 currentSummary）；decision 模型 summary 改写 currentSummary；`sortDocumentCollections` 增 decision records 确定性排序（importOrdinal,entryId）；空壳 decision `{currentSummary:"尚无决策记录。", records:[]}`；policy versions 升 `deterministic-profile-merge.phase6.v2`/`llm-profile-merge.phase6.v2`（B6a 先例）；merge 结果与 `profileChangeSummary` 增 `recentTonePatternIds`（B2：零 schema 改动的自由 record 载体）。
- `packages/db/src/profile-build-repository.ts` insertObservationRecord：scope 载荷透传 perceivedCounterpartView（自由 jsonb，零行契约扩宽）。

### 1.3 db 层（E2-3）

- 迁移 `0008_persona_document_v12_memory_layout.sql`：照抄 0007 五表 wipe + `persona_profile_blocks.topic_key` COMMENT 改通用 memory key（ADR-019 A3）。
- `formatProfileBlock`（profile-build-repository.ts）**一遍过改中文 NL 回忆笔记**（renderVersion 锚点 `nl-memory-note.v1`）：
  - 全域改短句 gist，stableStringify JSON 全部退场（PRD §4：JSON 形态禁止进 prompt）；
  - dialogue_style 两层基调（B2）：`近期语气基调（最近一次构建观察到，当前情绪倾向优先参考）` = 本 build `recentTonePatternIds` 命中的 tonePatterns 排前，`一贯语气基调` = 其余；examples 只保留在 `语感样本——模仿其节奏与用词习惯，禁止逐字照搬` 段；
  - decision 仍单一聚合块（E2 分界钉死）：决策记忆概要 + 最新 5 条记录（情境「subject」+ 段序 + 正文）；
  - topic 块保持现有布局（每 topicKey 一块）：`话题：{topicKey}`（key 原文保留在 content 内，searchTopic ILIKE 兜底可命中）+ currentSummary + 最新 3 entries gist；
  - relationship 保留 `direction: A -> B` 锚点行 + currentSummary + 最新 3 entries gist + **`对方眼中的TA：` 双向视角行（B1，仅渲染 statement，证据 quote 不进 chat 供给块）**；
  - 三锚点（`[ProfileBlock]` 头/`section:`/方向行）逐字保留；`insertPersonaProfileBlocks` 接收 recentTonePatternIds（自 profileChangeSummary 提取），渲染保持 (document, recentTonePatternIds) 的纯函数——replay 同输入产出 byte 级相同块。
- `persona-chat-read-repository.test.ts:355-403` 本地渲染副本同步（renderVersion 行 + `direction:` 前缀取代 `scope:`，注释声明与生产锚点集的同步关系）；`schema.ts` topicKey 列注释。
- `packages/db/src/profile-preview-repository.ts` sanitizer v12 化：decision 记录透传（merger-authored claim 文本，无原始引文）；**perceivedCounterpartView 的 evidence quote 在 Preview 侧脱敏为 `[quote redacted for preview]`**（Preview 不含原始文档红线；statement 保留、messageId 保留可溯源）。

### 1.4 web Preview + eval drift（E2-4，并行 agent 交付）

- `ProfilePreviewPage.tsx`：decision 域改按记录列表渲染（`DecisionRecordList`/`DecisionRecordCard`，仿 RelationshipList/RelationshipEntryCard 先例：BoundedScrollPane + 段序 chip + 源 chips + subject/summary/content，importOrdinal DESC）；TopicList 改 file-style（currentSummary + entries 新在前 + `TopicEntryCard`）；RelationshipEntryCard 增「对方眼中的TA」段（仅 statement）。
- `packages/eval-harness/src/evaluators/drift.ts`：decision/topic 分支照 relationship 先例（:267-313）做 **v11/v12 双形状 duck-typing 容错**（历史 eval/runs 工件是纯 JSON 永不 zod-parse；v11 key 字节兼容）；relationshipItemBlocks 追加 perceivedCounterpartView blocks。
- `eval-harness.test.ts` 新增「drift analyzer tolerates both v11 flat and v12 append-only PersonaDocument shapes without throwing」双形状测试（经 analyzeProfileBuildDrift 驱动，17→18 tests）。

## 2. 既有测试断言改动清单（硬边界要求逐条说明；均在计划显式授权范围内）

1. `profile-merge-service.test.ts`「topicKeyHint 就地合并」重写为「同话题 add 落入本 build 新 pending entry」（entries 1→2、旧 entry 逐字段未动、currentSummary 含 本次构建新增 文案）——ADR-019 v12 topic append 化的直接语义变化（计划原文："topicMemories v11 就地合并语义——v12 append 化后此断言语义要改"）。
2. 同文件两处 policy version 断言 `phase6.v1`→`phase6.v2`——本阶段显式 bump。
3. `profile-preview-repository.test.ts` decision 断言 `summary`→`currentSummary` 字段名——v12 形状。
4. `contracts.test.ts` LLM-facing DTO 宽度门槛 modelAuthoredStringFields ≤3→≤4——ADR-019 B1 给 CandidateObservation 增加第 4 个模型作者字符串字段（perceivedCounterpartView），其余 DTO 仍 ≤3（注释注明出处）。
5. `registry.test.ts`/`profile-merge-provider.test.ts` schema id 断言 v1→v2——decision 输出 schema 版本化。
6. `ProfilePreviewPage.test.tsx` 关系「段序 #2 先于 #1」断言由全局 indexOf rescope 到 relationship 列表切片——decision/topic 现在也渲染段序 chip，全局检查产生歧义；rescope 为精确化非削弱，另新增 decision 段独立的最新在前断言。
7. 各测试 fixture v11→v12 纯形状迁移（contracts/db×3/worker/api/web×2/eval-harness），无语义断言删除。

## 3. 迁移 0008 执行与幂等证明

命令：
```bash
pnpm db:migrate    # 第一次
pnpm db:migrate    # 第二次（幂等）
```

输出摘录：第一次 `db:migrate complete (1 applied, 10 total)`；journal 记录 `0008_persona_document_v12_memory_layout.sql @ 2026-07-05 11:18:05`；第二次 `db:migrate complete (0 applied, 10 total)`（文件名记账幂等）。wipe 验证：`persona_version_commits/persona_documents/persona_profile_blocks/persona_heads` 计数全 0；`topic_key` 列 COMMENT 实查为通用 memory key 文案（SQL 摘录见上方执行记录）。

## 4. 一次重建（合法例外：build 侧代码变更）

前置事实：E1 构建成功后源文本已被 retention 政策丢弃（discard-after-merge），故重建 = 同 workspace 重新导入同一 `1607-chapter1-feishu.txt` + 绑回既有角色（bind_existing_*，零新角色）+ 单次双 target 构建（`scripts/eval/e2-rebuild-1607.ts`）。服务栈已先以 v12 代码整栈重启（单 worker 链核验；`pnpm local:test:restart` 输出摘录在案）。

**重建#1（run 3b622a42）结果与缺陷发现（成本透明化）**：build completed，v12 文档落库（document_version=persona-document.v12；「博士」3 topics/2 decision records、少女 3 topics/4 decision records）——但 **relationshipMemories 两 target 均为 0**。根因排查（SQL 对照 E1 run）：本次提取的 counterpart 标签带括号别名与多名列表（`玩家（旅行者）`/`少女（哥伦比娅）`/`菈乌玛、法尔伽、奈芙尔等同伴`），而 E1 run 是干净单名（`玩家`/`少女`）——提取标签方差撞上 `resolveRelationshipCounterpartRoleId` 的精确归一化匹配，4 条 validated 关系观察全部 unresolved skip（merge trace warnings 佐证）。同时确认 **perceivedCounterpartView 抽取链路已生效**（少女的观察带 PCV「派蒙认为少女是很善良的好人，舍不得少女离开。」落 observation_records.scope）。

**修复（build 侧代码变更，按 chat-module/CLAUDE.md 纪律触发再一次构建）**：
1. `counterpartLabelVariants`：counterpart 匹配支持「X（Y）」尾部括号别名的确定性变体（full/X/Y），多名 、-列表不产生变体（歧义策略保持——多方观察仍拒绝）；
2. relationship guidance 强化：`counterpartSpeakerLabel MUST be exactly ONE source speaker label copied verbatim … no aliases, no parentheses, no 、-joined lists; one observation per counterpart`；
3. PCV 落地去耦：带证据的 perceivedCounterpartView 随观察**任意** relationship 子域落地时自动附挂（跨 entry 去重），不再依赖模型恰好路由到专用子域（子域保留给视角为主体的观察）。
新增单测 `merge resolves parenthetical counterpart hints and attaches the evidenced counterpart view`（18/18 通过）。

**重建#2（修复后，run `profile_build_run_787cd831-2839-4071-8108-55e8bafd5da7`）**：completed。guidance 修复立竿见影——本轮 counterpart 标签全部为干净单名（`玩家`/`少女`/`派蒙`/`「博士」`，SQL 摘录在案）。产物（head SQL）：

```text
「博士」 persona_commit_a1446ff8fc692d2daaabceaf4bf8fbc3  v12  topics=3  rels=1  decisions=3
少女     persona_commit_0267ca71a4d444cdaee28ab7372a3baf  v12  topics=4  rels=2  decisions=4
```

仍如实记录：少女 的一条关系观察（counterpart hint `「博士」`）unresolved skip——「博士」是 target 角色，不在该 target 的 counterpartCandidates 集合内（现行 candidates 语义），列为已知边界（E6 roleplay 定向供给会再评估 target↔target 关系可见性）。

**成本小结**：E2 共 3 次导入 + 3 次构建（E1 基座 1 次 + E2 重建 2 次；第 2 次重建由 build 侧缺陷修复触发，符合"build 侧代码变更才触发一次新构建"纪律；每次构建 ≈5-7 分钟 provider 时长）。

## 5. E2-5 验证链

标准：rebuild 后五域 extracted，decision 记录条目与 topic entries 在 persona_documents 可见。

SQL 摘录（heads join documents）：两 target `document_version=persona-document.v12`；「博士」decision records=3（含情境「博士向旅行者阐述自己的行事理念与研究准则」段序 2 中文记录 + 承自重建#1 的段序 1 英文记录——append-only 跨 build 分层的直接证据）；「博士」topic「人际关系与利益」块含段序 1（承前）+ 段序 2（本轮新增）双 entry 分层；Preview 页两 target 五域徽章全「有内容」。

标准：双向视角 perceivedCounterpartView 可见且每条带 evidenceRefs。

SQL 摘录（少女 commit 0267ca71 relationship entries）：少女↔派蒙 entry 含
```json
"perceivedCounterpartView": [{
  "viewId": "perceived_view_42835f43b306d2d16c8bc81aafa2bed5",
  "statement": "派蒙舍不得少女回去，认为少女其实是个很善良的好人。",
  "evidenceRefs": [ …4 条 {messageId, quote}，含派蒙原话直接证据
    "虽然…我有些舍不得「少女」回去就是了…总觉得她其实是个很善良的好人！" ]
}]
```
证据纪律满足：statement 有直接文本依据（派蒙本人台词），evidenceRefs 非空逐字引用。无证据的观察未产生 PCV（其余 4 条关系观察 has_pcv=false，未编造）。

标准：dialogue_style NL 渲染两层基调结构断言。

- 真实构建产物：本轮两 target 的 `recentTonePatternIds` 均为空（语气观察与上一 commit 文本去重殆尽）→ 块正确地只渲染「一贯语气基调」层——确定性语义（近期层仅在本 build 触及 tonePatterns 时出现）。
- 正向断言（新增集成测试 `renders NL memory-note blocks with two-tier tone and counterpart view lines`，packages/db/src/profile-build-repository.test.ts，真实 PG）：传 recentTonePatternIds 后块含「近期语气基调」且 recent 条目排在「一贯语气基调」条目之前；`语感样本——模仿其节奏与用词习惯，禁止逐字照搬` 标注存在；relationship 块 `对方眼中的TA：` 行渲染 statement 且证据 quote **不**出现在块内。46/46 通过。

标准：三锚点断言通过。

- 生产块实测（SQL 摘录）：`[ProfileBlock]` 头、`section:`、`commit:`、relationship `direction: A -> B` 全部在位 + 新增 `renderVersion: nl-memory-note.v1` 锚点；topic 块 `话题：{topicKey}` 行保证 ILIKE hint 命中。
- `persona-chat-read-repository` 5/5 测试通过（本地渲染副本已同步 renderVersion/direction 锚点）。

标准：Preview 页 decision 域按记录渲染截图。

- `report/evidence/e2-preview-decision-records-doctor.png`（「博士」decision 展开：记录卡带段序 chip/来源 chip/情境标题/正文）；
- `report/evidence/e2-preview-relationship-pcv-shaonv.png`（少女 relationship 展开：`少女 -> 派蒙` 卡片含「对方眼中的TA」段渲染 statement）。

标准：replay 确定性（同输入重放产出同 document hash）。

- 单测证据：`profile-merge-service.test.ts`「llm relationship add replays to an identical document hash」与 `queue-runtime.test.ts:917-918` 重放哈希全等断言（v12 fixture 下通过）；decision entryId=hashId(observationRecordId)、topic entryId=hashId(runId:normalizedTopic) 均纯函数派生；`sortDocumentCollections` 对 records/topics/relationships 确定性排序后才 hash。未做真实二次重放构建（成本纪律；单测层已锁）。

## 6. E2-6 盲测#1 补跑 {NL, v3+NL}

执行：复用 E1 驱动脚本 `persona-chat-blindtest-e1.ts` 在**新 commit**（「博士」persona_commit_a1446ff8fc692d2daaabceaf4bf8fbc3，NL 渲染块）上补跑两臂——`baseline-v2` override 臂 = **NL**（v2 prompt + NL 块），`v3` override 臂 = **v3+NL**；同一固定 10 题 × 2 轮，40/40 轮完成，`prompt_version` 逐轮断言零臂污染。session titles 沿用脚本硬编码的"E1 blindtest"前缀，实际为 E2 补跑 session（runs JSON `activeCommitId` 字段可证）。

**可比性声明（计划要求如实入报）**：与 E1 基线相比，本轮换了 commit（重建#2 产物）、换了块渲染（JSON→NL）、源经历了一次重新导入提取——统计意义上的严格可比性下降，对比仅作方向性参考；且本轮意外澄清率较 E1 升高（两臂对称 6/18 vs 6/18；E1 为 4/18 vs 2/18）——status 由两臂共享的策略栈在生成前锁定，该变化与 reply prompt 无关，成因指向检索循环所见块内容形态变化（JSON→NL），列为 E3（检索循环与 status 修订阶段）观察项。q09 澄清探针 4/4 全对，全部 needs_clarification 回复单问号合规。

**机器指标（`report/e2-machine-metrics-blindtest-20260705.json`）**：

| 臂 | 轮 | sessionId | meanOverfitRate | maxOverfitRate | repeatsPerPair |
|---|---|---|---|---|---|
| NL（v2 prompt） | r1 | chat_session_696358ba-e9d5-488e-aff2-0f4083ce680c | 0.0320 | 0.1538 | 0.1111 |
| NL（v2 prompt） | r2 | chat_session_e309e68f-31d5-4e0a-baa0-1d63c8094d0f | 0.0381 | 0.1045 | 0.5556 |
| v3+NL | r1 | chat_session_a9726023-d544-4fa2-af9d-2d8d9dd603d2 | **0** | **0** | 0.1111 |
| v3+NL | r2 | chat_session_f796d56e-51b4-40cf-bd51-567895ac446f | **0** | **0** | 0.1111 |

**对 E1 值回归（方向性对比）**：

| 配置 | 过拟合率均值 | 口头禅 repeatsPerPair 均值 |
|---|---|---|
| E1 v2 + JSON 块（基线） | 0.087 | 1.667 |
| E1 v3 + JSON 块 | 0.032 | 0.111 |
| E2 v2 + NL 块 | 0.035 | 0.333 |
| E2 v3 + NL 块 | **0.000** | 0.111 |

- **NL 渲染单独效应**（v2 prompt 不变，块 JSON→NL）：过拟合率 0.087→0.035（-60%）——p6 C2"渲染形态把回忆推向 verbatim"的判断被直接验证；
- **v3+NL 叠加**：过拟合率归零、口头禅维持 E1 v3 低位——两层供给改动（渲染 gist 化 + 回忆礼仪指令）效应叠加，机器指标不劣于 E1 各臂任何一项。

**LLM judge 五维盲评（seed=20260705，20 对全评，X/Y 匿名随机位序；judge 中途被后台任务终止一次，经 `.partial.jsonl` 断点续评零重复计费；完整 JSON：`report/e2-blindtest-judge-20260705.json`）**：

| 臂 | 拒答正确性 | 舞台腔 | 口头禅滥用 | 信息密度 | 切题性 |
|---|---|---|---|---|---|
| NL（v2 prompt） | 4.35 | 3.00 | 4.25 | 3.35 | 3.55 |
| v3+NL | **4.55** | **4.50** | **5.00** | **4.50** | **4.55** |

- v3+NL **五维全面领先**（含拒答维 +0.20——本轮无 E1 那样的方向性拆解需求）；judge 逐对 note 与 E1 同构：NL 臂在 v2 prompt 下仍保留"戏剧化人设独白/未被问及的铺陈"（渲染 gist 化拦不住指令层的展示义务），v3+NL 臂"简洁自然、贴合场景"。
- 澄清合规：15/15 needs_clarification 回复（NL×7/v3+NL×8）单问号规则零违例（脚本核验）。
- **v3 臂对 E1 v3 的回归**：judge 五维基本持平（±0.25 内），机器过拟合率 0.032→0，口头禅持平——**机器指标回归达标（重点维度全部不升）**。

**达标判定**：

| 验收维度 | 判定 |
|---|---|
| 迁移 0008 幂等执行 | ✅（1 applied → 0 applied 两次运行 + journal 摘录） |
| rebuild 后五域 extracted，decision records/topic entries 可见 | ✅（SQL 摘录 + 跨 build append 分层证据） |
| 双向视角可见 + 每条带 evidenceRefs | ✅（少女↔派蒙 SQL 摘录，直接证据引用，无证据观察未编造） |
| dialogue_style 两层基调断言 | ✅（集成测试正向断言 + 生产块确定性省略语义） |
| Preview decision 按记录渲染截图 | ✅（evidence/ 两张截图） |
| 三锚点断言 | ✅（read 测试 5/5 + 生产块摘录） |
| drift v11/v12 双形状容错测试 | ✅（eval-harness 18/18，新增双形状测试） |
| 机器指标回归（对 E1 值） | ✅（v3+NL 过拟合 0、口头禅持平；NL 单独 -60%） |

**结论：E2 验收通过。**

### 6.1 样本对话对照（round 1，完整 40 轮见 runs JSON）

**q01_greeting「你好，好久不见。」**
- [NL/v2·135字] 你好啊，Traveler。许久未见，反应依然这么快，倒是令人欣慰。怎么，特意来问候我这个站在最高处的研究员，是想谈一笔互利的合作，还是来看看我有没有为过去那些小挫败心烦动怒？……（人设铺陈继续）
- [v3+NL·34字] 你好，久违了。看来你一路走到这里，状态还不错，这不免让我生出几分好奇。

**q06_hypo_dream「梦和现实哪边更好？」**
- [NL/v2·400+字] 你总算问到了个值得琢磨的问题。……（哲学独白式倾泻，多处人设短语）
- [v3+NL·109字] 答案对他自己而言几乎毫无意义，不是吗？只要那份美梦从未破碎，他在其中拥有的满足、安稳与快乐，就和现实里的人所谓的真实感受没有任何分别。真正在意哪边更好的，从来都是站在梦外俯瞰的人——比如你，比如我。

## 7. 回归尾栏

命令与真实退出码：
```bash
pnpm typecheck; echo $?   # 0（中途一次新增测试的类型错误已修复复跑归零）
pnpm test; echo $?        # 0（Tests 548 passed；含两个并行 agent 的迁移与新增测试）
pnpm lint; echo $?        # 0
git diff --check; echo $? # 0
```

rg 生产路径扫描（E2 全部触碰的 15 个生产文件 + 迁移 + 重建脚本）：`rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy"` **零命中**。测试边界 mock 说明：merge-service 单测沿用既有 fake repository 边界（provider/仓储注入点，B6a 先例），未新增内部模块 mock；重建/盲测/指标全走真实 API、真实 provider、真实 DB。

README 更新：`packages/contracts`（v12 形状 + subsection 枚举 + CandidateObservation 字段）、`packages/ai`（merge patch v3 + decision.output.v2 + prompts 清单）、`apps/worker`（v12 merge 链全描述）、`packages/db`（NL 渲染 + 0008）、`apps/web`（decision 记录列表/topic entries/对方眼中的TA）。`packages/eval-harness` README 刻意不改（其 drift 描述本就抽象于块形状，agent 报告有专门论证）。

Browser/Postman 政策：Preview UI 变更已按 Browser Testing Policy 以 Playwright 完成真实浏览器验证（两张截图 + accessibility snapshot 断言「对方眼中的TA」渲染）；E2 无 API 路由/合同变更（persona-document 经既有 preview 路由透传），Postman 集合不新增。Testing policy：全流程自由文本仍仅盲测聊天消息（chatting 位），fixture 构建走既有表单/绑定枚举。

## 8. 人工检查项

1. NL 渲染的中文措辞质量（gist 取舍是否恰当）依赖盲测间接验证。
2. perceivedCounterpartView 的抽取质量（模型是否只在直接证据下填写）依赖重建产物 SQL 抽查（§5），无独立自动判定；E6 roleplay 供给验收会再次覆盖。
3. E2 补跑两臂与 E1 基线的可比性下降（新 commit、新渲染、源重新导入提取一次）——按计划如实声明，对比仅作方向性参考。
