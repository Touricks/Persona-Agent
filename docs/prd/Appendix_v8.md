# Persona Agent PRD v8 Appendix：质量指标、Roadmap、核心 DTO 消费关系

> 版本：2026-06-26  
> 对应主文档：`Persona_Agent_PRD_v8_Evidence_Grounded_Persona_Memory.md`  
> Appendix 目的：补回 v7 中被压缩的产品质量指标与 Roadmap，并补充核心数据模型的功能概述与 DTO 消费关系。  
> 边界：不扩张 P0 合规方案，不新增 P0 技术栈，不把 Agentopia 数值人格 / life simulation / reward system 引入 P0。

---

## A. 产品质量指标设计

### A.0 指标设计原则

v8 的指标体系服务于三件事：

1. **证明 evidence-first pipeline 可用**：输入、窗口、抽取、证据验证、聚合、commit、读取、回答都能稳定闭环。
2. **防止 LLM 伪事实进入长期记忆**：重点监控 quote mismatch、unsupported claim、wrong bucket、numeric hallucination、overgeneralization。
3. **保证 Snapshot Commit 可复现**：同一 source manifest、pipeline manifest、snapshot manifest 生成可复现 commit；历史读取不受 head 更新影响。

指标分为两类：

| 类型 | 含义 | 是否阻塞发布 |
|---|---|---|
| Gate Metric | 不达标则不能进入下一阶段或不能发布。 | 是 |
| Observation Metric | 用于观察用户行为、成本、需求强度或 P1 优先级。 | 否 |

P0 不展示未经校准的模型置信度；所有数量类指标必须来自系统可复算事件、manifest、DB 记录或人工标注集，不得来自 LLM 自报。

---

## A.1 North-star 与 P0 发布门槛

### A.1.1 North-star Metric

| 指标 | 定义 | 目标 | 数据源 |
|---|---|---|---|
| Evidence-grounded Persona Completion Rate | 一个 workspace 从导入到生成至少一个可证据展开的 PersonaDocument 的成功比例。 | MVP ≥ 80% 标准样例；Beta ≥ 90% | SourceDocument、PersonaRepositoryCommit、PersonaDocument、EvidenceDrawer trace |

### A.1.2 P0 Hard Gates

| Gate | 定义 | P0 目标 | 失败处理 |
|---|---|---|---|
| Commit Atomicity Failure | snapshot 部分写入但 PersonaHead 错误移动的次数。 | 0 | 阻塞发布；必须修复事务边界。 |
| Answer Commit Coverage | 所有已保存 answer 是否绑定明确 `personaCommitId`。 | 100% | 阻塞发布；answer trace 不完整不可上线。 |
| Workspace Purge Completion | workspace hard purge 是否完整删除 source、observation、commit、snapshot、head、answer trace。 | 100% | 阻塞发布；但不新增 P0 单 source 精确 unlearning。 |
| Identity Evidence Compliance | IdentityFact 是否全部可追溯到 EvidenceRef。 | 100% | 阻塞发布；不得保留 `source: user_confirmed` 式来源。 |
| Numeric Guard Compliance | claim / statement / summary / answer 是否拒绝非原文伪数字、频率、长期/近期判断。 | 100% contract pass | 阻塞发布；必须修正 schema / guard / prompt。 |
| Quote Validation Correctness | 系统是否拒绝不存在 messageId、窗口外 message、quote mismatch。 | 100% fixture pass | 阻塞发布。 |

---

## A.2 产品体验与用户行为指标

| 指标 | 定义 | 类型 | MVP 目标 | Beta 目标 | 数据源 / 备注 |
|---|---|---|---|---|---|
| Import Success Rate | 标准输入成功解析并进入 staged 状态的 source 比例。 | Gate | ≥ 90% 标准样例 | ≥ 95% 标准样例 | SourceDocument.parseStatus |
| Binding Completion Rate | 需要确认的 source speaker 完成 bind / unknown / ignore 的比例。 | Gate | ≥ 80% | ≥ 90% | SpeakerPersonBinding.status |
| PersonaDocument Generation Rate | 成功 merge 后可读取 PersonaDocument 的 source merge 比例。 | Gate | ≥ 95% | ≥ 98% | PersonaSnapshot、PersonaDocumentBuilder |
| Evidence Drawer Open Rate | 用户查看画像后打开 Evidence Drawer 的比例。 | Observation | 观察 | 观察 | 用于判断证据可解释性和信任建立。 |
| Evidence Drawer Depth | 单次 Evidence Drawer 中展开到 source quote 的比例。 | Observation | 观察 | 观察 | 区分只看 summary 与真正查证原文。 |
| Version History Usage | 用户查看 commit history 的 workspace 比例。 | Observation | 观察 | 观察 | 衡量版本功能是否被理解。 |
| Restore Success Rate | restore 操作创建新 commit 且可读取目标历史状态的比例。 | Gate | 100% fixture pass | 100% fixture pass | CommitService、PersonaHead |
| Correction Completion Rate | 用户提交纠错后生成 correction commit 的比例。 | Gate | ≥ 90% 标准样例 | ≥ 95% | persona-corrections route、commit trigger |
| Correction Satisfaction Proxy | correction commit 后同类错误被用户再次纠正的比例下降幅度。 | Observation | 观察 | 下降 | 用于 P1 policy 优化。 |
| Answer Useful Rate | 用户对 Persona-grounded Answer 标记 useful 的比例。 | Observation | 观察 | 观察 | 不作为 P0 hard gate，避免早期被主观偏好误导。 |
| Answer Boundedness Acceptance | answer 输出 bounded / no_answer 时用户是否接受边界说明。 | Observation | 观察 | 观察 | 评估“证据不足”体验。 |

---

## A.3 Ingestion / Parser 质量指标

| 指标 | 定义 | 类型 | 目标 | 主要消费者 |
|---|---|---|---|---|
| JSONL Schema Pass Rate | `CanonicalInputMessage` 每行通过 schema validation 的比例。 | Gate | 100% 标准样例 | API import route、worker import-normalization、/test |
| Stable Message ID Reproducibility | 同一文件重复导入生成相同 `message_id` 的比例。 | Gate | 100% fixture pass | Parser、dedupe、EvidenceRef |
| Timestamp Coverage | canonical messages 中包含有效 ISODateTimeString 的比例。 | Gate | ≥ 95% 标准样例；缺失需 warning | EvidenceWindowBuilder、EvidenceSupportSummary |
| Reply Resolution Rate | `reply_to` 能映射到同 source message 的比例。 | Observation | 观察 | EvidenceWindowBuilder |
| Parser Warning Rate | parserQuality = warning 的 message 占比。 | Observation | 观察 | Import Quality UI、/test |
| Duplicate Message Rate | 同 source 内重复 message 的比例。 | Gate / Observation | 重复不应导致重复 evidence | Import、dedupe |
| System Message Classification Accuracy | 系统消息 / attachment marker / unknown 的分类准确率。 | Observation | 人工抽检 | Window builder、extractor skip policy |
| Import Abort Rate | 用户因质量报告中止导入的比例。 | Observation | 观察 | Product UX |

---

## A.4 身份、Binding 与 Lens 质量指标

