# Persona Agent PRD v8: Evidence-grounded Persona Memory

> PRD 版本: 2026-06-26 fixed-1  
> 文档类型: 独立产品需求文档  
> 产品形态: 全栈 Web 应用 + evidence-first AI workflow  
> 参考资料: Agentopia: Long-Term Life Simulation and Learning in Agent Societies; 当前 Persona Agent 业务需求  
> 核心边界: 本产品从带时间戳的真实对话中抽取可审计 Persona Memory；不做临床人格诊断，不做无限制人格扮演，不复刻 Agentopia 的社会、职业、经济、资产或多智能体生活模拟。

---

## 0. 产品一句话

Persona Agent v8 把用户上传或补充的对话统一转成 **canonical conversation evidence**，在局部 Evidence Window 中抽取可验证 CandidateObservation，经 Critic 校验、跨窗口聚合和不可变 Snapshot Commit，沉淀为可追溯、可纠错、可回答问题的五域 Persona Document。

v8 的核心是 **evidence-grounded persona memory**，不是“一次性让 LLM 写人格报告”。LLM 只能提出局部候选观察；系统负责身份绑定、quote 验证、领域归属、去重、聚合、版本、证据边界和回答复现。

---

## 1. 基础信息

### 1.1 项目名称

**Persona Agent: Dialogue-to-Persona Memory**

### 1.2 产品形态

全栈 Web 应用。系统接收飞书 `.txt` 或标准 JSONL 对话，生成 speaker-neutral canonical timeline；用户把 source speaker 绑定到稳定人物实体，选择本次 Analysis Lens；系统基于 reply graph、时间间隔、参与者变化和窗口大小等确定性规则生成可重叠 Evidence Windows，再由五个领域模块分别抽取局部候选观察。

### 1.3 目标用户

| 用户类型 | 主要需求 |
|---|---|
| 自我反思用户 | 从长期聊天、复盘、访谈或工作记录中理解自己的表达方式、判断模式、关系处理习惯和价值取舍。 |
| 学习他人判断方式的用户 | 基于导师、同事、合作伙伴、客户等真实对话，学习对方如何判断、拒绝、推进问题、处理冲突和表达边界。 |
| 团队协作用户 | 理解团队成员的沟通偏好、判断差异、关系模式、主题关注点和协作风险。 |
| 研究与测试人员 | 审计候选观察是否有原文支撑，检查错误分类、过度归纳、关系污染、重复证据计数、版本复现和回答边界。 |

### 1.4 目标场景

1. 上传一批真实对话，生成五域 Persona Document。
2. 把同一人在不同文件中的 speaker label 绑定到同一 PersonEntity。
3. 从某个视角分析一个或多个人，而不把 target/self/context 写成永久身份。
4. 展开每个画像结论到 ObservationRecord、EvidenceRef、source span 和 quote。
5. 对错误身份、错误证据、错误归属或过度总结做纠错，并通过新 commit 形成可追溯版本。
6. 基于指定 personaCommitId 回答新问题，并明确回答是 direct、applied、bounded 还是 no_answer。

---

## 2. 产品目标与非目标

### 2.1 产品目标

1. 稳定接收飞书 `.txt` 与 JSONL，并统一成 canonical JSONL。
2. 生成 speaker-neutral、可回溯、包含 reply graph 的 canonical timeline。
3. 通过 Person Registry 与 Speaker Binding 解决跨文件人物身份一致性。
4. 通过 Analysis Lens 分离“人物身份”和“本次分析目标”。
5. 以确定性规则生成可重放、可重叠的 Evidence Windows。
6. 让五域 Extractor 只输出可验证 CandidateObservation，不输出模型自报置信度、长期稳定性或模糊时间标签。
7. 让领域维度由固定 Schema 路径决定，避免自由字符串分类漂移。
8. 对模型引用的 message id 和 quote 做服务端原文验证，生成 EvidenceRef。
9. 建立 PersonEvidenceIndex，明确观察属于谁、来自哪个窗口、使用哪个领域 key、扮演什么 evidence role。
10. 通过跨窗口去重与聚合，将局部观察转换为 CoreValuePattern 或 AggregatedPersonaPattern。
11. 用 EvidenceSupportSummary 与 lifecycle 管理模式，不把“模型觉得可信”包装成数值置信度。
12. 通过不可变 Snapshot Commit、反向证据和版本历史维护长期 Persona。
13. 提供普通用户可理解的画像页面和完整 `/test` 审计台。
14. 支持 Persona-grounded Answer，并严格遵守 evidence boundary。

### 2.2 非目标

P0 不承诺以下内容：

- 临床人格诊断、心理测量或医疗/法律/财务结论。
- MBTI、Big Five、Agentopia 十维人格分数作为事实模型。
- LLM 自报数值 confidence、stability、timeScope。
- 从单个窗口生成长期全局人格。
- Agentopia 式 life simulation、economy system、career system、assets、deposit、possessions、vitality、fulfillment、life reward、social score。
- 任意历史 source 精确 unmerge。
- Git 式 branch、rebase、cherry-pick、history rewrite。
- P0 级 single-source 合并后精确隐私清洗。
- unrestricted impersonation 或“复刻某个人”。
- P0 新增非必要合规方案；P0 只保留导入前提示、合并前丢弃、workspace 级完整删除、导出和保留策略。

---

## 3. 产品设计原则

### 3.1 身份、画像与分析角色分离

- `PersonEntity` 回答“这个人是谁”。
- Persona 五域模型回答“从对话中观察到了什么”。
- `AnalysisLens` 回答“这次要分析谁、从谁的视角分析、谁只是上下文”。
- `target_person`、`self`、`other` 不是永久身份，不决定记忆归属。

### 3.2 局部观察优先

- LLM 只对局部 Evidence Window 生成候选观察。
- 候选观察必须描述当前窗口中可直接看到的行为、表达或选择。
- 单个窗口不得输出“长期稳定”“这个人就是……”或绝对人格类型。
- 窗口中没有可用信息时返回 `no_signal`。
- 窗口缺少必要前文时返回 `insufficient_context`，不得自行补全。

### 3.3 结构合规不等于语义可信

- JSON Schema 只能保证字段、数组和枚举合法，不能证明分类正确。
- 数值 `confidence` 不进入候选观察，也不在用户界面显示为可信百分比。
- `stability` 不由窗口级模型判断。
- “近期”“长期”“历史”等标签不写入事实模型；系统保存真实 timestamp，并在使用场景中动态派生。
- 分类准确性必须通过 fixture、人工标注和回归评估验证。

### 3.4 领域分类由 Schema 路径表达

- 通用 CandidateObservation 不含 `dimension: string`。
- Dialogue / Decision / Relationship / Topic Extractor 只能写入各自固定 dimension 字段。
- Core Extractor 只能写入 IdentityFactField 与 CoreValueKey 对应字段。
- 数据库存储可使用 discriminated `PersonaPatternKey`，但不能退化为无约束自由字符串。

### 3.5 证据优先

- 原始 source document 是事实源。
- canonical timeline 是证据标准化层。
- Evidence Window 是局部上下文容器，不是语义事件真相。
- CandidateObservation 是模型提议，不是正式证据对象。
- 服务端验证后才生成 EvidenceRef、ObservationRecord 和 PersonEvidenceIndex。
- Pattern 是跨窗口归并结果，不是心理诊断。
- PersonaDocument 不能覆盖或改写原始证据。

