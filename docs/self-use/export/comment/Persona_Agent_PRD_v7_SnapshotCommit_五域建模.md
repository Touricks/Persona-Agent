# Persona Agent PRD v7：Evidence-grounded Persona Memory / Evidence Window + Candidate Observation + Snapshot Commit + 五域建模

> PRD 版本：2026-06-26  
> 文档类型：下一阶段产品需求设计  
> 基础文档：`Persona_Agent_PRD_v6_CandidateObservation_五域建模.md`、`Persona_Agent_PRD_v5_EvidenceWindow_五域建模.md`、`目标核心功能清单_重组版.md`、`Branch · Branch · 项目发展方向讨论.txt`  
> 设计依据：当前 `person-agent` 的 evidence-first 架构，以及 Agentopia 中“Profile + Social Relationships via Memory + Dynamic States + Context Management + Long-term Memory Files + Profile Update”的建模思想。  
> 核心边界：本 PRD 设计的是“从带时间戳的真实对话中抽取可审计 Persona”的产品，不设计临床人格诊断，不设计无限制人格扮演，不复刻 Agentopia 的完整社会、职业、经济或多智能体生活模拟。

## 本版本关键决策

1. **JSONL 是唯一 canonical input format**；飞书 `.txt` 只作为导入适配器。
2. **Source Speaker 只绑定到稳定的 PersonEntity**，不永久绑定为 `target_person / self / other`。
3. **分析角色由 Analysis Lens 决定**；同一个人物在不同 Lens 中可以是 target、context 或 perspective，但 Persona 始终归属于 `person_id`。
4. Persona 固定拆为五个领域模块：`CoreProfile`、`DialogueProfile`、`DecisionProfile`、`RelationshipMemory[]`、`TopicMemory[]`。
5. **窗口级 LLM 输出统一收窄为 `CandidateObservation`**。模型只返回局部 claim、精确 message id、原文 quote、可选反向证据和少量 scope hints。
6. **LLM 不返回数值 `confidence`、`stability` 或 `timeScope`。** P0 不把模型自报置信度作为事实。
7. **共享观察对象不包含自由字符串 `dimension`。**分类由五个领域各自的固定 JSON Schema 路径决定。
8. `subjectPersonId`、`domain`、`windowId`、source refs、去重键、时间范围和状态由编排层注入或根据证据派生。
9. 模型返回的 message id 和 quote 必须经过服务端原文匹配；验证通过后才生成 `EvidenceRef` 和 `ObservationRecord`。
10. 跨窗口聚合层生成 `AggregatedPersonaPattern`，展示真实的独立证据数量、来源文档数量、反向证据数量、首次观察时间和最近观察时间。
11. 聚合结果在单个快照内使用 `lifecycle`：`candidate`、`active`、`mixed`、`needs_more_evidence`、`disabled`。`active` 只表示当前快照允许产品使用，不表示心理学意义上的“稳定真相”。
12. **P0 的 CoreProfile 收窄为已确认身份事实和跨窗口全局价值模式。** Agentopia 启发的十维人格和 MBTI 派生展示移到 P1。
13. P0 不把语义 Episode 作为 Persona 抽取的硬前置条件；P0 使用确定性、可重放、可重叠的 Evidence Window。
14. 五个领域 Extractor 分别判断窗口对本领域是否有候选观察，可以返回 `ok`、`no_signal`、`not_applicable`、`needs_cross_window_support` 或 `insufficient_context`。
15. 重叠窗口只用于提高召回；相同 message/source span 在多个窗口出现时必须映射到同一独立证据组。
16. `PersonEvidenceIndex` 以 canonical message、Evidence Window、ObservationRecord 和已确认人物绑定为基础；P1 Semantic Episode 仅作为可选派生引用。
17. 语义 Episode 识别与 Episode Review 下放到 P1；Episode 可以重叠、多标签，不要求形成时间线唯一分区。
18. **P0 的变化可追溯改为不可变 Snapshot Commit，而不是细粒度可逆 patch。** 每份 source document 成功合并后，系统创建一个新的 workspace 级 Persona commit。
19. 每个 commit 具有单调递增的 `commitNumber`、内容哈希 `commitHash`、`parentCommitId`、source manifest、pipeline manifest 和完整的逻辑快照引用。
20. **历史 commit 和 snapshot 不原地修改。** 新文件、用户纠错、禁用或恢复旧版本都生成新 commit；当前可用状态由 `PersonaHead.activeCommitId` 指向。
21. P0 保持线性历史，不实现 branch、rebase、cherry-pick 或历史重写。恢复旧版本采用“生成新的 restore commit”，而不是修改旧 commit。
22. **P0 不承诺从历史中任意拆除一份已合并文档，同时无损保留其后的所有合并结果。** 选择性 source exclusion、replay 和 history rewrite 下放到 P1。
23. P0 隐私边界支持合并前丢弃、workspace 级完整删除、导出和保留策略；合并后的单文档精确 unlearning 不作为 P0 承诺。
24. Snapshot 在产品语义上是完整镜像；物理存储允许通过 copy-on-write、内容寻址和不可变块复用避免全量复制。

---

# 基础信息

## 提效形式

全栈 Web 应用与证据驱动 AI 工作流。

项目从当前 **Judgment Transfer Console MVP** 拓展为 **Evidence-grounded Persona Memory System**。系统接受飞书 `.txt` 或标准 JSONL 对话，生成 speaker-neutral canonical timeline；用户将源说话人绑定到稳定人物实体，选择本次分析视角；系统基于 时间间隔、参与者变化和窗口大小等确定性规则生成可重叠 Evidence Windows，再由五个领域模块分别抽取局部候选观察。

系统不要求 LLM 一次性输出完整人格对象，也不依赖模型自报置信度。LLM 的任务被限制为：

- 在给定局部窗口中描述可观察行为；
- 为观察引用精确 message id 和原文 quote；
- 在固定领域 Schema 中放入正确的候选桶；
- 在没有信号时返回 `no_signal`；
- 在上下文不足时返回 `insufficient_context`。

确定性系统负责：

- 人物身份和分析角色；
- 证据验证与 source-link；
- 领域 key 注入；
- 重叠证据去重；
- 真实时间范围；
- 跨窗口聚合；
- lifecycle；
- Snapshot Commit、版本历史与 active head；
- 回答使用边界。

最终产品不是输出一个单一人格标签，而是建立一个可追溯、可版本化、可纠错、可调用的 **Persona Document**。

## 项目名称

**Persona Agent：Dialogue-to-Persona Memory**

## 产品一句话

把带时间戳的真实对话转化为有原文证据的局部观察，再经跨窗口归并构建可审计的五域人物画像和长期记忆。

## 目标用户

| 用户类型 | 主要需求 |
|---|---|
| 自我反思用户 | 从长期聊天、复盘或访谈记录中理解自己的表达方式、判断模式和关系处理习惯。 |
| 学习他人判断方式的用户 | 基于导师、同事、合作伙伴等真实对话，学习对方如何判断、拒绝、推进问题和处理冲突。 |
| 团队协作用户 | 理解团队成员的沟通偏好、判断差异、关系模式和主题关注点。 |
| 研究与测试人员 | 审计候选观察是否有原文支撑，检查错误分类、过度归纳、关系污染、重复证据计数和回答边界。 |

## 核心目标

1. 稳定接收飞书 `.txt` 与 JSONL 两种输入，并统一为 canonical JSONL。
2. 生成 speaker-neutral、可回溯、包含 reply graph 的 canonical timeline。
3. 通过 Person Registry 与 Speaker Identity Binding 解决跨文件人物身份一致性。
4. 通过 Analysis Lens 将“人物身份”和“本次分析目标”分离。
5. 以确定性规则生成可重放、可重叠的 Evidence Windows，为五个领域模块提供局部上下文。
6. 让五个领域 Extractor 只输出可验证的 `CandidateObservation`，不输出模型自报置信度、长期稳定性或模糊时间标签。
7. 让各领域维度由固定 Schema 路径决定，避免自由字符串分类漂移。
8. 对模型引用的 message id 和 quote 做原文验证，并生成正式 `EvidenceRef`。
9. 建立 PersonEvidenceIndex，明确观察属于谁、来自哪个窗口、使用哪个领域 key、扮演什么 evidence role。
10. 通过跨窗口去重与聚合，将局部观察转换为 `AggregatedPersonaPattern`。
11. 用证据摘要和 lifecycle 管理模式，不把“模型觉得可信”包装成数值置信度。
12. 通过不可变 Snapshot Commit、反向证据和版本历史维护长期 Persona。
13. 提供普通用户可理解的画像页面和完整审计台。
14. 支持基于 Persona 的新问题回答，但严格遵守 evidence boundary。
15. 在 P1 中识别可重叠 Semantic Episodes，并实验性提供十维人格或 MBTI 派生视图。
16. 建立时间切分评估，验证前期 Persona 是否能解释后期真实行为。

## 产品设计原则

### 身份、画像与分析角色分离

- `PersonEntity` 回答“这个人是谁”。
- Persona模型回答“从对话中观察到了什么”。
- `AnalysisLens` 回答“这次要分析谁、从谁的视角分析、谁只是上下文”。
- `target_person` 不是永久身份，不决定记忆归属。

### 局部观察优先

- LLM 只对局部窗口生成候选观察。
- 候选观察必须描述当前窗口中可以直接看到的行为、表达或选择。
- 单个窗口不得输出“长期稳定”“这个人就是……”或绝对人格类型。
- 窗口中没有可用信息时，输出空 observations 和 `no_signal`。
- 窗口缺少必要前文时，输出 `insufficient_context`，不得自行补全。

### 结构合规不等于语义可信

- JSON Schema 可以保证字段、数组和枚举合法，但不能证明分类正确。
- 数值 `confidence` 不进入候选观察，也不在用户界面显示为可信百分比。
- `stability` 不由窗口级模型判断。
- “近期”“长期”“历史”等标签不写入事实模型；系统保存真实 timestamp，并在使用场景中动态派生。
- 分类准确性必须通过领域 fixture、人工标注和回归评估验证。

### 领域分类由 Schema 路径表达

- 通用 CandidateObservation 不含 `dimension: string`。
- Dialogue Extractor 只能写入 `DialogueDimension` 对应的字段。
- Decision Extractor 只能写入 `DecisionDimension` 对应的字段。
- Relationship Extractor 只能写入 `RelationshipDimension` 对应的字段。
- Topic Extractor 只能写入 `TopicMemoryDimension` 对应的字段。
- CoreProfile 的 global values 在 P0 不强制映射心理人格维度。
- 数据库存储可使用 discriminated `PersonaPatternKey`，但不能退化为无约束自由字符串。

### 证据优先

- 原始 source document 是事实源。
- canonical timeline 是证据标准化层。
- Evidence Window 是 P0 的局部上下文容器，不是语义事件真相。
- CandidateObservation 是模型提议，不是正式证据对象。
- 服务端验证后生成 ObservationRecord、EvidenceRef 和 PersonEvidenceIndex。
- AggregatedPersonaPattern 是跨窗口归并结果，不是心理诊断。
- Persona Document 不能覆盖或改写原始证据。

### 不把切分做成单点故障

- P0 不要求模型对整条时间线给出唯一 Episode 边界。
- Evidence Window 主要由确定性规则生成，并保留前后重叠上下文。
- 五个领域模块各自判断窗口对本领域是否有观察，不能由统一布尔值裁决“是否可分析”。
- 某个窗口对一个领域返回 `no_signal`，不影响其他领域。
- P1 Semantic Episode 的识别失败不得使已经验证的 P0 ObservationRecord 失效。

### 快照版本优先，而非可逆拆除

- “变化可追溯”在 P0 中定义为：能够知道某次文件合并或纠错产生了哪个版本，并能够再次读取、比较和恢复该版本。
- P0 不把“可追溯”解释为：可以低成本从任意历史状态中减去一份文档，并自动修复所有后续聚合结果。
- 每份 source document 成功合并后创建一个不可变 `PersonaRepositoryCommit`；即使没有产生新模式，也可以创建 `no_change` commit，记录该文件已被处理。
- 每个 commit 引用一个完整的逻辑 workspace Persona 状态；物理实现可以复用未变化的 person snapshot 和领域块。
- 新文件、纠错、禁用和恢复旧状态都生成新 commit；历史 commit 不被原地改写。
- 当前产品状态由 `PersonaHead.activeCommitId` 指向。恢复旧版本时，系统创建一个新的 restore commit，使历史保持线性且可审计。
- P0 支持版本列表、版本预览、相邻版本摘要和恢复；详细语义 diff 可以放到 P1。
- P0 不实现任意 source 的 selective unmerge、自动依赖失效链或后续 commit 重放。
- 如果要移除最近一次文件合并，可以恢复到其父 commit；如果要移除中间文件但保留后续文件，需要 P1 的 branch/replay/history rewrite。
- 隐私上的精确 source unlearning 与产品上的版本回退不是同一件事。P0 对合并后数据提供 workspace 级完整删除，不承诺单文档历史清洗。