| 指标 | 定义 | 类型 | 目标 | 主要消费者 |
|---|---|---|---|---|
| Binding Completion Rate | 所有需要处理的 SourceSpeaker 被 bind / unknown / ignore 的比例。 | Gate | ≥ 80% MVP | Speaker Binding UI、Window Orchestrator |
| Unconfirmed Speaker Block Rate | 未确认 speaker 被正确阻止进入正式 Persona memory 的比例。 | Gate | 100% fixture pass | Evidence Validator、PersonEvidenceIndex |
| Identity Evidence Compliance | IdentityFact 的 assertion / confirmation 均来自 EvidenceRef 的比例。 | Gate | 100% | Identity Critic、Storage、Evidence Drawer |
| Speaker Label Candidate Safety | speaker label 只生成 candidate，不自动 confirmed 的比例。 | Gate | 100% fixture pass | IdentityPolicy |
| Correction-as-Conversation Compliance | 用户纠错是否先写入 canonical conversation message 再进入 pipeline。 | Gate | 100% | persona-corrections route、Storage |
| Lens Role Separation Accuracy | perspective / target / context / excluded 不改变 PersonEntity 永久身份的测试通过率。 | Gate | 100% fixture pass | AnalysisLensPolicy、Orchestrator、Answer |
| Wrong Person Attribution Rate | observation 被归给错误 personId 的比例。 | Gate / Eval | 人工标注下降 | PersonEvidenceIndex、Aggregation |

---

## A.5 Evidence Window 与抽取合同指标

| 指标 | 定义 | 类型 | 目标 | 数据源 |
|---|---|---|---|---|
| Window Determinism | 相同 timeline + WindowBuildPolicy 生成相同 EvidenceWindow 的比例。 | Gate | 100% fixture pass | window manifest |
| Window Coverage | 被至少一个 window 覆盖的 human_message 比例。 | Observation | 观察 | EvidenceWindowBuilder |
| Window Overlap Dedupe Accuracy | overlap 后同一 span 是否映射到同一 dedupe group。 | Gate | 100% fixture pass | EvidenceRef.dedupeKey |
| Provider Schema Compliance | provider raw output 通过领域 schema 的比例。 | Gate | ≥ 98% 标准 fixture；失败可重试 | Provider Contract Guard |
| Forbidden Field Rejection | confidence、stability、timeScope、dimension、subjectPersonId、模型 id 等被拒绝的测试通过率。 | Gate | 100% | Contract Tests |
| Numeric Guard Violation Rate | claim / summary / answer 中被拦截的伪数字、频率、长期/近期判断比例。 | Observation + Gate | fixture 100% 拒绝 | Numeric Guard |
| Evidence Quote Precision | CandidateObservation evidence 中 quote 通过原文验证的比例。 | Gate | ≥ 95% 标准样例 | Quote Validator |
| Window-outside Reference Rejection | candidate 引用 window 外 message 时被拒绝的比例。 | Gate | 100% fixture pass | Evidence Critic |
| No-signal Precision | 返回 `no_signal` 的窗口是否确实无该领域信号。 | Eval | 人工标注基线 | Eval fixtures |
| Insufficient-context Precision | 返回 `insufficient_context` 是否确实缺必要上下文。 | Eval | 人工标注基线 | Eval fixtures |
| Retry Success Rate | provider schema fail / transient fail 后重试成功比例。 | Observation | 观察 | Provider trace |
| Cost per Validated Observation | provider token cost / validated ObservationRecord 数。 | Observation | 逐版本下降 | Token metrics、ObservationRecord |

---

## A.6 抽取分类与领域边界指标

| 指标 | 定义 | 类型 | 目标 | 备注 |
|---|---|---|---|---|
| Bucket Accuracy | CandidateObservation 被放入正确 domain key 的人工标注准确率。 | Eval Gate | MVP 建立人工基线；Beta ≥ 80% | 分 Dialogue / Decision / Relationship / Topic / CoreValueKey 统计。 |
| Domain Boundary Violation Rate | 关系表现被写成全局人格、主题立场被写成全局决策等错误比例。 | Gate / Eval | fixture 100% 拒绝；人工标注下降 | Critic + Eval。 |
| Relationship Direction Error | A→B 被写成 B→A 的比例。 | Gate | fixture 0 | RelationshipMemory 有向主键。 |
| Third-party Contamination Rate | A 对 B 的评价错误支持 B 的 CoreProfile / DecisionProfile 的比例。 | Gate / Eval | fixture 0 | evidence role policy。 |
| Topic Normalization Precision | normalizedTopic 是否符合人工标注。 | Eval | 建立基线 | P0 失败时保留 unresolved topic。 |
| Topic Promotion Error | 单 topic observation 被静默提升为全局模式的比例。 | Gate / Eval | fixture 0 | TopicMemory scope policy。 |
| CoreValue Activation Precision | active CoreValuePattern 是否满足独立证据、scope、limits、counter evidence policy。 | Gate | 100% fixture pass | CoreValueActivationPolicy。 |
| CoreValue Overgeneralization Rate | 单窗口、单关系、单主题 value observation 被全局化的比例。 | Gate | fixture 0 | CoreValue Critic。 |
| Motivation Fabrication Rate | 没有明确证据时生成 motivation 的比例。 | Gate / Eval | fixture 0 | CoreValuePattern.motivation。 |
| Tradeoff Fabrication Rate | 没有明确取舍证据时生成 tradeoff 的比例。 | Gate / Eval | fixture 0 | CoreValuePattern.tradeoff。 |

---

## A.7 Evidence / Observation / Aggregation 质量指标

| 指标 | 定义 | 类型 | 目标 | 数据源 |
|---|---|---|---|---|
| Observation Validation Pass Rate | CandidateObservation 通过 schema、numeric、quote、window membership 后生成 ObservationRecord 的比例。 | Observation | 观察 | ObservationRecord.validationStatus |
| Unsupported Claim Rate | Pattern 或 Answer claim 没有有效 EvidenceRef 支持的比例。 | Gate / Eval | fixture 0；人工抽检下降 | Evidence Drawer、Answer trace |
| Duplicate Evidence Inflation | 重叠窗口导致同一证据重复计数的比例。 | Gate | fixture 0 | EvidenceRef.dedupeKey、EvidenceSupportSummary |
| EvidenceSupportSummary Correctness | distinctEvidenceCount、sourceDocumentCount、supportMessageCount、counterEvidenceCount、first/lastObservedAt 是否可复算。 | Gate | 100% fixture pass | Aggregation tests |
| Counter Evidence Recall | 反向 observation 是否在 mixed / needs_more_evidence 中保留。 | Eval Gate | fixture 100% | CounterEvidenceRefIds、lifecycle |
| Lifecycle Misuse Rate | UI / Answer 把 lifecycle 翻译成概率或心理稳定性的比例。 | Gate / Eval | fixture 0 | UI copy tests、Answer Critic |
| Pattern Dedupe Precision | 相似 observations 是否被正确合并为同一 pattern 或保留 scope 差异。 | Eval | 建立人工基线 | Aggregator |
| Pattern Staleness Visibility | firstObservedAt / lastObservedAt 是否正确显示并不被写成“近期/长期”事实。 | Gate | 100% fixture pass | Profile UI、Answer |

---

## A.8 Snapshot Commit、版本与存储质量指标

