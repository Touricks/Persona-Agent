# Persona Agent PRD v6：Evidence-grounded Persona Memory / Evidence Window + Candidate Observation + 五域建模

> PRD 版本：2026-06-26  
> 文档类型：下一阶段产品需求设计  
> 基础文档：`Persona_Agent_PRD_v5_EvidenceWindow_五域建模.md`、`Persona_Agent_PRD_v4_EvidenceWindow_四域建模.md`、`目标核心功能清单_重组版.md`、`Branch · Branch · 项目发展方向讨论.txt`  
> 设计依据：当前 `person-agent` 的 evidence-first 架构，以及 Agentopia 中“Profile + Social Relationships via Memory + Dynamic States + Context Management + Long-term Memory Files + Profile Update”的建模思想。  
> 核心边界：本 PRD 设计的是“从带时间戳的真实对话中抽取可审计 Persona”的产品，不设计临床人格诊断，不设计无限制人格扮演，不复刻 Agentopia 的完整社会、职业、经济或多智能体生活模拟。

## 本版本关键决策

1. **JSONL 是唯一 canonical input format**；飞书 `.txt` 只作为导入适配器。
2. **Source Speaker 只绑定到稳定的 PersonEntity**，不永久绑定为 `target_person / self / other`。
3. **分析角色由 Analysis Lens 决定**；同一个人物在不同 Lens 中可以是 target、context 或 perspective，但记忆始终归属于 `person_id`。
4. Persona 固定拆为五个领域模块：`CoreProfile`、`DialogueProfile`、`DecisionProfile`、`RelationshipMemory[]`、`TopicMemory[]`。
5. **窗口级 LLM 输出统一收窄为 `CandidateObservation`**。模型只返回局部 claim、精确 message id、原文 quote、可选反向证据和少量 scope hints。
6. **LLM 不返回数值 `confidence`、`stability` 或 `timeScope`。**这三类字段无法通过 JSON Schema 保证语义可靠，P0 不把模型自报置信度作为事实。
7. **共享观察对象不包含自由字符串 `dimension`。**分类由五个领域各自的固定 JSON Schema 路径决定，例如 `decisionPatterns.evidence_threshold[]`；模型不能创造未定义维度。
8. `subjectPersonId`、`domain`、`windowId`、source refs、去重键、时间范围和状态全部由编排层注入或根据证据派生，不要求模型填写。
9. 模型返回的 message id 和 quote 必须经过服务端原文匹配。通过验证后，系统生成 `EvidenceRef` 和持久化的 `ObservationRecord`；验证失败的输出不得进入正式记忆。
10. 跨窗口聚合层生成 `AggregatedPersonaPattern`，展示真实的独立证据数量、来源文档数量、反向证据数量、首次观察时间和最近观察时间。
11. 聚合结果使用 `lifecycle` 管理产品状态：`candidate`、`active`、`mixed`、`needs_more_evidence`、`disabled`、`superseded`、`invalidated`。`active` 只表示满足当前产品使用条件，不表示心理学意义上的“稳定真相”。
12. **P0 的 CoreProfile 收窄为已确认身份事实和跨窗口全局价值模式。**Agentopia 启发的十维人格和 MBTI 派生展示移到 P1 实验能力，不作为 P0 强制抽取目标。
13. P0 不把语义 Episode 作为 Persona 抽取的硬前置条件；P0 使用确定性、可重放、可重叠的 Evidence Window。
14. 五个领域 Extractor 分别判断窗口对本领域是否有候选观察，可以返回 `ok`、`no_signal`、`not_applicable`、`needs_cross_window_support` 或 `insufficient_context`。
15. 重叠窗口只用于提高召回。相同 message/source span 在多个窗口出现时，必须映射到同一独立证据组，不得重复增加证据强度。
16. `PersonEvidenceIndex` 以 canonical message、Evidence Window、ObservationRecord 和已确认人物绑定为基础；P1 的 Semantic Episode 仅作为可选派生引用。
17. 语义 Episode 识别与 Episode Review 下放到 P1；Episode 可以重叠、多标签，不要求形成时间线唯一分区。
18. Persona 文档组装只组合五个领域的 active read model；记忆归并只处理证据验证、去重、聚合、patch、冲突、状态和版本。

---

# 基础信息

## 提效形式

全栈 Web 应用与证据驱动 AI 工作流。

项目从当前 **Judgment Transfer Console MVP** 拓展为 **Evidence-grounded Persona Memory System**。系统接受飞书 `.txt` 或标准 JSONL 对话，生成 speaker-neutral canonical timeline；用户将源说话人绑定到稳定人物实体，选择本次分析视角；系统基于 `reply_to`、时间间隔、参与者变化和窗口大小等确定性规则生成可重叠 Evidence Windows，再由五个领域模块分别抽取局部候选观察。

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
- 记忆 patch 与版本；
- 回答使用边界。

最终产品不是输出一个单一人格标签，而是建立一个可追溯、可更新、可纠错、可调用的 **Persona Document**。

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
12. 通过 memory patch、反向证据和版本机制维护长期 Persona。
13. 提供普通用户可理解的画像页面和完整 `/test` 审计台。
14. 支持基于 Persona 的新问题回答，但严格遵守 evidence boundary。
15. 在 P1 中识别可重叠 Semantic Episodes，并实验性提供十维人格或 MBTI 派生视图。
16. 建立时间切分评估，验证前期 Persona 是否能解释后期真实行为。

## 产品设计原则

### 身份、画像与分析角色分离