示例：

```text
v1 = A
v2 = A + B
v3 = A + B + C
```

- C 是最近一次错误导入：从 v3 恢复 v2，系统创建新的 v4；v3 仍保留在历史中。
- B 位于历史中间，同时希望保留 C：不能简单恢复 v1 或 v2，需要从 v1 建立新分支并重放 C，属于 P1。
- 无论恢复到哪个状态，都不等同于删除历史数据；隐私清除必须执行完整 purge 或后续 history rewrite。

---

# 功能说明

## 目标核心功能清单

> 组织方式：**输入与身份层 → 证据窗口与候选观察层 → Persona 领域建模层 → 聚合与文档层 → 用户使用与治理层**。  
> Persona 领域固定拆为五个模块：**核心画像、对话画像、决策画像、关系记忆、主题记忆**。  
> P0 的 provider 输出对象是 `CandidateObservation`，系统持久化对象是 `ObservationRecord`，跨窗口结果是 `AggregatedPersonaPattern`。

### P0：输入与身份层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-01 | P0 | 对话数据导入与标准格式转换 | 支持飞书 `.txt` 与 JSONL 两种输入。JSONL 是系统唯一 canonical input format；飞书 `.txt` 仅作为导入适配器，必须先转换为 canonical JSONL。每条消息必须包含 `message_id`、`timestamp`、`speaker`、`text`、`reply_to`。下游模块不得直接消费飞书原始文本。 |
| P0-02 | P0 | 源说话人识别与时间线规范化 | 从 canonical JSONL 中识别 `SourceSpeaker`，生成 speaker-neutral canonical timeline，并保留消息顺序、时间戳、原始 speaker label、reply graph、source span 和 parser 质量信息。此阶段不判断真实身份，也不分配 `target/self/other`。 |
| P0-03 | P0 | 导入质量报告 | 展示 speaker 数量及样例、timestamp 覆盖率、重复或乱序消息、低质量片段、`reply_to` 失败、疑似系统消息和不可分析内容。导入质量不足时允许用户修正、重新解析或中止后续流程。 |
| P0-04 | P0 | 人物注册表 | Workspace 内维护稳定的 `PersonEntity`，至少包含 `person_id`、canonical name、aliases、person type 和 created/updated metadata。所有画像、关系记忆、主题记忆和证据归属均绑定到 `person_id`，不绑定到源 speaker label。 |
| P0-05 | P0 | 说话人身份绑定 | 用户将每个 `SourceSpeaker` 绑定到已有 `PersonEntity`、创建新人物、标记 unknown 或 ignore。系统可根据 alias 和历史绑定给出候选建议，但不得仅凭 LLM 推测自动合并真实人物。该模块只回答“这个 speaker 是谁”。 |
| P0-06 | P0 | 分析视角选择 | 用户在身份绑定后选择当前分析视角，包括 `perspective_person_id`、一个或多个 `target_person_ids`、`context_person_ids` 和 `excluded_person_ids`。分析角色只对当前 lens 有效，不改变人物永久身份，也不决定记忆归属。 |

### P0：证据窗口与候选观察层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-07 | P0 | Persona 领域合同与候选观察协议 | 定义 `CoreProfile`、`DialogueProfile`、`DecisionProfile`、`RelationshipMemory[]`、`TopicMemory[]` 五类领域对象，以及各领域独立的固定维度或分类 Schema。统一定义窗口级 `CandidateObservation`：LLM 只返回局部 claim、支持或反向 evidence 的 message ids、原文 quote 和可选 scope hints。`subjectPersonId`、domain、domain key、window id、source refs、去重键、时间范围和状态由系统注入或派生。CandidateObservation 不包含模型自报 `confidence`、`stability`、`timeScope` 或自由字符串 `dimension`。 |
| P0-08 | P0 | 证据窗口生成 | 基于 `reply_to`、时间间隔、参与者变化、最大消息数和最大 token 数确定性规则，将 canonical timeline 生成 `EvidenceWindow`。优先保持明确 reply thread；|
| P0-09 | P0 | 窗口级模块抽取编排 | 将每个 Evidence Window 按 Analysis Lens 分发给五个领域 Extractor。每个 Extractor 使用领域专属 JSON Schema 返回固定字段中的 `CandidateObservation[]`，并可返回 `ok`、`no_signal`、`not_applicable`、`needs_cross_window_support` 或 `insufficient_context`。编排层负责注入人物和窗口上下文、调用重试、trace、禁止字段校验和幂等缓存；不设置先行的统一“可分析性模型”。 |
| P0-10 | P0 | 候选证据验证与人物证据索引 | 对每个 CandidateObservation 的 message id 和 quote 做精确原文匹配，生成 `EvidenceRef`,记录当前判断的来源文档 |

### P0：Persona 领域建模层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-11 | P0 | 核心画像建模 | P0 CoreProfile 只包含 `identityFacts` 和 `globalValuePatterns`。全局价值模式必须由多个独立证据组支持，并由跨窗口聚合层生成。参考 Agentopia 十维人格 |
| P0-12 | P0 | 对话画像建模 | Dialogue Extractor 在固定 `DialogueDimension` Schema 下返回观察，例如 directness、hedging、warmth、supportiveness、boundary、initiative、conflict style、repair style、evidence orientation、emotional disclosure、memory usage。维度由 JSON 字段位置确定 |
| P0-13 | P0 | 决策画像建模 | Decision Extractor 在固定 `DecisionDimension` Schema 下返回观察，例如 problem framing、decision criteria、evidence threshold、risk handling、uncertainty handling、tradeoff style、responsibility boundary、time horizon、stakeholder consideration、action orientation|
| P0-14 | P0 | 关系记忆建模 | Relationship Extractor 只分析至少包含两个已确认人物的窗口，维护 `ownerPersonId -> counterpartPersonId` 的有向关系观察。固定 `RelationshipDimension` 包括 attitude、trust、closeness、role expectation、interaction pattern、conflict/repair 和 stage change。第三方评价优先写入评价者对被评价者的关系记忆，不直接写成被评价者人格事实。 |
| P0-15 | P0 | 主题记忆建模 | Topic Extractor 对明确主题下的表达或选择生成观察，按 `person_id + normalized_topic` 维护。固定 `TopicMemoryDimension` 包括 stance、preference、recurring concern、risk boundary 和 relevant experience。单个主题中的观察不得自动提升为全局 DecisionProfile 或 CoreProfile。 |

### P0：聚合、快照与文档层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-16 | P0 | 跨窗口聚合 | 接收当前 source document 产生的 validated `ObservationRecord`，执行 overlap deduplication，并在当前 active snapshot 的基础上按 typed pattern key、人物、scope 和证据角色生成下一状态候选。系统产生 `AggregatedPersonaPattern`、证据摘要和 lifecycle；该过程只生成 next-state candidate，不修改历史 snapshot。 |
| P0-17 | P0 | Persona 快照提交与版本管理 | 每份 source document 成功完成抽取与聚合后，原子创建 workspace 级 `PersonaRepositoryCommit`。Commit 包含 `commitNumber`、`commitHash`、`parentCommitId`、trigger、source manifest、pipeline manifest、受影响人物和完整逻辑 snapshot manifest；随后更新 `PersonaHead`。失败流程不得移动 head。P0 同时提供基础版本列表、commit metadata 预览和“恢复此版本”操作；用户纠错、禁用和恢复旧版本均创建新 commit。 |
| P0-18 | P0 | 人物画像读取文档组装 | 从指定 commit 的 person snapshot 组装 `CoreProfile`、`DialogueProfile`、`DecisionProfile`、`RelationshipMemory[]`、`TopicMemory[]`，形成 `PersonaDocument`。该模块不生成新的观察或模式。 |

### P0：用户使用与治理层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-19 | P0 | 人格画像页面 | 面向普通用户展示五域画像，并显示当前 `commitNumber`。每个模式显示自然语言总结、独立证据数量、来源文档数量、首次/最近观察时间、反向证据数量和适用范围。P0 不显示未经校准的数值置信度。 |
| P0-20 | P0 | 证据展开面板 | 用户点击任意模式或记忆时，可查看当前 commit 中引用的 ObservationRecord、支持与反向 EvidenceRef、Evidence Window、source document、source span、quote、去重证据组和 lifecycle。历史 commit 必须仍可按其 snapshot 内容读取。 |
| P0-21 | P0 | 基于人格记忆的回答 | 用户提交问题时，系统固定使用一个明确的 `personaCommitId` 和当前 Analysis Lens 检索五域模式与 evidence gaps，生成回答。回答 trace 需要记录 persona commit id，保证后续测试复现可行性。
| P0-22 | P0 | 证据缺口处理 | 任一 Extractor、验证、聚合或回答流程在没有相关观察、证据冲突、上下文截断、缺少跨窗口支持或缺少近期信息时，可生成 `EvidenceGap`，返回null |
| P0-23 | P0 | 人格审计测试台 | 测试台展示会话提交后系统的处理状态： source documents、bindings、Analysis Lens、Evidence Windows、provider raw output、CandidateObservation、证据验证、ObservationRecord、聚合结果、commit history、snapshot manifest、head 变化和 answer trace|
| P0-24 | P0 | 隐私、同意与保留边界 | 导入前提示数据权利和同意要求；支持 source document 在 commit 前丢弃、workspace 级完整硬删除、Persona/版本历史导出。P0 不承诺合并后单文档精确 unlearning；用户如需移除最近一次合并，可恢复父 commit |

### P1：语义事件、演化、实验人格视图与评估

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P1-01 | P1 | 语义 Episode 识别 | 基于多个 Evidence Windows、ObservationRecord、主题连续性、参与者、时间关系和跨窗口引用，派生 decision、conflict、support 等 `SemanticEpisode`。Episode 可以重叠、跨文档并具有多个 interaction types，不要求形成唯一分区。 |
| P1-02 | P1 | Episode 例外审阅 | 只对存在歧义标记、彼此冲突、跨度过长、影响 profile evolution 或被高影响回答引用的 Episode 提供人工审阅。不要求全量审阅。 |
| P1-03 | P1 | 跨窗口引用关联 | 识别“还是按上次说的办”“你之前答应过我”等长程引用，建立 `CrossWindowLink`。链接使用 candidate/confirmed/rejected 状态和证据引用，不使用模型自报数值置信度。 |
| P1-04 | P1 | 人物合并与拆分 | 用户可合并重复人物并保留 bindings、evidence refs、ObservationRecord、聚合历史和 audit log；必要时支持 split。 |
| P1-05 | P1 | 历史回填抽取 | context person 后续被加入 target set 时，从历史窗口和证据索引回填五域观察。 |
| P1-06 | P1 | 人格画像演化 | 基于真实 timestamp、commit sequence、snapshot diff 和 Semantic Episode 展示新增、减弱、反向证据和关系阶段变化。 |
| P1-07 | P1 | 活跃记忆检索增强 | 在 P0 确定性检索基础上增加 relevance ranking、时效性、salience、CrossWindowLink 和 Semantic Episode 排序。 |
| P1-08 | P1 | 版本语义对比界面 | 比较两个 Persona commit 的五域差异，展示新增、消失、合并、禁用、冲突、证据覆盖和 source manifest 变化；不要求历史对象存在逐条可逆 patch。 |
| P1-09 | P1 | 近期动态状态 | 从近期对话中抽取压力、疲劳、冲突、目标变化和阶段性状态。动态状态只影响当前回答，不自动进入长期 CoreProfile 或 DecisionProfile。 |
| P1-10 | P1 | 时间切分评估 | 用前 70% 时间段构建 Persona，用后 30% 测试态度、判断方向、回应风格和关系变化。 |
| P1-11 | P1 | 多目标画像比较 | 在多 target Lens 下生成共同模式、差异模式和关系模式；比较结果为派生视图，不合并人物底层记忆。 |
| P1-12 | P1 | 校验器与质量指标 | 增加 unsupported claim、quote mismatch、wrong bucket、overgeneralization、domain boundary、duplicate evidence inflation 和 answer evidence coverage 指标。 |
| P1-13 | P1 | 实验人格维度与 MBTI 派生视图 | 在已有 Dialogue、Decision、Relationship、Topic 和 Core value patterns 基础上，实验性派生 Agentopia 十维人格、MBTI 或其他维度视图。输出必须标记为 `experimental_derived_view`，展示来源模式和缺失维度，不写入 identity fact，也不作为 P0 answer 的强事实。 |
| P1-14 | P1 | 选择性 Source 排除与重放 | 当用户必须排除一个已位于历史中间的 source document 时，从目标文档合并前的 ancestor commit 创建新分支，按顺序重放后续 source merge/correction events，并尽量复用已验证 ObservationRecord。该能力成本较高，可能产生与原线不同的聚合结果；不属于 P0。 |