### 3.6 不把切分做成单点故障

- P0 不要求模型给整条时间线切出唯一 Episode。
- Evidence Window 由确定性规则生成，并保留前后重叠上下文。
- 五个领域模块各自判断窗口对本领域是否有观察。
- 某个窗口对一个领域返回 `no_signal`，不影响其他领域。
- P1 Semantic Episode 的识别失败不得使 P0 ObservationRecord 失效。

### 3.7 快照版本优先，而非可逆拆除

- P0 的“变化可追溯”表示：知道某次文件合并或纠错产生了哪个版本，能够读取、比较和恢复该版本。
- P0 不把“可追溯”解释为：可以低成本从任意历史状态中减去一份文档，并自动修复所有后续聚合结果。
- 每次 source merge、user correction、pattern disable 或 restore 都生成新的 PersonaRepositoryCommit。
- 历史 commit、snapshot、ObservationRecord、EvidenceRef 不原地修改。
- 恢复旧版本时创建新的 restore commit，保持线性历史可审计。

---

## 4. Agentopia 思想的产品化映射

Agentopia 对本产品的启发在于：persona 不只是单一标签，而应包含 profile、relationship memory、context management、long-term memory update 和 response verification 的组合。但 Agentopia 的目标是长期多智能体社会模拟；Persona Agent 的目标是真实对话证据驱动的 persona memory。因此 v8 只吸收结构思想，不搬运 simulation engine 和数值系统。

| Agentopia 机制 | v8 产品化处理 | P0/P1 |
|---|---|---|
| Profile | 只保留 evidence-backed identity facts 与核心价值系统。 | P0 |
| values / core_motivation / conflicts / preferences | 转化为 CoreValueKey 与 CoreValuePattern。 | P0 |
| inter-character memory | 转化为有向 RelationshipMemory。 | P0 |
| memory files: general / characters / others | 转化为 Core、Relationship、Topic 等五域 read model。 | P0 |
| Context Management | 转化为 Persona-grounded Answer 的 retrieval/context assembly。 | P0 |
| Profile Update | 转化为 Observation aggregation + Snapshot Commit。 | P0 |
| Dynamic States | 近期压力、疲劳、阶段性状态留到 DynamicContext。 | P1 |
| traits / talents / skills numeric score | 只作为 experimental derived view。 | P1 |
| life reward / social reward / economy reward | 不进入当前产品。 | 不做 |
| environment model / simulation engine | 不进入 P0；Critic 只做验证。 | 不做 |

---

## 5. 五域 Persona 模型

```text
PersonEntity
└── PersonaDocument
    ├── CoreProfile
    │   ├── identityFacts: IdentityFact[]
    │   └── valueSystem: Partial<Record<CoreValueKey, CoreValuePattern[]>>
    ├── DialogueProfile
    │   └── Record<DialogueDimension, AggregatedPersonaPattern[]>
    ├── DecisionProfile
    │   └── Record<DecisionDimension, AggregatedPersonaPattern[]>
    ├── RelationshipMemory[]
    │   └── ownerPersonId -> counterpartPersonId
    │       Record<RelationshipDimension, AggregatedPersonaPattern[]>
    └── TopicMemory[]
        └── personId + normalizedTopic
            Record<TopicMemoryDimension, AggregatedPersonaPattern[]>
```

横切对象：`EvidenceRef`、`ObservationRecord`、`PersonEvidenceIndex`、`EvidenceSupportSummary`、`EvidenceGap`、`PersonaSnapshot`、`PersonaRepositoryCommit`、`PersonaHead`、`AnswerTrace`。

P0 的 PersonaDocument 不包含 active DynamicContext；如接口兼容需要保留字段，应固定为空数组并标注 P1-only。

---

## 6. P0 / P1 / P2 范围

### 6.1 P0 功能范围

| 编号 | 模块 | 目标实现 |
|---|---|---|
| P0-01 | 导入与标准格式转换 | 支持飞书 `.txt` 与 JSONL；下游只消费 canonical JSONL。 |
| P0-02 | 时间线规范化 | 生成 speaker-neutral canonical timeline，保留 source span、reply graph 和 parser quality。 |
| P0-03 | 导入质量报告 | 展示 speaker、timestamp、乱序、重复、reply_to 失败、低质量片段。 |
| P0-04 | Person Registry | Workspace 内维护稳定 PersonEntity。 |
| P0-05 | Speaker Binding | 用户绑定 source speaker 到 PersonEntity、unknown 或 ignore。 |
| P0-06 | Analysis Lens | 用户选择 perspective、target、context、excluded；lens 不改变人物身份。 |
| P0-07 | Correction as Conversation | 用户纠错、确认和补充说明都写成 canonical conversation message。 |
| P0-08 | Evidence Window | 基于 reply_to、时间间隔、参与者变化、消息数和 token 数生成确定性、可重叠窗口。 |
| P0-09 | Window Extraction | 五域 extractor 分别返回固定 schema 下的 CandidateObservation。 |
| P0-10 | Provider Contract Guard | 拒绝未知字段、自由 dimension、confidence、stability、timeScope、模型生成 id。 |
| P0-11 | Numeric Content Guard | 拒绝 claim / summary / answer 中的非原文数字、频率、长期/近期判断。 |
| P0-12 | Evidence Validation | message id 与 quote 必须匹配 canonical message。 |
| P0-13 | PersonEvidenceIndex | 记录 subject person、evidence role、domain key、window、dedupe group。 |
| P0-14 | CoreProfile | 身份事实 + 核心价值系统。 |
| P0-15 | DialogueProfile | 表达方式、语气、边界、修复、证据倾向等对话模式。 |
| P0-16 | DecisionProfile | 问题框架、判断标准、证据阈值、风险、取舍、责任边界等判断模式。 |
| P0-17 | RelationshipMemory | ownerPersonId -> counterpartPersonId 的有向关系记忆。 |
| P0-18 | TopicMemory | personId + normalizedTopic 下的立场、偏好、关注点、风险边界。 |
| P0-19 | Cross-window Aggregation | 从 validated ObservationRecord 生成 CoreValuePattern 或 AggregatedPersonaPattern。 |
| P0-20 | Snapshot Commit | 每次 source merge / correction / restore 创建不可变 workspace commit。 |
| P0-21 | PersonaDocument | 从指定 commit 组装五域 read model。 |
| P0-22 | Persona Profile UI | 展示五域画像、commitNumber、证据摘要和适用边界。 |
| P0-23 | Evidence Drawer | 展开模式到 ObservationRecord、EvidenceRef、window、source span 和 quote。 |
| P0-24 | Persona-grounded Answer | 回答固定使用明确 personaCommitId，输出 direct / applied / bounded / no_answer。 |
| P0-25 | `/test` 审计台 | 展示 import、binding、window、provider output、validation、aggregation、commit、answer trace。 |
| P0-26 | Workspace-level governance | 合并前丢弃、workspace 完整删除、导出、保留策略；不新增非必要合规方案。 |

### 6.2 P1 范围

- Semantic Episode。
- CrossWindowLink。
- DynamicContext。
- DerivedPersonalityView，包括 MBTI / Agentopia traits 实验派生视图。
- selective source replay。
- time-split eval。
- version semantic diff。
- multi-target persona comparison。

### 6.3 P2 范围

- 多来源导入：Slack、Discord、Telegram、CSV、meeting transcript。
- 图谱可视化。
- embedding / graph retrieval。
- 小型固定场景模拟沙盒。
- 高级评估数据集。