| 指标 | 定义 | 类型 | 目标 | 数据源 |
|---|---|---|---|---|
| Commit Atomicity Failure | 任一 snapshot build 失败时 PersonaHead 仍移动的次数。 | Gate | 0 | Transaction tests |
| Commit Number Monotonicity | workspace 内 commitNumber 是否单调递增。 | Gate | 100% fixture pass | CommitService |
| Commit Reproducibility | 相同 parent/source/pipeline/snapshot manifest 是否生成相同 commitHash。 | Gate | 100% fixture pass | Commit hash tests |
| Snapshot Read Reproducibility | 历史 commit 在不同时间读取 PersonaDocument 是否一致。 | Gate | 100% fixture pass | PersonaDocumentBuilder |
| Head Movement Correctness | 只有 finalize 成功后才更新 PersonaHead.activeCommitId。 | Gate | 100% fixture pass | Commit transaction |
| Restore Commit Correctness | restore 创建新 commit，不删除中间历史，且内容等同目标历史状态。 | Gate | 100% fixture pass | RestorePolicy |
| No-change Commit Recording | 无有效 persona 变化的 source 是否仍可记录 no_change commit。 | Gate | 100% fixture pass | CommitService |
| Storage Amplification | 逻辑 snapshot 总大小 / 物理存储增量。 | Observation | 观察，逐版本优化 | DB metrics |
| Snapshot Build Latency p95 | source merge 到 head 更新的 p95 时间。 | Observation | MVP 观察；Beta 设 SLO | Worker trace |
| Selective Replay Demand | 用户请求“删除中间 source 但保留后续结果”的次数。 | Observation | 用于 P1 排期 | API rejection logs |

---

## A.9 Persona-grounded Answer 质量指标

| 指标 | 定义 | 类型 | 目标 | 数据源 |
|---|---|---|---|---|
| Answer Commit Coverage | answer trace 中包含明确 `personaCommitId` 的比例。 | Gate | 100% | Answer trace |
| Answer Evidence Coverage | direct / applied answer 中每个关键 persona claim 是否可展开证据。 | Gate / Eval | fixture 100%；人工抽检提升 | Evidence Drawer、Answer trace |
| Answer Boundedness Rate | 证据不足时使用 bounded / no_answer 而非强推断的比例。 | Gate / Eval | fixture 100% | Answer Critic |
| Unsupported Answer Claim Rate | answer 中出现无 EvidenceRef 支持的 persona 结论比例。 | Gate / Eval | fixture 0 | Answer Eval |
| Answer Reproducibility | 同一 `personaCommitId` + question + policy 版本能否复现 retrieval context。 | Gate | 100% context reproducibility | Answer trace |
| Head Drift Immunity | 旧 answer pin 旧 commit 后，新 head 不影响旧 trace。 | Gate | 100% fixture pass | Answer trace + commit tests |
| Lifecycle-as-Probability Misuse | answer 把 active/mixed/needs_more_evidence 翻译成“可信度高/低”的比例。 | Gate | fixture 0 | Answer Critic |
| Transfer Boundary Presence | applied answer 中是否说明适用边界、scope 和证据缺口。 | Eval | 人工标注基线 | Answer Eval |

---

## A.10 成本、性能与运行稳定性指标

| 指标 | 定义 | 类型 | 目标 | 备注 |
|---|---|---|---|---|
| Time to Import Quality Report p95 | 上传完成到质量报告可见的 p95 延迟。 | Observation | MVP 观察；Beta 设 SLO | 不阻塞 P0 合同。 |
| Time to First Persona p95 | 用户完成 binding/lens 后到首个 PersonaDocument 可读的 p95 延迟。 | Observation | MVP 观察；Beta 设 SLO | 由 window 数、provider cost 决定。 |
| Provider Failure Rate | provider 调用失败或超时比例。 | Observation | 观察 | 失败不得静默 fallback 到 mock。 |
| Token Cost per Source | 单 source 的 input/output token cost。 | Observation | 逐版本下降 | 用于 prompt 优化。 |
| Token Cost per Validated Observation | provider token cost / validated observation 数。 | Observation | 逐版本下降 | 比单纯 token cost 更贴近价值。 |
| Cache Hit Rate | 同一 window/policy/provider request 的幂等缓存命中率。 | Observation | 观察 | 降低重复成本。 |
| Worker Retry Idempotency | retry 不产生重复 ObservationRecord / Commit 的测试通过率。 | Gate | 100% fixture pass | Worker / DB constraints。 |
| DB Write Failure Recovery | DB partial failure 时 head 不移动且可重试的比例。 | Gate | 100% fixture pass | Transaction tests。 |

---

## A.11 指标事件与埋点建议

| 事件名 | 触发时机 | 核心字段 |
|---|---|---|
| `source_import_started` | 用户上传 source 后 | workspaceId、sourceDocumentId、importFormat |
| `source_import_parsed` | parser 完成 | parseStatus、messageCount、warningCount、timestampCoverage |
| `binding_completed` | 用户完成 speaker binding | sourceDocumentId、speakerCount、confirmedCount、unknownCount、ignoredCount |
| `analysis_lens_created` | 创建 Lens | lensPurpose、targetCount、contextCount |
| `window_build_completed` | EvidenceWindowBuilder 完成 | windowCount、policyVersion、coveredMessageCount |
| `provider_output_received` | provider 返回 raw output | domain、schemaVersion、windowId、retryCount、tokenCost |
| `candidate_rejected` | Critic 拒绝 candidate | rejectionReason、domain、patternKey、windowId |
| `evidence_ref_created` | quote validation 通过 | sourceDocumentId、canonicalMessageId、dedupeKey |
| `observation_record_created` | observation validation 通过 | personId、domain、patternKey、scope |
| `aggregation_completed` | 聚合完成 | personId、corePatternCount、aggregatedPatternCount、mixedCount |
| `commit_created` | commit 原子创建 | commitId、commitNumber、trigger、affectedPersonCount |
| `head_updated` | PersonaHead 更新 | oldCommitId、newCommitId |
| `persona_document_read` | PersonaDocumentBuilder 读取 | personId、personaCommitId |
| `evidence_drawer_opened` | 用户展开证据 | patternId、personaCommitId |
| `answer_generated` | Persona-grounded Answer 生成 | personaCommitId、answerMode、evidenceGapCount |
| `correction_submitted` | 用户提交纠错 | correctionType、targetObjectType、createdCanonicalMessageId |
| `workspace_purged` | workspace hard purge 完成 | workspaceId、deletedObjectCounts |

---

# B. Roadmap

## B.0 Roadmap 原则

1. P0 先完成 evidence-backed ingestion → reflection → critic → storage → read model → answer 闭环。
2. P0 不引入 vector DB、graph DB、simulation engine、environment model、reward training 或非必要合规系统。
3. P0 不做 selective source replay、branch、rebase、cherry-pick、history rewrite。
4. P0 不做 DynamicContext、DerivedPersonalityView、time-split eval 的产品承诺；这些放入 P1。
5. 每个 Phase 都必须有可运行 fixture、contract test、audit trace。

---

## B.1 Phase 0：合同冻结与质量 Harness，1 周

### 交付

- `ISODateTimeString`、`CandidateObservation`、`EvidenceRef`、`ObservationRecord`、`PersonaPatternKey` 合同冻结。
- `CoreValueKey`、`CoreValuePattern`、`IdentityFact` v8 合同冻结。
- `PersonaSnapshot`、`PersonaRepositoryCommit`、`PersonaHead`、`PersonaDocument` 合同冻结。
- Numeric Content Guard ADR。
- Correction as Conversation ADR。
- Snapshot Commit / Restore Commit ADR。
- P0 不支持任意 source unmerge / branch / replay 的产品边界说明。
- 初始 metric registry 与 event schema。

### 验收

- Contract tests 拒绝 forbidden fields：confidence、stability、timeScope、dimension、subjectPersonId、模型生成 id。
- `generatedAt: string` 裸类型不出现在 contracts；统一使用 `generatedAt: ISODateTimeString`。
- IdentityFact 不允许 `source: { type: "user_confirmed" }`。
- Numeric Guard fixture 通过。

### 退出标准

- `packages/contracts` 可被 API / Worker / Web 编译引用。
- `/test` 至少能展示 contract parsing 与 rejection reason。

---