- `PersonEntity` 回答“这个人是谁”。
- Persona 五域模型回答“从对话中观察到了什么”。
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

### 变化可追溯

- 新证据不能直接覆盖旧模式。
- 更新必须形成 patch、diff、反向证据、disable 或 supersede 关系。
- 重叠窗口不得将同一 evidence span 重复计算。
- 用户可以纠错、禁用和撤销。
- 删除原始文档后，依赖该证据的观察和模式必须失效或重算。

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
| P0-08 | P0 | 证据窗口生成 | 基于 `reply_to`、时间间隔、参与者变化、最大消息数和最大 token 数等确定性规则，将 canonical timeline 生成可重放、可配置、可重叠的 `EvidenceWindow`。优先保持明确 reply thread；超长窗口使用滑动切分并保留前后上下文。窗口只是局部分析容器，不声称具有唯一正确的语义事件边界。 |
| P0-09 | P0 | 窗口级模块抽取编排 | 将每个 Evidence Window 按 Analysis Lens 分发给五个领域 Extractor。每个 Extractor 使用领域专属 JSON Schema 返回固定字段中的 `CandidateObservation[]`，并可返回 `ok`、`no_signal`、`not_applicable`、`needs_cross_window_support` 或 `insufficient_context`。编排层负责注入人物和窗口上下文、调用重试、trace、禁止字段校验和幂等缓存；不设置先行的统一“可分析性模型”。 |
| P0-10 | P0 | 候选证据验证与人物证据索引 | 对每个 CandidateObservation 的 message id 和 quote 做精确原文匹配，生成正式 `EvidenceRef`、去重键和 `ObservationRecord`。索引区分 speaker person、participant persons、mentioned persons、evidence role、domain、typed pattern key、binding status 和窗口来源。相同 span 出现在多个重叠窗口时只计为一个独立证据组。未确认身份的 speaker 只能保留待处理候选，不得写入正式 Persona memory。 |

### P0：Persona 领域建模层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-11 | P0 | 核心画像建模 | P0 CoreProfile 只包含 `identityFacts` 和 `globalValuePatterns`。身份事实只来自用户确认、明确自述候选或 source metadata；明确自述仍需用户确认后才成为事实。全局价值模式必须由多个独立证据组支持，并由跨窗口聚合层生成。P0 不强制生成 Agentopia 十维人格、MBTI、Big Five 或其他人格类型。 |
| P0-12 | P0 | 对话画像建模 | Dialogue Extractor 在固定 `DialogueDimension` Schema 下返回观察，例如 directness、hedging、warmth、supportiveness、boundary、initiative、conflict style、repair style、evidence orientation、emotional disclosure、memory usage。维度由 JSON 字段位置确定，CandidateObservation 内不重复填写 dimension。局部行为必须保留关系、主题和场景 scope，不能静默全局化。 |
| P0-13 | P0 | 决策画像建模 | Decision Extractor 在固定 `DecisionDimension` Schema 下返回观察，例如 problem framing、decision criteria、evidence threshold、risk handling、uncertainty handling、tradeoff style、responsibility boundary、time horizon、stakeholder consideration、action orientation。读取模型使用 `Record<DecisionDimension, AggregatedPersonaPattern[]>`；模型只负责窗口级观察，跨窗口聚合和 lifecycle 由系统负责。 |
| P0-14 | P0 | 关系记忆建模 | Relationship Extractor 只分析至少包含两个已确认人物的窗口，维护 `ownerPersonId -> counterpartPersonId` 的有向关系观察。固定 `RelationshipDimension` 包括 attitude、trust、closeness、role expectation、interaction pattern、conflict/repair 和 stage change。第三方评价优先写入评价者对被评价者的关系记忆，不直接写成被评价者人格事实。 |
| P0-15 | P0 | 主题记忆建模 | Topic Extractor 对明确主题下的表达或选择生成观察，按 `person_id + normalized_topic` 维护。固定 `TopicMemoryDimension` 包括 stance、preference、recurring concern、risk boundary 和 relevant experience。模型可以返回原始 topic label；topic normalization 由系统或单独受控流程完成。单个主题中的观察不得自动提升为全局 DecisionProfile 或 CoreProfile。 |

### P0：聚合与文档层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-16 | P0 | 跨窗口聚合与版本管理 | 接收验证后的 ObservationRecord，先执行 overlap deduplication，再按 typed pattern key、人物、scope 和证据角色进行聚类。系统生成 `AggregatedPersonaPattern`，记录 observation ids、真实证据摘要、首次/最近观察时间和 lifecycle。不同领域可以配置不同的激活阈值。新增证据不得覆盖旧模式；冲突进入反向证据、`mixed`、`needs_more_evidence` 或 `EvidenceGap`。 |
| P0-17 | P0 | 人物画像文档组装 | 将 `CoreProfile`、`DialogueProfile`、`DecisionProfile`、`RelationshipMemory[]` 和 `TopicMemory[]` 的 active read model 组装为统一 `PersonaDocument` / `PersonaProfileVersion`，并挂载 dynamic context 和 evidence gaps。该模块只负责组合读取，不产生新的观察、模式或分类。 |