### P2：后续扩展

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P2-01 | P2 | 多来源导入 | 支持 Slack、Discord、Telegram、CSV 和 meeting transcript 等格式，全部先转换为 canonical JSONL。 |
| P2-02 | P2 | 关系地图 | 可视化人物关系、主题、Evidence Window、Semantic Episode 和证据连接。 |
| P2-03 | P2 | 向量检索与图检索 | 接入 embedding 或 graph retrieval，提高长期记忆召回和长程引用解析。 |
| P2-04 | P2 | 小型模拟沙盒 | 小规模模拟 2–3 个 Persona 在固定场景下的互动，用于研究和评估。 |
| P2-05 | P2 | 高级评估数据集 | 构建真实 timestamped dialogue 的抽取、分类、归并和 judgment transfer 数据集。 |

## 模块分工约束

1. `CandidateObservation` 是 provider 输出合同，不是数据库长期记忆。
2. CandidateObservation 不包含 id、workspace、subject person、domain、dimension、confidence、stability、timeScope、status 或 timestamp。
3. 领域分类由 JSON Schema 路径表达；运行时持久化使用 typed `PersonaPatternKey`。
4. `ObservationRecord` 是服务端验证后的不可变观察；只有 quote 与 message id 匹配成功后才能创建。
5. `AggregatedPersonaPattern` 是某次 next-state 计算中的聚合结果；provider 不直接生成 lifecycle。
6. lifecycle 是当前 snapshot 内的产品状态，不是概率或心理学稳定性。
7. 时间标签不持久化为 recent/long_term；系统只保存真实 first/last observed timestamp。
8. Evidence Window 是确定性上下文容器，不是 LLM 语义结论。
9. P0 不设置独立“窗口可分析性模型”；各领域 Extractor 自行返回状态。
10. 五个领域分别拥有独立 Schema、prompt、fixtures、contract tests、聚合 policy 和审计视图。
11. PersonEvidenceIndex 负责人物归属、领域 key、证据角色和去重，不负责产生模式。
12. 重叠窗口只能提高召回，不能提高同一证据的计数。
13. 跨窗口聚合只生成 next-state candidate，不修改历史 snapshot。
14. `PersonaRepositoryCommit` 负责将 next-state candidate 原子固化为不可变版本；失败不得更新 `PersonaHead`。
15. `PersonaDocument` 只负责从指定 commit 读取和组装，不产生新模式。
16. 用户纠错、禁用和恢复旧状态都通过新 commit 表达，不通过原地 patch 历史对象。
17. P0 不实现任意 source 的 selective unmerge、依赖失效传播或历史重写。
18. dynamic context 和 evidence gaps 是横切能力，并随 snapshot 固化。
19. provider request 可以批量返回多个领域 block，但验证、持久化、聚合和 trace 必须按领域隔离。
20. snapshot 在逻辑上完整，在物理存储上允许复用父 commit 未变化的 person/domain block。

---
# 核心功能验收标准

## 输入与规范化

- JSONL 每一行必须通过 schema validation。
- 飞书 `.txt` 必须先转换为 canonical JSONL。
- 每条消息必须包含 `message_id`、`timestamp`、`speaker`、`text`、`reply_to`。
- `message_id` 在同一 source document 内唯一，并在重复导入时保持稳定。
- `reply_to` 必须为字符串数组；数组中的 id 必须存在，且不得指向自身。
- parser 不得依据语义猜测回复关系；无法确定时写入空数组并产生 warning。
- 每条 canonical message 必须保留 source span 和 parser 质量信息。
- 下游模块只能消费 canonical timeline。

## Person Registry、身份绑定与 Analysis Lens

- 同一人物在不同文档中可以通过用户确认绑定到同一 `PersonEntity`。
- 绑定支持已有 Person、新建 Person、unknown、ignore。
- alias suggestion 只作为建议；P0 禁止自动 merge。
- 未确认绑定的 source speaker 不得写入正式 Persona memory。
- Analysis Lens 支持一个或多个 targets。
- perspective、target、context、excluded 仅为当前 Lens 角色。
- 记忆归属只按 `person_id`。

## CandidateObservation 合同

- provider 输出必须使用领域专属 JSON Schema，且设置 `additionalProperties: false`。
- CandidateObservation 允许的核心字段仅包括 `claim`、`evidence`、可选 `counterEvidence` 和可选 `scopeHints`。
- Schema 必须拒绝 `confidence`、`stability`、`timeScope`、通用 `dimension`、`subjectPersonId`、`status` 和模型生成的 `id`。
- 每个 evidence item 必须包含输入中存在的 `messageId` 和精确 quote。
- quote 必须可以在对应 canonical message 中精确或经规定的空白规范化后匹配。
- CandidateObservation 不得引用窗口外 message，除非该 message 被明确放入 window context。
- 没有信号时返回空 observations 和 `no_signal`，不得生成占位 claim。
- 上下文不足时返回 `insufficient_context` 和缺失类型。
- 各领域 key 由对象字段位置确定，不能由模型创造新 key。

## Evidence Window

- Evidence Window 由版本化 `WindowBuildPolicy` 确定性生成。
- 同一 timeline 和 policy 重复运行结果一致。
- 优先保留明确 reply thread。
- 支持最大消息数、最大 token 数和 overlap。
- 窗口记录 message ids、参与人物、未确认 speaker、时间范围、构建原因和配置版本。
- 窗口不要求 interaction type、完整事件 summary 或唯一语义边界。
- P0 不要求用户逐个审阅全部窗口。

## 窗口级领域抽取

- 五个领域 Extractor 必须分别返回结构化结果。
- 结果状态至少支持 `ok`、`no_signal`、`not_applicable`、`needs_cross_window_support`、`insufficient_context`。
- `no_signal` 只作用于当前领域。
- `insufficient_context` 必须说明缺失类型。
- provider 原始输出、Schema parse、禁止字段检查和调用 trace 必须可审计。
- 领域分类必须通过固定 JSON 路径，不使用自由字符串维度。
- 未确认身份人物只能保留待处理输出，不能进入正式 ObservationRecord。

## 候选证据验证与索引

- 服务端必须验证 message id、quote、source document 和 window membership。
- 验证失败的候选观察记录失败原因，不创建 active EvidenceRef。
- PersonEvidenceIndex 区分 speaker、participant、mentioned person。
- 索引记录 typed pattern key、evidence role、binding status、window 和 dedupe key。
- 同一 source span 的多个窗口引用必须归入同一独立证据组。
- `third_party_report` 默认不能直接支持被评价者的全局 CoreProfile 或 DecisionProfile。
- P0 索引不得依赖 Semantic Episode。

## CoreProfile
- CoreProfile: 谁 + 稳定倾向 + 跨主题价值
- P0 CoreProfile 不生成十维人格、MBTI 或 Big Five, P1由其他视角推导

## DialogueProfile

- 支持固定 `DialogueDimension`。
- provider 输出按 `Partial<Record<DialogueDimension, CandidateObservation[]>>` 组织。
- 规范化读取模型按 `Record<DialogueDimension, AggregatedPersonaPattern[]>` 返回；缺失维度返回空数组。
- 3–10 个连续 turn 可以产生局部观察，但不会直接激活全局模式。
- 单一关系中的表现必须保留 relationship scope。
- 对话画像允许同时存在情境化差异，不强行压缩为单个高低值。

## DecisionProfile

- 支持固定 `DecisionDimension`。
- provider 输出按 `Partial<Record<DecisionDimension, CandidateObservation[]>>` 组织。
- 读取模型按 `Record<DecisionDimension, AggregatedPersonaPattern[]>` 返回。
- 单一窗口只能产生局部观察。
- 只在某一关系或主题中出现的判断方式必须保留 scope。
- DecisionProfile 是回答检索的重要输入，但回答仍需结合当前关系、主题和 EvidenceGap。
- 不输出“理性/感性”等绝对标签。

## RelationshipMemory

- 关系由 `ownerPersonId -> counterpartPersonId` 唯一确定方向。
- A→B 与 B→A 可同时存在且不同。
- provider 输出按固定 `RelationshipDimension` 组织。
- 少于两个已确认人物时返回 `not_applicable`。
- 第三方评价优先支持评价者的关系观察。
- 关系模式不得自动推广为全局 DialogueProfile、DecisionProfile 或 CoreProfile。

## TopicMemory

- TopicMemory 按 `personId + normalizedTopic` 聚合。
- provider 输出按固定 `TopicMemoryDimension` 组织。
- 保留 original topic label 和 normalized topic。
- 单个主题中的观察不得自动推广到其他主题或全局画像。
- 主题归一化失败时保留 unresolved topic，不得强制合并。

## ObservationRecord 与 EvidenceRef

- 只有通过 message/quote 验证的 CandidateObservation 才能生成 ObservationRecord。
- ObservationRecord 不包含模型自报置信度。
- ObservationRecord 一旦创建即不可变，只使用 `validated` 或 `rejected` 结果；后续纠错通过新 snapshot 是否引用该 observation 表达。

## Snapshot Commit 与版本管理

- 每份 source document 成功完成验证和聚合后，必须生成一个新的 workspace 级 commit；处理结果无 Persona 变化时允许生成 `no_change` commit。
- `commitNumber` 在 workspace 内单调递增，供用户识别版本；`commitHash` 用于完整性和复现校验。
- Commit 必须记录 `parentCommitId`、trigger、source manifest、pipeline manifest、affected person ids 和 person snapshot refs。
- Commit 创建和 `PersonaHead` 更新必须位于同一原子事务；任一人物 snapshot 失败时不得移动 head。
- 历史 commit、snapshot、ObservationRecord 和 EvidenceRef 不得原地修改。
- 恢复旧版本时，系统创建一个新的 `restore` commit，其状态引用或复制目标历史 snapshot；不得删除中间历史。
- Persona 页面、Evidence Drawer 和 Answer 必须能够指定 commit 读取；Answer 必须持久化 `personaCommitId`。
- 同一 parent、source manifest、pipeline manifest 和 snapshot manifest 应生成相同 commit hash。
- P0 只保持单一线性 head，不支持 branch、rebase、cherry-pick 或历史 rewrite。
- P0 不承诺从中间历史拆除一份 source 并自动保留后续所有效果；该操作属于 P1 selective replay。
- Snapshot 是逻辑全量镜像；数据库可以使用 copy-on-write、内容寻址或 immutable block reuse 降低存储放大。

## 页面、回答与治理

- 页面展示独立证据数量、来源覆盖。
- Evidence Drawer 能追溯到 CandidateObservation、ObservationRecord、EvidenceRef 和原始消息。
- 页面与回答必须显示或记录所使用的 `personaCommitId`。
- 用户纠错不得修改原始 canonical message 或历史 commit，而是作为新的可导入系统的对话文件。
- P0 不提供合并后单 source 精确拆除；隐私硬删除以 workspace 级完整清理为准。

---

# 标准输入格式

## Canonical JSONL

```json
{"message_id":"m_000001","timestamp":"2026-06-25T21:15:03+08:00","speaker":"Alice","text":"我觉得这个方案风险不在技术，而在沟通成本。","reply_to":[]}
{"message_id":"m_000002","timestamp":"2026-06-25T21:16:10+08:00","speaker":"Bob","text":"所以你建议先对齐预期？","reply_to":["m_000001"]}
```

```ts
export type CanonicalInputMessage = {
  message_id: string;
  timestamp: string;
  speaker: string;
  text: string;
  reply_to: string[];
};
```

## 飞书 `.txt` 转换规则

1. parser 尽可能保留飞书导出中的原始时间、姓名、消息正文和引用结构。
2. 若飞书文本没有原生 message id，系统必须生成稳定 id；同一文件重复导入结果一致。
3. 明确引用可以转换为 `reply_to`；无法唯一映射时写入空数组并生成 `reply_to_unresolved` warning。
4. 系统消息、撤回提示、附件占位符保留在 canonical timeline，但标记独立 `messageType`。
5. LLM 不得负责生成 message id，也不得根据语义猜测 `reply_to`。

---

# 目标端到端流程