## B.2 Phase 1：输入、Parser 与 Source Evidence，1–2 周

### 交付

- 飞书 `.txt` adapter。
- JSONL validator。
- `SourceDocument` staged / merged / failed / discarded 生命周期。
- `CanonicalTimelineMessage`、source span、reply graph、parserQuality。
- Import Quality Report UI。
- 重复导入 stable message id fixture。

### 验收

- JSONL 每行 schema validation。
- 飞书 `.txt` 先转换为 canonical JSONL，下游不直接消费原始飞书文本。
- 同一 source 重复导入 message id 稳定。
- parser 不依据语义猜测 reply_to；无法确认则 warning。

### 指标 Gate

- JSONL Schema Pass Rate：100% 标准样例。
- Stable Message ID Reproducibility：100% fixture pass。
- Import Success Rate：MVP ≥ 90%。

---

## B.3 Phase 2：Person Registry、Speaker Binding、Analysis Lens、Correction Message，1–2 周

### 交付

- `PersonEntity` CRUD。
- `SpeakerPersonBinding` suggested / confirmed / rejected。
- unknown / ignore 行为。
- `AnalysisLens`：perspective、target、context、excluded。
- 用户纠错 / 用户确认 / binding statement 写入 canonical conversation message。
- identity candidate 的最小 UI。

### 验收

- 未确认 speaker 不进入正式 Persona memory。
- Lens 角色不改变 PersonEntity 永久身份。
- 用户纠错必须先创建 canonical message，再进入后续 pipeline。
- speaker label 只能生成 candidate，不自动 confirmed。

### 指标 Gate

- Binding Completion Rate：MVP ≥ 80%。
- Identity Evidence Compliance：100%。
- Correction-as-Conversation Compliance：100%。

---

## B.4 Phase 3：Evidence Window、Provider Contract、Numeric Guard，1–2 周

### 交付

- Deterministic EvidenceWindowBuilder。
- WindowBuildPolicy 版本化。
- WindowExtractionOrchestrator。
- 五域 provider schema skeleton。
- Provider Contract Guard。
- Numeric Content Guard。
- provider raw output audit。

### 验收

- 相同 timeline + policy 生成相同 windows。
- provider 输出未知字段被拒绝。
- 非 quote 来源的“80% / 经常 / 长期稳定 / 可信度高”等被拒绝。
- `no_signal` 与 `insufficient_context` 可被正常记录。

### 指标 Gate

- Window Determinism：100% fixture pass。
- Forbidden Field Rejection：100% fixture pass。
- Numeric Guard Compliance：100% fixture pass。

---

## B.5 Phase 4：Quote Validation、EvidenceRef、ObservationRecord、PersonEvidenceIndex，1–2 周

### 交付

- Quote Validator：exact / normalized / failed。
- `EvidenceRef` 创建与 source span 保存。
- `ObservationRecord` 创建与 rejectionReason。
- `PersonEvidenceIndex`：person、domain、patternKey、scope、evidence role、dedupe group。
- overlap dedupe policy。
- Evidence validation audit UI。

### 验收

- 不存在 messageId 被拒绝。
- quote mismatch 被拒绝。
- window 外引用被拒绝。
- 同一 source span 在重叠窗口中只算一个独立证据组。

### 指标 Gate

- Quote Validation Correctness：100% fixture pass。
- Duplicate Evidence Inflation：fixture 0。
- Unconfirmed Speaker Block Rate：100%。

---

## B.6 Phase 5：CoreProfile v8，2 周

### 交付

- `IdentityFact`：assertionEvidenceRefIds、confirmationEvidenceRefIds、rejectedByEvidenceRefIds。
- `CoreValueKey` taxonomy。
- `CoreValuePattern`：statement、behavioralImplications、tradeoff、motivation、scope、limits、supporting/counter observation ids、evidenceSummary、lifecycle。
- CoreWindowOutput：identityFactCandidates、valueObservations。
- IdentityPolicy。
- CoreValueActivationPolicy。
- CoreProfile read model。

### 验收

- Core Extractor 不直接生成 IdentityFact 或 CoreValuePattern，只生成候选观察。
- 单窗口 value observation 不进入 active CoreValuePattern。
- 两个独立证据组支持同一 valueKey 后可生成 CoreValuePattern。
- 单主题 / 单关系 / 单场景证据必须保留 scope，不得全局化。
- 没有明确证据不得编造 motivation / tradeoff。

### 指标 Gate

- CoreValue Activation Precision：fixture 100%。
- Motivation Fabrication Rate：fixture 0。
- Tradeoff Fabrication Rate：fixture 0。
- Identity Evidence Compliance：100%。

---

## B.7 Phase 6：DialogueProfile 与 DecisionProfile，2 周

### 交付

- DialogueDimension 固定 schema。
- DecisionDimension 固定 schema。
- Dialogue / Decision prompts、fixtures、contract tests。
- 非 Core AggregatedPersonaPattern 聚合 policy。
- Dialogue / Decision read model。

### 验收

- provider 只能写固定 schema path，不允许自由 dimension。
- 局部关系 / 主题 / 场景 scope 被保留。
- 不输出“理性/感性”等绝对人格标签。
- Answer retrieval 可以消费 Dialogue / Decision read model，但必须保留 evidence boundary。

### 指标 Gate

- Bucket Accuracy：建立人工标注基线。
- Domain Boundary Violation：fixture 0。
- Unsupported Claim Rate：fixture 0。

---

## B.8 Phase 7：RelationshipMemory 与 TopicMemory，2 周

### 交付

- `RelationshipMemory` 有向 ownerPersonId → counterpartPersonId。
- RelationshipDimension 固定 schema。
- `TopicMemory` personId + normalizedTopic。
- TopicMemoryDimension 固定 schema。
- topic normalization / unresolved topic policy。
- Relationship / Topic read model。

### 验收

- 少于两个已确认人物的 window 返回 not_applicable。
- A→B 与 B→A 可同时存在且不同。
- 第三方评价优先进入评价者 RelationshipMemory，不直接写被评价者 CoreProfile。
- 单 topic observation 不提升为全局 DecisionProfile 或 CoreProfile。

### 指标 Gate

- Relationship Direction Error：fixture 0。
- Third-party Contamination Rate：fixture 0。
- Topic Promotion Error：fixture 0。

---

## B.9 Phase 8：Cross-window Aggregation、Snapshot Commit、PersonaDocument，2 周

### 交付

- Core Aggregator：IdentityFact / CoreValuePattern next-state candidate。
- 非 Core Aggregator：AggregatedPersonaPattern next-state candidate。
- EvidenceSupportSummary 系统计算。
- PersonaSnapshot build。
- PersonaRepositoryCommit、commitHash、commitNumber、parentCommitId。
- PersonaHead 原子更新。
- PersonaDocumentBuilder。
- restore commit。

### 验收

- 聚合前按 dedupeKey 去重。
- EvidenceSupportSummary 可复算。
- 任一 snapshot build 失败时 PersonaHead 不移动。
- restore 创建新 commit，不删除历史。
- 历史 commit 可按指定 id 读取。

### 指标 Gate

- Commit Atomicity Failure：0。
- Commit Reproducibility：100% fixture pass。
- Snapshot Read Reproducibility：100%。
- Restore Success Rate：100%。

---

## B.10 Phase 9：Persona Profile UI、Evidence Drawer、Version History、/test，2 周

### 交付

- Persona Profile 五域 UI。
- Evidence Drawer：Pattern → ObservationRecord → EvidenceRef → window → source span → quote。
- Version History：commitNumber、source manifest、pipeline manifest、changeSummary。
- `/test` 审计台：import、binding、window、raw output、validation、aggregation、commit、snapshot、answer trace。
- Correction UI：禁用 pattern、纠错 evidence、身份纠错。