### P0：用户使用与治理层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-18 | P0 | 人格画像页面 | 面向普通用户展示五域画像。每个模式显示自然语言总结、独立证据数量、来源文档数量、首次/最近观察时间、反向证据数量和适用范围。P0 不显示“置信度 82%”或“稳定人格分数”。 |
| P0-19 | P0 | 证据展开面板 | 用户点击任意模式或记忆时，可查看 ObservationRecord、支持与反向 EvidenceRef、Evidence Window、source document、source span、quote、去重证据组、观察时间范围和 lifecycle。P1 存在 Semantic Episode 时可额外展示 episode 引用，但它不是证据成立的必要条件。 |
| P0-20 | P0 | 基于人格记忆的回答 | 用户提交新问题时，系统根据当前 Analysis Lens 检索五域 active patterns 和 evidence gaps，生成 `direct`、`applied`、`bounded` 或 `no_answer` 回答。回答必须区分证据支持、场景迁移和不确定项；不得把 lifecycle 当成概率，也不得冒充目标人物本人。 |
| P0-21 | P0 | 证据缺口处理 | 任一 Extractor、验证、聚合或回答流程在没有相关观察、证据冲突、上下文截断、缺少跨窗口支持或缺少近期信息时，可生成 `EvidenceGap`，并给出建议补充的问题、材料或场景类型。 |
| P0-22 | P0 | 反馈与纠错 | 用户可对 binding、Evidence Window 排除状态、EvidenceRef、ObservationRecord、AggregatedPersonaPattern、关系/主题归属和回答进行纠错、禁用或补充证据。系统生成可撤销的 correction 或 memory patch，不修改原始 source evidence。 |
| P0-23 | P0 | 人格审计测试台 | `/test` 展示 source documents、bindings、Analysis Lens、Evidence Windows、五域 provider raw output、CandidateObservation、证据验证失败、ObservationRecord、PersonEvidenceIndex、AggregatedPersonaPattern、lifecycle 变更、PersonaDocument 和 answer trace。支持检查禁止字段、Schema 路径分类、quote 匹配和重复证据计数。 |
| P0-24 | P0 | 隐私与同意边界 | 导入真实对话前提示数据权利和同意要求；支持 source document 删除、依赖观察和模式失效、人物画像导出、记忆导出和 workspace 级数据清理。 |

### P1：语义事件、演化、实验人格视图与评估

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P1-01 | P1 | 语义 Episode 识别 | 基于多个 Evidence Windows、ObservationRecord、主题连续性、参与者、时间关系和跨窗口引用，派生 decision、conflict、support 等 `SemanticEpisode`。Episode 可以重叠、跨文档并具有多个 interaction types，不要求形成唯一分区。 |
| P1-02 | P1 | Episode 例外审阅 | 只对存在歧义标记、彼此冲突、跨度过长、影响 profile evolution 或被高影响回答引用的 Episode 提供人工审阅。不要求全量审阅。 |
| P1-03 | P1 | 跨窗口引用关联 | 识别“还是按上次说的办”“你之前答应过我”等长程引用，建立 `CrossWindowLink`。链接使用 candidate/confirmed/rejected 状态和证据引用，不使用模型自报数值置信度。 |
| P1-04 | P1 | 人物合并与拆分 | 用户可合并重复人物并保留 bindings、evidence refs、ObservationRecord、聚合历史和 audit log；必要时支持 split。 |
| P1-05 | P1 | 历史回填抽取 | context person 后续被加入 target set 时，从历史窗口和证据索引回填五域观察。 |
| P1-06 | P1 | 人格画像演化 | 基于真实 timestamp、pattern version 和 Semantic Episode 展示新增、减弱、反向证据、失效和关系阶段变化。 |
| P1-07 | P1 | 活跃记忆检索增强 | 在 P0 确定性检索基础上增加 relevance ranking、时效性、salience、CrossWindowLink 和 Semantic Episode 排序。 |
| P1-08 | P1 | 记忆变更对比界面 | 展示 observation、pattern 和 patch 的新增、合并、禁用、supersede、冲突和恢复关系。 |
| P1-09 | P1 | 近期动态状态 | 从近期对话中抽取压力、疲劳、冲突、目标变化和阶段性状态。动态状态只影响当前回答，不自动进入长期 CoreProfile 或 DecisionProfile。 |
| P1-10 | P1 | 时间切分评估 | 用前 70% 时间段构建 Persona，用后 30% 测试态度、判断方向、回应风格和关系变化。 |
| P1-11 | P1 | 多目标画像比较 | 在多 target Lens 下生成共同模式、差异模式和关系模式；比较结果为派生视图，不合并人物底层记忆。 |
| P1-12 | P1 | 校验器与质量指标 | 增加 unsupported claim、quote mismatch、wrong bucket、overgeneralization、domain boundary、duplicate evidence inflation 和 answer evidence coverage 指标。 |
| P1-13 | P1 | 实验人格维度与 MBTI 派生视图 | 在已有 Dialogue、Decision、Relationship、Topic 和 Core value patterns 基础上，实验性派生 Agentopia 十维人格、MBTI 或其他维度视图。输出必须标记为 `experimental_derived_view`，展示来源模式和缺失维度，不写入 identity fact，也不作为 P0 answer 的强事实。 |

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
4. `ObservationRecord` 是服务端验证后的持久化观察；只有 quote 与 message id 匹配成功后才能创建。
5. `AggregatedPersonaPattern` 是系统跨窗口聚合结果；provider 不直接生成 lifecycle。
6. lifecycle 是产品状态，不是概率或心理学稳定性。
7. 时间标签不持久化为 recent/long_term；系统只保存真实 first/last observed timestamp。
8. Evidence Window 是确定性上下文容器，不是 LLM 语义结论。
9. P0 不设置独立“窗口可分析性模型”；各领域 Extractor 自行返回状态。
10. 五个领域分别拥有独立 Schema、prompt、fixtures、contract tests、聚合 policy 和审计视图。
11. PersonEvidenceIndex 负责人物归属、领域 key、证据角色和去重，不负责产生模式。
12. 重叠窗口只能提高召回，不能提高同一证据的计数。
13. 文档组装只负责组合读取，不产生新模式。
14. 记忆归并只处理验证、聚类、证据摘要、lifecycle、patch、冲突和版本。
15. dynamic context 和 evidence gaps 是横切能力。
16. provider request 可以批量返回多个领域 block，但验证、持久化、聚合和 trace 必须按领域隔离。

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