---

## 7. 端到端流程

1. 用户创建 workspace。
2. 用户上传飞书 `.txt` 或 JSONL。
3. Ingestion 完成格式检测、schema validation 和 canonical JSONL 转换。
4. 系统生成 SourceDocument、canonical timeline、SourceSpeaker 派生信息和 Import Quality Report。
5. 用户将 source speaker 绑定到已有 Person、新建 Person、unknown 或 ignore。
6. 用户创建或选择 Analysis Lens。
7. EvidenceWindowBuilder 生成确定性、可重叠 Evidence Windows。
8. WindowExtractionOrchestrator 为每个目标人物和领域构造 provider request。
9. 五域 Extractor 返回领域专属 schema。
10. Provider Contract Guard 拒绝禁止字段和未知字段。
11. Numeric Content Guard 拒绝非原文伪数字和伪时间/频率判断。
12. Evidence Validator 对 message id 与 quote 做匹配。
13. 系统生成 EvidenceRef。
14. 系统注入 subject person、domain、pattern key、window、时间范围和 dedupe key，生成 ObservationRecord。
15. PersonEvidenceIndex 登记人物归属、evidence role、scope 和独立证据组。
16. Core Aggregator 根据 IdentityPolicy 和 CoreValueActivationPolicy 生成 IdentityFact / CoreValuePattern next-state candidate。
17. 非 Core Aggregator 生成 AggregatedPersonaPattern next-state candidate。
18. Commit Service 原子创建新的 PersonaRepositoryCommit 和 PersonaSnapshot。
19. Commit 完成后更新 PersonaHead.activeCommitId；失败时 head 保持不变。
20. PersonaDocumentBuilder 按 active commit 或指定历史 commit 组装五域文档。
21. 用户查看 Persona Profile、Evidence Drawer、Version History。
22. 用户纠错、禁用或补充证据时，系统先把输入写成 canonical conversation message，再触发新的 correction commit。
23. 用户提出新问题时，Answer 固定使用明确 personaCommitId 检索五域模式与 EvidenceGap。
24. Answer 输出 direct / applied / bounded / no_answer，并记录 answer trace。
25. `/test` 展示 import、binding、window、raw output、validation、aggregation、commit、snapshot 和 answer trace。

---

## 8. 核心数据模型

本节是 v8 的 **canonical DTO list**。P0 核心数据模型共 **30 个 DTO / DTO families**，与 Appendix v8 的 DTO 消费关系保持同一编号和同一名称。P1-only DTO（SemanticEpisode、CrossWindowLink、DynamicContext、DerivedPersonalityView、SourceReplayPlan）不计入 P0 30 个核心 DTO。

时间字段约定放在数据模型内部，而不是独立产品章节：contracts / API / Worker / Web 的 DTO 时间字段统一使用 `ISODateTimeString = string`，格式为 ISO-8601。DB 内部可以使用 PostgreSQL `timestamptz`，runtime 内部可以转 `Date`，但跨进程 DTO 不暴露 `Date`。字段命名规则：原始消息发生时间使用 `timestamp`；记录创建时间使用 `createdAt`；记录更新时间使用 `updatedAt`；文档或 read model 组装时间使用 `generatedAt`；证据首次/最近观察时间使用 `firstObservedAt` / `lastObservedAt`。

```ts
export type ISODateTimeString = string;
```

### 8.1 SourceDocument

```ts
export type SourceDocument = {
  id: string;
  workspaceId: string;
  filename?: string;
  importFormat: "feishu_txt" | "jsonl" | "system_correction_jsonl";
  rawTextHash: string;
  createdAt: ISODateTimeString;
  language?: string;
  parseStatus: "pending" | "parsed" | "warning" | "failed";
  mergeStatus: "staged" | "merged" | "failed" | "discarded";
  mergedCommitId?: string;
};
```

功能：表示一份用户上传或系统生成的 source。  
消费者：Import Quality UI、CanonicalTimelineBuilder、Speaker Binding、EvidenceWindowBuilder、CommitService、Version History、Workspace Purge、Export。

### 8.2 CanonicalInputMessage

```ts
export type CanonicalInputMessage = {
  message_id: string;
  timestamp: ISODateTimeString;
  speaker: string;
  text: string;
  reply_to: string[];
};
```

功能：用户输入的唯一 canonical message 格式；飞书 `.txt` 必须先转换为该格式。用户纠错也是 CanonicalInputMessage。

### 8.3 CanonicalTimelineMessage

```ts
export type CanonicalTimelineMessage = {
  id: string;
  sourceDocumentId: string;
  sourceMessageId: string;
  orderIndex: number;
  timestamp: ISODateTimeString;
  sourceSpeakerLabel: string;
  text: string;
  replyTo: string[];
  sourceSpan: {
    startOffset: number;
    endOffset: number;
    lineStart?: number;
    lineEnd?: number;
  };
  parserQuality?: "exact" | "normalized" | "warning";
  threadId?: string;
  messageType: "human_message" | "system_message" | "attachment_marker" | "unknown";
};
```

功能：标准化后的内部消息对象，是 quote validation 的原文基准。

### 8.4 PersonEntity

```ts
export type PersonEntity = {
  id: string;
  workspaceId: string;
  displayName: string;
  aliases: string[];
  personType: "self" | "known_person" | "unknown_person" | "system_or_bot";
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
};
```

功能：Workspace 内稳定人物实体；Persona 归属绑定到 personId，而不是 source speaker label 或 lens role。

### 8.5 SpeakerPersonBinding

```ts
export type SpeakerPersonBinding = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  sourceSpeakerLabel: string;
  personId?: string;
  action: "bind_existing" | "create_new" | "unknown" | "ignore";
  status: "suggested" | "confirmed" | "rejected";
  confirmedByUser: boolean;
  confirmationEvidenceRefIds?: string[];
  confirmedAt?: ISODateTimeString;
};
```

功能：将 source speaker label 绑定到 PersonEntity、unknown 或 ignore。`confirmedByUser` 是操作 metadata；能进入 IdentityFact 的确认仍必须来自 EvidenceRef。

### 8.6 AnalysisLens

```ts
export type AnalysisLens = {
  id: string;
  workspaceId: string;
  name: string;
  purpose: "learn_self" | "learn_person" | "compare_people" | "relationship_analysis" | "team_persona_map";
  perspectivePersonId?: string;
  targetPersonIds: string[];
  contextPersonIds: string[];
  excludedPersonIds: string[];
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
};
```

功能：表示本次分析目的与角色；不改变 PersonEntity 永久身份。

### 8.7 EvidenceWindow

```ts
export type EvidenceWindow = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  policyVersion: string;
  messageIds: string[];
  participantPersonIds: string[];
  unresolvedSpeakerLabels: string[];
  startTimestamp: ISODateTimeString;
  endTimestamp: ISODateTimeString;
  buildReason: "reply_thread" | "time_gap" | "speaker_change" | "max_messages" | "max_tokens" | "overlap";
  overlapGroupId?: string;
  createdAt: ISODateTimeString;
};
```

功能：局部上下文容器，不是语义事件真相。

### 8.8 CandidateObservation

```ts
export type CandidateEvidencePointer = {
  messageId: string;
  quote: string;
};

export type CandidateObservation = {
  claim: string;
  evidence: CandidateEvidencePointer[];
  counterEvidence?: CandidateEvidencePointer[];
  scopeHints?: {
    topicLabel?: string;
    counterpartSpeakerLabels?: string[];
    situationLabel?: string;
  };
};
```