### 验收

- Persona 页面不显示模型置信度。
- lifecycle 不被翻译成概率。
- Evidence Drawer 可从 CoreValuePattern 展开到原文 quote。
- 历史 commit 页面可读取当时 snapshot。
- correction 产生新 commit，不修改历史对象。

### 指标 Gate

- Evidence Drawer trace fixture：100%。
- Lifecycle Misuse Rate：fixture 0。
- Correction Completion Rate：MVP ≥ 90%。

---

## B.11 Phase 10：Persona-grounded Answer 与 Release Hardening，1–2 周

### 交付

- Persona-grounded Answer retrieval/context assembly。
- direct / applied / bounded / no_answer answer mode。
- Answer trace：question、personaCommitId、retrieved patterns、evidence gaps、policy version。
- Answer Critic。
- Release quality dashboard。
- E2E regression suite。

### 验收

- 每个 answer pin 明确 personaCommitId。
- 证据不足时输出 bounded / no_answer。
- 不把 lifecycle 翻译为概率。
- 新 commit 不影响旧 answer trace。
- P0 API 拒绝 selective replay 请求，返回清晰 P1 boundary。

### 指标 Gate

- Answer Commit Coverage：100%。
- Answer Boundedness fixture：100%。
- Unsupported Answer Claim fixture：0。
- Head Drift Immunity：100%。

---

## B.12 P1 Roadmap：P0 后进入

| Phase | 模块 | 价值 | 前置条件 |
|---|---|---|---|
| P1-A | Semantic Episode | 用多个 windows / observations 派生可重叠事件，支持 profile evolution 与审计。 | P0 ObservationRecord、PersonEvidenceIndex 稳定。 |
| P1-B | CrossWindowLink | 识别“上次说的”“之前答应”等长程引用。 | P0 EvidenceRef、window trace 稳定。 |
| P1-C | DynamicContext | 近期压力、疲劳、冲突、目标变化只影响当前回答，不写入长期 CoreProfile。 | P0 Answer boundary 稳定。 |
| P1-D | DerivedPersonalityView | MBTI / Agentopia 十维人格等实验派生视图，标记 experimental，不写入事实模型。 | 五域 patterns 有足够覆盖。 |
| P1-E | Version Semantic Diff | 对比两个 commit 的五域差异。 | Snapshot read reproducibility 稳定。 |
| P1-F | Selective Source Replay | 从 ancestor commit 建 branch，重放后续 source/correction，尽量复用 validated observations。 | Commit manifest、pipeline manifest、observation reuse policy 成熟。 |
| P1-G | Time-split Eval | 用前段构建 Persona，用后段评估 judgment transfer / style / relationship changes。 | 稳定评估数据集。 |

---

# C. 核心数据模型功能概述与 DTO 消费关系

## C.0 DTO 分层

| 层级 | DTO 类型 | 主要作用 |
|---|---|---|
| Input / Source Layer | SourceDocument、CanonicalInputMessage、CanonicalTimelineMessage | 把用户输入标准化为可追溯 conversation evidence。 |
| Identity / Lens Layer | PersonEntity、SpeakerPersonBinding、AnalysisLens、IdentityFact | 区分人物身份、source speaker、当前分析角色和 evidence-backed 身份事实。 |
| Window / Candidate Layer | EvidenceWindow、CandidateObservation、CoreWindowOutput、DialogueWindowOutput 等 | 限制 LLM 只在局部窗口内提出候选观察。 |
| Evidence / Observation Layer | EvidenceRef、ObservationRecord、PersonEvidenceIndex、EvidenceSupportSummary | 将候选观察转换成可验证、可索引、可聚合证据。 |
| Persona Read Model Layer | CoreProfile、CoreValuePattern、AggregatedPersonaPattern、DialogueProfile、DecisionProfile、RelationshipMemory、TopicMemory、PersonaDocument | 供 UI、Answer、Evidence Drawer、Export 读取。 |
| Version Layer | PersonaSnapshot、PersonaRepositoryCommit、PersonaHead | 固化不可变版本，支持历史读取、恢复、回答复现。 |
| Answer / Audit Layer | PersonaAnswer、AnswerTrace、EvidenceGap | 控制 Persona 使用边界与审计。 |

---

## C.1 SourceDocument

| 项目 | 内容 |
|---|---|
| 功能概述 | 表示一份用户上传或系统生成的 source，包括原始文本 hash、导入格式、解析状态、合并状态和对应 commit。 |
| 生产者 | API import route、import-normalization worker。 |
| 消费模块 | Import Quality UI、CanonicalTimelineBuilder、Speaker Binding、EvidenceWindowBuilder、CommitService、Version History、Workspace Purge、Export。 |
| 不应消费的模块 | LLM provider 不应直接消费 SourceDocument raw metadata 来推断身份或人格。 |
| 关键约束 | 下游只消费 canonical timeline；source metadata 不能直接确认 IdentityFact。 |
| 质量指标 | Import Success Rate、Parser Warning Rate、Stable Message ID Reproducibility、No-change Commit Recording。 |

---

## C.2 CanonicalInputMessage

| 项目 | 内容 |
|---|---|
| 功能概述 | 用户输入的唯一 canonical message 格式；飞书 `.txt` 必须先转换为该格式。 |
| 生产者 | JSONL validator、Feishu adapter、Correction as Conversation route。 |
| 消费模块 | import-normalization worker、schema validator、canonical timeline builder、correction pipeline tests。 |
| 关键字段 | message_id、timestamp、speaker、text、reply_to。 |
| 关键约束 | `timestamp` 表示消息发生时间；用户纠错也是 CanonicalInputMessage，不走 out-of-band patch。 |
| 质量指标 | JSONL Schema Pass Rate、Timestamp Coverage、Reply Resolution Rate。 |

---

## C.3 CanonicalTimelineMessage

| 项目 | 内容 |
|---|---|
| 功能概述 | 标准化后的内部消息对象，保留 source span、orderIndex、parserQuality、threadId、messageType。 |
| 生产者 | import-normalization worker。 |
| 消费模块 | EvidenceWindowBuilder、Quote Validator、EvidenceRefBuilder、Import Quality UI、/test audit、Workspace Purge、Export。 |
| 关键约束 | quote validation 的原文基准；不得被后续纠错原地修改。 |
| 质量指标 | Quote Validation Correctness、Parser Warning Rate、Window Coverage。 |

---

## C.4 PersonEntity

| 项目 | 内容 |
|---|---|
| 功能概述 | Workspace 内稳定人物实体；Persona 归属绑定到 personId，而不是 source speaker label 或 lens role。 |
| 生产者 | Person Registry UI/API、Speaker Binding。 |
| 消费模块 | Speaker Binding、AnalysisLens、WindowExtractionOrchestrator、PersonEvidenceIndex、CoreProfile、RelationshipMemory、TopicMemory、Answer、Persona Profile UI。 |
| 关键约束 | target/self/other 不是永久身份；人物 merge/split 进入 P1。 |
| 质量指标 | Wrong Person Attribution Rate、Lens Role Separation Accuracy。 |

---

## C.5 SpeakerPersonBinding

| 项目 | 内容 |
|---|---|
| 功能概述 | 将 source speaker label 绑定到 PersonEntity、unknown 或 ignore。 |
| 生产者 | Speaker Binding UI/API。 |
| 消费模块 | EvidenceWindowBuilder、WindowExtractionOrchestrator、Evidence Validator、PersonEvidenceIndex、IdentityPolicy、Import Quality UI。 |
| 关键约束 | 未确认 binding 的 speaker 不得进入正式 Persona memory；`confirmedByUser` 是操作 metadata，不是 IdentityFact 来源。 |
| 质量指标 | Binding Completion Rate、Unconfirmed Speaker Block Rate、Speaker Label Candidate Safety。 |