1. 用户创建 workspace。
2. 用户上传飞书 `.txt` 或 JSONL。
3. 系统完成格式检测、schema validation 和 canonical JSONL 转换。
4. 系统生成 SourceDocument、canonical timeline、SourceSpeaker 和 Import Quality Report。
5. 用户将 SourceSpeaker 绑定到已有 Person、新建 Person、unknown 或 ignore。
6. 用户创建或选择 Analysis Lens。
7. EvidenceWindowBuilder 生成确定性、可重叠 Evidence Windows。
8. WindowExtractionOrchestrator 为每个目标人物和领域构造 provider request，并注入允许使用的 messages。
9. 五个领域 Extractor 返回领域专属 Schema；结果中只包含 CandidateObservation 和模块状态。
10. 服务端拒绝任何包含禁止字段、未知维度 key 或窗口外引用的输出。
11. Evidence Validator 对 message id 与 quote 做匹配，生成 EvidenceRef。
12. 系统为合法观察注入 subject person、domain、typed pattern key、window、时间范围和 dedupe key，生成不可变 ObservationRecord。
13. PersonEvidenceIndex 登记人物归属、evidence role、scope 和独立证据组。
14. 各领域 Aggregator 以当前 `PersonaHead` 指向的 snapshot 为基线，结合本次文档的新 ObservationRecord 生成 next-state candidate。
15. Commit Service 原子创建新的 `PersonaRepositoryCommit` 和受影响人物的 `PersonaSnapshot`；无模式变化时记录 `no_change` commit。
16. Commit 完成后更新 `PersonaHead.activeCommitId`；任一步失败时 head 保持不变。
17. PersonaDocumentBuilder 按 active commit 或指定历史 commit 组装五域读取文档。
18. 用户在 Persona Profile 查看当前 commit、五域画像、证据摘要和原文，也可以预览历史 commit。
19. 用户纠错、禁用或补充证据时，系统生成新的 correction commit；不修改历史 snapshot。
20. 用户选择“恢复此版本”时，系统生成新的 restore commit，使其内容等同于选定历史状态，并保留线性历史。
21. 用户提出新问题；检索层固定使用一个 `personaCommitId` 选取相关模式和 EvidenceGap。
22. Answer policy 选择 direct、applied、bounded 或 no_answer，并将 commit id 写入回答 trace。
23. `/test` 展示 provider raw output、Schema 验证、quote 验证、聚合、commit manifest、snapshot、head 变化和回答 trace。
24. 合并前 source 可以直接丢弃；合并后的单 source 无损拆除不属于 P0。需要精确排除时使用 P1 selective replay，或执行 workspace 级完整删除。
25. P1 可生成 Semantic Episode、跨窗口链接、实验人格维度、多目标比较和 source replay 分支。

# 用户故事

1. 作为用户，我希望上传飞书 `.txt` 或 JSONL 并得到稳定 timeline。
2. 作为用户，我希望不同文件中的别名可以绑定到同一人物。
3. 作为用户，我希望当前分析目标与人物永久身份分离。
4. 作为用户，我希望系统自动组织局部窗口，而不是要求我先标出完整事件。
5. 作为用户，我希望同一消息因窗口重叠被读取多次时只算一条证据。
6. 作为用户，我希望模型只描述当前窗口里看得到的行为，不假装知道长期人格。
7. 作为用户，我希望系统不展示没有校准意义的“置信度 82%”。
8. 作为用户，我希望看到“在 3 个独立片段、2 份文档中观察到”，而不是一个难解释的百分比。
9. 作为用户，我希望看到首次和最近观察时间，而不是模糊的“近期/长期”标签。
10. 作为用户，我希望五个领域使用清晰、固定的分类，不出现模型临时创造的维度。
11. 作为用户，我希望对话行为、判断方式、关系表现和主题立场分别展示。
12. 作为用户，我希望系统能够保留相反证据，而不是强行给出一个统一结论。
13. 作为用户，我希望关系中的表现不会直接变成全局人格。
14. 作为用户，我希望主题下的立场不会错误推广到所有决策。
15. 作为用户，我希望每个模式都能展开到原始 message 和 quote。
16. 作为用户，我希望证据不足时系统明确说明，并建议补充材料。
17. 作为用户，我希望每份文件合并后都产生一个可识别的版本号，并能查看该版本包含哪些 source 和 pipeline 配置。
18. 作为用户，我希望纠错或禁用模式时生成新版本，而不是悄悄修改过去的结果。
19. 作为用户，我希望可以预览历史版本，并通过“恢复此版本”创建新的恢复版本。
20. 作为用户，我希望每个回答都能说明它基于哪个 Persona commit，以便之后复现。
21. 作为用户，我理解 P0 不能从历史中任意拆除一份中间文件并自动保留所有后续结果。
22. 作为用户，我希望需要隐私清除时可以完整删除 workspace，而不是得到一个并不彻底的“逻辑失效”。
23. 作为用户，我希望新问题回答使用证据和适用范围，而不是冒充目标人物。
24. 作为测试人员，我希望 Schema 明确拒绝 confidence、stability、timeScope 和自由 dimension。
25. 作为测试人员，我希望比较同一窗口多次调用时的 claim、quote 和分类一致性。
26. 作为测试人员，我希望检查错误分类、quote mismatch、重复证据膨胀和 snapshot commit 原子性。
27. 作为测试人员，我希望能够按 commit 重现画像页面和回答输入。
28. 作为测试人员，我希望 P1 人格维度派生与 P0 事实模型隔离。
---
# 交付材料

## P0 交付范围

1. 飞书 `.txt` 与 JSONL 导入协议。
2. canonical timeline、SourceSpeaker 和 Import Quality Report。
3. Person Registry、Speaker Identity Binding、Analysis Lens。
4. EvidenceWindowBuilder、窗口配置版本和窗口审计。
5. 五域 provider Schema、CandidateObservation、Evidence Validator。
6. ObservationRecord、EvidenceRef、PersonEvidenceIndex 和 overlap deduplication。
7. DialogueProfile、DecisionProfile、RelationshipMemory、TopicMemory 的窗口级抽取和聚合。
8. CoreProfile 的身份事实与全局价值模式。
9. AggregatedPersonaPattern、EvidenceSupportSummary 和 snapshot 内 lifecycle。
10. `PersonaRepositoryCommit`、`PersonaSnapshot`、`PersonaHead`、commit manifest 和 restore commit。
11. PersonaDocument、Persona Profile、Evidence Drawer 和 Persona-grounded Answer。
12. `/test` 五域抽取、证据验证、聚合、版本和回答审计。
13. 反馈与纠错的新 commit 流程、版本预览、基础版本摘要和 workspace 级删除。
14. 不包含单 source 精确 unlearning、历史重放或 branch 管理。

## 产品演示 / Demo 视频链接

待补充。

## 技术栈演示视频链接

待补充。

## 源代码仓库链接

待补充。

## 本地运行说明

沿用当前项目约定。

### 依赖环境

- Node.js `>=25`
- pnpm `10.14.0`
- Docker / Docker Compose
- PostgreSQL
- Redis

### 启动依赖服务

```bash
docker compose up -d postgres redis
```

期望服务：

- Postgres：`postgres://persona_agent:persona_agent@localhost:5433/persona_agent`
- Redis：`redis://localhost:6380`

### 安装与启动

```bash
pnpm install
pnpm dev
```

默认端口：

- API：`http://127.0.0.1:8787`
- Web：`http://127.0.0.1:3000`

### Provider 配置

```bash
TEXT_BASE_URL=
TEXT_ENDPOINT_ID=
TEXT_API_KEY=
```

Provider 不可用时：

- 用户主流程明确显示 `provider-unavailable`。
- 测试 fixture 可显式使用 mock provider。
- 生产与演示 runtime 不得静默切换到硬编码 mock。

## 建议目录结构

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
  routes/persona-commits.ts
  routes/persona-snapshots.ts
  routes/persona-head.ts
  routes/persona-document.ts
  routes/persona-answer.ts
  routes/persona-eval.ts
  routes/semantic-episodes.ts             # P1
  routes/source-replay.ts                 # P1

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
  test/semantic-episode-review/           # P1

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
  jobs/persona-snapshot-build.ts
  jobs/persona-commit.ts
  jobs/persona-document-build.ts
  jobs/evaluation.ts
  jobs/semantic-episode-recognition.ts    # P1
  jobs/source-replay.ts                   # P1

packages/ai/
  prompts/core-profile-window-extraction.ts
  prompts/dialogue-profile-window-extraction.ts
  prompts/decision-profile-window-extraction.ts
  prompts/relationship-memory-window-extraction.ts
  prompts/topic-memory-window-extraction.ts
  prompts/persona-grounded-answer.ts
  prompts/correction-guidance.ts
  prompts/semantic-episode-recognition.ts # P1
  schemas/core-window-output.ts
  schemas/dialogue-window-output.ts
  schemas/decision-window-output.ts
  schemas/relationship-window-output.ts
  schemas/topic-window-output.ts
  fixtures/candidate-observations/
  fixtures/evidence-validation/
  fixtures/snapshot-commits/
  fixtures/time-split-eval/

packages/contracts/
  source-document.ts
  canonical-message.ts
  source-speaker.ts
  person-entity.ts
  speaker-person-binding.ts
  analysis-lens.ts
  evidence-window.ts
  extraction-status.ts
  candidate-observation.ts
  domain-extraction-results.ts
  evidence-ref.ts
  observation-record.ts
  person-evidence-index.ts
  persona-pattern-key.ts
  evidence-support-summary.ts
  aggregated-persona-pattern.ts
  core-profile.ts
  dialogue-profile.ts
  decision-profile.ts
  relationship-memory.ts
  topic-memory.ts
  dynamic-context.ts
  evidence-gap.ts
  persona-snapshot.ts
  persona-repository-commit.ts
  persona-head.ts
  snapshot-change-summary.ts
  persona-document.ts
  persona-answer.ts
  semantic-episode.ts                   # P1
  cross-window-link.ts                  # P1
  source-replay.ts                      # P1
  derived-personality-view.ts           # P1

packages/db/
  schema/import.ts
  schema/person.ts
  schema/evidence-window.ts
  schema/observation.ts
  schema/persona.ts
  schema/persona-version.ts
  repositories/import-repository.ts
  repositories/person-repository.ts
  repositories/evidence-window-repository.ts
  repositories/observation-repository.ts
  repositories/persona-domain-repository.ts
  repositories/persona-version-repository.ts
  repositories/persona-document-repository.ts
  repositories/persona-eval-repository.ts

packages/persona-core/
  normalization/
  identity-policy/
  analysis-lens-policy/
  windowing/
  observation-validation/
  evidence-dedup-policy/
  evidence-index-policy/
  core-profile-policy/
  dialogue-profile-policy/
  decision-profile-policy/
  relationship-memory-policy/
  topic-memory-policy/
  cross-window-aggregation/
  snapshot-policy/
  commit-policy/
  restore-policy/
  answer-policy/
  workspace-purge-policy/
  eval-policy/
  semantic-episode-policy/              # P1
  source-replay-policy/                  # P1

packages/ui/
  import-quality/
  person-registry/
  speaker-binding/
  analysis-lens/
  evidence-window-audit/
  core-profile/
  dialogue-profile/
  decision-profile/
  relationship-memory/
  topic-memory/
  evidence-summary/
  evidence-drawer/
  version-history/
  version-restore/
  persona-audit/
  answer-feedback/
  semantic-episode-review/              # P1

tests/
  unit/
  contract/
  integration/
  e2e/
  audit/
  eval/
```

---

# 技术说明

## 系统架构

```text
飞书 .txt / JSONL
        |
        v
Canonical Input + Import Quality Report
        |
        v
SourceSpeaker -> PersonEntity Binding -> AnalysisLens
        |
        v
Deterministic EvidenceWindow Builder
        |
        v
Window Extraction Orchestrator
        |
        +--------------+----------------+----------------+--------------------+--------------+
        |              |                |                |                    |
        v              v                v                v                    v
Core Schema      Dialogue Schema   Decision Schema  Relationship Schema   Topic Schema
CandidateObs.    CandidateObs.     CandidateObs.    CandidateObs.         CandidateObs.
        |              |                |                |                    |
        +--------------+----------------+----------------+--------------------+
                                       |
                                       v
                       Quote / Message Evidence Validation
                                       |
                                       v
                  ObservationRecord + EvidenceRef + PersonEvidenceIndex
                                       |
                                       v
                  Overlap Deduplication + Cross-window Aggregation
                                       |
                                       v
                           Next Persona State Candidate
                                       |
                                       v
              Atomic PersonaRepositoryCommit + PersonaSnapshot[]
                                       |
                                       v
                              PersonaHead (active commit)
                                       |
                           +-----------+-----------+
                           |                       |
                           v                       v
                    Persona Profile       Persona-grounded Answer
                           |                 (pins commit id)
                           v
                 Version History / /test Audit