禁止字段：`id`、`workspaceId`、`subjectPersonId`、`domain`、`dimension`、`windowId`、`sourceDocumentId`、`confidence`、`stability`、`timeScope`、`status`、`createdAt`。

### 8.9 CoreWindowOutput / DialogueWindowOutput / DecisionWindowOutput / RelationshipWindowOutput / TopicWindowOutput

```ts
export type ExtractionStatus = "ok" | "no_signal" | "not_applicable" | "needs_cross_window_support" | "insufficient_context";

export type CoreWindowOutput = {
  status: ExtractionStatus;
  identityFactCandidates?: Partial<Record<IdentityFactField, CandidateObservation[]>>;
  valueObservations?: Partial<Record<CoreValueKey, CandidateObservation[]>>;
  missingContext?: string[];
};

export type DialogueWindowOutput = {
  status: ExtractionStatus;
  dialoguePatterns?: Partial<Record<DialogueDimension, CandidateObservation[]>>;
  missingContext?: string[];
};

export type DecisionWindowOutput = {
  status: ExtractionStatus;
  decisionPatterns?: Partial<Record<DecisionDimension, CandidateObservation[]>>;
  missingContext?: string[];
};

export type RelationshipWindowOutput = {
  status: ExtractionStatus;
  relationshipPatterns?: Partial<Record<RelationshipDimension, CandidateObservation[]>>;
  missingContext?: string[];
};

export type TopicWindowOutput = {
  status: ExtractionStatus;
  topicPatterns?: Partial<Record<TopicMemoryDimension, CandidateObservation[]>>;
  originalTopicLabels?: string[];
  missingContext?: string[];
};
```

功能：各领域 extractor 的 provider output wrapper；领域 key 由 schema path 表示。

### 8.10 EvidenceRef

```ts
export type EvidenceRef = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  canonicalMessageId: string;
  sourceMessageId: string;
  speakerPersonId?: string;
  quote: string;
  sourceSpan: {
    startOffset: number;
    endOffset: number;
    lineStart?: number;
    lineEnd?: number;
  };
  timestamp: ISODateTimeString;
  quoteMatchStatus: "exact" | "normalized" | "failed";
  dedupeKey: string;
};
```

功能：已验证的 quote 引用，连接 ObservationRecord / IdentityFact / Evidence Drawer 到 canonical message 和 source span。

### 8.11 ObservationRecord

```ts
export type ObservationScope = {
  relationshipPersonId?: string;
  topicId?: string;
  situationLabel?: string;
};

export type ObservationRecord = {
  id: string;
  workspaceId: string;
  personId: string;
  sourceDocumentId: string;
  evidenceWindowId: string;
  domain: PersonaDomain;
  patternKey: PersonaPatternKey;
  claim: string;
  evidenceRefIds: string[];
  counterEvidenceRefIds: string[];
  scope?: ObservationScope;
  firstObservedAt: ISODateTimeString;
  lastObservedAt: ISODateTimeString;
  validationStatus: "validated" | "rejected";
  rejectionReason?: string;
  createdAt: ISODateTimeString;
};
```

功能：服务端验证后的不可变观察；provider 不直接生成。

### 8.12 PersonEvidenceIndex

```ts
export type EvidenceRole = "support" | "counter" | "speaker" | "participant" | "mentioned" | "third_party_report";

export type PersonEvidenceIndex = {
  id: string;
  workspaceId: string;
  personId: string;
  evidenceRefId: string;
  observationRecordId?: string;
  evidenceWindowId: string;
  domain?: PersonaDomain;
  patternKey?: PersonaPatternKey;
  scope?: ObservationScope;
  evidenceRole: EvidenceRole;
  dedupeKey: string;
  bindingStatus: "confirmed" | "unknown" | "ignored";
  createdAt: ISODateTimeString;
};
```

功能：横向索引 person、domain、patternKey、scope、evidence role、window、dedupe group。

### 8.13 EvidenceSupportSummary

```ts
export type EvidenceSupportSummary = {
  distinctEvidenceCount: number;
  sourceDocumentCount: number;
  supportMessageCount: number;
  counterEvidenceCount: number;
  firstObservedAt: ISODateTimeString;
  lastObservedAt: ISODateTimeString;
};
```

功能：系统计算的证据摘要，替代 LLM 自报 confidence。数字只能由系统从 EvidenceRef / ObservationRecord / manifest 计算。

### 8.14 IdentityFact

```ts
export type IdentityFactField = "display_name" | "alias" | "role" | "organization" | "known_context";

export type IdentityAssertionKind =
  | "explicit_self_statement"
  | "explicit_user_correction"
  | "explicit_binding_statement"
  | "explicit_other_statement"
  | "speaker_label_candidate";

export type IdentityFact = {
  id: string;
  workspaceId: string;
  personId: string;
  snapshotId: string;
  field: IdentityFactField;
  value: string;
  assertionKind: IdentityAssertionKind;
  assertionEvidenceRefIds: string[];
  confirmationEvidenceRefIds: string[];
  rejectedByEvidenceRefIds?: string[];
  status: "candidate" | "confirmed" | "rejected" | "disabled";
  createdByCommitId: string;
  createdAt: ISODateTimeString;
};
```

功能：conversation-backed 身份事实或候选事实。事实来源只能是 EvidenceRef；用户确认、纠错、binding statement 都必须先进入 canonical conversation。

### 8.15 CoreValueKey

```ts
export type CoreValueKey =
  | "core_motivation"
  | "value_priority"
  | "tradeoff_preference"
  | "responsibility_boundary"
  | "truth_integrity_norm"
  | "relationship_norm"
  | "growth_learning_norm"
  | "risk_safety_norm"
  | "resource_time_norm";
```

功能：CoreProfile 价值系统的固定 taxonomy；不是 MBTI、Big Five 或 Agentopia traits。

### 8.16 CoreValuePattern

```ts
export type PatternLifecycle = "candidate" | "active" | "mixed" | "needs_more_evidence" | "disabled";

export type CoreValuePattern = {
  id: string;
  workspaceId: string;
  personId: string;
  snapshotId: string;
  valueKey: CoreValueKey;
  statement: string;
  behavioralImplications: string[];
  tradeoff?: {
    preferredSide: string;
    deprioritizedSide?: string;
    situation: string;
  };
  motivation?: string;
  scope?: ObservationScope;
  limits: string[];
  supportingObservationIds: string[];
  counterObservationIds: string[];
  evidenceSummary: EvidenceSupportSummary;
  lifecycle: PatternLifecycle;
  createdAt: ISODateTimeString;
};
```

功能：CoreProfile 中 evidence-backed 核心价值、动机、取舍、边界和 limits 的结构化 pattern。

### 8.17 CoreProfile

```ts
export type CoreProfile = {
  id: string;
  workspaceId: string;
  personId: string;
  snapshotId: string;
  identityFacts: IdentityFact[];
  valueSystem: Partial<Record<CoreValueKey, CoreValuePattern[]>>;
  generatedAt: ISODateTimeString;
};
```

`generatedAt` 表示 read model 被系统组装出来的时间，不表示原始消息发生时间。CoreProfile 不保存外貌、健康、收入、资产、skills/talents 数值、fulfillment/vitality、MBTI、Big Five 或 Agentopia traits 分数。

### 8.18 AggregatedPersonaPattern