---

## C.6 AnalysisLens

| 项目 | 内容 |
|---|---|
| 功能概述 | 表示本次分析目的与角色：perspective、target、context、excluded。 |
| 生产者 | Analysis Lens UI/API。 |
| 消费模块 | WindowExtractionOrchestrator、Provider Request Builder、Answer Retrieval、Persona Profile filtering、/test audit。 |
| 关键约束 | Lens 不改变 PersonEntity 永久身份；同一人物可在不同 lens 中扮演不同角色。 |
| 质量指标 | Lens Role Separation Accuracy、Wrong Person Attribution Rate。 |

---

## C.7 EvidenceWindow

| 项目 | 内容 |
|---|---|
| 功能概述 | 基于 reply_to、时间间隔、参与者变化、消息数、token 数生成的局部上下文容器。 |
| 生产者 | EvidenceWindowBuilder。 |
| 消费模块 | WindowExtractionOrchestrator、Provider Request Builder、Evidence Validator、PersonEvidenceIndex、/test evidence-window-audit、Eval fixtures。 |
| 关键约束 | EvidenceWindow 不是语义事件真相，不要求唯一分区；P1 Semantic Episode 可在其上派生。 |
| 质量指标 | Window Determinism、Window Coverage、Window Overlap Dedupe Accuracy。 |

---

## C.8 CandidateObservation

| 项目 | 内容 |
|---|---|
| 功能概述 | LLM 窗口级候选观察；只包含局部 claim、messageId、quote、可选 counterEvidence、scopeHints。 |
| 生产者 | Core / Dialogue / Decision / Relationship / Topic Extractor。 |
| 消费模块 | Provider Contract Guard、Numeric Content Guard、Evidence Validator、ObservationRecordBuilder、/test provider output audit、Eval tests。 |
| 不应消费的模块 | 不能被 PersonaDocument、Answer、Profile UI 直接当作长期记忆消费。 |
| 关键约束 | 不包含 id、workspaceId、personId、domain、dimension、confidence、stability、timeScope、status、createdAt。 |
| 质量指标 | Provider Schema Compliance、Forbidden Field Rejection、Evidence Quote Precision、Numeric Guard Violation Rate、Bucket Accuracy。 |

---

## C.9 CoreWindowOutput / DialogueWindowOutput / DecisionWindowOutput / RelationshipWindowOutput / TopicWindowOutput

| 项目 | 内容 |
|---|---|
| 功能概述 | 各领域 extractor 的 provider output wrapper；领域 key 由 schema path 表示。 |
| 生产者 | AI provider through `packages/ai/schemas/*`。 |
| 消费模块 | WindowExtractionOrchestrator、Schema Critic、Numeric Guard、Evidence Validator、/test audit、Eval tests。 |
| 关键约束 | CoreWindowOutput 不直接生成 IdentityFact / CoreValuePattern；非 Core outputs 不直接生成 AggregatedPersonaPattern。 |
| 质量指标 | JSON Schema Compliance、Bucket Accuracy、No-signal Precision、Insufficient-context Precision。 |

---

## C.10 EvidenceRef

| 项目 | 内容 |
|---|---|
| 功能概述 | 已验证的 quote 引用，连接 ObservationRecord / IdentityFact / Evidence Drawer 到 canonical message 和 source span。 |
| 生产者 | Evidence Validator / EvidenceRefBuilder。 |
| 消费模块 | ObservationRecordBuilder、IdentityPolicy、CoreValueAggregation、NonCoreAggregation、Evidence Drawer、Answer Retrieval、PersonaDocumentBuilder、Export、Workspace Purge。 |
| 关键约束 | 只有 messageId 与 quote 匹配后才能创建；dedupeKey 用于独立证据计数。 |
| 质量指标 | Evidence Quote Precision、Duplicate Evidence Inflation、EvidenceSupportSummary Correctness。 |

---

## C.11 ObservationRecord

| 项目 | 内容 |
|---|---|
| 功能概述 | 服务端验证后的不可变观察，系统注入 personId、domain、patternKey、windowId、scope、时间范围和 evidence refs。 |
| 生产者 | ObservationRecordBuilder after Critic。 |
| 消费模块 | PersonEvidenceIndex、Core Aggregator、Non-Core Aggregator、Evidence Drawer、Answer Retrieval、Eval、/test observation-audit、SnapshotBuilder。 |
| 关键约束 | provider 不直接生成 ObservationRecord；历史 ObservationRecord 不原地修改，后续纠错通过新 snapshot 是否引用表达。 |
| 质量指标 | Observation Validation Pass Rate、Unsupported Claim Rate、Counter Evidence Recall、Wrong Person Attribution Rate。 |

---

## C.12 PersonEvidenceIndex

| 项目 | 内容 |
|---|---|
| 功能概述 | 横向索引 person、domain、patternKey、scope、evidence role、window、dedupe group。 |
| 生产者 | person-evidence-indexing worker。 |
| 消费模块 | Aggregators、Answer Retrieval、Evidence Drawer、/test audit、Eval、P1 Semantic Episode、P1 CrossWindowLink。 |
| 关键约束 | 负责索引和去重，不负责产生模式；P0 不依赖 Semantic Episode。 |
| 质量指标 | Duplicate Evidence Inflation、Wrong Person Attribution Rate、Domain Boundary Violation Rate。 |

---

## C.13 EvidenceSupportSummary

| 项目 | 内容 |
|---|---|
| 功能概述 | 系统计算的证据摘要，替代 LLM 自报 confidence。 |
| 生产者 | Core Aggregator、Non-Core Aggregator。 |
| 消费模块 | CoreValuePattern、AggregatedPersonaPattern、Persona Profile UI、Evidence Drawer、Answer Retrieval、Eval、/test audit。 |
| 关键字段 | distinctEvidenceCount、sourceDocumentCount、supportMessageCount、counterEvidenceCount、firstObservedAt、lastObservedAt。 |
| 关键约束 | 数字只由系统从 EvidenceRef / ObservationRecord / manifest 计算。 |
| 质量指标 | EvidenceSupportSummary Correctness、Duplicate Evidence Inflation、Counter Evidence Recall。 |

---

## C.14 IdentityFact

| 项目 | 内容 |
|---|---|
| 功能概述 | conversation-backed 身份事实或候选事实。 |
| 生产者 | IdentityPolicy / Core Aggregator from validated EvidenceRef。 |
| 消费模块 | CoreProfile、Persona Profile UI、Answer Retrieval、Evidence Drawer、Version History、Correction UI、Workspace Purge、Export。 |
| 关键约束 | 事实来源只能是 assertionEvidenceRefIds / confirmationEvidenceRefIds；用户确认、纠错、binding statement 都必须先进入 canonical conversation。 |
| 质量指标 | Identity Evidence Compliance、Speaker Label Candidate Safety、Correction-as-Conversation Compliance。 |

---

## C.15 CoreValueKey

| 项目 | 内容 |
|---|---|
| 功能概述 | CoreProfile 价值系统的固定 taxonomy，包括 core_motivation、value_priority、tradeoff_preference 等。 |
| 生产者 | `packages/contracts/core-value-key.ts`。 |
| 消费模块 | CoreWindowOutput schema、CoreValueAggregation、CoreProfile UI、Answer Retrieval、Eval、DerivedPersonalityView P1。 |
| 关键约束 | 不是 MBTI、Big Five、Agentopia 10 traits；不得扩展为自由字符串。 |
| 质量指标 | Bucket Accuracy、CoreValue Activation Precision。 |