```

### 组件职责

- Web：导入、身份确认、Lens 选择、五域画像、证据摘要、版本历史、恢复、纠错和审计。
- API：合同校验、禁止字段拒绝、人物和领域上下文注入、commit 事务、权限和 repository 访问。
- Worker：长文本解析、窗口生成、五域 provider 调用、证据验证、ObservationRecord、聚合和 snapshot candidate 构建。
- Contracts：跨 Web/API/Worker/Test 的单一 DTO 事实源。
- Persona Core：确定性 windowing、quote validation、证据去重、领域提升规则、snapshot、commit hash、restore 和回答 policy。
- AI Package：领域专属 JSON Schema、窗口抽取 prompt、structured output parser 和 fixture。
- DB：原始证据、身份、窗口、provider 原始输出、观察、证据索引、聚合模式、commit、snapshot、head 和反馈持久化。
- P0 不提供任意历史 source 的 selective unmerge；P1 Replay Service 负责 ancestor branch 与后续事件重放。

## Agentopia 思想的产品化映射

| Agentopia 做法 | 论文位置 | 本项目中的映射 |
|---|---:|---|
| Persona 由 Profile、Social Relationships、Dynamic States 组成 | p.5 | CoreProfile、DecisionProfile、RelationshipMemory、DynamicContext；对话和主题为真实聊天产品扩展。 |
| 关系通过 inter-character memory 表示 | p.5–6 | 有向 RelationshipMemory。 |
| 长期记忆使用 general、characters、others 文件 | p.6、p.23–24 | Core、Dialogue、Decision、Relationship、Topic 五域持久化结构。 |
| Profile 含身份、人格、技能、价值等 | p.23–24、p.36 | P0 只保留可可靠支持的身份事实和全局价值；十维人格改为 P1 派生视图。 |
| 每年根据经历更新 Profile | p.34、p.79 | 新 ObservationRecord 经聚合生成新的不可变 Persona commit；历史 snapshot 保留。 |
| Context management 分层注入 persona 和 memory | p.6、p.29–33 | Answer 按 Lens 检索五域 active patterns 和原文证据。 |
| Plan、Contact、Activity、Review 预先定义边界 | p.6–8、p.25–28 | 真实聊天没有天然边界，P0 使用 Evidence Window，P1 才派生 Semantic Episode。 |

## Persona 五域模型

```text
PersonEntity
└── PersonaDocument
    ├── CoreProfile
    │   ├── identityFacts
    │   └── globalValuePatterns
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

横切能力：
DynamicContextObservation[]、EvidenceGap[]、EvidenceRef[]、PersonaRepositoryCommit[]
```

### 为什么 P0 不保留十维人格主模型

Agentopia 的十维人格服务于虚构角色初始化和生活模拟控制。真实对话抽取中，局部语言行为与 `confidence`、`control`、`empathy`、`extraversion` 等全局人格维度之间存在较大解释跳跃。

P0 优先完成更直接可观察的：

- 如何说话；
- 如何判断；
- 面对某个具体人的互动方式；
- 在某个具体主题下的立场和经历；
- 跨多个场景重复出现的价值优先级。

P1 可以基于这些已验证模式派生十维人格或 MBTI，但必须：

- 明确标注为实验视图；
- 显示来源模式；
- 显示缺失或冲突证据；
- 不写入 identity fact；
- 不直接作为强回答依据。

### 为什么不使用模型自报置信度

一个 `0.82` 无法明确表示：

- quote 是否准确；
- claim 是否被原文支持；
- 分类是否正确；
- 是否可以跨场景泛化；
- 是否是长期模式。

因此系统拆分为可验证事实：

- quote match 是否通过；
- 独立证据有多少；
- 来自多少文档；
- 覆盖多长时间；
- 有多少反向证据；
- 是否存在 scope 限制；
- 当前 lifecycle 是否允许用于回答。

### 领域分类与存储

Provider 输出通过 Schema 路径表达分类，例如：

```json
{
  "status": "ok",
  "decisionPatterns": {
    "evidence_threshold": [
      {
        "claim": "在本次上线讨论中，要求补充数据后再推进。",
        "evidence": [
          {
            "messageId": "m_17",
            "quote": "这个方案先不要上线，数据还不够。"
          }
        ]
      }
    ]
  }
}
```

CandidateObservation 内不再出现：

```json
{
  "dimension": "evidence_threshold",
  "confidence": 0.82,
  "stability": "stable",
  "timeScope": "long_term"
}
```

数据库为了统一查询可存储 typed discriminated key：

```ts
type PersonaPatternKey =
  | { domain: "core"; key: "global_value" }
  | { domain: "dialogue"; key: DialogueDimension }
  | { domain: "decision"; key: DecisionDimension }
  | { domain: "relationship"; key: RelationshipDimension }
  | { domain: "topic"; key: TopicMemoryDimension };