- `identityFacts` 只能来自用户确认、明确自述候选或 source metadata。
- 明确自述候选成为正式 identity fact 前必须经过用户确认或可信规则确认。
- 不允许根据语言风格推断姓名、性别、年龄、生日、职业或组织。
- `globalValuePatterns` 至少需要多个独立证据组，并应覆盖不同时间点或不同场景。
- P0 CoreProfile 不强制生成十维人格、MBTI 或 Big Five。
- CoreProfile 不保存决策模式；DecisionProfile 独立负责判断方式。
- CoreProfile 不包含外貌、健康、收入、资产和 possessions 等生活模拟字段。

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
- `subjectPersonId`、domain、pattern key、window id 和时间范围由系统注入。
- ObservationRecord 不包含模型自报置信度。
- `firstObservedAt` 和 `lastObservedAt` 根据 EvidenceRef timestamp 派生。
- 同一精确 evidence span 使用相同 dedupe key。
- ObservationRecord 支持 validated、rejected、invalidated 状态。

## 跨窗口聚合与 lifecycle

- 聚合前必须按 dedupe key 去重。
- 证据摘要展示 `distinctEvidenceCount`、`sourceDocumentCount`、`supportMessageCount`、`counterEvidenceCount`、`firstObservedAt`、`lastObservedAt`。
- lifecycle 由领域 policy 根据证据摘要、scope、反向证据和用户审阅计算。
- provider 不直接输出 lifecycle。
- `active` 表示可以被当前产品流程使用，不表示心理学意义上的稳定。
- `mixed` 必须保留支持和反向观察。
- 新证据不得直接覆盖旧模式。
- PersonaDocument 只能引用五个领域有效 read model。

## 页面、回答与治理

- Persona 页面不得显示未经校准的数值置信度。
- 页面展示独立证据数量、来源覆盖、观察时间范围、反向证据和适用 scope。
- Evidence Drawer 能追溯到 CandidateObservation、ObservationRecord、EvidenceRef 和原始消息。
- Answer 必须输出 `direct`、`applied`、`bounded` 或 `no_answer`。
- Answer 不得把 lifecycle 翻译成概率。
- 删除 source document 后，依赖观察和模式必须重算或失效。
- 用户纠错不得修改原始 canonical message。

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
12. 系统为合法观察注入 subject person、domain、typed pattern key、window、时间范围和 dedupe key，生成 ObservationRecord。
13. PersonEvidenceIndex 登记人物归属、evidence role、scope 和独立证据组。
14. 各领域 Aggregator 对 ObservationRecord 去重、聚类并生成 AggregatedPersonaPattern。
15. lifecycle policy 根据证据摘要、反向证据、scope 和用户反馈更新模式状态。
16. CoreProfile 组装身份事实与全局价值模式。
17. DialogueProfile、DecisionProfile、RelationshipMemory、TopicMemory 组装固定 key 下的模式。
18. PersonaDocumentBuilder 生成统一读取文档。
19. 用户在 Persona Profile 查看五域画像、证据摘要和原文。
20. 用户可以纠错 binding、EvidenceRef、ObservationRecord、pattern 或回答。
21. 用户提出新问题；检索层选取相关 active patterns 和 EvidenceGap。
22. Answer policy 选择 direct、applied、bounded 或 no_answer。
23. `/test` 展示 provider raw output、Schema 验证、quote 验证、观察归一化、聚合和回答 trace。
24. P1 可生成 Semantic Episode、跨窗口链接、实验人格维度和多目标比较。

---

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
17. 作为用户，我希望纠错后生成可撤销变更，不修改原始聊天。
18. 作为用户，我希望新问题回答使用证据和适用范围，而不是冒充目标人物。
19. 作为测试人员，我希望 Schema 明确拒绝 confidence、stability、timeScope 和自由 dimension。
20. 作为测试人员，我希望比较同一窗口多次调用时的 claim、quote 和分类一致性。
21. 作为测试人员，我希望检查错误分类、quote mismatch 和重复证据膨胀。
22. 作为测试人员，我希望 P1 人格维度派生与 P0 事实模型隔离。

---

# 本版本不写入交付承诺的内容

- 不承诺临床人格诊断。
- 不承诺标准化心理测量效度。
- 不承诺 P0 输出 Agentopia 十维人格、MBTI 或 Big Five。
- 不承诺数值置信度具有统计校准意义。
- 不承诺 JSON Schema 合规等于语义分类正确。
- 不承诺从对话自动确认姓名、性别、生日、年龄、职业或真实身份。
- 不承诺无用户确认的 Person merge。
- 不承诺从单个窗口生成长期全局人格结论。
- 不承诺 P0 自动恢复整条时间线唯一正确的语义 Episode 边界。
- 不承诺 P0 解决所有跨月、跨文档隐式引用。
- 不承诺 unrestricted impersonation 或“复刻某个人”。
- 不承诺 P0 完成跨多人物共同画像。
- 不承诺所有聊天平台导入格式。
- 不承诺图数据库、向量数据库或长期生产部署已完成。
- 不承诺 Agentopia 式生活模拟或基于模拟轨迹训练 LLM。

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
9. AggregatedPersonaPattern、EvidenceSupportSummary、lifecycle 和 MemoryPatch。
10. PersonaDocument、Persona Profile、Evidence Drawer 和 Persona-grounded Answer。
11. `/test` 五域抽取、证据验证、聚合和回答审计。
12. 反馈、纠错、删除失效和基础导出。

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
  routes/persona-document.ts
  routes/persona-answer.ts
  routes/persona-eval.ts
  routes/semantic-episodes.ts             # P1