```ts
export type AggregatedPersonaPattern = {
  id: string;
  workspaceId: string;
  personId: string;
  snapshotId: string;
  patternKey: PersonaPatternKey;
  summary: string;
  observationIds: string[];
  scope?: ObservationScope;
  evidenceSummary: EvidenceSupportSummary;
  lifecycle: PatternLifecycle;
  createdAt: ISODateTimeString;
};
```

功能：非 Core domain 的跨窗口聚合结果，用于 Dialogue / Decision / Relationship / Topic。

### 8.19 PersonaPatternKey

```ts
export type PersonaDomain = "core" | "dialogue" | "decision" | "relationship" | "topic";

export type PersonaPatternKey =
  | { domain: "core"; key: CoreValueKey }
  | { domain: "dialogue"; key: DialogueDimension }
  | { domain: "decision"; key: DecisionDimension }
  | { domain: "relationship"; key: RelationshipDimension }
  | { domain: "topic"; key: TopicMemoryDimension };
```

功能：领域与固定 key 的 discriminated union；替代自由字符串 dimension。

### 8.20 DialogueProfile

```ts
export type DialogueDimension =
  | "directness"
  | "hedging"
  | "warmth"
  | "supportiveness"
  | "boundary"
  | "initiative"
  | "conflict_style"
  | "repair_style"
  | "evidence_orientation"
  | "emotional_disclosure"
  | "memory_usage";

export type DialogueProfile = {
  personId: string;
  snapshotId: string;
  patterns: Record<DialogueDimension, AggregatedPersonaPattern[]>;
  generatedAt: ISODateTimeString;
};
```

功能：表达方式、语气、边界、修复、证据倾向等对话模式 read model。

### 8.21 DecisionProfile

```ts
export type DecisionDimension =
  | "problem_framing"
  | "decision_criteria"
  | "evidence_threshold"
  | "risk_handling"
  | "uncertainty_handling"
  | "tradeoff_style"
  | "responsibility_boundary"
  | "time_horizon"
  | "stakeholder_consideration"
  | "action_orientation";

export type DecisionProfile = {
  personId: string;
  snapshotId: string;
  patterns: Record<DecisionDimension, AggregatedPersonaPattern[]>;
  generatedAt: ISODateTimeString;
};
```

功能：问题框架、判断标准、证据阈值、风险、取舍、责任边界等判断模式 read model。

### 8.22 RelationshipMemory

```ts
export type RelationshipDimension =
  | "attitude"
  | "trust"
  | "closeness"
  | "role_expectation"
  | "interaction_pattern"
  | "conflict_repair"
  | "stage_change";

export type RelationshipMemory = {
  ownerPersonId: string;
  counterpartPersonId: string;
  snapshotId: string;
  patterns: Record<RelationshipDimension, AggregatedPersonaPattern[]>;
  generatedAt: ISODateTimeString;
};
```

功能：ownerPersonId -> counterpartPersonId 的有向关系记忆。A->B 与 B->A 可不同。

### 8.23 TopicMemory

```ts
export type TopicMemoryDimension =
  | "stance"
  | "preference"
  | "recurring_concern"
  | "risk_boundary"
  | "relevant_experience";

export type TopicMemory = {
  personId: string;
  snapshotId: string;
  topicId: string;
  normalizedTopic: string;
  originalTopicLabels: string[];
  patterns: Record<TopicMemoryDimension, AggregatedPersonaPattern[]>;
  generatedAt: ISODateTimeString;
};
```

功能：personId + normalizedTopic 下的主题记忆。

### 8.24 EvidenceGap

```ts
export type EvidenceGap = {
  id: string;
  workspaceId: string;
  personId?: string;
  snapshotId?: string;
  answerTraceId?: string;
  gapType: "no_relevant_observation" | "conflicting_evidence" | "insufficient_context" | "needs_cross_window_support" | "missing_recent_information";
  description: string;
  relatedPatternKeys?: PersonaPatternKey[];
  createdAt: ISODateTimeString;
};
```

功能：记录当前 snapshot / answer 中证据不足、冲突、上下文缺失或缺少跨窗口支持的边界。

### 8.25 PersonaSnapshot

```ts
export type PersonaSnapshot = {
  id: string;
  workspaceId: string;
  commitId: string;
  personId: string;
  coreProfile: CoreProfile;
  dialogueProfile: DialogueProfile;
  decisionProfile: DecisionProfile;
  relationshipMemories: RelationshipMemory[];
  topicMemories: TopicMemory[];
  evidenceGaps: EvidenceGap[];
  dynamicContext?: [];
  generatedAt: ISODateTimeString;
};
```

功能：某 commit 下某 person 的完整逻辑镜像。P0 dynamicContext 为空。

### 8.26 PersonaRepositoryCommit

```ts
export type SourceManifest = {
  sourceDocumentIds: string[];
  sourceHashes: string[];
};

export type PipelineManifest = {
  parserVersion: string;
  windowPolicyVersion: string;
  extractorSchemaVersions: Record<PersonaDomain, string>;
  aggregationPolicyVersion: string;
  providerModelRef?: string;
};

export type PersonaSnapshotRef = {
  personId: string;
  snapshotId: string;
};

export type SnapshotChangeSummary = {
  changedPersonIds: string[];
  addedPatternCount: number;
  disabledPatternCount: number;
  changedIdentityFactCount: number;
  evidenceGapCount: number;
};

export type PersonaRepositoryCommit = {
  id: string;
  workspaceId: string;
  commitNumber: number;
  commitHash: string;
  parentCommitId?: string;
  trigger: "source_merge" | "user_correction" | "pattern_disable" | "restore" | "no_change";
  sourceManifest: SourceManifest;
  pipelineManifest: PipelineManifest;
  affectedPersonIds: string[];
  snapshotRefs: PersonaSnapshotRef[];
  changeSummary: SnapshotChangeSummary;
  createdAt: ISODateTimeString;
};
```

功能：workspace 级不可变 commit，记录 trigger、sourceManifest、pipelineManifest、snapshotRefs 和 changeSummary。

### 8.27 PersonaHead

```ts
export type PersonaHead = {
  workspaceId: string;
  activeCommitId?: string;
  activeCommitNumber?: number;
  updatedAt: ISODateTimeString;
};
```

功能：workspace 当前 active commit 指针。只有 commit 原子完成后移动。

### 8.28 PersonaDocument

```ts
export type PersonaDocument = {
  workspaceId: string;
  personId: string;
  personaCommitId: string;
  commitNumber: number;
  coreProfile: CoreProfile;
  dialogueProfile: DialogueProfile;
  decisionProfile: DecisionProfile;
  relationshipMemories: RelationshipMemory[];
  topicMemories: TopicMemory[];
  evidenceGaps: EvidenceGap[];
  dynamicContext?: [];
  generatedAt: ISODateTimeString;
};
```

功能：面向 UI / Answer / Export 的五域 read model，按 personId + personaCommitId 组装。

### 8.29 PersonaAnswer / AnswerTrace

```ts
export type PersonaAnswerMode = "direct" | "applied" | "bounded" | "no_answer";

export type AnswerTrace = {
  id: string;
  workspaceId: string;
  personaCommitId: string;
  lensId?: string;
  retrievedPatternIds: string[];
  retrievedEvidenceRefIds: string[];
  evidenceGapIds: string[];
  boundaryNotes: string[];
  createdAt: ISODateTimeString;
};

export type PersonaAnswer = {
  id: string;
  workspaceId: string;
  personId: string;
  personaCommitId: string;
  question: string;
  answer: string;
  mode: PersonaAnswerMode;
  traceId: string;
  generatedAt: ISODateTimeString;
};
```