```

这不是自由字符串 dimension，而是受合同约束的领域联合类型。

---
# 核心数据模型

## 模型用途速览

| 模型 | 用途 |
|---|---|
| `SourceDocument` | 记录一次原始文件导入、解析和合并状态。 |
| `CanonicalTimelineMessage` | 统一表示可回溯消息。 |
| `SourceSpeaker` | 表示某个文档中的原始 speaker label。 |
| `PersonEntity` | 表示 workspace 内稳定人物身份。 |
| `SpeakerPersonBinding` | 将 source speaker 绑定到 PersonEntity。 |
| `AnalysisLens` | 定义当前分析的 perspective、targets、context 和 excluded persons。 |
| `EvidenceWindow` | 为模型提供确定性局部上下文。 |
| `CandidateObservation` | provider 返回的最小局部观察；只含 claim 和证据指针。 |
| `ObservationRecord` | 服务端证据验证后持久化的不可变观察。 |
| `EvidenceRef` | 指向已验证原始消息与 source span。 |
| `PersonEvidenceIndex` | 建立人物、领域 key、证据角色、窗口和去重组之间的索引。 |
| `EvidenceSupportSummary` | 用事实统计描述模式的证据覆盖。 |
| `AggregatedPersonaPattern` | 某一 snapshot 中跨窗口归并后的可展示、可检索模式。 |
| `CoreProfile` | 已确认身份事实和跨窗口全局价值。 |
| `DialogueProfile` | 固定对话维度下的模式集合。 |
| `DecisionProfile` | 固定决策维度下的模式集合。 |
| `RelationshipMemory` | 有向人物对之间的关系模式。 |
| `TopicMemory` | 某人物在某主题下的模式。 |
| `EvidenceGap` | 记录不足、冲突或缺少上下文。 |
| `SnapshotChangeSummary` | 记录一个 commit 相对父 commit 的粗粒度变化摘要。 |
| `PersonaSnapshot` | 某个 person 在一个 commit 下的不可变五域完整镜像。 |
| `PersonaRepositoryCommit` | workspace 级版本提交，关联父 commit、source manifest、pipeline manifest 和 person snapshots。 |
| `PersonaHead` | 指向 workspace 当前 active commit。 |
| `PersonaDocument` | 从指定 commit/person snapshot 组装的统一读取对象。 |
| `PersonaGroundedAnswer` | 表示绑定明确 commit 的有证据边界回答。 |
| `SemanticEpisode` | P1 的可重叠语义事件。 |
| `SourceReplayPlan` | P1 的选择性 source 排除与事件重放计划。 |
| `DerivedPersonalityView` | P1 的实验人格维度或 MBTI 派生视图。 |

## SourceDocument

用途：记录原始文件、解析生命周期和是否已进入 commit 历史。

```ts
export type SourceDocument = {
  id: string;
  workspaceId: string;
  filename?: string;
  importFormat: "feishu_txt" | "jsonl";
  rawTextHash: string;
  createdAt: string;
  language?: string;
  parseStatus: "pending" | "parsed" | "warning" | "failed";
  mergeStatus: "staged" | "merged" | "failed" | "discarded";
  mergedCommitId?: string;
};
```

约束：

- `staged` 文档可以直接丢弃；
- `merged` 文档已经成为某个 commit 的输入，P0 不提供单文档历史清洗；
- 同一文件重复导入应通过 `rawTextHash` 和导入策略避免无意重复 commit。

## CanonicalInputMessage

用途：定义用户可直接提供的标准 JSONL 行。

```ts
export type CanonicalInputMessage = {
  message_id: string;
  timestamp: string;
  speaker: string;
  text: string;
  reply_to: string[];
};
```

## CanonicalTimelineMessage

用途：保存规范化后的消息及 source 回溯信息。

```ts
export type CanonicalTimelineMessage = {
  id: string;
  sourceDocumentId: string;
  sourceMessageId: string;
  orderIndex: number;
  timestamp: string;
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

## SourceSpeaker

用途：汇总单份文档中的原始说话人标签。

```ts
export type SourceSpeaker = {
  id: string;
  sourceDocumentId: string;
  rawLabel: string;
  sampleMessageIds: string[];
  messageCount: number;
};
```

## ConfirmedIdentityFact

用途：存储经确认的身份事实，不与推断模式混用。

```ts
export type ConfirmedIdentityFact = {
  id: string;
  personId: string;
  field: "display_name" | "alias" | "role" | "organization" | "known_context";
  value: string;
  source:
    | { type: "user_confirmed" }
    | { type: "source_metadata"; sourceDocumentId: string }
    | { type: "explicit_self_statement"; evidenceRefIds: string[] };
  confirmationStatus: "candidate" | "confirmed" | "rejected";
  createdAt: string;
};
```

## PersonEntity

用途：作为跨文档 Persona 和 Memory 的稳定主键。

```ts
export type PersonEntity = {
  id: string;
  workspaceId: string;
  displayName: string;
  aliases: string[];
  personType: "self" | "known_person" | "unknown_person" | "system_or_bot";
  createdAt: string;
  updatedAt: string;
};
```

## SpeakerPersonBinding

用途：把文档局部 speaker 映射到稳定人物。

```ts
export type SpeakerPersonBinding = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  personId?: string;
  action: "bind_existing" | "create_new" | "unknown" | "ignore";
  status: "suggested" | "confirmed" | "rejected";
  confirmedByUser: boolean;
  confirmedAt?: string;
};
```

## AnalysisLens

用途：定义本次分析使用哪些人物和视角。

```ts
export type AnalysisLens = {
  id: string;
  workspaceId: string;
  name: string;
  purpose:
    | "learn_self"
    | "learn_person"
    | "compare_people"
    | "relationship_analysis"
    | "team_persona_map";
  perspectivePersonId?: string;
  targetPersonIds: string[];
  contextPersonIds: string[];
  excludedPersonIds: string[];
  createdAt: string;
  updatedAt: string;
};
```

## PersonaDomain 与固定 key

用途：定义五个领域和可选的固定分类键。

```ts
export type PersonaDomain =
  | "core"
  | "dialogue"
  | "decision"
  | "relationship"
  | "topic";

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

export type RelationshipDimension =
  | "attitude"
  | "trust"
  | "closeness"
  | "role_expectation"
  | "interaction_pattern"
  | "conflict_repair"
  | "stage_change";

export type TopicMemoryDimension =
  | "stance"
  | "preference"
  | "recurring_concern"
  | "risk_boundary"
  | "relevant_experience";

export type PersonaPatternKey =
  | { domain: "core"; key: "global_value" }
  | { domain: "dialogue"; key: DialogueDimension }
  | { domain: "decision"; key: DecisionDimension }
  | { domain: "relationship"; key: RelationshipDimension }
  | { domain: "topic"; key: TopicMemoryDimension };
```

## WindowBuildPolicy

用途：确定性控制窗口生成。

```ts
export type WindowBuildPolicy = {
  version: string;
  replyThreadPriority: boolean;
  softTimeGapMinutes: number;
  hardTimeGapMinutes: number;
  maxMessages: number;
  maxTokens: number;
  overlapMessageCount: number;
  includePreviousContextCount: number;
  includeNextContextCount: number;
};
```

## EvidenceWindow

用途：提供局部、可重放分析上下文，不声明完整语义事件边界。

```ts
export type EvidenceWindow = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  messageIds: string[];
  participantPersonIds: string[];
  unresolvedSourceSpeakerIds: string[];
  startAt: string;
  endAt: string;
  threadId?: string;
  buildReasons: Array<
    | "reply_thread"
    | "soft_time_gap"
    | "hard_time_gap"
    | "participant_change"
    | "max_message_limit"
    | "max_token_limit"
    | "sliding_overlap"
    | "manual_selection"
  >;
  previousContextMessageIds: string[];
  nextContextMessageIds: string[];
  policyVersion: string;
  fingerprint: string;
  status: "active" | "excluded";
};
```

## ExtractionStatus

用途：表示某领域对当前窗口的处理结果，不表示可信概率。

```ts
export type ExtractionStatus =
  | "ok"
  | "no_signal"
  | "not_applicable"
  | "needs_cross_window_support"
  | "insufficient_context";
```

## EvidencePointerCandidate

用途：provider 在 CandidateObservation 中引用输入消息。

```ts
export type EvidencePointerCandidate = {
  messageId: string;
  quote: string;
};
```

## CandidateObservation

用途：窗口级 provider 输出的最小观察对象。

```ts
export type CandidateObservation = {
  claim: string;
  evidence: EvidencePointerCandidate[];
  counterEvidence?: EvidencePointerCandidate[];
  scopeHints?: {
    topicLabels?: string[];
    situationTags?: string[];
    relationshipSpecific?: boolean;
  };
};
```

边界：

- 不含 person id、domain、pattern key、window id；
- 不含数值置信度；
- 不含长期稳定性判断；
- 不含 recent/long-term 等时间标签；
- 不含自由字符串 dimension；
- 不含数据库 id 或 lifecycle。

## 五域窗口输出

用途：通过 JSON 字段位置表达分类。

```ts
export type CoreWindowExtractionResult = {
  status: ExtractionStatus;
  identityFactCandidates: Array<{
    field: "display_name" | "alias" | "role" | "organization" | "known_context";
    value: string;
    evidence: EvidencePointerCandidate[];
  }>;
  globalValueObservations: CandidateObservation[];
  missingContextTypes?: string[];
};

export type DialogueWindowExtractionResult = {
  status: ExtractionStatus;
  observations: Partial<Record<DialogueDimension, CandidateObservation[]>>;
  missingContextTypes?: string[];
};

export type DecisionWindowExtractionResult = {
  status: ExtractionStatus;
  observations: Partial<Record<DecisionDimension, CandidateObservation[]>>;
  missingContextTypes?: string[];
};

export type RelationshipWindowExtractionResult = {
  status: ExtractionStatus;
  observations: Partial<Record<RelationshipDimension, CandidateObservation[]>>;
  missingContextTypes?: string[];
};

export type TopicCandidateBlock = {
  originalTopicLabel: string;
  observations: Partial<Record<TopicMemoryDimension, CandidateObservation[]>>;
};

export type TopicWindowExtractionResult = {
  status: ExtractionStatus;
  topics: TopicCandidateBlock[];
  missingContextTypes?: string[];
};
```

说明：

- relationship request 的 owner/counterpart 由编排层指定，不由模型返回；
- dialogue/decision request 的 subject person 由编排层指定；
- topic normalization 不在 provider 原始输出中完成；
- provider 未输出的 key 在规范化 API 中补为空数组。

## EvidenceRef

用途：服务端验证后指向真实 source message 和 span。

```ts
export type EvidenceRef = {
  id: string;
  sourceDocumentId: string;
  messageId: string;
  sourceSpan: {
    startOffset: number;
    endOffset: number;
    lineStart?: number;
    lineEnd?: number;
  };
  quote: string;
  evidenceRole:
    | "self_speech"
    | "direct_behavior"
    | "interaction_response"
    | "relationship_interaction"
    | "topic_statement"
    | "third_party_report"
    | "context_only";
  kind: "support" | "counter";
  dedupeKey: string;
  observedAt: string;
};
```

## ObservationRecord

用途：保存服务端完成 message/quote 验证后的不可变局部观察。

```ts
export type ObservationRecord = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  subjectPersonId: string;
  domain: PersonaDomain;
  patternKey: PersonaPatternKey;
  claim: string;
  evidenceRefs: EvidenceRef[];
  counterEvidenceRefs: EvidenceRef[];
  scope?: ObservationScope;
  evidenceWindowId: string;
  distinctEvidenceKeys: string[];
  providerTraceId: string;
  firstObservedAt: string;
  lastObservedAt: string;
  validationStatus: "validated" | "rejected";
  rejectionReason?: string;
  createdAt: string;
};
```

ObservationRecord 不被后续版本原地失效。用户纠错或 source replay 通过“某个 snapshot 是否引用该 observation”表达，而不是改写历史记录。

## PersonEvidenceIndex

用途：支持按人物、领域、关系、主题和证据角色检索。

```ts
export type PersonEvidenceIndex = {
  id: string;
  workspaceId: string;
  observationId: string;
  subjectPersonId: string;
  speakerPersonId?: string;
  participantPersonIds: string[];
  mentionedPersonIds: string[];
  patternKey: PersonaPatternKey;
  evidenceRole: EvidenceRef["evidenceRole"];
  windowId: string;
  sourceDocumentIds: string[];
  dedupeKeys: string[];
  bindingStatus: "confirmed" | "unknown" | "ignored";
  canWriteToFormalMemory: boolean;
};
```

## EvidenceSupportSummary

用途：用可解释事实统计替代模型自报置信度。

```ts
export type EvidenceSupportSummary = {
  distinctEvidenceCount: number;
  sourceDocumentCount: number;
  supportMessageCount: number;
  counterEvidenceCount: number;
  firstObservedAt?: string;
  lastObservedAt?: string;
};
```

## PatternLifecycle

用途：管理模式在某个 PersonaSnapshot 内是否可被产品流程使用，不表示心理学稳定性，也不承担跨版本历史关系。

```ts
export type PatternLifecycle =
  | "candidate"
  | "active"
  | "mixed"
  | "needs_more_evidence"
  | "disabled";
```

跨版本变化由 commit/snapshot diff 表达，不需要把历史模式改成 `superseded` 或 `invalidated`。

## AggregatedPersonaPattern

用途：表示某个 PersonaSnapshot 中跨窗口归并后的模式。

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
  createdAt: string;
};
```

聚合规则：

- 聚合只读取 validated ObservationRecord；
- 先按 dedupeKey 去重，再计算证据摘要；
- lifecycle 由领域 policy 计算；
- summary 可以由确定性模板或受控 LLM 总结生成；
- 如果使用 LLM 生成 summary，输入仅为已验证 observations，输出只允许 summary 和引用 observation ids；
- summary 模型不返回 confidence、stability 或 timeScope；
- pattern 随 snapshot 固化，后续 commit 不原地更新该对象。

## CoreProfile

用途：存储 P0 可靠边界内的身份事实和跨场景价值模式。

```ts
export type CoreProfile = {
  id: string;
  workspaceId: string;
  personId: string;
  snapshotId: string;
  identityFacts: ConfirmedIdentityFact[];
  globalValuePatterns: AggregatedPersonaPattern[];
  generatedAt: string;
};
```

## DialogueProfile

用途：按固定对话维度组织人物表达与互动模式。

```ts
export type DialogueProfile = {
  id: string;
  workspaceId: string;
  personId: string;
  snapshotId: string;
  dimensions: Record<DialogueDimension, AggregatedPersonaPattern[]>;
  generatedAt: string;
};
```

## DecisionProfile

用途：按固定决策维度组织人物判断和选择模式。

```ts
export type DecisionProfile = {
  id: string;
  workspaceId: string;
  personId: string;
  snapshotId: string;
  decisionPatterns: Record<DecisionDimension, AggregatedPersonaPattern[]>;
  generatedAt: string;
};
```

## RelationshipMemory

用途：维护一个人物对另一个人物的有向关系模式。

```ts
export type RelationshipMemory = {
  id: string;
  workspaceId: string;
  ownerPersonId: string;
  counterpartPersonId: string;
  snapshotId: string;
  dimensions: Record<RelationshipDimension, AggregatedPersonaPattern[]>;
  generatedAt: string;
};
```

## TopicMemory

用途：维护某人物在某个规范化主题下的模式。

```ts
export type TopicMemory = {
  id: string;
  workspaceId: string;
  personId: string;
  snapshotId: string;
  normalizedTopic: string;
  originalTopicLabels: string[];
  dimensions: Record<TopicMemoryDimension, AggregatedPersonaPattern[]>;
  generatedAt: string;
};
```

## DynamicContextObservation（P1）

用途：表示有明确有效期的近期状态，不进入长期 Persona 主模型。

```ts
export type DynamicContextObservation = {
  id: string;
  workspaceId: string;
  personId: string;
  kind:
    | "stress"
    | "fatigue"
    | "conflict"
    | "goal_change"
    | "short_term_emotion"
    | "transition";
  claim: string;
  evidenceRefs: EvidenceRef[];
  validFrom: string;
  validTo?: string;
  status: "active" | "expired" | "disabled";
};
```

## EvidenceGap

用途：记录当前无法支持的判断和建议补充材料。

```ts
export type EvidenceGap = {
  id: string;
  workspaceId: string;
  personId: string;
  snapshotId: string;
  domain?: PersonaDomain;
  patternKey?: PersonaPatternKey;
  questionOrClaim: string;
  missingEvidenceType:
    | "no_relevant_observation"
    | "single_independent_evidence_only"
    | "contradictory_evidence"
    | "missing_recent_context"
    | "missing_relationship_context"
    | "missing_topic_context"
    | "window_truncated"
    | "unresolved_long_range_reference";
  suggestedFollowups: string[];
  status: "open" | "resolved" | "ignored";
  createdAt: string;
};
```

## SnapshotChangeSummary

用途：记录 commit 相对父 commit 的粗粒度变化，供列表和审计使用；它不是可逆 patch。

```ts
export type SnapshotChangeSummary = {
  outcome: "changed" | "no_change" | "restored";
  affectedPersonIds: string[];
  addedPatternCount: number;
  removedFromActiveViewCount: number;
  changedLifecycleCount: number;
  addedEvidenceGapCount: number;
  note?: string;
};
```

## PersonaSnapshot

用途：保存某个人在一个 commit 下的不可变五域完整逻辑镜像。

```ts
export type PersonaSnapshot = {
  id: string;
  workspaceId: string;
  personId: string;
  createdByCommitId: string;
  snapshotHash: string;
  coreProfile: CoreProfile;
  dialogueProfile: DialogueProfile;
  decisionProfile: DecisionProfile;
  relationshipMemories: RelationshipMemory[];
  topicMemories: TopicMemory[];
  dynamicContext: DynamicContextObservation[];
  evidenceGaps: EvidenceGap[];
  activeObservationIds: string[];
  sourceDocumentIds: string[];
  generatedAt: string;
};
```

说明：

- 语义上它是完整镜像；
- 物理实现可以复用父 commit 中未变化的 immutable blocks；
- snapshot 一旦 commit 后不可修改；后续 commit 可以复用未变化的 snapshot ref。

## PersonaRepositoryCommit

用途：表示一次 workspace 级 Persona 版本提交，类似 Git commit，但 P0 仅支持线性历史。

```ts
export type PersonaCommitTrigger =
  | { type: "initial" }
  | { type: "source_merge"; sourceDocumentId: string }
  | { type: "user_correction"; correctionIds: string[] }
  | { type: "restore"; restoredFromCommitId: string }
  | { type: "system_reaggregate"; reason: string };