apps/web/
  workspace/import/
  workspace/import-quality/
  workspace/person-registry/
  workspace/speaker-binding/
  workspace/analysis-lens/
  workspace/persona-profile/
  workspace/persona-answer/
  test/evidence-window-audit/
  test/observation-audit/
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
  jobs/memory-consolidation.ts
  jobs/persona-document-build.ts
  jobs/evaluation.ts
  jobs/semantic-episode-recognition.ts    # P1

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
  memory-patch.ts
  persona-document.ts
  persona-profile-version.ts
  persona-answer.ts
  semantic-episode.ts                   # P1
  cross-window-link.ts                  # P1
  derived-personality-view.ts           # P1

packages/db/
  schema/import.ts
  schema/person.ts
  schema/evidence-window.ts
  schema/observation.ts
  schema/persona.ts
  repositories/import-repository.ts
  repositories/person-repository.ts
  repositories/evidence-window-repository.ts
  repositories/observation-repository.ts
  repositories/persona-domain-repository.ts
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
  lifecycle-policy/
  memory-patch-policy/
  answer-policy/
  deletion-policy/
  eval-policy/
  semantic-episode-policy/              # P1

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
  memory-diff/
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
             AggregatedPersonaPattern + EvidenceSummary + Lifecycle
                                       |
                                       v
                             Memory Patch & Versioning
                                       |
                                       v
                          PersonaDocument / ProfileVersion
                                       |
                           +-----------+-----------+
                           |                       |
                           v                       v
                    Persona Profile       Persona-grounded Answer
                           |
                           v
                        /test Audit
```

### 组件职责

- Web：导入、身份确认、Lens 选择、五域画像、证据摘要、原文证据、纠错和审计。
- API：合同校验、禁止字段拒绝、人物和领域上下文注入、状态迁移、权限和 repository 访问。
- Worker：长文本解析、窗口生成、五域 provider 调用、证据验证、ObservationRecord、聚合和文档组装。
- Contracts：跨 Web/API/Worker/Test 的单一 DTO 事实源。
- Persona Core：确定性 windowing、quote validation、证据去重、领域提升规则、lifecycle、source-link、版本和回答 policy。
- AI Package：领域专属 JSON Schema、窗口抽取 prompt、structured output parser 和 fixture。
- DB：原始证据、身份、窗口、provider 原始输出、观察、证据索引、聚合模式、patch、版本和反馈持久化。

## Agentopia 思想的产品化映射

| Agentopia 做法 | 论文位置 | 本项目中的映射 |
|---|---:|---|
| Persona 由 Profile、Social Relationships、Dynamic States 组成 | p.5 | CoreProfile、DecisionProfile、RelationshipMemory、DynamicContext；对话和主题为真实聊天产品扩展。 |
| 关系通过 inter-character memory 表示 | p.5–6 | 有向 RelationshipMemory。 |
| 长期记忆使用 general、characters、others 文件 | p.6、p.23–24 | Core、Dialogue、Decision、Relationship、Topic 五域持久化结构。 |
| Profile 含身份、人格、技能、价值等 | p.23–24、p.36 | P0 只保留可可靠支持的身份事实和全局价值；十维人格改为 P1 派生视图。 |
| 每年根据经历更新 Profile | p.34、p.79 | 新 ObservationRecord 经聚合形成版本变化，保留证据和反向证据。 |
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
DynamicContextObservation[]、EvidenceGap[]、EvidenceRef[]、MemoryPatch[]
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
| `SourceDocument` | 记录一次原始文件导入及解析状态。 |
| `CanonicalTimelineMessage` | 统一表示可回溯消息。 |
| `SourceSpeaker` | 表示某个文档中的原始 speaker label。 |
| `PersonEntity` | 表示 workspace 内稳定人物身份。 |
| `SpeakerPersonBinding` | 将 source speaker 绑定到 PersonEntity。 |
| `AnalysisLens` | 定义当前分析的 perspective、targets、context 和 excluded persons。 |
| `EvidenceWindow` | 为模型提供确定性局部上下文。 |
| `CandidateObservation` | provider 返回的最小局部观察；只含 claim 和证据指针。 |
| `ObservationRecord` | 服务端证据验证后持久化的观察。 |
| `EvidenceRef` | 指向已验证原始消息与 source span。 |
| `PersonEvidenceIndex` | 建立人物、领域 key、证据角色、窗口和去重组之间的索引。 |
| `EvidenceSupportSummary` | 用事实统计描述模式的证据覆盖。 |
| `AggregatedPersonaPattern` | 跨窗口归并后的可展示、可检索模式。 |
| `CoreProfile` | 已确认身份事实和跨窗口全局价值。 |
| `DialogueProfile` | 固定对话维度下的模式集合。 |
| `DecisionProfile` | 固定决策维度下的模式集合。 |
| `RelationshipMemory` | 有向人物对之间的关系模式。 |
| `TopicMemory` | 某人物在某主题下的模式。 |
| `EvidenceGap` | 记录不足、冲突或缺少上下文。 |
| `MemoryPatch` | 描述模式状态和版本变化。 |
| `PersonaDocument` | 聚合五域 active read model。 |
| `PersonaGroundedAnswer` | 表示有证据边界的回答。 |
| `SemanticEpisode` | P1 的可重叠语义事件。 |
| `DerivedPersonalityView` | P1 的实验人格维度或 MBTI 派生视图。 |

## SourceDocument

用途：记录原始文件和解析生命周期。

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
};
```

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