功能：保存基于指定 Persona commit 的回答、retrieval context、answer mode、evidence gaps 和 trace。普通 answer query 默认不写长期记忆。

### 8.30 NumericContentGuardPolicy

```ts
export type NumericContentGuardPolicy = {
  forbidModelGeneratedNumbersIn:
    | "candidate_claim"
    | "pattern_statement"
    | "pattern_summary"
    | "behavioral_implications"
    | "answer_text";
  allowedNumbers:
    | "numbers_verbatim_in_quote"
    | "system_computed_evidence_counts"
    | "system_computed_timestamps"
    | "commit_number"
    | "source_span"
    | "token_cost_metrics";
};
```

功能：规定哪些自然语言字段禁止模型生成数字、频率、长期/近期判断，以及哪些系统计算数字允许出现。

---

## 9. Provider 输出合同

### 9.1 通用约束

- provider 输出必须使用领域专属 JSON Schema，且 `additionalProperties: false`。
- CandidateObservation 只允许 `claim`、`evidence`、`counterEvidence`、`scopeHints`。
- provider 不得输出 `confidence`、`stability`、`timeScope`、自由 `dimension`、`subjectPersonId`、`status`、模型生成 id。
- provider 不得引用 window 外 message。
- provider 不得编造 message id 或改写 quote。
- provider 不得根据语言风格推断姓名、性别、年龄、职业、组织等身份事实。
- provider 不得把关系中的表现直接写成全局人格。
- provider 不得把主题立场直接写成全局价值。

### 9.2 Numeric Content Guard

拒绝样例：

```text
他 80% 情况下会优先证据。
他长期稳定地重视边界。
他经常选择关系修复。
可信度很高。
几乎总是会拒绝风险。
```

允许样例：

```text
用户原话：“预算 500 以内。”
系统统计：“3 个独立证据组，2 份 source document。”
commitNumber: 12。
firstObservedAt / lastObservedAt。
```

---

## 10. CoreProfile v8 规则

### 10.1 CoreProfile 组成

CoreProfile 只包含：

```ts
identityFacts: IdentityFact[];
valueSystem: Partial<Record<CoreValueKey, CoreValuePattern[]>>;
```

### 10.2 IdentityFact 规则

- IdentityFact 的事实来源只能是 EvidenceRef。
- 用户确认、用户纠错、binding statement 都必须先进入 canonical conversation。
- speaker label 只能生成 candidate，不能自动 confirmed。
- source metadata 不能直接成为 identity source。
- 不允许 `source: { type: "user_confirmed" }` 这种混合 source union。
- 不允许根据语言风格推断身份事实。

### 10.3 CoreValuePattern 激活策略

```ts
export type CoreValueActivationPolicy = {
  minDistinctEvidenceCount: 2;
  minSourceDocumentCount?: 1;
  requireCrossContextForGlobal: boolean;
  allowSingleSourceIfMultipleIndependentWindows: boolean;
  requireNoUnresolvedCounterEvidenceForActive: boolean;
};
```

规则：

1. 单个 Evidence Window 只能产生 `valueObservations`，不能直接产生 active `CoreValuePattern`。
2. 至少两个独立证据组才能进入 `valueSystem`。
3. 如果证据只来自单一主题、单一关系或单一场景，必须写入 `scope`，不得全局化。
4. 有反向证据时 lifecycle 为 `mixed` 或 `needs_more_evidence`。
5. 价值总结只能基于 validated observations，不得自行补充长期性、频率或强确定性判断。
6. 没有明确 tradeoff 时不得编造 tradeoff。
7. 没有明确 motivation 时不得编造 motivation。
8. `limits` 必填，至少说明适用边界或证据不足边界。

---

## 11. 模块行为总结

### 11.1 Ingestion 模块

职责：把任何可进入长期记忆的用户输入变成 canonical conversation evidence，而不是直接更新 Persona。

输入：飞书 `.txt`、标准 JSONL、身份绑定说明、用户纠错、用户补充说明。

行为：

- 飞书 `.txt` 转换为 canonical JSONL。
- JSONL 每行通过 schema validation。
- 每条 message 必须有 `message_id`、`timestamp`、`speaker`、`text`、`reply_to`。
- 用户纠错写成 canonical message，不走 out-of-band patch。
- 生成 SourceDocument、CanonicalTimelineMessage、source speaker 派生信息、Import Quality Report。
- 可生成 identity candidate，但不能直接 confirmed。
- 不生成 CoreValuePattern，不生成 AggregatedPersonaPattern，不移动 PersonaHead。

### 11.2 Reflection 模块

职责：在 Evidence Window 中产生局部候选观察，不直接写长期 Persona。

行为：

- EvidenceWindowBuilder 基于 reply graph、时间间隔、参与者变化、消息数和 token 数构建窗口。
- Orchestrator 按 Analysis Lens 和五域 schema 调用 extractor。
- Core Extractor 输出 `identityFactCandidates` 与 `valueObservations`。
- Dialogue / Decision / Relationship / Topic Extractor 输出各自 schema path 下的 CandidateObservation。
- 每个 observation 必须引用 messageId 和 quote。
- 没有信号返回 `no_signal`。
- 上下文不足返回 `insufficient_context`。
- 单窗口只能说“在这个窗口中观察到”，不能说“这个人长期就是”。
- 不返回 confidence、stability、timeScope。
- 不在字符串里生成非原文数字、频率、长期/近期判断。
- 不创建 commit。

### 11.3 Critic 模块

职责：在任何内容进入正式 memory 之前拦截 unsupported、overgeneralized、wrong-source、wrong-bucket 和 numeric hallucination。

Critic 类型：

1. Schema Critic：拒绝未知字段、自由 dimension、confidence / stability / timeScope、模型生成 id / status / subjectPersonId。
2. Evidence Critic：验证 messageId、quote、window membership、source span 和 dedupe group。
3. Identity Critic：确保 IdentityFact 的 assertion / confirmation 都来自 EvidenceRef。
4. CoreValue Critic：阻止单窗口激活 CoreValuePattern，保留 scope、limits、counter evidence。
5. Numeric Content Critic：拒绝 claim / statement / summary / answer 中的非原文数字、频率或伪稳定性表达。
6. Domain Boundary Critic：阻止关系表现全局化、主题立场全局化、第三方评价污染被评价者 CoreProfile。
7. Answer Critic：要求回答 pin `personaCommitId`，不得把 lifecycle 翻译成概率；证据不足时输出 bounded 或 no_answer。

### 11.4 Storage 模块

职责：只保存通过 Critic 的证据、观察、模式和不可变快照。

行为：

- 保存 raw source hash、canonical messages、source spans。
- 保存 provider raw output，但标记为候选，不等于事实。
- 通过 quote validation 后创建 EvidenceRef。
- 通过 evidence validation 后创建 ObservationRecord。
- 写 PersonEvidenceIndex。
- Core domain 聚合为 CoreValuePattern。
- 非 Core domain 聚合为 AggregatedPersonaPattern。
- IdentityFact 只从 EvidenceRef 生成或确认。
- 每次 source merge / correction / restore 都生成 PersonaRepositoryCommit。
- PersonaSnapshot 是逻辑完整镜像，历史不可修改。
- PersonaHead 只在 commit 原子完成后移动。
- 用户纠错不会改历史对象，只会生成新 commit，并影响新 snapshot 的 active view。
- 普通 answer query 默认不更新长期记忆；只有用户明确作为纠错或补充材料提交时，才进入 ingestion -> reflection -> critic -> storage。