---

## C.16 CoreValuePattern

| 项目 | 内容 |
|---|---|
| 功能概述 | CoreProfile 中 evidence-backed 核心价值、动机、取舍、边界、limits 的结构化 pattern。 |
| 生产者 | Core Aggregator after CoreValueActivationPolicy。 |
| 消费模块 | CoreProfile、Persona Profile UI、Evidence Drawer、Answer Retrieval、Version History、Correction UI、Export、P1 DerivedPersonalityView。 |
| 关键约束 | 不能由单窗口直接 active；必须保留 supportingObservationIds、counterObservationIds、evidenceSummary、limits；不得编造 motivation / tradeoff。 |
| 质量指标 | CoreValue Activation Precision、CoreValue Overgeneralization Rate、Motivation Fabrication Rate、Tradeoff Fabrication Rate。 |

---

## C.17 CoreProfile

| 项目 | 内容 |
|---|---|
| 功能概述 | 人物核心画像：identityFacts + valueSystem。 |
| 生产者 | PersonaSnapshotBuilder / PersonaDocumentBuilder from IdentityFact + CoreValuePattern。 |
| 消费模块 | PersonaDocument、Persona Profile UI、Answer Retrieval、Evidence Drawer、Export、P1 DerivedPersonalityView。 |
| 关键约束 | 不保存外貌、健康、收入、资产、skills/talents 数值、fulfillment/vitality、MBTI、Big Five、Agentopia traits 分数。 |
| 质量指标 | Identity Evidence Compliance、CoreValue Activation Precision、Unsupported Claim Rate。 |

---

## C.18 AggregatedPersonaPattern

| 项目 | 内容 |
|---|---|
| 功能概述 | 非 Core domain 的跨窗口聚合结果，用于 Dialogue / Decision / Relationship / Topic。 |
| 生产者 | Non-Core Aggregator。 |
| 消费模块 | DialogueProfile、DecisionProfile、RelationshipMemory、TopicMemory、Persona Profile UI、Evidence Drawer、Answer Retrieval、Correction UI、Export。 |
| 关键约束 | provider 不直接生成；lifecycle 是产品状态，不是概率；scope 必须保留。 |
| 质量指标 | Unsupported Claim Rate、Overgeneralization Rate、Counter Evidence Recall、Lifecycle Misuse Rate。 |

---

## C.19 PersonaPatternKey

| 项目 | 内容 |
|---|---|
| 功能概述 | 领域与固定 key 的 discriminated union；替代自由字符串 dimension。 |
| 生产者 | Contracts / Orchestrator 注入。 |
| 消费模块 | ObservationRecordBuilder、PersonEvidenceIndex、Aggregators、Evidence Drawer、Answer Retrieval、Eval、/test。 |
| 关键约束 | `domain: "core"` 只允许 CoreValueKey；Dialogue / Decision / Relationship / Topic 只允许各自固定 dimension。 |
| 质量指标 | Bucket Accuracy、Forbidden Field Rejection、Domain Boundary Violation Rate。 |

---

## C.20 DialogueProfile

| 项目 | 内容 |
|---|---|
| 功能概述 | 表达方式、语气、边界、修复、证据倾向等对话模式 read model。 |
| 生产者 | PersonaDocumentBuilder from AggregatedPersonaPattern。 |
| 消费模块 | Persona Profile UI、Answer Retrieval、Evidence Drawer、Export、P1 DerivedPersonalityView。 |
| 关键约束 | 单关系 / 单主题表现必须保留 scope，不静默全局化。 |
| 质量指标 | Bucket Accuracy、Domain Boundary Violation Rate、Unsupported Claim Rate。 |

---

## C.21 DecisionProfile

| 项目 | 内容 |
|---|---|
| 功能概述 | 问题框架、判断标准、证据阈值、风险、取舍、责任边界等判断模式 read model。 |
| 生产者 | PersonaDocumentBuilder from AggregatedPersonaPattern。 |
| 消费模块 | Persona Profile UI、Answer Retrieval、Evidence Drawer、Export、P1 time-split eval。 |
| 关键约束 | 不输出绝对人格标签；回答时必须结合 relationship、topic、EvidenceGap。 |
| 质量指标 | Bucket Accuracy、Topic Promotion Error、Answer Evidence Coverage。 |

---

## C.22 RelationshipMemory

| 项目 | 内容 |
|---|---|
| 功能概述 | ownerPersonId → counterpartPersonId 的有向关系记忆。 |
| 生产者 | Relationship Aggregator / PersonaDocumentBuilder。 |
| 消费模块 | Persona Profile UI、Answer Retrieval、Evidence Drawer、Relationship UI、Export、P1 graph visualization。 |
| 关键约束 | A→B 与 B→A 可不同；第三方评价优先进入评价者对被评价者的关系记忆。 |
| 质量指标 | Relationship Direction Error、Third-party Contamination Rate、Domain Boundary Violation Rate。 |

---

## C.23 TopicMemory

| 项目 | 内容 |
|---|---|
| 功能概述 | personId + normalizedTopic 下的 stance、preference、concern、risk boundary、experience 等主题记忆。 |
| 生产者 | Topic Aggregator / PersonaDocumentBuilder。 |
| 消费模块 | Persona Profile UI、Answer Retrieval、Evidence Drawer、Topic UI、Export、P1 retrieval ranking。 |
| 关键约束 | topic normalization 失败时保留 unresolved topic；单 topic 不提升为全局价值或决策模式。 |
| 质量指标 | Topic Normalization Precision、Topic Promotion Error、Answer Evidence Coverage。 |

---

## C.24 EvidenceGap

| 项目 | 内容 |
|---|---|
| 功能概述 | 记录当前 snapshot / answer 中证据不足、冲突、上下文缺失或缺少跨窗口支持的边界。 |
| 生产者 | Extractors、Critic、Aggregators、Answer Policy。 |
| 消费模块 | PersonaDocument、Persona Profile UI、Answer、Evidence Drawer、/test、Eval。 |
| 关键约束 | EvidenceGap 属于具体 snapshot 或 answer trace，不追溯修改历史。 |
| 质量指标 | Answer Boundedness Rate、Transfer Boundary Presence。 |

---

## C.25 PersonaSnapshot

| 项目 | 内容 |
|---|---|
| 功能概述 | 某 commit 下某 person 的完整逻辑镜像，包含五域 read model、evidenceGaps，P0 dynamicContext 为空。 |
| 生产者 | PersonaSnapshotBuilder。 |
| 消费模块 | PersonaRepositoryCommit、PersonaDocumentBuilder、Version History、RestorePolicy、Answer Retrieval、Export。 |
| 关键约束 | 历史 snapshot 不原地修改；物理存储可 copy-on-write。 |
| 质量指标 | Snapshot Read Reproducibility、Storage Amplification、Commit Atomicity Failure。 |

---

## C.26 PersonaRepositoryCommit

| 项目 | 内容 |
|---|---|
| 功能概述 | workspace 级不可变 commit，记录 trigger、sourceManifest、pipelineManifest、snapshotRefs、changeSummary。 |
| 生产者 | CommitService after snapshot build。 |
| 消费模块 | PersonaHead、Version History UI、RestorePolicy、PersonaDocumentBuilder、Answer trace、/test commit audit、Export。 |
| 关键约束 | 每次 source merge / user_correction / pattern_disable / restore / no_change 均可创建 commit；失败不移动 head。 |
| 质量指标 | Commit Atomicity Failure、Commit Reproducibility、Commit Number Monotonicity、Restore Success Rate。 |