export type PersonaRepositoryCommit = {
  id: string;
  workspaceId: string;
  commitNumber: number;
  commitHash: string;
  parentCommitId?: string;
  trigger: PersonaCommitTrigger;
  sourceManifest: {
    includedSourceDocumentIds: string[];
    addedSourceDocumentIds: string[];
    sourceSetHash: string;
  };
  pipelineManifest: {
    contractVersion: string;
    windowPolicyVersion: string;
    extractorVersions: Record<PersonaDomain, string>;
    aggregatorVersion: string;
    providerModelIds: string[];
  };
  personSnapshotRefs: Record<string, string>;
  affectedPersonIds: string[];
  changeSummary: SnapshotChangeSummary;
  createdAt: string;
};
```

Commit hash 建议基于 parent hash、trigger、source manifest hash、pipeline manifest hash 和 snapshot manifest hash 计算。

## PersonaHead

用途：指向 workspace 当前可用的 Persona commit。

```ts
export type PersonaHead = {
  workspaceId: string;
  activeCommitId: string;
  activeCommitNumber: number;
  updatedAt: string;
};
```

恢复旧版本不会直接把 head 移回历史节点，而是创建新的 restore commit，再将 head 指向该新 commit。

## PersonaDocument

用途：提供面向页面和回答的、绑定明确 commit 的五域统一读取对象。

```ts
export type PersonaDocument = {
  workspaceId: string;
  personId: string;
  personaCommitId: string;
  commitNumber: number;
  commitHash: string;
  snapshotId: string;
  coreProfile: CoreProfile;
  dialogueProfile: DialogueProfile;
  decisionProfile: DecisionProfile;
  relationshipMemories: RelationshipMemory[];
  topicMemories: TopicMemory[];
  dynamicContext: DynamicContextObservation[];
  evidenceGaps: EvidenceGap[];
  sourceDocumentIds: string[];
  generatedAt: string;
};
```

## PersonaGroundedAnswer

用途：表示基于一个明确 Persona commit 的有证据边界回答。

```ts
export type PersonaGroundedAnswer = {
  id: string;
  workspaceId: string;
  analysisLensId: string;
  personaCommitId: string;
  personSnapshotIds: string[];
  question: string;
  mode: "direct" | "applied" | "bounded" | "no_answer";
  answer: string;
  evidenceBackedPoints: Array<{
    text: string;
    patternIds: string[];
    evidenceRefs: EvidenceRef[];
  }>;
  transferInferences: Array<{
    text: string;
    appliedFromPatternIds: string[];
    boundary: string;
  }>;
  uncertainty: string[];
  evidenceGapIds: string[];
  createdAt: string;
};
```

## SourceReplayPlan（P1）

用途：描述排除历史中某一 source 后，从 ancestor commit 重放后续事件的高成本计划。

```ts
export type SourceReplayPlan = {
  id: string;
  workspaceId: string;
  excludedSourceDocumentIds: string[];
  baseCommitId: string;
  eventsToReplay: Array<{
    originalCommitId: string;
    trigger: PersonaCommitTrigger;
    reusableObservationIds: string[];
  }>;
  status: "draft" | "running" | "completed" | "failed";
  createdAt: string;
};
```

## SemanticEpisode（P1）

用途：把多个窗口和观察组织成可解释的语义事件。

```ts
export type SemanticEpisode = {
  id: string;
  workspaceId: string;
  participantPersonIds: string[];
  messageIds: string[];
  evidenceWindowIds: string[];
  observationIds: string[];
  timeRange: {
    start: string;
    end: string;
  };
  interactionTypes: Array<
    | "decision"
    | "conflict"
    | "support"
    | "planning"
    | "feedback"
    | "refusal"
    | "agreement"
    | "relationship_maintenance"
    | "self_disclosure"
    | "topic_discussion"
    | "other"
  >;
  summary: string;
  ambiguityFlags: string[];
  status: "candidate" | "confirmed" | "rejected";
  reviewPriority: "normal" | "high";
};
```

## CrossWindowLink（P1）

用途：表示当前消息对历史窗口或事件的长程引用。

```ts
export type CrossWindowLink = {
  id: string;
  workspaceId: string;
  fromMessageId: string;
  toMessageIds: string[];
  toWindowIds: string[];
  toSemanticEpisodeIds?: string[];
  linkType: "explicit_reference" | "promise_reference" | "shared_event_reference" | "topic_continuation";
  evidenceRefs: EvidenceRef[];
  status: "candidate" | "confirmed" | "rejected";
  createdAt: string;
};
```

## DerivedPersonalityView（P1）

用途：实验性展示十维人格或 MBTI 派生结果，不进入 P0 事实模型。

```ts
export type DerivedPersonalityView = {
  id: string;
  workspaceId: string;
  personId: string;
  framework: "agentopia_ten_traits" | "mbti" | "other";
  label?: string;
  dimensions: Array<{
    key: string;
    interpretation: string;
    sourcePatternIds: string[];
    missingEvidenceNotes: string[];
    conflictingEvidenceNotes: string[];
  }>;
  status: "experimental_derived_view";
  generatedAt: string;
};
```

---

# AI 能力使用方式

| 模块 | Provider 输入 | Provider 输出 | 系统后处理与边界 |
|---|---|---|---|
| Core Window Extraction | EvidenceWindow、目标人物 turns、允许的消息集合 | identity fact candidates、global value CandidateObservation | 身份事实需用户确认；global values 需跨窗口聚合。 |
| Dialogue Window Extraction | EvidenceWindow、目标人物 turns | 固定 DialogueDimension 下的 CandidateObservation[] | 维度由 Schema 路径决定；不返回数值置信度。 |
| Decision Window Extraction | EvidenceWindow、目标人物 turns | 固定 DecisionDimension 下的 CandidateObservation[] | 关系/主题 scope 保留；不判断长期稳定。 |
| Relationship Window Extraction | EvidenceWindow、固定 owner/counterpart | 固定 RelationshipDimension 下的 CandidateObservation[] | 人物对由系统注入；第三方评价隔离。 |
| Topic Window Extraction | EvidenceWindow、目标人物 turns | topic blocks + 固定 TopicMemoryDimension observations | topic normalization 后处理；局部主题不得全局化。 |
| Persona Pattern Summarization | validated ObservationRecord 集合 | summary + observation ids | 不允许新增证据、分类、置信度或时间标签。 |
| Persona-grounded Answer | user question、active patterns、EvidenceGap、EvidenceRef | answer draft | Answer policy 决定 mode，验证引用和边界。 |
| Correction Guidance | 用户纠错、受影响 observation/pattern、当前 commit | correction proposal | 不修改原始证据；作为新 correction commit 的输入。 |
| Semantic Episode Recognition（P1） | Windows、ObservationRecord、CrossWindowLink | episode candidates | Episode 可重叠；不作为 P0 前置。 |
| Derived Personality View（P1） | active patterns、framework | 实验解释 | 不写入 P0 Persona，不作为强事实。 |

## Provider 输出约束

- 所有 Schema 使用 `additionalProperties: false`。
- CandidateObservation 的 evidence message id 必须来自本次输入白名单。
- quote 必须保留原文，不允许改写后作为 quote。
- Provider 不返回 confidence、stability、timeScope 或自由 dimension。
- Provider 不返回 subject person、domain、window id、database id 或 lifecycle。
- Provider 不得引用隐藏的外部知识判断人物。
- 重试只能用于结构错误或暂时服务错误；不能通过多次调用投票制造“置信度”。

## Provider 调用优化

- 同一 window + person + domain + prompt version 使用幂等缓存。
- 关系模块在已确认人物少于 2 时确定性跳过。
- Topic 模块可以先使用轻量规则检测明显无主题消息，但规则只能减少调用，不能删除原始证据。
- 运行时可以批量返回多个领域 block，但各 block 独立验证。
- 存储 provider raw output 和 schema parse trace，用于评估语义漂移。
- 优先评测 repeat consistency，而不是让模型自报 confidence。

## Persona-grounded Answer 模式

| 模式 | 触发条件 | 输出 |
|---|---|---|
| `direct` | 当前场景与已有 active pattern 高度相似，并有直接证据。 | 给出证据支持的判断迁移。 |
| `applied` | 有相关模式，但需要跨场景应用。 | 说明应用方式和适用边界。 |
| `bounded` | 仅有局部或 scope 受限证据。 | 给出有限建议，并明确不确定项。 |
| `no_answer` | 没有相关 active pattern、证据冲突严重或关键上下文缺失。 | 不做人格式推断，生成 EvidenceGap。 |

回答禁忌：

- 不写“TA 一定会……”；
- 不把 active lifecycle 翻译为“可信度很高”；
- 不假装成目标人物本人；
- 只使用指定 commit 中 lifecycle 为 `active` 或允许回答的 `mixed` pattern；
- 不隐藏证据缺口；
- 不把 P1 实验人格类型当成 P0 事实。

---
# 关键工程难点与方案

## 难点一：JSON 合规但语义分类错误

Schema 可以阻止未知字段，但不能保证观察被放到正确 bucket。

方案：

- 领域 key 数量保持有限；
- 每个 key 配置正例、反例和边界例；
- 对同一窗口做重复调用一致性评估；
- 建立 human-labeled bucket accuracy；
- 允许用户在 `/test` 中移动观察到另一个领域 key；
- 分类纠错不修改原始 CandidateObservation、EvidenceRef 或历史 snapshot，只触发新的 correction commit。

## 难点二：模型自报置信度造成虚假精确

方案：

- P0 合同禁止 confidence；
- UI 展示证据统计和时间范围；
- 质量由 quote match、人工标签一致性、重复调用一致性和后续预测评估衡量；
- parser 自身的解析质量字段与 Persona 置信度明确区分。

## 难点三：窗口级模型无法判断长期稳定性

方案：

- provider 不输出 stability；
- 保存真实 ObservationRecord；
- 聚合器依据独立证据、来源、时间和反向证据更新 lifecycle；
- active 仅表示可用，不表示人格稳定；
- 用户界面优先写“多次观察到”，不写“已证实人格”。

## 难点四：模糊 timeScope 不可复现

方案：

- 不存 `recent/long_term/historical` 枚举；
- EvidenceRef 保存真实 observedAt；
- Aggregated pattern 保存 first/last observed timestamp；
- 检索层根据当前 reference time 动态计算 recency；
- 不同产品场景可以使用不同 recency threshold。

## 难点五：真实聊天没有唯一 Episode 边界

方案：

- P0 使用确定性重叠 Evidence Window；
- P1 才识别 Semantic Episode；
- Episode 错误不自动删除合法 ObservationRecord。

## 难点六：重叠窗口制造重复证据

方案：

- quote 验证后基于 source span 生成 dedupe key；
- EvidenceSupportSummary 只统计独立键；
- Duplicate Evidence Inflation Rate 目标为 0。

## 难点七：关系和主题观察错误全局化

方案：

- ObservationScope 保存 counterpart、topic 和 situation；
- 领域提升使用确定性 policy；
- 未满足跨关系/跨主题条件时只保留局部 scope；
- Answer 必须结合当前 relationship/topic。

## 难点八：第三方评价污染被评价者画像

方案：

- EvidenceRef 标记 `third_party_report`；
- 默认写入评价者的 RelationshipMemory；
- 被评价者 Core/Decision 需要直接行为或本人陈述支持。

## 难点九：Provider 成本爆炸

方案：

- 幂等缓存；
- 确定性跳过；
- 批量领域 block；
- 优先执行 Dialogue/Decision，按需执行 Core global values；
- 记录 cost per validated observation，而不是只记录 cost per call。

## 难点十：长期模式聚合漂移

解决方案：

- 每次合并生成新的不可变 snapshot，不覆盖父版本；
- Commit 固定 source manifest、pipeline manifest、observation ids 和 snapshot refs；
- Answer 固定 commit id，避免同一回答在画像更新后无法复现；
- 用户通过恢复历史版本生成新 restore commit，而不是原地撤销。

## 难点十一：合并后的单文档难以精确拆除

问题：

- 一份 source 可能同时影响多个人物、多个领域、模式聚类、反向证据和回答边界；
- 删除中间 source 后，后续文件是在受其影响的状态上合并的，不能简单做逐条减法；
- 即使保存所有 provenance，精确 unlearning 仍可能需要重新聚类和重放后续事件。

P0 方案：

- 不承诺任意 source unmerge 或自动失效/重算；
- 每份 source 合并后创建完整逻辑 snapshot commit；
- 最近一次错误合并可以通过恢复父 commit 处理；
- 中间 source 的排除必须放到 P1 ancestor branch + replay；
- 隐私硬删除采用 workspace 级完整 purge，不能把版本恢复包装成数据删除。

---

# 测试说明

## 测试分层

| 测试层级 | 覆盖内容 |
|---|---|
| Unit | parser、WindowBuildPolicy、quote validation、dedupe、typed key、snapshot hash、commit number、restore policy、answer mode。 |
| Contract | CandidateObservation 禁止字段、五域 extraction result、EvidenceRef、ObservationRecord、AggregatedPersonaPattern、PersonaSnapshot、PersonaRepositoryCommit、PersonaHead、Answer。 |
| Integration | import → binding → window → extraction → validation → aggregation → commit → head → document → answer 全链路。 |
| E2E | 上传文件、生成新版本、查看版本历史、纠错生成新版本、恢复旧版本、回答固定 commit。 |
| Audit Tests | `/test` 展示 commit manifest、person snapshot refs、head 变化、provider trace 和 answer commit。 |
| Transaction Tests | 任一人物 snapshot 或 manifest 写入失败时不得移动 head；重试保持幂等。 |
| Reproducibility Tests | 相同 parent、source、pipeline 和 snapshot manifest 生成相同 hash；按 commit 读取结果一致。 |
| Eval Tests | quote precision、bucket accuracy、repeat consistency、time-split 和 answer boundedness。 |

## 推荐验证命令

```bash
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm test:eval
```

## 关键回归样例

1. 同一 source file 重复导入不会无意创建重复 Persona 变化。
2. 一份 source 成功合并后创建一个新的 commit，`commitNumber` 递增且 parent 正确。
3. provider 或任一 snapshot 构建失败时，`PersonaHead` 保持原 commit。
4. 没有有效观察的 source 仍可生成 `no_change` commit，并记录 source manifest。
5. 用户禁用一个 pattern 后，历史 snapshot 不变，新 correction commit 中该 pattern 不再 active。
6. 恢复 v3 时创建 v8 restore commit，v4–v7 仍可读取。
7. Persona 页面和 Answer 指定 v3/v8 时得到相应 snapshot 内容。
8. Answer 必须持久化 `personaCommitId`，后续 head 更新不改变已存 answer trace。
9. P0 API 拒绝“删除中间 source 并自动保留后续结果”的请求，返回 `selective_replay_not_available`。
10. workspace hard purge 删除 source、observation、commit、snapshot、head 和 answer trace。
11. 重叠窗口中的同一 quote 只计一个独立证据组。
12. Relationship A→B 不会写成 B→A。
13. Topic observation 不会静默提升为全局 DecisionProfile。
14. CandidateObservation 中出现 confidence/stability/timeScope/free dimension 时 contract 拒绝。

# 指标设计

## 产品指标

| 指标 | 定义 | 目标 |
|---|---|---|
| Import Success Rate | 标准输入成功解析比例 | MVP ≥ 90% 标准样例 |
| Binding Completion Rate | 需要确认的 speaker 完成绑定比例 | MVP ≥ 80% |
| Evidence Drawer Open Rate | 用户打开原文证据比例 | 观察指标 |
| Answer Boundedness Rate | 证据不足时正确使用 bounded/no_answer | 人工抽检合格 |
| Version History Usage | 用户查看历史 commit 的比例 | 观察指标 |
| Restore Success Rate | restore commit 原子创建并可读取的比例 | 100% |
| Workspace Purge Completion | workspace 完整删除成功比例 | 100% |

## 抽取与分类指标

| 指标 | 定义 |
|---|---|
| JSON Schema Compliance | provider 输出通过领域 Schema 的比例。 |
| Evidence Quote Precision | 通过 message/quote 原文验证的候选比例。 |
| Bucket Accuracy | CandidateObservation 被放入正确领域 key 的人工标注准确率。 |
| No-signal Precision | 返回 no_signal 的窗口是否确实没有本领域可用观察。 |
| Repeat Consistency | 同一窗口重复调用时，claim、quote 和 bucket 的一致性。 |
| Duplicate Evidence Inflation | 重叠窗口导致同一证据被重复计数的比例。 |

## 版本与质量指标

| 指标 | 定义 |
|---|---|
| Commit Atomicity Failure | 部分 snapshot 已写入但 head 错误移动的次数；目标为 0。 |
| Commit Reproducibility | 相同 manifest 是否生成相同 commit hash。 |
| Snapshot Read Reproducibility | 历史 commit 在不同时点读取结果是否一致。 |
| Storage Amplification | 逻辑 snapshot 总大小与物理存储增量之比。 |
| Unsupported Claim Rate | 没有有效 EvidenceRef 支持的 pattern 或 answer claim 比例。 |
| Overgeneralization Rate | 局部关系或主题 observation 被错误推广为全局模式的比例。 |
| Counter Evidence Recall | 反向观察是否在当前 snapshot 中被保留。 |
| Answer Commit Coverage | 已保存 answer 中携带明确 `personaCommitId` 的比例；目标 100%。 |
| Selective Replay Demand | 用户请求中间 source 排除的次数，用于评估 P1 优先级。 |
| Correction Effectiveness | correction commit 后同类错误是否减少。 |

# Roadmap

## Phase 0：合同与版本边界定稿，1 周

交付：

- CandidateObservation、ObservationRecord、PersonaPatternKey。
- PersonaSnapshot、PersonaRepositoryCommit、PersonaHead。
- Commit hash、source manifest、pipeline manifest 和 restore 语义 ADR。
- 禁止 confidence/stability/timeScope/free dimension 的 ADR。
- “P0 不支持任意 source unmerge”的明确产品边界。

验收：

- 能区分 provider 输出、验证观察、聚合状态、snapshot 和 commit。
- 合同测试拒绝所有禁止字段。
- commit 事务与 head 更新边界明确。

## Phase 1：输入、人物身份与 Lens，1–2 周

交付：

- 飞书 parser、JSONL validator。
- canonical timeline、reply graph、Import Quality Report。
- Person Registry、Binding、Analysis Lens。
- SourceDocument staged/merged 生命周期。

## Phase 2：Evidence Window 与观察验证，1–2 周

交付：

- Deterministic Window Builder。
- Window Orchestrator。
- 五域 provider Schema parser。
- Quote Validator。
- ObservationRecord、PersonEvidenceIndex 和 dedupe。
- `/test` provider/validation audit。

验收：

- 同一 timeline + policy 生成相同窗口。
- 窗口外引用和 quote mismatch 被拒绝。
- 相同 span 只形成一个独立证据组。

## Phase 3：DialogueProfile 与 DecisionProfile，2–3 周

交付：

- Dialogue/Decision 固定 key Schema。
- 窗口抽取 prompt 和 fixture。
- ObservationRecord 聚合 policy。
- read model 和审计 UI。

验收：

- 不出现模型自报 confidence。
- 不出现自由维度。
- 局部 scope 被保留。
- Bucket Accuracy 有人工基线。

## Phase 4：RelationshipMemory 与 TopicMemory，2–3 周

交付：

- 有向关系 Schema。
- Topic blocks 和 normalization。
- 第三方评价隔离。
- relationship/topic 聚合。

## Phase 5：CoreProfile、Snapshot Commit 与版本历史，2–3 周

交付：

- identity fact candidate/confirmation。
- global value observations。
- EvidenceSupportSummary、AggregatedPersonaPattern 和 lifecycle。
- PersonaSnapshotBuilder。
- PersonaRepositoryCommit、commit hash、source/pipeline manifest。
- PersonaHead 原子更新。
- no_change commit。
- restore commit。
- 基础版本列表与预览。

验收：

- 每份成功合并的 source 生成一个 commit。
- 任一 snapshot 失败时 head 不移动。
- 历史 snapshot 不可变且可重读。
- 恢复旧版本创建新 commit，不删除历史。

## Phase 6：PersonaDocument、页面与回答，2–3 周

交付：

- PersonaDocumentBuilder 按 commit 读取。
- 五域 Persona Profile。
- Evidence Drawer。
- active retrieval。
- Answer policy 和 commit pinning。
- feedback/correction commit。

验收：

- UI 不显示虚假置信度。
- 所有 answer 持久化 personaCommitId。
- head 更新后旧 answer 仍可复现。

## Phase 7：审计、导出与完整删除，2–3 周

交付：

- `/test` commit/snapshot/head 全链路审计。
- Persona 和版本历史导出。
- source retention policy。
- workspace hard purge。
- bucket/quote/repeat/commit eval。
- time-split 基础评估。

验收：

- workspace purge 删除全部 source、derived data、commit 和 answer trace。
- P0 不暴露误导性的单 source hard delete 按钮。

## Phase 8：P1 Episode、演化、版本语义 Diff 与 Source Replay，3–5 周

交付：

- SemanticEpisode、CrossWindowLink。
- Episode 例外审阅。
- profile evolution 和版本语义 diff。
- 多目标比较。
- DerivedPersonalityView。
- Selective Source Exclusion / Replay Plan。
- ancestor branch、后续事件重放和可选新 head。

## Phase 9：后置研究方向

- 多平台导入；
- embedding/graph retrieval；
- 关系地图；
- 小型 Persona simulation；
- 基于真实数据的微调或偏好优化。

# 风险与缓解

| 风险 | 表现 | 缓解 |
|---|---|---|
| Schema 合法但语义错误 | 输出格式正确，但 claim 或 bucket 错误 | quote precision、bucket accuracy、repeat consistency、人工 fixture。 |
| 模型自报虚假精确 | confidence 百分比被用户理解为概率 | 合同禁止 confidence；UI 展示证据摘要。 |
| 长期判断越界 | 单个窗口被说成稳定人格 | provider 不输出 stability；跨窗口聚合；scope policy。 |
| 模糊时间标签 | recent/long_term 无统一参照 | 保存真实 first/last timestamp，查询时动态派生。 |
| 维度漂移 | 模型创造新 dimension 或混用领域 | 固定 JSON 路径、additionalProperties false、typed key。 |
| Quote 幻觉 | 模型引用不存在或改写后的原话 | message 白名单、精确 quote validation。 |
| 重叠证据膨胀 | 同一证据被多窗口重复计数 | dedupe key、独立证据摘要、inflation metric。 |
| 关系方向错误 | A→B 写成 B→A | pair context 系统注入、有向主键、contract test。 |
| 第三方污染 | A 的评价成为 B 的人格事实 | evidence role、关系优先、直接证据要求。 |
| Topic 全局化 | 某主题立场成为所有决策风格 | normalized topic + scope + promotion policy。 |
| Lifecycle 被误读 | active 被写成“高度可信” | UI 文案规范、answer policy、misuse metric。 |
| Provider 成本过高 | 窗口 × 五域调用过多 | 幂等缓存、批量 block、确定性 skip、cost per validated observation。 |
| Snapshot 存储膨胀 | 每个文件都形成完整逻辑镜像 | copy-on-write、内容寻址、immutable block reuse、压缩和保留策略。 |
| Commit 部分成功 | 某些 person snapshot 已写入，head 却指向不完整状态 | 单事务 commit、staging table、finalize barrier、幂等重试。 |
| 用户误解“恢复”为删除 | 恢复旧版本后，历史 source 仍存在 | UI 明确区分 restore 与 hard purge；隐私删除只提供 workspace 级完整清理。 |
| 中间 source 难以拆除 | 删除 doc B 但希望保留 doc C/D 的所有影响 | P0 明确不支持；P1 ancestor branch + replay；记录 selective replay demand。 |
| 历史重放结果漂移 | replay 时模型或聚合版本不同 | 固定 pipeline manifest，优先复用 validated observations；必要时标记 non-identical replay。 |
| CoreProfile 太弱 | 用户期待 MBTI 或人格类型 | P1 实验派生视图；明确 P0 更注重可验证行为。 |
| 画像漂移 | 新对话使 summary 无解释变化 | commit history、source/pipeline manifest、snapshot compare 和 answer pinning。 |
| 隐私风险 | 上传未经同意的真实对话 | consent、workspace purge、导出、PII、访问控制和 retention policy。 |

# 结果说明

完成本 PRD 的 P0 后，系统应具备：

- 飞书 `.txt` / JSONL 标准化导入；
- canonical timeline、人物绑定和 Analysis Lens；
- 确定性 Evidence Window；
- 五域专属 provider Schema；
- 不含 confidence、stability、timeScope 或自由 dimension 的 CandidateObservation；
- message id / quote 原文验证；
- 不可变 ObservationRecord、EvidenceRef 和 PersonEvidenceIndex；
- 重叠证据去重；
- AggregatedPersonaPattern、EvidenceSupportSummary 和 snapshot 内 lifecycle；
- P0 收窄后的 CoreProfile；
- DialogueProfile、DecisionProfile、RelationshipMemory、TopicMemory；
- 每份成功 source merge 对应一个 `PersonaRepositoryCommit`；
- 单调 `commitNumber`、内容 `commitHash`、parent、source manifest 和 pipeline manifest；
- 每个 commit 下的不可变 `PersonaSnapshot[]` 与当前 `PersonaHead`；
- 历史版本预览和 restore commit；
- PersonaDocument、画像页面和 Evidence Drawer；
- 固定 `personaCommitId` 的 evidence-bounded Answer；
- 反馈和纠错通过新 commit 生效；
- `/test` 可按 commit 审计和复现。

P0 的“可追溯”明确指：

> 能够知道某份文件或纠错引入了哪个 commit，能够读取、比较和恢复该状态；不承诺低成本从任意历史中减去一份已合并文档。

对于删除边界：

- 合并前 source 可以丢弃；
- 最近一次错误合并可以通过 restore 父 commit 处理，但这不是隐私删除；
- 合并后的单 source 精确排除和后续结果重放属于 P1；
- 需要彻底清除时，P0 提供 workspace 级完整删除。

最终产品定位保持不变：

> 系统不是判断“这个人到底是什么人格”，而是把真实对话转成可验证的局部观察，并通过不可变版本历史构建可复现、可审计、可调用的人物 Persona。