---

## 12. 产品质量指标

| 指标 | 目标 | 说明 |
|---|---:|---|
| Import Success Rate | >= 95% | 合法 JSONL / 可解析飞书文件成功进入 staged 状态。 |
| JSONL Schema Pass Rate | 100% for accepted files | 被 accepted 的 JSONL 每行通过 schema validation。 |
| Binding Completion Rate | >= 95% for target speakers | 进入 extraction 的目标 speaker 必须已绑定或显式 unknown/ignore。 |
| Provider Schema Compliance | 100% for persisted outputs | 未通过 schema 的 provider output 不得进入 ObservationRecord。 |
| Forbidden Field Rejection | 100% | 出现 confidence / stability / free dimension 等字段必须拒绝。 |
| Numeric Guard Compliance | 100% on contract fixtures | 模型生成伪数字、频率、长期/近期判断必须被拒绝。 |
| Evidence Quote Precision | >= 99% | EvidenceRef quote 可匹配 canonical message。 |
| Bucket Accuracy | tracked by fixtures | 领域分类按固定 schema path 回归评估。 |
| Duplicate Evidence Inflation | 0 known violations | 重叠窗口同一 source span 不重复计为独立证据。 |
| Identity Evidence Compliance | 100% | IdentityFact assertion / confirmation 都有 EvidenceRef。 |
| CoreValue Activation Precision | tracked by fixtures | 单窗口或单场景证据不得激活全局 CoreValue。 |
| Commit Atomicity Failure | 0 | snapshot build 失败不得移动 PersonaHead。 |
| Commit Reproducibility | deterministic fixtures pass | 同一输入和 pipeline manifest 产生一致 commit hash。 |
| Answer Commit Coverage | 100% | 每个 Persona-grounded Answer 必须 pin personaCommitId。 |
| Unsupported Answer Claim Rate | 0 on audit fixtures | 回答不得使用没有 Persona evidence 支持的强断言。 |
| Answer Boundedness Rate | tracked | 证据不足时必须 bounded / no_answer。 |

---

## 13. Roadmap

| Phase | 模块 | 交付结果 | Gate |
|---|---|---|---|
| Phase 0 | Contracts freeze | 30 个 P0 DTO、Provider schemas、Numeric Guard、IdentityPolicy 定稿。 | contract tests pass。 |
| Phase 1 | Import & Canonical Timeline | 飞书 adapter、JSONL validator、SourceDocument、CanonicalTimelineMessage、Import Quality UI。 | import metrics pass。 |
| Phase 2 | Person Registry & Lens | PersonEntity、SpeakerPersonBinding、AnalysisLens、binding UI。 | unconfirmed speaker block pass。 |
| Phase 3 | Evidence Window & Extraction | EvidenceWindowBuilder、五域 provider output、raw output audit。 | schema compliance pass。 |
| Phase 4 | Critic & Evidence Validation | Schema/Evidence/Numeric/Identity/Domain Critic、EvidenceRef、ObservationRecord。 | quote precision gate。 |
| Phase 5 | Aggregation & CoreProfile v8 | CoreValuePattern、IdentityFact、AggregatedPersonaPattern、EvidenceSupportSummary。 | core activation fixtures pass。 |
| Phase 6 | Snapshot Commit | PersonaSnapshot、PersonaRepositoryCommit、PersonaHead、restore commit。 | atomicity and reproducibility pass。 |
| Phase 7 | PersonaDocument & UI | Persona Profile、Evidence Drawer、Version History。 | read reproducibility pass。 |
| Phase 8 | Persona-grounded Answer | Answer Retrieval、AnswerTrace、Answer Critic、bounded/no_answer policy。 | answer commit coverage 100%。 |
| Phase 9 | `/test` Audit & Eval | import/window/provider/validation/aggregation/commit/answer trace audit。 | audit fixtures pass。 |
| Phase 10 | P0 hardening | cost/latency/token metrics、export、workspace purge、retention policy。 | release candidate。 |
| P1-A | Semantic Episode | 多窗口派生事件。 | P0 ObservationRecord stable。 |
| P1-B | DynamicContext | 近期状态只影响当前回答。 | Answer boundary stable。 |
| P1-C | DerivedPersonalityView | MBTI / Agentopia traits 实验派生视图。 | Five-domain coverage sufficient。 |
| P1-D | Selective Source Replay | 中间 source 排除与重放。 | Commit manifest mature。 |
| P1-E | Time-split Eval | 前段构建 Persona、后段评估 judgment transfer。 | Stable eval dataset。 |

---

## 14. 技术栈

P0 不扩张技术栈：

```text
Node.js >=25
pnpm 10.14.0
Docker / Docker Compose
PostgreSQL
Redis
TEXT_BASE_URL
TEXT_ENDPOINT_ID
TEXT_API_KEY
```

P0 不新增：vector DB、graph DB、simulation engine、complex compliance subsystem、RL / reward training pipeline、separate environment model service。

---

## 15. 建议目录结构

```text
apps/api/
  routes/import.ts
  routes/person-registry.ts
  routes/speaker-bindings.ts
  routes/analysis-lenses.ts
  routes/evidence-windows.ts
  routes/window-extractions.ts
  routes/observation-validation.ts
  routes/evidence-index.ts
  routes/core-profile.ts
  routes/dialogue-profile.ts
  routes/decision-profile.ts
  routes/relationship-memory.ts
  routes/topic-memory.ts
  routes/persona-corrections.ts
  routes/workspace-purge.ts
  routes/persona-commits.ts
  routes/persona-snapshots.ts
  routes/persona-head.ts
  routes/persona-document.ts
  routes/persona-answer.ts
  routes/persona-eval.ts

apps/web/
  workspace/import/
  workspace/import-quality/
  workspace/person-registry/
  workspace/speaker-binding/
  workspace/analysis-lens/
  workspace/persona-profile/
  workspace/persona-versions/
  workspace/persona-answer/
  test/evidence-window-audit/
  test/observation-audit/
  test/persona-commit-audit/
  test/persona-audit/

apps/worker/
  jobs/import-normalization.ts
  jobs/evidence-window-build.ts
  jobs/window-extraction-orchestration.ts
  jobs/core-profile-window-extraction.ts
  jobs/dialogue-profile-window-extraction.ts
  jobs/decision-profile-window-extraction.ts
  jobs/relationship-memory-window-extraction.ts
  jobs/topic-memory-window-extraction.ts
  jobs/observation-validation.ts
  jobs/person-evidence-indexing.ts
  jobs/cross-window-aggregation.ts
  jobs/core-value-aggregation.ts
  jobs/persona-snapshot-build.ts
  jobs/persona-commit.ts
  jobs/persona-document-build.ts
  jobs/evaluation.ts

packages/ai/
  prompts/core-profile-window-extraction.ts
  prompts/core-value-summary.ts
  prompts/dialogue-profile-window-extraction.ts
  prompts/decision-profile-window-extraction.ts
  prompts/relationship-memory-window-extraction.ts
  prompts/topic-memory-window-extraction.ts
  prompts/persona-grounded-answer.ts
  prompts/correction-guidance.ts
  schemas/core-window-output.ts
  schemas/dialogue-window-output.ts
  schemas/decision-window-output.ts
  schemas/relationship-window-output.ts
  schemas/topic-window-output.ts
  fixtures/candidate-observations/
  fixtures/evidence-validation/
  fixtures/snapshot-commits/

packages/contracts/
  source-document.ts
  canonical-message.ts
  person-entity.ts
  speaker-person-binding.ts
  analysis-lens.ts
  evidence-window.ts
  candidate-observation.ts
  provider-window-output.ts
  evidence-ref.ts
  observation-record.ts
  person-evidence-index.ts
  evidence-support-summary.ts
  identity-fact.ts
  core-value-key.ts
  core-value-pattern.ts
  core-profile.ts
  aggregated-persona-pattern.ts
  persona-pattern-key.ts
  dialogue-profile.ts
  decision-profile.ts
  relationship-memory.ts
  topic-memory.ts
  evidence-gap.ts
  persona-snapshot.ts
  persona-repository-commit.ts
  persona-head.ts
  persona-document.ts
  persona-answer.ts
  numeric-content-guard.ts

packages/persona-core/
  identity-policy/
  core-profile-policy/
  observation-validation/
  aggregation-policy/
  commit-policy/
  answer-policy/
```