用途：保存通过证据验证的候选观察。

```ts
export type ObservationScope = {
  counterpartPersonIds?: string[];
  normalizedTopics?: string[];
  situationTags?: string[];
};

export type ObservationRecord = {
  id: string;
  workspaceId: string;
  subjectPersonId: string;
  patternKey: PersonaPatternKey;
  windowId: string;
  claim: string;
  evidenceRefs: EvidenceRef[];
  counterEvidenceRefs: EvidenceRef[];
  scope?: ObservationScope;
  distinctEvidenceKeys: string[];
  firstObservedAt: string;
  lastObservedAt: string;
  validationStatus: "validated" | "rejected" | "invalidated";
  providerTraceId: string;
  createdAt: string;
};
```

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

用途：管理模式是否可被当前产品流程使用，不表示心理学稳定性。

```ts
export type PatternLifecycle =
  | "candidate"
  | "active"
  | "mixed"
  | "needs_more_evidence"
  | "disabled"
  | "superseded"
  | "invalidated";
```

## AggregatedPersonaPattern

用途：表示跨窗口归并后的模式。

```ts
export type AggregatedPersonaPattern = {
  id: string;
  workspaceId: string;
  personId: string;
  patternKey: PersonaPatternKey;
  summary: string;
  observationIds: string[];
  scope?: ObservationScope;
  evidenceSummary: EvidenceSupportSummary;
  lifecycle: PatternLifecycle;
  createdAt: string;
  updatedAt: string;
};
```

聚合规则：

- 聚合只读取 validated ObservationRecord；
- 先按 dedupeKey 去重，再计算证据摘要；
- lifecycle 由领域 policy 计算；
- summary 可以由确定性模板或受控 LLM 总结生成；
- 如果使用 LLM 生成 summary，输入仅为已验证 observations，输出只允许 summary 和引用 observation ids；
- summary 模型同样不返回 confidence、stability 或 timeScope。

---
## CoreProfile

用途：存储 P0 可靠边界内的身份事实和跨场景价值模式。

```ts
export type CoreProfile = {
  id: string;
  workspaceId: string;
  personId: string;
  version: number;
  identityFacts: ConfirmedIdentityFact[];
  globalValuePatterns: AggregatedPersonaPattern[];
  status: "active" | "superseded";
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
  version: number;
  dimensions: Record<DialogueDimension, AggregatedPersonaPattern[]>;
  status: "active" | "superseded";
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
  version: number;
  decisionPatterns: Record<DecisionDimension, AggregatedPersonaPattern[]>;
  status: "active" | "superseded";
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
  version: number;
  dimensions: Record<RelationshipDimension, AggregatedPersonaPattern[]>;
  status: "active" | "superseded";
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
  normalizedTopic: string;
  originalTopicLabels: string[];
  version: number;
  dimensions: Record<TopicMemoryDimension, AggregatedPersonaPattern[]>;
  status: "active" | "superseded";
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

## MemoryPatch

用途：描述观察和模式的可撤销状态变化。

```ts
export type MemoryPatchOperation =
  | { op: "add_observation"; observationId: string }
  | { op: "activate_pattern"; patternId: string }
  | { op: "mark_mixed"; patternId: string; reason: string }
  | { op: "needs_more_evidence"; patternId: string; reason: string }
  | { op: "disable_pattern"; patternId: string; reason: string }
  | { op: "supersede_pattern"; oldPatternId: string; newPatternId: string }
  | { op: "invalidate_observation"; observationId: string; reason: string }
  | { op: "no_op"; reason: string };