---

## C.27 PersonaHead

| 项目 | 内容 |
|---|---|
| 功能概述 | workspace 当前 active commit 指针。 |
| 生产者 | CommitService finalize transaction。 |
| 消费模块 | PersonaDocumentBuilder 默认读取、Persona Profile UI、Answer 默认 commit selection、Version History、Restore UI。 |
| 关键约束 | 只有 commit 原子完成后移动；旧 answer pin 的 commit 不受 head 更新影响。 |
| 质量指标 | Head Movement Correctness、Head Drift Immunity。 |

---

## C.28 PersonaDocument

| 项目 | 内容 |
|---|---|
| 功能概述 | 面向 UI / Answer / Export 的五域 read model，按 personId + personaCommitId 组装。 |
| 生产者 | PersonaDocumentBuilder。 |
| 消费模块 | Persona Profile UI、Evidence Drawer、Persona-grounded Answer、Export、/test persona-audit、P1 derived views。 |
| 关键约束 | 只读取指定 commit，不生成新观察或模式；P0 dynamicContext 固定为空或不展示。 |
| 质量指标 | PersonaDocument Generation Rate、Snapshot Read Reproducibility、Answer Commit Coverage。 |

---

## C.29 PersonaAnswer / AnswerTrace

| 项目 | 内容 |
|---|---|
| 功能概述 | 保存基于指定 Persona commit 的回答、retrieval context、answer mode、evidence gaps 和 trace。 |
| 生产者 | Persona-grounded Answer service。 |
| 消费模块 | Answer UI、Answer Critic、/test answer trace、Version History contextual replay、Eval。 |
| 关键约束 | 必须绑定 personaCommitId；普通 answer query 默认不写长期记忆；证据不足输出 bounded / no_answer。 |
| 质量指标 | Answer Commit Coverage、Answer Evidence Coverage、Answer Boundedness Rate、Unsupported Answer Claim Rate。 |

---

## C.30 NumericContentGuardPolicy

| 项目 | 内容 |
|---|---|
| 功能概述 | 规定哪些自然语言字段禁止模型生成数字、频率、长期/近期判断，以及哪些系统计算数字允许出现。 |
| 生产者 | Contracts / persona-core policy。 |
| 消费模块 | Provider Contract Guard、Observation Validation、CoreValue Summary、Answer Critic、Contract Tests、Eval Tests。 |
| 关键约束 | 允许 quote 原文数字和系统计算数字；拒绝模型自己写“80% / 经常 / 长期稳定 / 可信度高”。 |
| 质量指标 | Numeric Guard Compliance、Lifecycle Misuse Rate。 |

---

## C.31 P1-only DTO：SemanticEpisode、CrossWindowLink、DynamicContext、DerivedPersonalityView、SourceReplayPlan

| DTO | P1 功能 | P0 处理方式 | 未来消费者 |
|---|---|---|---|
| SemanticEpisode | 多窗口派生语义事件，可重叠、多标签。 | 不作为 P0 抽取前置。 | Episode UI、profile evolution、time-split eval。 |
| CrossWindowLink | 长程引用关系，如“上次说的”。 | P0 不依赖。 | Retrieval ranking、Semantic Episode。 |
| DynamicContext | 近期压力、疲劳、阶段性状态。 | P0 empty / P1 only。 | Answer context、recent state UI。 |
| DerivedPersonalityView | MBTI / Agentopia traits 等实验视图。 | P0 不写事实模型。 | Research UI、实验评估。 |
| SourceReplayPlan | 中间 source 排除与重放计划。 | P0 API 返回 selective_replay_not_available。 | P1 branch/replay engine。 |

---

# D. DTO 消费矩阵总览

| DTO | API | Worker | Persona Core / Critic | DB Storage | Web UI | Answer | `/test` / Eval |
|---|---|---|---|---|---|---|---|
| SourceDocument | import、discard、purge | import-normalization、commit | source policy | source_documents | import quality、version | indirect | import audit |
| CanonicalInputMessage | import、correction | normalization | schema policy | raw/canonical message tables | import preview | no | parser tests |
| CanonicalTimelineMessage | read source | window build | quote policy | canonical_messages | evidence drawer | retrieved via EvidenceRef | window / quote audit |
| PersonEntity | registry | extraction context | identity policy | persons | registry/profile | subject resolution | binding tests |
| SpeakerPersonBinding | binding routes | window/extraction filter | binding policy | speaker_bindings | binding UI | context filter | binding audit |
| AnalysisLens | lens routes | request builder | lens policy | analysis_lenses | lens UI | retrieval scope | lens tests |
| EvidenceWindow | evidence-windows route | extraction orchestration | window policy | evidence_windows | /test | no direct | window audit |
| CandidateObservation | window-extractions route | validation | schema/numeric/evidence critic | raw provider output only | /test only | no direct | contract/eval |
| EvidenceRef | evidence route | observation build | quote/dedupe policy | evidence_refs | evidence drawer | answer citations | quote tests |
| ObservationRecord | observation route | aggregation input | validation/domain policy | observation_records | evidence drawer | retrieval | observation audit |
| PersonEvidenceIndex | evidence-index route | indexing | index policy | person_evidence_index | evidence graph | retrieval | dedupe eval |
| IdentityFact | core-profile route | core aggregation | identity policy | identity_facts / snapshot block | Core UI | retrieval | identity tests |
| CoreValuePattern | core-profile route | core aggregation | core value policy | snapshot block | Core UI | retrieval | core eval |
| AggregatedPersonaPattern | domain routes | non-core aggregation | aggregation policy | snapshot block | domain UI | retrieval | bucket eval |
| CoreProfile | core-profile route | snapshot/document build | core read policy | snapshot block | profile UI | retrieval | profile audit |
| DialogueProfile | dialogue route | document build | domain read policy | snapshot block | profile UI | retrieval | dialogue eval |
| DecisionProfile | decision route | document build | domain read policy | snapshot block | profile UI | retrieval | decision eval |
| RelationshipMemory | relationship route | document build | relationship policy | snapshot block | relationship UI | retrieval | relation eval |
| TopicMemory | topic route | document build | topic policy | snapshot block | topic UI | retrieval | topic eval |
| EvidenceGap | document/answer route | aggregation/answer | boundary policy | snapshot / answer trace | profile/answer UI | answer boundary | answer eval |
| PersonaSnapshot | snapshot route | snapshot build | snapshot policy | persona_snapshots | version preview | retrieval base | snapshot audit |
| PersonaRepositoryCommit | commits route | commit service | commit/restore policy | persona_commits | version history | trace pin | commit audit |
| PersonaHead | head route | commit finalize | head policy | persona_heads | current profile | default commit | transaction tests |
| PersonaDocument | document route | document build | read policy | optional cache | profile/export | answer context | persona audit |
| PersonaAnswer / AnswerTrace | answer route | answer worker | answer critic | answer_traces | answer UI | output | answer eval |

---

# E. Appendix 合并建议

建议把本文件作为主 PRD v8 的附录引用，而不是把全部内容塞回主文档正文。

主文档中可新增：

```md
## Appendix

- Appendix_v8.md / A：产品质量指标设计
- Appendix_v8.md / B：Roadmap
- Appendix_v8.md / C：核心数据模型功能概述与 DTO 消费关系
```

主文档正文继续保持“合同、边界、核心数据模型、模块行为、验收标准”紧凑结构；Appendix 承担排期、指标、DTO 消费矩阵和评估细节。