P1-only modules should live under explicit `p1/` or `experimental/` paths so P0 build/test does not treat them as required deliverables.

---

## 16. 验收标准

### 16.1 输入与规范化

- JSONL 每一行必须通过 schema validation。
- 飞书 `.txt` 必须先转换为 canonical JSONL。
- 每条消息必须包含 `message_id`、`timestamp`、`speaker`、`text`、`reply_to`。
- `message_id` 在同一 source document 内唯一，并在重复导入时保持稳定。
- parser 不得依据语义猜测回复关系；无法确定时写入空数组并产生 warning。
- 下游模块只能消费 canonical timeline。

### 16.2 Person Registry、身份绑定与 Analysis Lens

- 同一人物在不同文档中可以通过用户确认绑定到同一 PersonEntity。
- 绑定支持已有 Person、新建 Person、unknown、ignore。
- alias suggestion 只作为建议；P0 禁止自动 merge。
- 未确认绑定的 source speaker 不得写入正式 Persona memory。
- perspective、target、context、excluded 仅为当前 Lens 角色。
- 记忆归属只按 personId。

### 16.3 CandidateObservation 合同

- provider 输出必须使用领域专属 JSON Schema。
- CandidateObservation 允许的核心字段仅包括 claim、evidence、counterEvidence、scopeHints。
- Schema 必须拒绝 confidence、stability、timeScope、dimension、subjectPersonId、status、模型生成 id。
- 每个 evidence item 必须包含输入中存在的 messageId 和精确 quote。
- quote 必须可以在对应 canonical message 中精确或经规定空白规范化后匹配。
- CandidateObservation 不得引用窗口外 message。
- 没有信号时返回 `no_signal`，不得生成占位 claim。
- 上下文不足时返回 `insufficient_context`。

### 16.4 IdentityFact

- IdentityFact 的 assertionEvidenceRefIds 必填。
- 用户确认必须进入 confirmationEvidenceRefIds。
- 用户纠错必须先写成 CanonicalInputMessage，再通过 EvidenceRef 进入 IdentityFact。
- 不存在 `source: user_confirmed`、`source: source_metadata`、`source: explicit_self_statement`。
- speaker label candidate 不得自动 confirmed。

### 16.5 CoreProfile

- CoreProfile = IdentityFact + CoreValuePattern。
- CoreValuePattern 至少需要多个独立证据组。
- 单关系、单主题、单场景证据必须保留 scope。
- 有反向证据时不得 active，除非 policy 明确允许并保留 counter evidence。
- CoreProfile 不保存外貌、健康、收入、资产、skills/talents 数值、fulfillment/vitality、MBTI、Big Five、Agentopia traits 分数。

### 16.6 Aggregation 与 lifecycle

- 聚合前必须按 dedupeKey 去重。
- EvidenceSupportSummary 只由系统计算。
- provider 不直接输出 lifecycle。
- `active` 表示当前 snapshot 可被产品使用，不表示心理学稳定真相。
- `mixed` 必须保留支持和反向观察。
- 新证据生成下一 snapshot，不覆盖父 snapshot。

### 16.7 Snapshot Commit

- 每次 source merge / user_correction / pattern_disable / restore / no_change 均可创建 commit。
- Commit 创建和 PersonaHead 更新必须在同一原子事务。
- 任一人物 snapshot 失败时不得移动 head。
- 历史 commit、snapshot、ObservationRecord 和 EvidenceRef 不得原地修改。
- 恢复旧版本时创建新的 restore commit。
- P0 只保持单一线性 head，不支持 branch、rebase、cherry-pick 或 history rewrite。

### 16.8 Answer

- Answer 必须 pin personaCommitId。
- Answer 不得把 lifecycle 翻译成概率。
- Answer 不得直接消费 CandidateObservation。
- 证据不足时输出 bounded 或 no_answer。
- transfer inference 必须写 boundary。
- 普通 answer query 默认不更新长期记忆。

---

## 17. 测试清单

### Contract Tests

1. Provider 输出 confidence / stability / timeScope -> reject。
2. Provider 输出自由 dimension -> reject。
3. CandidateObservation.claim 包含非 quote 来源的“80% / 三次 / 长期稳定 / 经常 / 总是” -> reject。
4. Quote mismatch -> reject，不创建 EvidenceRef。
5. Window 外 message 引用 -> reject。
6. IdentityFact 没有 EvidenceRef -> reject。
7. source metadata 直接 confirmed identity -> reject。
8. CoreValuePattern 单窗口 active -> reject。
9. Answer 无 personaCommitId -> reject。
10. Answer 把 lifecycle 翻译成可信度概率 -> reject。

### Integration Tests

1. 导入 -> binding -> lens -> window -> extraction -> validation -> aggregation -> commit -> PersonaDocument。
2. 用户纠错作为 canonical conversation message 进入 pipeline，并生成 correction commit。
3. Restore 旧 commit 生成新的 restore commit，历史 commit 不变。
4. 同一 source span 在重叠窗口中只计一个 distinct evidence。
5. P0 dynamicContext 为空，不影响 PersonaDocument generation。

### Audit Tests

1. `/test` 可展示 raw provider output、schema parse、forbidden field check。
2. Evidence Drawer 可追溯到 ObservationRecord、EvidenceRef、source span、quote。
3. Commit audit 可展示 parentCommitId、commitHash、sourceManifest、pipelineManifest、snapshotRefs。
4. Answer trace 可复现检索到的 pattern、evidence 和 EvidenceGap。

---

## 18. 最终产品行为总结

用户输入先被 Ingestion 变成 canonical conversation evidence；Reflection 只在局部窗口中提出候选观察；Critic 负责 schema、evidence、numeric、identity 和 domain boundary 校验；Storage 只把通过校验的内容写成 EvidenceRef、ObservationRecord、CoreValuePattern / AggregatedPersonaPattern，并通过不可变 Snapshot Commit 更新当前 Persona。

v8 的交付边界可以概括为：**P0 做 evidence-grounded persona memory，不做 numeric persona scoring，不做 life simulation，不做任意历史 rewrite；CoreProfile 保持窄而语义明确，所有数字都来自原文 quote 或系统可复算统计。**