export type MemoryPatch = {
  id: string;
  workspaceId: string;
  personId: string;
  operations: MemoryPatchOperation[];
  sourceObservationIds: string[];
  status: "proposed" | "applied" | "rejected" | "reverted";
  createdAt: string;
  appliedAt?: string;
};
```

## PersonaDocument

用途：提供面向页面和回答的五域统一读取对象。

```ts
export type PersonaDocument = {
  id: string;
  workspaceId: string;
  personId: string;
  version: number;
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

## PersonaProfileVersion

用途：记录一次完整 Persona read model 快照。

```ts
export type PersonaProfileVersion = {
  id: string;
  workspaceId: string;
  personId: string;
  version: number;
  sourceDocumentIds: string[];
  activePatternIds: string[];
  generatedAt: string;
  previousVersionId?: string;
};
```

## PersonaGroundedAnswer

用途：表示基于模式和证据的有边界回答。

```ts
export type PersonaGroundedAnswer = {
  id: string;
  workspaceId: string;
  analysisLensId: string;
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
| Correction Guidance | 用户纠错、受影响 observation/pattern | correction proposal | 不修改原始证据；转 MemoryPatch。 |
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
- 不使用 invalidated、disabled 或 superseded pattern；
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
- 分类纠错不修改原始 CandidateObservation 和 EvidenceRef，只产生审计 patch。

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

方案：

- pattern 保留 observation ids；
- summary 可重建；
- patch 和 version 不覆盖旧结果；
- lifecycle 变化必须记录触发证据；
- 用户可查看 diff 和撤销。

---

# 测试说明

## 测试分层

| 层级 | 覆盖 |
|---|---|
| Unit | JSONL parser、飞书 parser、reply policy、WindowBuildPolicy、quote matcher、dedupe、typed pattern key、lifecycle、domain promotion、deletion policy。 |
| Contract | CandidateObservation 禁止字段、五域 extraction result、EvidenceRef、ObservationRecord、PersonEvidenceIndex、AggregatedPersonaPattern、五域 profile、MemoryPatch、Answer。 |
| Integration | import → binding → window → provider output → quote validation → ObservationRecord → aggregation → PersonaDocument → answer。 |
| E2E | 上传、绑定、查看画像、展开证据、纠错、提问和删除。 |
| Audit | provider raw output、Schema parse、quote validation、bucket key、dedupe、lifecycle 和 answer trace。 |
| Eval | bucket accuracy、quote precision、repeat consistency、time-split prediction、boundedness。 |

## 推荐验证命令

```bash
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm test:eval
```

## 关键回归样例

1. CandidateObservation 含 `confidence` 时 Schema 拒绝。
2. CandidateObservation 含 `stability`、`timeScope` 或 `dimension` 时 Schema 拒绝。
3. Decision 输出使用未知 key 时 Schema 拒绝。
4. messageId 不在窗口白名单中时验证失败。
5. quote 与原文不匹配时不创建 EvidenceRef。
6. 同一 quote 出现在三个重叠窗口中，只形成一个独立证据组。
7. Dialogue 短窗口可以生成 directness observation，但不会直接产生 active 全局模式。
8. Decision 窗口可以在多个固定 key 下生成观察，但每条都引用精确消息。
9. 关系窗口少于两个已确认人物时返回 `not_applicable`。
10. Alice 说 Bob 靠谱，只支持 Alice→Bob 关系观察。
11. 职业主题下的风险偏好保留 topic scope。
12. 两个支持观察和一个反向观察生成 mixed lifecycle，并保留全部 EvidenceRef。
13. `firstObservedAt` 和 `lastObservedAt` 从原始 timestamp 派生。
14. 删除 source document 后，相关 ObservationRecord invalidated，pattern 重算。
15. P1 DerivedPersonalityView 不出现在 P0 answer 强事实列表。
16. provider 多次返回不同 bucket 时，repeat consistency eval 标记失败样例。
17. summary 模型尝试新增未引用 observation 时验证失败。

---

# 指标设计

## 产品指标

| 指标 | 定义 | P0 目标 |
|---|---|---|
| Import Success Rate | 标准飞书样例与 JSONL 成功生成 timeline 的比例 | ≥ 90% |
| Binding Completion Rate | 用户完成必要身份绑定的比例 | ≥ 80% |
| Window Build Success Rate | 可解析 timeline 成功生成窗口的比例 | ≥ 99% |
| Provider Schema Conformance | provider 输出通过领域 Schema 的比例 | ≥ 95% |
| Quote Validation Pass Rate | 候选 evidence 可在原文匹配的比例 | 持续监控 |
| Active Pattern Evidence Coverage | active pattern 带有效 EvidenceRef 的比例 | 100% |
| Correction Completion Rate | 用户纠错生成 patch 并生效的比例 | ≥ 95% |
| Answer Boundedness Compliance | 缺证据时正确使用 bounded/no_answer 的比例 | 人工抽检合格 |

## 抽取与分类指标

| 指标 | 定义 |
|---|---|
| Candidate Observation Yield | 每个领域、每个窗口产生合法候选观察的比例。 |
| No-signal Rate | 各领域返回 no_signal 的比例。 |
| Insufficient-context Rate | 各领域上下文不足的比例和原因。 |
| Quote Precision | 通过人工抽检确认 quote 真正支持 claim 的比例。 |
| Bucket Accuracy | 候选观察被分入正确固定领域 key 的比例。 |
| Repeat Classification Consistency | 同一输入重复调用时 key 和 claim 是否一致。 |
| Forbidden Field Rate | provider 输出 confidence、stability、timeScope、dimension 等禁止字段的比例，目标为 0。 |
| Duplicate Evidence Inflation Rate | 同一 dedupe key 被错误计为多个独立证据的比例，目标为 0。 |
| Cost per Validated Observation | 获得一条通过验证观察的平均 token、调用数和费用。 |

## 质量指标

| 指标 | 定义 |
|---|---|
| Unsupported Claim Rate | claim 与引用原文不匹配或超出原文含义的比例。 |
| Overgeneralization Rate | 局部关系、主题或窗口观察被错误全局化的比例。 |
| Domain Boundary Violation Rate | 关系/主题模式未经 policy 进入全局 Dialogue/Decision/Core 的比例。 |
| Third-party Contamination Rate | 第三方评价错误写入被评价者全局画像的比例。 |
| Counter Evidence Recall | 系统保留反向证据的能力。 |
| Lifecycle Misuse Rate | UI 或回答把 lifecycle 误表述为概率或心理学稳定性的比例。 |
| Memory Precision | 回答检索出的模式与当前问题的相关性。 |
| Temporal Generalization | 前期模式对后期真实对话的解释能力。 |
| Correction Effectiveness | 用户纠错后同类错误是否减少。 |
| Derived View Leakage Rate（P1） | 实验人格派生结果错误进入 P0 强事实或回答的比例，目标为 0。 |

---

# Roadmap

## Phase 0：合同与边界定稿，1 周

交付：

- CandidateObservation。
- 五域专属 extraction Schema。
- PersonaPatternKey。
- EvidenceRef、ObservationRecord、PersonEvidenceIndex。
- EvidenceSupportSummary、AggregatedPersonaPattern、PatternLifecycle。
- 禁止 confidence/stability/timeScope/free dimension 的 ADR。
- CoreProfile P0 收窄与 P1 DerivedPersonalityView ADR。

验收：

- 能区分 provider 输出、验证观察、聚合模式和最终文档。
- 合同测试能拒绝所有禁止字段。
- 领域 key 无自由字符串扩展。

## Phase 1：输入、人物身份与 Lens，1–2 周

交付：

- 飞书 parser、JSONL validator。
- canonical timeline、reply graph、Import Quality Report。
- Person Registry、Binding、Analysis Lens。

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
- relationship/topic 聚合与 patch。

## Phase 5：CoreProfile、跨窗口聚合与版本，2–3 周

交付：

- identity fact candidate/confirmation。
- global value observations。
- EvidenceSupportSummary。
- lifecycle policy。
- AggregatedPersonaPattern。
- MemoryPatch 和版本。

验收：

- P0 不生成十维人格或 MBTI 强结论。
- active pattern 显示证据摘要和 scope。
- 反向证据进入 mixed 或 EvidenceGap。

## Phase 6：PersonaDocument、页面与回答，2–3 周

交付：

- PersonaDocumentBuilder。
- 五域 Persona Profile。
- Evidence Drawer。
- active retrieval。
- Answer policy。
- feedback/correction。

验收：

- UI 不显示虚假置信度。
- answer 不把 lifecycle 翻译成概率。
- 所有输出可回溯到原文。

## Phase 7：审计、删除与基础评估，2–3 周

交付：

- `/test` 全链路审计。
- source deletion invalidation。
- bucket/quote/repeat eval。
- time-split 基础评估。
- 成本指标。

## Phase 8：P1 Episode、演化与实验人格视图，3–4 周

交付：

- SemanticEpisode、CrossWindowLink。
- Episode 例外审阅。
- profile evolution、memory diff。
- 多目标比较。
- DerivedPersonalityView。
- 更强质量校验。

## Phase 9：后置研究方向

- 多平台导入；
- embedding/graph retrieval；
- 关系地图；
- 小型 Persona simulation；
- 基于真实数据的微调或偏好优化。

---

# 风险与缓解

| 风险 | 表现 | 缓解 |
|---|---|---|
| Schema 合法但语义错误 | 输出格式正确，但 claim 或 bucket 错误 | quote precision、bucket accuracy、repeat consistency、人工 fixture。 |
| 模型自报虚假精确 | confidence 百分比被用户理解为概率 | 合同禁止 confidence；UI 展示证据摘要。 |
| 长期判断越界 | 单个窗口被说成稳定人格 | provider 不输出 stability；聚合 lifecycle；scope policy。 |
| 模糊时间标签 | recent/long_term 无统一参照 | 保存真实 first/last timestamp，查询时动态派生。 |
| 维度漂移 | 模型创造新 dimension 或混用领域 | 固定 JSON 路径、additionalProperties false、typed key。 |
| Quote 幻觉 | 模型引用不存在或改写后的原话 | message 白名单、精确 quote validation。 |
| 重叠证据膨胀 | 同一证据被多窗口重复计数 | dedupe key、独立证据摘要、inflation metric。 |
| 关系方向错误 | A→B 写成 B→A | pair context 系统注入、有向主键、contract test。 |
| 第三方污染 | A 的评价成为 B 的人格事实 | evidence role、关系优先、直接证据要求。 |
| Topic 全局化 | 某主题立场成为所有决策风格 | normalized topic + scope + promotion policy。 |
| Lifecycle 被误读 | active 被写成“高度可信” | UI 文案规范、answer policy、misuse metric。 |
| Provider 成本过高 | 窗口 × 五域调用过多 | 幂等缓存、批量 block、确定性 skip、cost per validated observation。 |
| CoreProfile 太弱 | 用户期待 MBTI 或人格类型 | P1 实验派生视图；明确 P0 更注重可验证行为。 |
| 画像漂移 | 新对话使 summary 无解释变化 | observation ids、版本、diff、可重建 summary。 |
| 隐私风险 | 上传未经同意的真实对话 | consent、删除、导出、PII、访问控制。 |

---

# 结果说明

完成本 PRD 的 P0 后，系统应具备：

- 飞书 `.txt` / JSONL 标准化导入；
- canonical timeline、人物绑定和 Analysis Lens；
- 确定性 Evidence Window；
- 五域专属 provider Schema；
- 不含 confidence、stability、timeScope 或自由 dimension 的 CandidateObservation；
- message id / quote 原文验证；
- ObservationRecord、EvidenceRef 和 PersonEvidenceIndex；
- 重叠证据去重；
- AggregatedPersonaPattern、EvidenceSupportSummary 和 lifecycle；
- P0 收窄后的 CoreProfile；
- DialogueProfile、DecisionProfile、RelationshipMemory、TopicMemory；
- PersonaDocument、画像页面和 Evidence Drawer；
- evidence-bounded Answer；
- 反馈、纠错、删除失效和 `/test` 审计。

最终产品定位保持为：

> 系统不要求模型一次性判断“这个人是什么人格”，也不把模型自报置信度包装成事实。系统让模型在受控局部窗口中提出有原文引用的候选观察，再由确定性证据验证、领域约束、跨窗口去重、真实时间统计和 lifecycle 管理，构建一个可追溯、可更新、可纠错、可调用的 Persona Memory。
