# Persona Agent PRD v5：Evidence-grounded Persona Memory / Evidence Window + 五域 Persona 建模

> PRD 版本：2026-06-26  
> 文档类型：下一阶段产品需求设计  
> 基础文档：`Persona_Agent_PRD_v4_EvidenceWindow_四域建模.md`、`Persona_Agent_PRD_v3_四域建模.md`、`目标核心功能清单_重组版.md`、`Branch · Branch · 项目发展方向讨论.txt`  
> 设计依据：当前 `person-agent` 的 evidence-first 架构，以及 Agentopia 中“Profile + Social Relationships via Memory + Dynamic States + Context Management + Long-term Memory Files + Profile Update”的建模思想。  
> 核心边界：本 PRD 设计的是“从带时间戳的真实对话中抽取可审计 Persona”的产品，不设计临床人格诊断，不设计无限制人格扮演，不复刻 Agentopia 的完整社会、职业、经济或多智能体生活模拟。

## 本版本关键决策

1. **JSONL 是唯一 canonical input format**；飞书 `.txt` 只作为导入适配器。
2. **Source Speaker 只绑定到稳定的 PersonEntity**，不永久绑定为 `target_person / self / other`。
3. **分析角色由 Analysis Lens 决定**；同一个人物在不同 Lens 中可以是 target、context 或 perspective，但记忆始终归属于 `person_id`。
4. **Persona 固定拆为五个领域模块**：`CoreProfile`、`DialogueProfile`、`DecisionProfile`、`RelationshipMemory[]`、`TopicMemory[]`。
5. `EvidenceBackedSignal` 是五个模块共享的底层合同，不再作为独立业务抽取模块。
6. `dynamicContext` 与 `evidenceGaps` 是横切能力，不作为第六、第七个 Persona 主模块。
7. **DecisionProfile 与 RelationshipMemory、TopicMemory 在领域职责上平级。**它们的存储基数不同：DecisionProfile 每人每版本一个，RelationshipMemory 按有向人物对维护，TopicMemory 按人物与主题维护。
8. **P0 不把语义 Episode 作为 Persona 抽取的硬前置条件。**真实聊天没有唯一正确事件边界，完整时间线的语义切分容易成为单点故障。
9. **P0 使用确定性、可重放、可重叠的 Evidence Window。**窗口只是局部分析上下文容器，不声称它是唯一正确的事件单元。
10. **五个领域 Extractor 分别判断窗口对本领域是否有候选证据。**Extractor 可以输出 candidate signals、`no_signal` 或 `insufficient_context`；不设置额外的统一“可分析性模型”。
11. **跨窗口聚合后才能判断 recurring/stable。**重叠窗口中的同一消息或 evidence span 必须去重，不能因重复出现而抬高证据强度。
12. **PersonEvidenceIndex 以 canonical message、Evidence Window 和候选 evidence span 为基础。**它不再依赖已审阅 Episode，P1 的 Semantic Episode 只作为可选派生引用。
13. **语义 Episode 识别与 Episode Review 下放到 P1。**Semantic Episode 可以跨窗口、重叠并具有多个 interaction types，不要求形成对时间线的唯一分区；人工只审阅低置信、冲突或高影响对象。
14. 人物画像文档组装只组合五个模块的结果；人物记忆归并只处理 patch、冲突、状态和版本。
---

# 基础信息

## 提效形式

全栈 Web 应用与证据驱动 AI 工作流。

项目从当前 **Judgment Transfer Console MVP** 拓展为 **Evidence-grounded Persona Memory System**。系统接受飞书 `.txt` 或标准 JSONL 对话，生成 speaker-neutral canonical timeline；用户将源说话人绑定到稳定人物实体，选择本次分析视角；系统基于 `reply_to`、时间间隔、参与者变化和窗口大小等确定性规则生成可重叠 Evidence Windows，再由五个领域模块分别抽取候选证据并进行跨窗口聚合。

最终产品不是输出一个单一人格标签，而是建立一个可追溯、可更新、可纠错、可调用的 **Persona Document**。每个画像结论必须能回到原始消息、Evidence Window 和精确 evidence span；每个长期记忆必须携带 source refs；每个推断必须区分观察、归纳、反证与不确定。P1 可以进一步生成语义 Episode，但 Episode 不作为 P0 画像抽取的唯一入口或事实边界。

## 项目名称

**Persona Agent：Dialogue-to-Persona Memory**

## 产品一句话

把带时间戳的真实对话转化为可审计的五域人物画像与长期记忆，并在新问题中提供有证据边界的判断迁移和沟通建议。

## 目标用户

| 用户类型 | 主要需求 |
|---|---|
| 自我反思用户 | 从长期聊天、复盘或访谈记录中理解自己的表达方式、判断模式和关系处理习惯。 |
| 学习他人判断方式的用户 | 基于导师、同事、合作伙伴等真实对话，学习对方如何判断、拒绝、推进问题和处理冲突。 |
| 团队协作用户 | 理解团队成员的沟通偏好、判断差异、关系模式和主题关注点。 |
| 研究与测试人员 | 审计 Persona 抽取是否有证据支撑，检查过度推断、关系污染、窗口重复计数、无证据记忆和回答边界。 |

## 核心目标

1. 稳定接收飞书 `.txt` 与 JSONL 两种输入，并统一为 canonical JSONL。
2. 生成 speaker-neutral、可回溯、包含 reply graph 的 canonical timeline。
3. 通过 Person Registry 与 Speaker Identity Binding 解决跨文件人物身份一致性。
4. 通过 Analysis Lens 将“人物身份”和“本次分析目标”分离。
5. 以确定性规则生成可重放、可重叠的 Evidence Windows，为五个领域模块提供局部上下文。
6. 让 CoreProfile、DialogueProfile、DecisionProfile、RelationshipMemory 和 TopicMemory 分别判断窗口是否包含本领域候选证据，并允许返回 `no_signal` 或 `insufficient_context`。
7. 建立 PersonEvidenceIndex，明确候选证据属于谁、来自哪个窗口、扮演什么 evidence role、能支持哪个 Persona 模块。
8. 通过跨窗口去重与聚合，将局部 single-event evidence 转化为 recurring、stable、mixed 或 uncertain 信号。
9. 通过 memory patch、反证处理和版本机制维护长期 Persona。
10. 提供普通用户可理解的画像页面和完整 `/test` 审计台。
11. 支持基于 Persona 的新问题回答，但严格遵守 evidence boundary。
12. 在 P1 中识别可重叠的 Semantic Episodes，用于 profile evolution、长程关系分析、审计与时间切分评估，而不反向阻塞 P0 抽取。
13. 建立时间切分评估，验证前期 Persona 是否能解释后期真实行为。

## 产品设计原则

### 身份、画像与分析角色分离

- `PersonEntity` 回答“这个人是谁”。
- Persona 五域模型回答“对这个人观察到了什么”。
- `AnalysisLens` 回答“这次要分析谁、从谁的视角分析、谁只是上下文”。
- `target_person` 不是永久身份，不决定记忆归属。

### 证据优先

- 原始 source document 是事实源。
- canonical timeline 是证据标准化层。
- `EvidenceWindow` 是 P0 的局部上下文容器，不是语义事件真相。
- `CandidateEvidenceSpan` 是领域 Extractor 标出的候选证据。
- `PersonEvidenceIndex` 是证据归属、去重和使用权限层。
- `EvidenceBackedSignal` 是候选观察，不等于绝对人格事实。
- `SemanticEpisode` 是 P1 派生结构，可以重叠、多标签，也不能覆盖原始证据。
- Persona Document 不能覆盖或改写原始证据。

### 不把切分做成单点故障

- P0 不要求模型对整条时间线给出唯一 Episode 边界。
- Evidence Window 主要由确定性规则生成，并保留前后重叠上下文。
- 五个领域模块各自决定窗口对本领域是否有信号，不能由统一布尔值裁决“是否可分析”。
- 某个窗口输出 `no_signal` 不代表其他领域也无信号。
- P1 Semantic Episode 的识别失败不得使已经可追溯的 P0 signals 失效。

### 模块边界优先

- 关系中的行为默认留在 RelationshipMemory。
- 某一主题中的结论默认留在 TopicMemory。
- 跨主题、跨关系的判断方式由 DecisionProfile 承接；

### 变化可追溯

- 新证据不能直接覆盖旧记忆。
- 重叠窗口不得将同一 evidence span 重复计算为多次独立证据。
- 当用户提交原始文档进入记忆系统后，不再可以删除原始文档，否则依赖该证据的画像会进入风险状态。

---

# 功能说明

## 目标核心功能清单

> 组织方式：**输入与身份层 → 证据窗口与候选证据层 → Persona 领域建模层 → 文档与记忆层 → 用户使用与治理层**。  
> Persona 领域层固定拆为五个独立模块：**核心画像、对话画像、决策画像、关系记忆、主题记忆**。  
> P0 不依赖完整语义 Episode；P1 再补充可重叠的 Semantic Episode 和例外审阅。

### P0：输入与身份层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-01 | P0 | 对话数据导入与标准格式转换 | 支持飞书 `.txt` 与 JSONL 两种输入。JSONL 是系统唯一 canonical input format；飞书 `.txt` 仅作为导入适配器，必须先转换为 canonical JSONL。每条消息必须包含 `message_id`、`timestamp`、`speaker`、`text`、`reply_to`。下游模块不得直接消费飞书原始文本。 |
| P0-02 | P0 | 源说话人识别与时间线规范化 | 从 canonical JSONL 中识别 `SourceSpeaker`，生成 speaker-neutral canonical timeline，并保留消息顺序、时间戳、原始 speaker label、reply graph、source span 和 parse confidence。此阶段不判断真实身份，也不分配 `target/self/other`。 |
| P0-03 | P0 | 导入质量报告 | 展示 speaker 数量及样例、timestamp 覆盖率、重复或乱序消息、低置信片段、`reply_to` 失败、疑似系统消息和不可分析内容。导入质量不足时允许用户修正、重新解析或中止后续流程。 |
| P0-04 | P0 | 人物注册表 | Workspace 内维护稳定的 `PersonEntity`，至少包含 `person_id`、canonical name、aliases、person type 和 created/updated metadata。所有画像、关系记忆、主题记忆和证据归属均绑定到 `person_id`，不绑定到源 speaker label。 |
| P0-05 | P0 | 说话人身份绑定 | 用户将每个 `SourceSpeaker` 绑定到已有 `PersonEntity`、创建新人物、标记 unknown 或 ignore。系统可根据 alias 和历史绑定给出候选建议，但不得仅凭 LLM 推测自动合并真实人物。该模块只回答“这个 speaker 是谁”。 |
| P0-06 | P0 | 分析视角选择 | 用户在身份绑定后选择当前分析视角，包括 `perspective_person_id`、一个或多个 `target_person_ids`、`context_person_ids` 和 `excluded_person_ids`。分析角色只对当前 lens 有效，不改变人物永久身份，也不决定记忆归属。 |

### P0：证据窗口与候选证据层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-07 | P0 | 人格画像本体与共享信号协议 | 定义系统允许生成的五类 Persona 领域对象：`CoreProfile`、`DialogueProfile`、`DecisionProfile`、`RelationshipMemory[]`、`TopicMemory[]`。统一定义 `EvidenceBackedSignal`，至少包含 `subjectPersonId`、`claim`、`dimension`、`confidence`、`stability`、`timeScope`、`evidenceRefs`、`counterEvidenceRefs`、`evidenceWindowIds`、`distinctEvidenceKeys` 和 `status`。该模块只定义合同与边界，不执行具体领域抽取。 |
| P0-08 | P0 | 证据窗口生成 | 基于参与者变化、最大消息数和最大 token 数等确定性规则，将 canonical timeline 生成 `EvidenceWindow`。优先保持明确 reply thread；超长窗口使用滑动切分，并保留前后上下文。窗口只是局部分析容器，不具有唯一正确的语义事件边界。 |
| P0-09 | P0 | 窗口级模块抽取编排 | 将每个 Evidence Window 按 Analysis Lens 分发给 CoreProfile、DialogueProfile、DecisionProfile、RelationshipMemory、TopicMemory 五个领域 Extractor。每个 Extractor 独立返回 candidate signals、`no_signal`、`not_applicable`、`needs_cross_window_support` 或 `insufficient_context`。不增加一个先行的统一“可分析性模型”；该模块只负责调度、重试、结构化输出、trace 和共享状态协议，领域语义归各领域模块所有。 |
| P0-10 | P0 | 人物证据索引与候选证据登记 | 将 canonical messages、Evidence Windows、`CandidateEvidenceSpan`、已确认 speaker-person binding 和领域抽取结果关联到 `person_id`。索引区分 speaker person、participant persons、mentioned persons、evidence role、domain、binding status 和 `dedupeKey`。同一 evidence span 即使出现在多个重叠窗口中，也只能计为一个独立证据组。未确认身份的 speaker 只能保留为 candidate evidence，不得写入正式 Persona memory。该模块不生成稳定画像结论。 |

### P0：Persona 领域建模层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-11 | P0 | 核心画像建模 | CoreProfile Extractor 从 Evidence Windows 中生成身份事实候选、十维人格倾向和全局价值的窗口级信号，并通过跨窗口聚合形成 `CoreProfile`。① `identityFacts` 只存用户确认、明确自述或 source metadata 支持的姓名、别名、角色、组织和背景；② `personalityDimensions` 使用 confidence、control、curiosity、empathy、extraversion、feeling、intuition、judging、patience、responsibility 十维证据化倾向；③ `globalValues` 只允许由跨主题、跨时间和不同去重证据组支持。MBTI 仅可作为可选派生展示。该模块不再承载判断模式。 |
| P0-12 | P0 | 对话画像建模 | DialogueProfile Extractor 从局部窗口中抽取 directness、hedging、warmth、supportiveness、boundary、initiative、conflict style、repair style、evidence orientation、emotional disclosure 和 memory usage。局部语言行为可以形成 `single_event` 候选；跨窗口聚合后才能形成 recurring/stable。该模块只描述“此人如何表达和互动”，不推断基础身份，也不把单一关系场景直接推广为全局风格。 |
| P0-13 | P0 | 决策画像建模 | DecisionProfile Extractor 从 Evidence Windows 中抽取人物“如何界定问题、需要多少证据、如何处理风险和不确定性、如何权衡、如何划分责任、偏向何种时间尺度及如何推进行动”等判断模式。`decisionPatterns` 按固定 `DecisionDimension` 建模为 `Record<DecisionDimension, EvidenceBackedSignal[]>`；单一窗口只能形成 single-event 或 needs-cross-window-support，跨窗口去重聚合后才可成为 recurring/stable。关系特定或主题特定的判断默认留在 RelationshipMemory / TopicMemory，只有满足域间提升条件才进入全局 DecisionProfile。 |
| P0-14 | P0 | 关系记忆建模 | Relationship Extractor 只分析至少包含两个已确认人物的窗口，维护 `ownerPersonId -> counterpartPersonId` 的 `RelationshipMemory`，包括 attitude、trust、closeness、recurring interaction pattern、conflict/repair pattern 和 relationship stage signals。支持单向关系、关系不对称和关系漂移。第三方评价默认写入评价者的关系记忆或低置信外部观察，不直接写成被评价者稳定人格。 |
| P0-15 | P0 | 主题记忆建模 | Topic Extractor 从具有明确主题表达或选择的窗口中生成 `TopicMemory` 候选，按 `person_id + topic` 维护 stance、preference、recurring concern、risk boundary、relevant experience 和 evidence refs。首批主题覆盖职业、学习、亲密关系、冲突、金钱、责任、风险与合作。某一主题中的结论不得自动推广到其他主题、DecisionProfile 或 CoreProfile。 |

### P0：文档与记忆层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-16 | P0 | 人物记忆归并与版本管理 | 接收五个领域模块产生的窗口级候选信号和 memory patches，执行 overlap deduplication、跨窗口聚合、source-link validation、反证处理和状态迁移。`recurring/stable` 必须基于不同 `distinctEvidenceKeys`，不能按窗口数量直接累计。新增证据不得覆盖旧记忆；冲突内容进入 `counterEvidence`、`mixed` 或 `evidenceGap`。支持 `candidate`、`active`、`disabled`、`superseded` 等状态，并生成可追溯版本。 |
| P0-17 | P0 | 人物画像文档组装 | 将 `CoreProfile`、`DialogueProfile`、`DecisionProfile`、`RelationshipMemory[]` 和 `TopicMemory[]` 的 active version 组装为统一 `PersonaDocument` / `PersonaProfileVersion`，并挂载 `dynamicContext` 与 `evidenceGaps`。该模块只生成面向读取和展示的组合视图，不允许产生新的 Persona claim，也不得改变各领域模块的原始输出。 |

### P0：用户使用与治理层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-18 | P0 | 人格画像页面 | 面向普通用户展示单个人物的五类画像：核心画像、对话画像、决策画像、关系记忆和主题记忆，并展示系统记住的内容、时间范围、反证和不确定项。P0 支持在当前分析视角中切换人物；跨多目标的共同模式与差异比较放在 P1。 |
| P0-19 | P0 | 证据展开面板 | 用户点击任意画像 claim、signal 或 memory entry 时，可查看支持证据、反证、时间范围、Evidence Window、source document、source span、quote、置信度、去重证据组和审阅状态。P1 存在 Semantic Episode 时可额外展示 episode 引用，但它不是证据成立的必要条件。 |
| P0-20 | P0 | 基于人格记忆的回答 | 用户提交新问题时，系统根据当前分析视角检索相关 `CoreProfile`、`DialogueProfile`、`DecisionProfile`、`RelationshipMemory`、`TopicMemory` 和 evidence gaps，生成 `direct`、`applied`、`bounded` 或 `no_answer` 回答。回答必须区分证据支持、迁移推测和不确定项，不得冒充目标人物本人。 |
| P0-21 | P0 | 证据缺口处理 | 任一领域 Extractor、跨窗口聚合或回答流程在证据不足、证据冲突、上下文截断、缺少跨窗口支持或缺少近期信息时，可生成 `EvidenceGap`，并给出建议补充的问题、材料或场景类型。Evidence gap 是横切能力，不属于某一个 Persona 领域模块。 |
| P0-22 | P0 | 反馈与纠错 | 用户可对 speaker-person binding、Evidence Window 排除状态、候选 evidence span、核心画像、对话画像、决策画像、关系记忆、主题记忆和回答进行纠错、禁用或补充证据。系统生成可撤销的 binding correction、evidence exclusion、correction guidance 或 memory patch，不修改原始 source evidence。 |
| P0-23 | P0 | 人格审计测试台 | `/test` 展示 source documents、source speakers、person registry、bindings、analysis lenses、Evidence Windows、窗口构建原因、五域 WindowExtractionResult、CandidateEvidenceSpan、PersonEvidenceIndex、memory patches、profile versions、evidence gaps、answer trace 和 feedback trace。审计视图需支持按窗口、人物、领域和去重证据组追踪。 |
| P0-24 | P0 | 隐私与同意边界 | 导入真实对话前提示数据权利和同意要求；支持 source document 删除、依赖记忆失效、人物画像导出、记忆导出和 workspace 级数据清理。删除原始证据后，依赖该证据的 active claim 必须失效或进入风险状态。 |

### P1：语义事件、演化、检索与评估

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P1-01 | P1 | 语义 Episode 识别 | 基于多个 Evidence Windows、候选证据、主题连续性、参与者、时间关系和跨窗口引用，派生 decision、conflict、support、planning、feedback、refusal、relationship maintenance、self disclosure 等 `SemanticEpisode`。Episode 可以重叠、跨文档并具有多个 interaction types，不要求对时间线形成唯一分区，也不作为 P0 signal 的有效性前提。 |
| P1-02 | P1 | Episode 例外审阅 | 只对低置信、彼此冲突、跨越较长时间、影响 profile evolution 或被高影响回答引用的 Semantic Episode 提供合并、拆分、重标、排除和确认操作。不要求用户逐个审阅全部窗口或全部 Episode。 |
| P1-03 | P1 | 跨窗口引用关联 | 识别“还是按上次说的办”“你之前答应过我”等长程引用，将当前窗口与历史消息、窗口或 Semantic Episode 建立 `CrossWindowLink`。低置信关联只作为上下文建议，不直接增加稳定性。 |
| P1-04 | P1 | 人物合并与拆分 | 当用户发现重复 Person 时，可将 `from_person_id` 合并到 `into_person_id`；保留 evidence refs、bindings、audit log 和历史版本，并重新执行五类 Persona 模块的聚合。必要时支持误合并后的 split。 |
| P1-05 | P1 | 历史回填抽取 | context person 后续被加入 target set 时，从历史 source documents、Evidence Windows 和人物证据索引中回填生成其核心画像、对话画像、决策画像、关系记忆、主题记忆和 evidence gaps。 |
| P1-06 | P1 | 人格画像演化 | 基于时间戳、窗口级证据、Semantic Episodes 和版本数据展示各 Persona 模块在不同时间段的新增、减弱、反证、过期、稳定和关系阶段变化。该功能不修改原始 memory，只生成时间比较视图。 |
| P1-07 | P1 | 活跃记忆检索 | 基于当前问题、分析视角和目标人物，从五类 Persona 模块中检索相关 active signals 与 memory。P0 可先使用确定性规则，P1 增加 relevance ranking、时效性、salience、CrossWindowLink 和 Semantic Episode 排序。 |
| P1-08 | P1 | 记忆变更对比界面 | 展示 memory patch 对长期记忆的新增、修改、禁用、supersede、冲突和恢复关系，帮助用户理解系统如何更新“记住的内容”。 |
| P1-09 | P1 | 近期动态状态信号 | 从近期对话中抽取压力、疲劳、冲突、目标变化、短期情绪和阶段性状态。Dynamic context 可影响当前回答，但默认不写入 CoreProfile 或 DecisionProfile，也不得自动升级为长期人格或稳定判断模式。 |
| P1-10 | P1 | 时间切分评估 | 使用前 70% 时间段构建 Persona，使用后 30% 测试后续态度、判断方向、回应风格和关系变化。评估 evidence coverage、unsupported claim rate、temporal generalization、memory precision、counter-evidence recall、boundedness，以及 P1 Semantic Episode 对结果的增益。 |
| P1-11 | P1 | 多目标画像比较 | 在多 target 分析视角下生成共同模式、差异模式和关系模式。比较结果是派生视图，不合并各人物的底层 Persona memory。 |
| P1-12 | P1 | 校验器与质量指标 | 增加 unsupported claim detector、overgeneralization detector、source-ref integrity checker、counter-evidence checker、duplicate evidence inflation checker 和 answer evidence coverage metrics。P0 保证 schema、去重和 source-link 合法，P1 提供更强的语义校验和质量评估。 |

### P2：后续扩展

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P2-01 | P2 | 多来源导入 | 在飞书 `.txt` 与 JSONL 稳定后，支持 Slack、Discord、Telegram、CSV 和 meeting transcript 等格式。所有格式仍必须先转换为 canonical JSONL。 |
| P2-02 | P2 | 关系图谱提示与关系地图 | 在不依赖复杂图数据库的前提下，可视化人物关系、主题关系、Evidence Window、Semantic Episode 和证据连接，帮助用户理解 Persona memory 的结构。 |
| P2-03 | P2 | 向量检索与图检索 | 在核心闭环稳定后接入 embedding retrieval 或 graph retrieval，提高长期记忆召回、跨主题检索、多人物关系检索和长程引用解析能力。 |
| P2-04 | P2 | 小型模拟沙盒 | 小规模模拟 2–3 个 persona 在固定场景下的互动，用于研究、评估和 demo，不作为主用户流程。 |
| P2-05 | P2 | 高级评估数据集 | 基于真实 timestamped dialogue 构建更完整的 persona extraction / judgment transfer evaluation set，为后续微调或偏好优化做准备。 |

## 模块分工约束

1. `EvidenceWindow` 是确定性上下文容器，不是 LLM 语义结论。
2. `EvidenceBackedSignal` 是共享合同，不是独立业务抽取模块。
3. P0 不设置单独的“窗口可分析性模型”；每个领域 Extractor 通过统一 status 协议自行返回是否有信号。
4. 核心画像、对话画像、决策画像、关系记忆、主题记忆分别拥有独立 schema、prompt、window-level extractor、cross-window aggregation policy、verifier rules、fixtures 和 contract tests。
5. `DecisionProfile`、`RelationshipMemory[]` 与 `TopicMemory[]` 在领域职责上平级，但数据基数不同：DecisionProfile 每个 person/version 一个；RelationshipMemory 每个有向人物对/version 一个；TopicMemory 每个 person/topic/version 一个。
6. `PersonEvidenceIndex` 负责登记候选 evidence span、人物归属、领域、证据角色和去重键，不负责生成 stable Persona claim。
7. 重叠窗口只能提高召回，不能提高同一证据的计数；稳定性按不同 `distinctEvidenceKeys`、时间窗口、关系和主题计算。
8. 人物画像文档组装只负责组合读取，不产生新结论。
9. 人物记忆归并与版本管理只处理 patch、冲突、状态和版本，不重新执行领域抽取。
10. `dynamicContext` 和 `evidenceGaps` 是横切能力，不作为第六、第七个 Persona 主模块。
11. P1 `SemanticEpisode` 是派生解释层；它可以帮助演化分析和审计，但不能成为 P0 Persona 的唯一证据来源。
12. 逻辑上五个领域 Extractor 必须保持独立合同；为控制成本，运行时可以在一次 provider request 中批量返回五个独立 domain blocks，但 trace、状态、验证和聚合仍必须按领域隔离。

---

# 核心功能验收标准

## 输入与规范化

- JSONL 每一行必须通过 schema validation。
- 飞书 `.txt` 必须先转换为 canonical JSONL。
- 每条消息必须包含 `message_id`、`timestamp`、`speaker`、`text`、`reply_to`。
- `message_id` 在同一 source document 内唯一，并在重复导入时保持稳定。
- `reply_to` 必须为字符串数组；数组中的 id 必须存在，且不得指向自身。
- parser 不得依据语义猜测回复关系；无法确定时写入空数组并产生 warning。
- 每条 canonical message 必须保留 source span 和 parse confidence。
- 下游模块只能消费 canonical timeline，不直接消费飞书原文。

## Person Registry、身份绑定与 Analysis Lens

- 同一个 source speaker 在不同文档中可以绑定到同一 `PersonEntity`。
- 绑定必须支持已有 Person、新建 Person、unknown、ignore。
- alias suggestion 只作为建议；自动合并人物在 P0 中禁止。
- 未确认绑定的 source speaker 不得写入正式 Persona memory。
- Analysis Lens 支持一个或多个 target persons。
- `perspectivePersonId`、target、context、excluded 仅为当前 Lens 角色，不改变 `PersonEntity`。
- 记忆归属只按 `person_id`，不得按 target role 或 speaker label。

## 人格画像本体与共享信号

- 五个 Persona 主模块只能是 `CoreProfile`、`DialogueProfile`、`DecisionProfile`、`RelationshipMemory[]`、`TopicMemory[]`。
- 所有推断型结论必须使用 `EvidenceBackedSignal`。
- 身份事实与推断信号必须使用不同数据类型和来源政策。
- 单一独立证据组只能生成 `single_event` 或 `uncertain` 信号。
- `recurring/stable` 必须来自多个不同 `distinctEvidenceKeys`、多个时间点，且不存在未处理的强反证。
- 同一 message/evidence span 因重叠窗口重复出现，不得被算作多次证据。
- 十维人格不得显示为临床或标准心理量表分数。
- MBTI 不得由单个窗口或单次对话直接生成，也不得写成 identity fact。

## Evidence Window

- Evidence Window 必须由确定性、版本化的 `WindowBuildPolicy` 生成；同一输入和配置重复运行结果一致。
- 窗口优先保留明确 `reply_to` thread；时间间隔、参与者变化仅作为辅助规则。
- 每个窗口必须记录 message ids、参与人物、未确认 source speakers、时间范围、构建原因、上下文重叠和配置版本。
- 窗口必须支持最大消息数和最大 token 数限制。
- 滑动窗口必须保留可配置 overlap，例如前后 3–5 条消息，但不得造成证据重复计数。
- Evidence Window 不要求拥有 interaction type、完整事件 summary 或唯一语义边界。
- 某一窗口被排除只影响该窗口的抽取调度，不删除其中的 canonical messages。
- P0 不要求用户逐个审阅全部窗口。

## 窗口级模块抽取

- 五个领域 Extractor 必须分别返回结构化 `WindowExtractionResult`。
- 每个结果状态至少支持 `candidate`、`single_event_evidence`、`no_signal`、`not_applicable`、`needs_cross_window_support` 和 `insufficient_context`。
- `no_signal` 只表示当前领域没有候选信号，不得自动影响其他领域。
- `insufficient_context` 必须说明缺少的上下文类型，不得强行生成 claim。
- 每个 candidate signal 必须引用精确 message ids、source spans 和 Evidence Window id。
- 不允许设置一个独立模型先给整个窗口判定统一的“可分析/不可分析”布尔值。
- 未确认身份的目标人物只能生成待处理 candidate evidence，不得进入 active memory。

## 人物证据索引与去重

- PersonEvidenceIndex 必须区分 speaker、participant、mentioned person。
- PersonEvidenceIndex 必须记录 domain、evidence role、binding status、Evidence Window 和 `dedupeKey`。
- 同一个 source span 的多个窗口引用必须归入同一独立证据组。
- `third_party_report` 默认不能支持被评价者的 stable CoreProfile 或 DecisionProfile。
- `unknown_speaker`、`system_or_metadata` 不得写入正式 Persona memory。
- P0 的 PersonEvidenceIndex 不得依赖 Semantic Episode 是否已生成或已审阅。
- P1 Episode id 只能作为可选附加引用，不得替代 message/source span。

## 核心画像建模

- `identityFacts` 只能来自用户确认、明确自述或 source metadata。
- 不允许根据语言风格推断姓名、性别、年龄、生日、职业或组织。
- `personalityDimensions` 必须是证据化倾向，不是绝对分数或身份标签。
- `globalValues` 至少需要跨主题或跨时间的不同证据组，不得由单次自我声明直接升级。
- CoreProfile 不负责保存 decision patterns；判断方式由独立 `DecisionProfile` 负责。
- 核心画像不得包含 beauty、health、weekly income、deposit、possessions 等 Agentopia 生活模拟字段。

## 对话画像建模

- 支持 directness、hedging、warmth、supportiveness、boundary、initiative、conflict style、repair style、evidence orientation、emotional disclosure、memory usage。
- 每个维度允许多个情境化信号，而不是强制一个全局分值。
- 3–10 个连续 turn 可以形成局部 `single_event` 证据，但不能仅凭该窗口生成 stable。
- 单一关系中的表现不得直接升级为全局对话风格。
- 对话画像必须能区分情境差异，例如“在工作讨论中直接，在情绪话题中保留”。

## 决策画像建模

- `DecisionProfile` 必须使用固定 `DecisionDimension` 枚举，P0 至少覆盖 problem framing、decision criteria、evidence threshold、risk handling、uncertainty handling、tradeoff style、responsibility boundary、time horizon、stakeholder consideration 和 action orientation。
- 规范化读取模型使用 `Record<DecisionDimension, EvidenceBackedSignal[]>`；没有证据的维度返回空数组。数据库可使用稀疏行存储，但 API 合同必须归一化为完整 Record。
- 单一窗口可以形成某一维度的 `single_event` 候选，但不能直接形成全局 stable decision pattern。
- 只在某一关系或某一主题中出现的判断模式，默认保留在 RelationshipMemory 或 TopicMemory，并记录 scope；不得静默写入全局 DecisionProfile。
- DecisionProfile 是 Persona-grounded Answer / Judgment Transfer 的优先检索输入之一，但回答仍必须结合当前 topic、relationship 和 evidence gap。
- DecisionProfile 不输出“理性/感性”等绝对标签，也不等同于 MBTI 的 thinking/feeling 轴。

## 关系记忆建模

- 关系记忆必须由 `ownerPersonId -> counterpartPersonId` 唯一确定方向。
- A 对 B 和 B 对 A 必须可同时存在且内容不同。
- 不使用全局客观的 friend/lover/rival 标签作为事实源。
- 只有至少两个已确认人物参与的证据窗口，才可形成正式关系互动候选。
- 第三方评价首先支持评价者的态度或关系记忆，不直接支持被评价者人格或判断画像。
- 关系阶段变化必须引用多个时间点、多个不同证据组或 P1 Semantic Episode。
- 关系记忆中的模式不得自动推广为 owner 的全局 CoreProfile、DialogueProfile 或 DecisionProfile。

## 主题记忆建模

- TopicMemory 按 `personId + normalizedTopic` 聚合。
- stance、preference、concern、risk boundary、experience 必须分别表达。
- 某一主题中的信号不得自动推广到其他主题、DecisionProfile 或 CoreProfile。
- topic normalization 必须保留原始 topic label 与 canonical topic。
- 主题记忆可包含直接自述，但必须区分 self statement 与 recurring behavior。
- 单个窗口可以生成主题候选，但 recurring/stable 必须经过跨窗口去重聚合。

## 跨窗口聚合、文档组装与记忆版本

- Aggregator 必须先按 `dedupeKey` 合并重复窗口证据，再计算 evidence count 和 stability。
- 聚合器必须区分“多个窗口”与“多个独立证据组”，不得用窗口数量替代证据数量。
- PersonaDocument 只能引用五个领域模块的有效输出。
- 文档组装不得产生新 claim 或修改领域信号。
- MemoryPatch 必须通过 schema validation、source-link validation、dedupe validation 和 domain policy。
- 新证据不得直接覆盖旧条目；必须 add、disable、supersede、merge 或 no-op。
- 反证必须保留，不能在聚合时丢弃。
- 所有 active 画像结论必须能回溯到有效 source document。

## Semantic Episode（P1）

- Semantic Episode 必须由一个或多个 Evidence Windows / candidate evidence 派生。
- Episode 可以重叠、跨时间、跨文档并具有多个 interaction types。
- Episode 不要求形成对 canonical timeline 的唯一分区。
- Episode 识别失败不得使既有 P0 signals 失效。
- 人工审阅只要求覆盖低置信、冲突或高影响 Episode，不要求全量审阅。
- Episode summary 不得引入原文不存在的信息。
- Episode 的合并、拆分和排除必须保留审计记录。

## 页面、回答与治理

- Persona 页面按五个领域分区展示，其中 DecisionProfile 单独展示判断维度和适用范围。
- 每个 claim 都能打开 Evidence Drawer，并查看窗口、精确证据和去重组。
- Answer 必须输出 `direct`、`applied`、`bounded` 或 `no_answer`。
- Answer 必须区分证据支持、迁移推测和不确定项。
- 回答不得冒充目标人物本人，不得使用第一人称假装其发言。
- 删除 source document 后，依赖它的 active signal 必须重新校验并失效或降级。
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
4. 系统生成 `SourceDocument`、canonical timeline、SourceSpeaker 列表和 Import Quality Report。
5. 用户将每个 SourceSpeaker 绑定到已有 Person、新建 Person、unknown 或 ignore。
6. 系统把已确认绑定写入 Person Registry，并保留 alias history。
7. 用户创建或选择 Analysis Lens，选择 perspective、targets、context 和 excluded persons。
8. `EvidenceWindowBuilder` 根据 reply graph、时间间隔、参与者变化、窗口大小和 overlap policy 生成确定性 Evidence Windows。
9. `WindowExtractionOrchestrator` 将窗口分别发送给五个领域 Extractor；每个领域可返回 candidate signals、`no_signal`、`needs_cross_window_support` 或 `insufficient_context`。
10. 系统将 `CandidateEvidenceSpan`、窗口、人物归属、领域、evidence role 和 dedupe key 写入 PersonEvidenceIndex。
11. CoreProfile 模块对窗口级身份事实、十维倾向和全局价值候选进行跨窗口聚合。
12. DialogueProfile 模块对局部语言行为信号进行跨窗口聚合，并保留情境差异。
13. DecisionProfile 模块按固定 DecisionDimension 聚合判断模式，并保留主题、关系和场景 scope。
14. RelationshipMemory 模块按有向人物对聚合关系候选。
15. TopicMemory 模块按 person + topic 聚合主题候选。
16. 记忆归并模块先执行 overlap deduplication，再执行 source-link validation、反证处理、状态迁移和版本生成。
17. 文档组装模块生成 PersonaDocument 与 PersonaProfileVersion。
18. 用户在 Persona Profile 中按五域查看画像、证据窗口、精确引用、反证和缺口。
19. 用户可禁用错误信号、排除错误候选证据、修正身份绑定、补充证据或提交 correction。
20. 用户提出新问题；系统按 Analysis Lens 检索相关 active Persona memory，优先考虑 DecisionProfile，并结合当前关系、主题和证据缺口。
21. Answer policy 选择 direct、applied、bounded 或 no_answer。
22. `/test` 展示窗口构建、五域抽取、候选证据、索引、聚合、版本和反馈 trace。
23. 在 P1 中，系统可以基于窗口和候选证据派生重叠的 Semantic Episodes；仅对低置信、冲突或高影响对象进入 Episode Review。

---

# 用户故事

1. 作为用户，我希望上传飞书 `.txt` 或 JSONL，并得到稳定的 canonical timeline。
2. 作为用户，我希望系统展示导入质量，以便在错误数据进入人格抽取前修正它。
3. 作为用户，我希望把不同文件中的“张老师”“Zhang”“老张”绑定为同一个人物。
4. 作为用户，我希望身份绑定只回答“是谁”，而不永久把某人标成 target 或 other。
5. 作为用户，我希望一次选择一个或多个分析目标，并保留其他人作为关系上下文。
6. 作为用户，我希望系统自动组织局部证据窗口，而不是要求我先给整条时间线划出所有事件边界。
7. 作为用户，我希望窗口只作为上下文容器；即使某个事件跨越多个窗口，也不会完全漏掉。
8. 作为用户，我不希望逐个审阅所有窗口；系统应该只在必要时让我处理低置信或高影响问题。
9. 作为用户，我希望同一段消息因窗口重叠被读取多次时，不会被系统误认为多条独立证据。
10. 作为用户，我希望五个 Persona 模块分别判断证据价值，例如同一句话可以同时支持对话风格、一次判断行为和主题风险关注，但不自动支持稳定人格或稳定决策模式。
11. 作为用户，我希望系统能明确返回“本领域没有信号”或“上下文不足”，而不是强行生成画像。
12. 作为用户，我希望知道某条证据是人物本人说的、直接行为、关系互动还是第三方评价。
13. 作为用户，我希望系统分别展示核心画像、对话画像、决策画像、关系记忆和主题记忆。
14. 作为用户，我希望系统不把一次争论中的表现直接说成稳定人格。
15. 作为用户，我希望关系记忆支持 A 对 B 与 B 对 A 不一致。
16. 作为用户，我希望职业话题中的偏好不会被错误推广到所有人生选择。
17. 作为用户，我希望每条画像结论都能展开原始证据、Evidence Window、反证和去重证据组。
18. 作为用户，我希望纠错后系统生成可撤销变更，而不是篡改原始聊天。
19. 作为用户，我希望证据不足时系统明确说明，并告诉我该补充什么材料。
20. 作为用户，我希望在新场景中获得明确基于 DecisionProfile 的判断迁移建议，并同时看到关系、主题和证据边界，而不是让系统冒充对方。
21. 作为测试人员，我希望五个 Persona 模块拥有独立 schema、prompt、fixture、contract test 和审计视图，尤其能够单独评测 DecisionProfile。
22. 作为测试人员，我希望检查窗口重叠是否造成重复证据膨胀。
23. 作为测试人员，我希望检查域间越界，例如把关系信号错误提升为全局人格。
24. 作为测试人员，我希望在 P1 中把多个窗口派生为可重叠 Semantic Episodes，但不让 Episode 错误阻塞已有 P0 抽取结果。
25. 作为测试人员，我希望使用时间切分验证 Persona 是否能够解释后续真实对话。

---

# 本版本不写入交付承诺的内容

- 不承诺临床人格诊断。
- 不承诺标准化心理测量效度。
- 不承诺十维人格等同于 MBTI、Big Five 或其他标准量表。
- 不承诺从对话自动确认姓名、性别、生日、年龄、职业或真实身份。
- 不承诺无用户确认的 Person merge。
- 不承诺从单个窗口、单次对话或单一证据组生成稳定人格。
- 不承诺 P0 自动恢复整条时间线的唯一正确语义 Episode 边界。
- 不承诺 P0 要求或完成全部 Episode 人工审阅。
- 不承诺 P0 解决所有跨月、跨文档的隐式引用；长程关联属于 P1 增强能力。
- 不承诺 unrestricted impersonation 或“复刻某个人”。
- 不承诺 P0 完成跨多人物共同画像；多目标比较属于 P1 派生视图。
- 不承诺所有聊天平台导入格式。
- 不承诺 Qdrant、Neo4j、Graphiti 或长期生产部署已完成。
- 不承诺 Agentopia 式世界、位置、经济、职业、奖励或长期社会模拟。
- 不承诺基于模拟轨迹训练或微调 LLM。

---

# 交付材料

## P0 交付范围

1. 飞书 `.txt` 与 JSONL 导入协议。
2. canonical timeline、SourceSpeaker 和 Import Quality Report。
3. Person Registry、Speaker Identity Binding、Analysis Lens。
4. `EvidenceWindowBuilder`、窗口配置版本和 `/test` 窗口审计。
5. `WindowExtractionResult`、`CandidateEvidenceSpan`、PersonEvidenceIndex 与 overlap deduplication。
6. EvidenceBackedSignal 与五域 Persona schema。
7. CoreProfile、DialogueProfile、DecisionProfile、RelationshipMemory、TopicMemory 的窗口级抽取与跨窗口聚合链路。
8. MemoryPatch、PersonaDocument 和 PersonaProfileVersion。
9. Persona Profile、Evidence Drawer 和 Persona-grounded Answer。
10. `/test` 五域 Persona Audit。
11. 反馈、纠错、删除失效和基础导出。

P1 再交付 Semantic Episode Recognition、Episode 例外审阅和跨窗口引用关联；它们不作为 P0 交付阻塞项。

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

当 provider 不可用时：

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
  routes/candidate-evidence.ts
  routes/evidence-index.ts
  routes/core-profile.ts
  routes/dialogue-profile.ts
  routes/decision-profile.ts
  routes/relationship-memory.ts
  routes/topic-memory.ts
  routes/persona-document.ts
  routes/persona-answer.ts
  routes/persona-eval.ts
  routes/semantic-episodes.ts           # P1

apps/web/
  workspace/import/
  workspace/import-quality/
  workspace/person-registry/
  workspace/speaker-binding/
  workspace/analysis-lens/
  workspace/persona-profile/
  workspace/persona-answer/
  test/evidence-window-audit/
  test/persona-audit/
  test/semantic-episode-review/         # P1

apps/worker/
  jobs/import-normalization.ts
  jobs/evidence-window-build.ts
  jobs/window-extraction-orchestration.ts
  jobs/core-profile-window-extraction.ts
  jobs/dialogue-profile-window-extraction.ts
  jobs/decision-profile-window-extraction.ts
  jobs/relationship-memory-window-extraction.ts
  jobs/topic-memory-window-extraction.ts
  jobs/candidate-evidence-indexing.ts
  jobs/cross-window-aggregation.ts
  jobs/memory-consolidation.ts
  jobs/persona-document-build.ts
  jobs/evaluation.ts
  jobs/semantic-episode-recognition.ts  # P1
  jobs/cross-window-linking.ts          # P1

packages/ai/
  prompts/core-profile-window-extraction.ts
  prompts/dialogue-profile-window-extraction.ts
  prompts/decision-profile-window-extraction.ts
  prompts/relationship-memory-window-extraction.ts
  prompts/topic-memory-window-extraction.ts
  prompts/domain-verifier.ts
  prompts/persona-grounded-answer.ts
  prompts/correction-guidance.ts
  prompts/semantic-episode-recognition.ts  # P1
  fixtures/evidence-windows/
  fixtures/core-profile/
  fixtures/dialogue-profile/
  fixtures/decision-profile/
  fixtures/relationship-memory/
  fixtures/topic-memory/
  fixtures/time-split-eval/

packages/contracts/
  source-document.ts
  canonical-message.ts
  source-speaker.ts
  person-entity.ts
  speaker-person-binding.ts
  analysis-lens.ts
  evidence-window.ts
  window-extraction-result.ts
  candidate-evidence-span.ts
  evidence-ref.ts
  person-evidence-index.ts
  evidence-backed-signal.ts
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
  persona-eval.ts
  semantic-episode.ts                 # P1
  cross-window-link.ts                # P1

packages/db/
  schema/import.ts
  schema/person.ts
  schema/evidence-window.ts
  schema/evidence.ts
  schema/persona.ts
  repositories/import-repository.ts
  repositories/person-repository.ts
  repositories/evidence-window-repository.ts
  repositories/evidence-repository.ts
  repositories/persona-domain-repository.ts
  repositories/persona-document-repository.ts
  repositories/persona-eval-repository.ts

packages/persona-core/
  normalization/
  identity-policy/
  analysis-lens-policy/
  windowing/
  candidate-evidence-policy/
  evidence-dedup-policy/
  evidence-index-policy/
  signal-policy/
  core-profile-policy/
  dialogue-profile-policy/
  decision-profile-policy/
  relationship-memory-policy/
  topic-memory-policy/
  cross-window-aggregation/
  memory-patch-policy/
  answer-policy/
  deletion-policy/
  eval-policy/
  semantic-episode-policy/            # P1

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
  evidence-drawer/
  memory-diff/
  persona-audit/
  answer-feedback/
  semantic-episode-review/            # P1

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
CoreProfile     DialogueProfile   DecisionProfile  RelationshipMemory    TopicMemory
Extractor       Extractor         Extractor        Extractor             Extractor
        |              |                |                |                    |
        +--------------+----------------+----------------+--------------------+
                                       |
                                       v
                 CandidateEvidenceSpan + PersonEvidenceIndex
                                       |
                                       v
                  Overlap Deduplication + Cross-window Aggregation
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

P1 optional derived layer:
EvidenceWindows + Candidate Evidence + CrossWindowLinks
                                       |
                                       v
                         SemanticEpisode Recognition / Review
```

### 组件职责

- Web：导入、身份确认、Lens 选择、窗口审计、五域画像、证据、纠错和审计；P1 提供 Semantic Episode 例外审阅。
- API：合同校验、流程编排、权限、状态迁移和 repository 访问。
- Worker：长文本解析、Evidence Window 生成、窗口级五域抽取、候选证据索引、跨窗口聚合、文档组装和评估任务。
- Contracts：跨 Web/API/Worker/Test 的单一 DTO 事实源。
- Persona Core：确定性 windowing、证据去重、域间提升规则、source-link validation、版本与回答 policy。
- AI Package：五域窗口抽取 prompt、structured output parser、trace 和 fixture；P1 增加 Semantic Episode prompt。
- DB：原始证据、身份、窗口、候选证据、索引、领域信号、patch、版本和反馈持久化。
- P0 不要求一个 LLM 读取全量时间线并输出唯一 Episode 边界；P1 Semantic Episode 是可选派生层。

## Agentopia 思想的产品化映射

| Agentopia 做法 | 论文位置 | 本项目中的映射 |
|---|---:|---|
| Persona 由 Profile、Social Relationships、Dynamic States 组成 | p.5 | CoreProfile、DecisionProfile、RelationshipMemory、DynamicContext；对话与主题信号作为真实对话抽取扩展。 |
| 关系完全通过 inter-character memory 表示 | p.5–6 | 有向 `ownerPersonId -> counterpartPersonId` RelationshipMemory。 |
| 长期记忆使用 `general`、`characters/<who>`、`others/<topic>` 文件 | p.6、p.23–24 | Core、Dialogue、Decision、Relationship、Topic 五域持久化结构。 |
| Profile 包含身份、十维人格、技能、价值、偏好等 | p.23–24、p.36 | CoreProfile 仅保留适合真实对话证据抽取的身份事实、十维倾向和全局价值；判断模式单独进入 DecisionProfile；排除外貌、资产、收入等模拟字段。 |
| 每年根据经历更新 Profile | p.34、p.79 | 新证据生成 MemoryPatch 和 PersonaProfileVersion；更新必须可追溯并保留反证。 |
| Context management 将 persona、memory、当前任务分层注入 | p.6、p.29–33 | Answer 时按 Lens 检索五域 active memory，并将证据边界与当前问题分层注入。 |
| Plan、Contact、Activity、Review 由模拟程序预先定义边界 | p.6–8、p.25–28 | 论文的 activity/contact 本身就是结构化单元；真实飞书对话没有天然边界，因此 P0 不直接复刻 Episode 前置依赖，而使用确定性 Evidence Windows。 |
| Joint Activity 有明确开始、轮次和结束 | p.8、p.28 | P1 可以把多个窗口派生为 Semantic Episode，但 Episode 允许重叠、多标签，也不是 P0 信号成立的唯一条件。 |

## Persona 五域模型

```text
PersonEntity
└── PersonaDocument
    ├── CoreProfile
    │   ├── identityFacts
    │   ├── personalityDimensions
    │   └── globalValues
    ├── DialogueProfile
    │   └── directness / hedging / warmth / support / boundary / conflict / repair ...
    ├── DecisionProfile
    │   └── problem framing / criteria / evidence threshold / risk / uncertainty / tradeoff ...
    ├── RelationshipMemory[]
    │   └── ownerPersonId -> counterpartPersonId
    └── TopicMemory[]
        └── personId + normalizedTopic

横切能力：DynamicContextSignal[]、EvidenceGap[]、EvidenceRef[]、MemoryPatch[]
```

### 为什么 DecisionProfile 独立

- DecisionProfile 是 Judgment Transfer 的核心输入，拥有独立的固定维度、抽取 prompt、跨窗口聚合和 verifier 规则。
- 将其留在 CoreProfile 的普通数组中，会隐藏“判断模式”自己的 schema、状态、版本和审计边界。
- DecisionProfile 与 RelationshipMemory、TopicMemory 在领域职责上平级；差别只是 cardinality：DecisionProfile 是每人一个，RelationshipMemory 按人物对，TopicMemory 按主题。
- `decisionPatterns` 在 API 读取模型中使用 `Record<DecisionDimension, EvidenceBackedSignal[]>`，从而让每个维度都可独立抽取、聚合、检索和评测。

## 域边界与提升规则

| 来源信号 | 默认归属 | 可提升到更全局模块的条件 |
|---|---|---|
| 某人与特定 counterpart 的互动 | RelationshipMemory | 至少跨 2 个 counterpart、3 个不同去重证据组、2 个时间窗口重复出现，且无强反证，才可成为 DialogueProfile、DecisionProfile 或 CoreProfile 候选。 |
| 某一 topic 下的偏好或判断 | TopicMemory | 至少跨 2 个不同 topic，或有明确跨主题陈述，并在多个不同去重证据组中重复出现，才可成为 DecisionProfile 或 CoreProfile.globalValues 候选。 |
| 单个 Evidence Window 中的直接行为 | 当前域的 `single_event` signal | 不可直接提升为 stable；窗口重叠产生的重复引用不得增加证据次数。 |
| 明确自我陈述 | Core/Topic/Decision 的 assumption 或 self-statement signal | 必须有后续独立行为证据才能升级为 recurring/stable。 |
| 第三方评价 | 评价者的 RelationshipMemory 或 external observation | 不可直接成为被评价者 CoreProfile 或 DecisionProfile；需要被评价者直接行为证据。 |
| 近期压力、疲劳或冲突 | DynamicContext | 不自动进入长期 Persona。 |
| P1 Semantic Episode | 时间与事件组织的派生引用 | 可帮助解释变化和聚合上下文，但不能替代原始 message/source span，也不能单独抬高稳定性。 |

## 稳定性建议规则

| 稳定性 | 最低条件 | 展示措辞 |
|---|---|---|
| `single_event` | 仅 1 个独立 `distinctEvidenceKey` | “在这次对话中……” |
| `recurring` | 至少 2 个不同去重证据组，且不只是同一消息在重叠窗口中重复出现 | “多次表现出……” |
| `stable` | 至少 3 个不同去重证据组、2 个时间窗口，且无未处理强反证 | “较稳定的模式是……” |
| `mixed` | 支持证据与反证均明显，或不同关系/主题/时间场景差异显著 | “在不同场景中表现不一致……” |
| `uncertain` | 证据少、身份未确认、窗口上下文不足或冲突无法解释 | “目前证据不足……” |

### 窗口与证据去重规则

- Evidence Window 可以重叠，但 candidate evidence 必须生成稳定 `dedupeKey`。
- 默认 `dedupeKey` 由 source document、精确 message/source span、subject person、domain 和 dimension 共同决定。
- 同一 evidence span 被多个窗口抽取时，保留多个 extraction traces，但只形成一个独立证据组。
- 聚合器可以合并不同 Extractor 的相同 span 引用，但必须保留各领域解释。
- 一个 span 同时支持多个领域是允许的；“跨领域复用”不等同于“同一领域多次证据”。
- P1 Semantic Episode 中包含同一 span 时，不新增证据计数。

## 证据角色与可支持范围

| Evidence Role | 例子 | 默认可支持 | 默认不可支持 |
|---|---|---|---|
| `self_statement` | Alice 说“我更在意长期成长” | Alice 的 TopicMemory、CoreProfile 或 DecisionProfile 候选 | 不能直接成为 stable value 或 stable decision pattern。 |
| `direct_behavior` | Alice 在冲突中先澄清边界 | Alice 的 DialogueProfile 或 DecisionProfile 候选 | 不能由单次行为推出稳定人格或全局判断模式。 |
| `interaction_response` | Bob 被质疑后解释而非反击 | Bob 的 dialogue / decision / relationship 单次信号 | 不能脱离关系、主题和上下文评价。 |
| `relationship_interaction` | Alice 多次安慰 Bob | Alice→Bob RelationshipMemory | 不能直接推出 Alice 对所有人都支持性强，也不能自动成为全局决策模式。 |
| `topic_statement` | Alice 谈职业与风险 | Alice 的 TopicMemory；满足条件后可成为 DecisionProfile 候选 | 不能直接推广到所有主题。 |
| `third_party_report` | Alice 说 Bob 靠谱 | Alice 对 Bob 的态度或外部观察 | 不能直接写成 Bob 的稳定 CoreProfile 或 DecisionProfile。 |
| `system_or_metadata` | 群公告、撤回提示 | 导入上下文 | 不能写 Persona。 |
| `unknown_speaker` | 未确认说话人 | candidate evidence | 不能写正式 memory。 |

---

# 核心数据模型

> 阅读原则：身份、原始证据、候选证据、领域信号、领域聚合结果和最终读取文档必须分层。下表先说明各模型用途；后续 TypeScript 是建议合同，不要求数据库按相同嵌套方式物理存储。

## 模型用途速览

| 模型 | 主要用途 | 主要范围 / 基数 |
|---|---|---|
| `SourceDocument` | 记录一次上传及解析状态，是整条证据链的 source root。 | 每个上传文件一个。 |
| `CanonicalInputMessage` | 定义外部 JSONL 标准输入行。 | 每条输入消息一个。 |
| `CanonicalTimelineMessage` | 保存内部规范化消息、source span、reply graph 和解析置信度。 | 每条规范化消息一个。 |
| `SourceSpeaker` | 表示某个 source document 内的原始说话人标签。 | 每个文档内每个 label 一个。 |
| `ConfirmedIdentityFact` | 保存经过确认的身份事实，避免与 Persona 推断混淆。 | 每个人物可有多个事实。 |
| `PersonEntity` | 提供跨文件稳定的人物主键，承接所有画像与记忆。 | Workspace 内每个人一个。 |
| `SpeakerPersonBinding` | 将文档内 SourceSpeaker 映射到稳定 PersonEntity。 | 每个 source speaker 一个当前绑定。 |
| `AnalysisLens` | 定义本次分析的视角、目标人物和上下文人物。 | 每个分析任务一个。 |
| `WindowBuildPolicy` | 保存确定性 Evidence Window 生成参数和版本。 | 每个 workspace 可有多个版本。 |
| `EvidenceWindow` | 为模型提供局部、有重叠的分析上下文，不声称是完整事件。 | 每个文档 / lens 多个。 |
| `ModuleAssessment` | 统一表达某领域对当前窗口是否有候选证据或缺少什么上下文。 | 每次领域窗口抽取一个。 |
| `CandidateEvidenceSpan` | 标记 Extractor 在窗口中选中的精确候选证据范围。 | 每个窗口 / 领域可有多个。 |
| `WindowExtractionResult` | 保存某个领域对某个窗口的结构化抽取结果和 trace。 | 每个窗口 × 领域一个。 |
| `EvidenceRef` | 提供从信号或记忆回到原始消息与 source span 的不可变引用。 | 被所有推断对象复用。 |
| `PersonEvidenceIndex` | 建立人物、窗口、候选 span、领域、证据角色与去重键的检索索引。 | 每个候选 evidence span 一条或多条索引。 |
| `EvidenceBackedSignal` | 五个领域共享的最小证据化观察单元。 | 每个候选或聚合结论一个。 |
| `CoreProfile` | 保存已确认身份、十维人格倾向和跨主题全局价值。 | 每个人每版本一个。 |
| `DialogueProfile` | 保存此人的表达与互动方式。 | 每个人每版本一个。 |
| `DecisionProfile` | 保存此人的判断与决策模式，是 Judgment Transfer 的核心领域。 | 每个人每版本一个。 |
| `RelationshipMemory` | 保存 owner 对特定 counterpart 的有向关系记忆。 | 每个有向人物对每版本一个。 |
| `TopicMemory` | 保存某人物在特定主题下的立场、偏好与经验。 | 每个人 × 主题 × 版本一个。 |
| `DynamicContextSignal` | 保存有时效性的短期状态，不默认写入稳定画像。 | 每个人可有多个。 |
| `EvidenceGap` | 记录缺失、冲突或不足的证据，并给出补充建议。 | 可由任一领域或回答流程产生。 |
| `MemoryPatch` | 表达对领域记忆的新增、更新、禁用、合并或回滚提议。 | 每次变更一个。 |
| `PersonaDocument` | 聚合五个领域 active version，形成统一读取模型。 | 每个人每文档版本一个。 |
| `PersonaProfileVersion` | 记录某个时间窗口下的人格画像快照。 | 每个人可有多个时间版本。 |
| `PersonaGroundedAnswer` | 保存基于 Persona 生成的回答、使用证据与不确定项。 | 每次回答一个。 |
| `SemanticEpisode` | P1 将多个窗口组织成可重叠的语义事件，辅助演化和审计。 | 每个 lens 可有多个。 |
| `CrossWindowLink` | P1 连接“上次”“之前答应”等跨窗口引用。 | 每个候选长程关联一个。 |

## SourceDocument

> **用途：** 记录一次用户上传、输入格式、内容指纹和解析状态；删除或失效时可沿反向依赖使派生信号重新校验。

```ts
export type SourceDocument = {
  id: string;
  workspaceId: string;
  filename?: string;
  importFormat: "feishu_txt" | "jsonl";
  rawTextHash: string;
  language?: string;
  parseStatus: "pending" | "parsed" | "warning" | "failed";
  createdAt: string;
};
```

## CanonicalInputMessage

> **用途：** 定义系统唯一 canonical JSONL 输入协议；飞书 `.txt` 必须先转换为该结构。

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

> **用途：** 保存内部标准化后的消息及其来源位置、reply graph 和解析置信度，是 EvidenceWindow 的直接输入。

```ts
export type CanonicalTimelineMessage = {
  id: string;
  sourceDocumentId: string;
  sourceMessageId: string;
  orderIndex: number;
  timestamp: string;
  sourceSpeakerId: string;
  sourceSpeakerLabel: string;
  text: string;
  replyToMessageIds: string[];
  sourceSpan: {
    startOffset: number;
    endOffset: number;
    lineStart?: number;
    lineEnd?: number;
  };
  parseConfidence: number;
  messageType:
    | "human_message"
    | "system_message"
    | "attachment_marker"
    | "deleted_marker"
    | "unknown";
};
```

## SourceSpeaker

> **用途：** 表示单个文档中的原始 speaker label，供用户进行身份绑定；它不是稳定人物实体。

```ts
export type SourceSpeaker = {
  id: string;
  sourceDocumentId: string;
  rawLabel: string;
  messageCount: number;
  sampleMessageIds: string[];
  createdAt: string;
};
```

## ConfirmedIdentityFact

> **用途：** 保存姓名、角色、组织等经过确认的身份信息，并与基于行为推断的 Persona signal 严格分离。

```ts
export type ConfirmedIdentityFact = {
  key: "display_name" | "role" | "organization" | "known_context" | "other";
  value: string;
  sourceType: "user_confirmed" | "explicit_self_statement" | "source_metadata";
  evidenceRefs: EvidenceRef[];
  confirmedByUser: boolean;
  status: "active" | "disabled" | "superseded";
};
```

## PersonEntity

> **用途：** 为同一真实人物提供跨文件稳定的 `personId`，所有领域画像、关系记忆、主题记忆和证据索引均以其为归属主键。

```ts
export type PersonEntity = {
  id: string;
  workspaceId: string;
  canonicalName: string;
  aliases: string[];
  personType: "self" | "known_person" | "unknown_person" | "system_or_bot";
  confirmedFacts: ConfirmedIdentityFact[];
  status: "active" | "merged" | "archived";
  mergedIntoPersonId?: string;
  createdAt: string;
  updatedAt: string;
};
```

## SpeakerPersonBinding

> **用途：** 将某个文档里的 SourceSpeaker 映射到 PersonEntity；绑定只解决“是谁”，不保存 target/self/other 等分析角色。

```ts
export type SpeakerPersonBinding = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  personId?: string;
  status: "suggested" | "confirmed" | "unknown" | "ignored" | "rejected";
  method: "user" | "alias_suggestion" | "historical_binding_suggestion";
  suggestionConfidence?: number;
  confirmedByUser: boolean;
  confirmedAt?: string;
};
```

## AnalysisLens

> **用途：** 定义一次分析任务中谁是视角人物、目标人物、上下文人物和排除人物，不改变 PersonEntity 的永久身份或记忆归属。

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
  status: "draft" | "active" | "archived";
  createdAt: string;
  updatedAt: string;
};
```

> 命名决策：不使用 `source_person_id`，避免与 SourceSpeaker 混淆；使用 `perspectivePersonId` 表示当前提问或关系分析的视角人物。

## PersonaDomain

> **用途：** 为候选证据、抽取结果、信号、缺口和 patch 提供统一领域枚举，保证五域隔离和审计一致性。

```ts
export type PersonaDomain =
  | "core"
  | "dialogue"
  | "decision"
  | "relationship"
  | "topic"
  | "dynamic_context";
```

## WindowBuildPolicy

> **用途：** 保存 EvidenceWindow 的确定性生成规则和版本，使同一输入能够稳定重放和审计。

```ts
export type WindowBuildPolicy = {
  id: string;
  workspaceId: string;
  version: number;

  preferReplyThreads: boolean;
  softTimeGapMinutes: number;
  hardTimeGapMinutes: number;

  maxMessages: number;
  maxEstimatedTokens: number;
  overlapMessageCount: number;

  participantChangeMode: "ignore" | "soft_boundary";
  includeSystemMessagesAsContext: boolean;

  createdAt: string;
};
```

## EvidenceWindow

> **用途：** 将长时间线组织成可重叠的局部上下文供五个 Extractor 分析；它不是完整事件或唯一语义边界。

```ts
export type EvidenceWindowBuildReason =
  | "reply_thread"
  | "time_gap"
  | "participant_change"
  | "max_message_size"
  | "max_token_size"
  | "sliding_overlap"
  | "manual_selection";

export type EvidenceWindow = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  analysisLensId: string;

  messageIds: string[];
  participantPersonIds: string[];
  unresolvedSourceSpeakerIds: string[];

  startAt: string;
  endAt: string;

  threadRootMessageIds: string[];
  buildReasons: EvidenceWindowBuildReason[];

  previousContextMessageIds: string[];
  nextContextMessageIds: string[];

  windowIndex: number;
  estimatedTokens: number;
  policyId: string;
  policyVersion: number;
  inputFingerprint: string;

  status: "active" | "excluded" | "superseded";
  createdAt: string;
};
```

### EvidenceWindow 边界

- EvidenceWindow 是确定性上下文容器，不是语义事件。
- 同一 source document、Analysis Lens、WindowBuildPolicy 和 canonical timeline 产生相同窗口结果。
- 窗口可以重叠；重叠用于提高召回，不得提高独立证据数量。
- `participantPersonIds` 只使用已确认 binding；未确认人物保留在 `unresolvedSourceSpeakerIds`。
- P0 不要求窗口带 interaction type 或自然语言事件 summary。

## ModuleAssessment

> **用途：** 统一表达一个领域对某个窗口的判断状态，包括有候选证据、无信号、不适用或上下文不足。

```ts
export type ModuleAssessmentStatus =
  | "candidate"
  | "single_event_evidence"
  | "no_signal"
  | "not_applicable"
  | "needs_cross_window_support"
  | "insufficient_context"
  | "blocked_unconfirmed_identity";

export type ModuleAssessment = {
  status: ModuleAssessmentStatus;
  reason: string;
  missingContextTypes?: Array<
    | "previous_turns"
    | "next_turns"
    | "historical_reference"
    | "relationship_context"
    | "topic_context"
    | "confirmed_identity"
  >;
};
```

## CandidateEvidenceSpan

> **用途：** 精确标记某个 Extractor 在窗口中使用的候选证据，承载人物归属、领域、证据角色和去重键。

```ts
export type CandidateEvidenceSpan = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  analysisLensId: string;
  evidenceWindowId: string;

  domain: PersonaDomain;
  subjectPersonId?: string;
  counterpartPersonId?: string;
  normalizedTopic?: string;

  messageIds: string[];
  sourceSpan: {
    startOffset: number;
    endOffset: number;
    lineStart?: number;
    lineEnd?: number;
  };
  quote?: string;

  evidenceRole:
    | "self_statement"
    | "direct_behavior"
    | "interaction_response"
    | "relationship_interaction"
    | "topic_statement"
    | "third_party_report"
    | "system_or_metadata"
    | "unknown_speaker";

  supportKind:
    | "direct_quote"
    | "direct_behavior"
    | "behavioral_pattern_candidate"
    | "counter_evidence"
    | "context_only";

  dedupeKey: string;
  bindingStatus: "confirmed" | "unknown" | "ignored";
  canWriteToFormalMemory: boolean;

  candidateSignalIds: string[];
  createdAt: string;
};
```

## WindowExtractionResult

> **用途：** 保存某一领域对某一 EvidenceWindow 的完整抽取结果、候选对象和 provider trace，是窗口级可回放审计单元。

```ts
export type WindowExtractionResult = {
  id: string;
  workspaceId: string;
  analysisLensId: string;
  evidenceWindowId: string;

  domain: "core" | "dialogue" | "decision" | "relationship" | "topic";
  subjectPersonId?: string;
  counterpartPersonId?: string;

  assessment: ModuleAssessment;
  candidateSignalIds: string[];
  candidateEvidenceSpanIds: string[];
  generatedEvidenceGapIds: string[];

  providerTraceId?: string;
  schemaVersion: number;
  status: "pending" | "completed" | "warning" | "failed";
  createdAt: string;
};
```

> P0 不设置独立的“可分析性模型”。`WindowExtractionResult.assessment` 由各领域 Extractor 在完成本领域抽取时一并返回。

## EvidenceRef

> **用途：** 为任何信号、记忆、patch 或回答提供稳定证据指针，使其能够回到原始消息、窗口和精确 source span。

```ts
export type EvidenceRef = {
  sourceDocumentId: string;
  messageId?: string;
  evidenceWindowId?: string;
  semanticEpisodeId?: string; // P1 可选派生引用
  candidateEvidenceSpanId?: string;

  sourceSpan: {
    startOffset: number;
    endOffset: number;
    lineStart?: number;
    lineEnd?: number;
  };

  quote?: string;
  dedupeKey: string;

  supportKind:
    | "direct_quote"
    | "direct_behavior"
    | "behavioral_pattern"
    | "recurring_event"
    | "counter_evidence"
    | "context_only";
};
```

## PersonEvidenceIndex

> **用途：** 将候选证据与人物、领域、窗口、关系对象、主题和去重键建立可查询索引；它只负责证据登记，不负责生成 stable claim。

```ts
export type PersonEvidenceIndex = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  analysisLensId: string;

  evidenceWindowId: string;
  candidateEvidenceSpanId: string;
  messageIds: string[];

  speakerPersonId?: string;
  participantPersonIds: string[];
  mentionedPersonIds: string[];

  subjectPersonId?: string;
  counterpartPersonId?: string;
  normalizedTopic?: string;

  domain: PersonaDomain;

  evidenceRole:
    | "self_statement"
    | "direct_behavior"
    | "interaction_response"
    | "relationship_interaction"
    | "topic_statement"
    | "third_party_report"
    | "system_or_metadata"
    | "unknown_speaker";

  dedupeKey: string;
  bindingStatus: "confirmed" | "unknown" | "ignored";
  canWriteToFormalMemory: boolean;

  semanticEpisodeIds?: string[]; // P1 可选
  createdAt: string;
};
```

## EvidenceBackedSignal

> **用途：** 作为五域共享的最小推断单元，统一保存 claim、维度、置信度、稳定性、作用范围、证据和反证。

```ts
export type EvidenceBackedSignal = {
  id: string;
  workspaceId: string;
  subjectPersonId: string;

  domain: PersonaDomain;
  dimension: string;
  claim: string;

  claimSourceType:
    | "confirmed_identity"
    | "direct_self_statement"
    | "direct_behavior"
    | "recurring_behavior_pattern"
    | "relationship_interaction"
    | "topic_specific_pattern"
    | "third_party_report"
    | "user_provided_assumption";

  scope?: {
    counterpartPersonIds?: string[];
    normalizedTopics?: string[];
    situationTags?: string[];
  };

  confidence: number;
  stability: "single_event" | "recurring" | "stable" | "mixed" | "uncertain";
  timeScope: "single_event" | "recent" | "long_term" | "historical";

  evidenceRefs: EvidenceRef[];
  counterEvidenceRefs: EvidenceRef[];

  evidenceWindowIds: string[];
  distinctEvidenceKeys: string[];
  semanticEpisodeIds?: string[]; // P1 optional
  sourceWindowExtractionResultIds: string[];

  firstObservedAt?: string;
  lastObservedAt?: string;

  status:
    | "candidate"
    | "active"
    | "disabled"
    | "needs_more_evidence"
    | "superseded";

  createdAt: string;
  updatedAt: string;
};
```

### EvidenceBackedSignal 计数规则

- `evidenceWindowIds.length` 不能作为 stability 的直接依据。
- `distinctEvidenceKeys.length` 才表示独立证据组数量。
- 同一 `dedupeKey` 可以被多个窗口、多个 P1 Episode 或多个 extraction trace 引用，但只计一次。
- 一个证据 span 可以支持多个 domain/dimension；跨领域引用分别保留，但各领域内部仍需去重。
- `scope` 用于防止关系特定、主题特定或场景特定信号被静默提升为全局模式。

## CoreProfile

> **用途：** 保存此人的已确认身份事实、证据化人格倾向和跨主题全局价值；不再承载判断模式。

```ts
export type PersonalityDimension =
  | "confidence"
  | "control"
  | "curiosity"
  | "empathy"
  | "extraversion"
  | "feeling"
  | "intuition"
  | "judging"
  | "patience"
  | "responsibility";

export type CoreProfile = {
  id: string;
  workspaceId: string;
  personId: string;
  version: number;

  identityFacts: ConfirmedIdentityFact[];
  personalityDimensions: Record<PersonalityDimension, EvidenceBackedSignal[]>;
  globalValues: EvidenceBackedSignal[];

  status: "candidate" | "active" | "superseded";
  generatedAt: string;
};
```

### CoreProfile 边界

- 十维人格是 Agentopia 启发的产品维度，不是 MBTI 十维。
- 不要求每个维度都必须得出结论；规范化读取模型以空数组表示缺证据。
- 不使用 0–100 的绝对人格分数作为 P0 用户展示。
- identityFacts 不允许从词汇风格或第三方评价推断。
- `globalValues` 必须来自跨主题、跨时间的不同独立证据组。
- 稳定核心画像必须通过跨窗口独立证据聚合，不得由单个窗口直接生成。

## DialogueProfile

> **用途：** 按固定维度保存人物在对话中的表达和互动方式，并允许同一维度存在多个情境化信号。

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
  id: string;
  workspaceId: string;
  personId: string;
  version: number;
  dimensions: Record<DialogueDimension, EvidenceBackedSignal[]>;
  status: "candidate" | "active" | "superseded";
  generatedAt: string;
};
```

## DecisionProfile

> **用途：** 按固定维度保存人物如何界定问题、收集证据、处理风险与不确定性并推动决策；该模型与关系记忆、主题记忆在领域职责上平级。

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
  id: string;
  workspaceId: string;
  personId: string;
  version: number;

  decisionPatterns: Record<DecisionDimension, EvidenceBackedSignal[]>;

  status: "candidate" | "active" | "superseded";
  generatedAt: string;
};
```

### DecisionProfile 边界

- 读取合同使用完整 `Record<DecisionDimension, EvidenceBackedSignal[]>`；没有证据的维度返回空数组，数据库可以稀疏存储。
- DecisionProfile 是每个 person/version 一个，不按 topic 或 counterpart 建立多份全局文档。
- 仅适用于特定 topic 或 counterpart 的判断模式必须保留在 signal `scope` 中，并优先留在 TopicMemory / RelationshipMemory。
- 单个窗口只可生成 `single_event` 或 `needs_cross_window_support`，不能生成 stable global decision pattern。
- DecisionProfile 是 Judgment Transfer 的核心检索来源，但不能脱离当前关系、主题和 EvidenceGap 单独决定回答。

## RelationshipMemory

> **用途：** 保存某人物对特定另一人物的有向关系记忆，支持关系不对称、阶段变化和情境化互动模式。

```ts
export type RelationshipStage =
  | "unknown"
  | "acquaintance"
  | "developing"
  | "stable"
  | "strained"
  | "drifting"
  | "mixed";

export type RelationshipMemory = {
  id: string;
  workspaceId: string;
  ownerPersonId: string;
  counterpartPersonId: string;
  version: number;

  attitudeSignals: EvidenceBackedSignal[];
  trustSignals: EvidenceBackedSignal[];
  closenessSignals: EvidenceBackedSignal[];
  recurringInteractionPatterns: EvidenceBackedSignal[];
  conflictAndRepairPatterns: EvidenceBackedSignal[];
  stageSignals: EvidenceBackedSignal[];
  currentStage: RelationshipStage;

  sourceRefs: EvidenceRef[];
  status: "candidate" | "active" | "disabled" | "superseded";
  generatedAt: string;
};
```

## TopicMemory

> **用途：** 保存某人物在特定规范化主题下的立场、偏好、反复关注点、风险边界和相关经历。

```ts
export type TopicMemory = {
  id: string;
  workspaceId: string;
  personId: string;
  normalizedTopic: string;
  sourceTopicLabels: string[];
  version: number;

  stanceSignals: EvidenceBackedSignal[];
  preferenceSignals: EvidenceBackedSignal[];
  recurringConcerns: EvidenceBackedSignal[];
  riskBoundaries: EvidenceBackedSignal[];
  relevantExperiences: EvidenceBackedSignal[];

  sourceRefs: EvidenceRef[];
  status: "candidate" | "active" | "disabled" | "superseded";
  generatedAt: string;
};
```

## DynamicContextSignal

> **用途：** 保存压力、疲劳、冲突等有时间有效期的近期状态；它可以影响当前回答，但默认不升级为长期人格或判断模式。

```ts
export type DynamicContextSignal = EvidenceBackedSignal & {
  domain: "dynamic_context";
  validFrom: string;
  validTo?: string;
  expiresAt?: string;

  contextType:
    | "stress"
    | "fatigue"
    | "active_conflict"
    | "goal_change"
    | "short_term_emotion"
    | "transition";
};
```

## EvidenceGap

> **用途：** 记录某领域或回答流程缺少什么证据、为何不能形成强结论，以及下一步应补充什么材料。

```ts
export type EvidenceGap = {
  id: string;
  workspaceId: string;
  personId: string;

  domain: "core" | "dialogue" | "decision" | "relationship" | "topic" | "answer";
  relatedPersonId?: string;
  relatedTopic?: string;
  relatedEvidenceWindowIds?: string[];

  questionOrClaim: string;

  missingEvidenceType:
    | "no_relevant_window"
    | "single_distinct_evidence_only"
    | "needs_cross_window_support"
    | "window_context_truncated"
    | "contradictory_evidence"
    | "missing_recent_context"
    | "missing_relationship_context"
    | "missing_topic_context"
    | "unconfirmed_identity"
    | "unresolved_historical_reference";

  suggestedFollowups: string[];
  status: "open" | "resolved" | "ignored";
  createdAt: string;
};
```

## MemoryPatch

> **用途：** 描述一次经过证据校验的领域记忆变更，而不是直接覆盖旧版本；支持审计、撤销和 supersede。

```ts
export type MemoryPatch = {
  id: string;
  workspaceId: string;
  personId: string;

  domain: PersonaDomain;
  operation: "add" | "update" | "disable" | "supersede" | "merge" | "noop";

  targetEntryId?: string;
  candidateSignals: EvidenceBackedSignal[];
  sourceRefs: EvidenceRef[];
  distinctEvidenceKeys: string[];

  reason: string;
  status: "proposed" | "validated" | "applied" | "rejected" | "reverted";

  createdAt: string;
  appliedAt?: string;
};
```

## PersonaDocument

> **用途：** 将五个领域的 active version 组合为一个统一读取文档，供页面、检索和回答使用；它不得在组装时生成新 claim。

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

  dynamicContext: DynamicContextSignal[];
  evidenceGaps: EvidenceGap[];

  sourceDocumentIds: string[];
  verifierStatus: "pass" | "warning" | "failed";
  generatedAt: string;
};
```

## PersonaProfileVersion

> **用途：** 记录某个时间窗口下 PersonaDocument 的快照和摘要，用于画像演化、diff 和 time-split evaluation。

```ts
export type PersonaProfileVersion = {
  id: string;
  workspaceId: string;
  personId: string;
  version: number;

  timeWindow: {
    start: string;
    end: string;
  };

  personaDocumentVersion: number;
  summary: string;
  activeSignalIds: string[];
  sourceRefs: EvidenceRef[];
  generatedAt: string;
};
```

## PersonaGroundedAnswer

> **用途：** 保存一次证据化回答及其使用的五域信号、关系/主题记忆、引用和不确定项，便于审计与反馈。

```ts
export type PersonaGroundedAnswer = {
  id: string;
  workspaceId: string;
  analysisLensId: string;

  mode: "direct" | "applied" | "bounded" | "no_answer";
  answer: string;

  evidenceRefs: EvidenceRef[];
  usedCoreSignalIds: string[];
  usedDialogueSignalIds: string[];
  usedDecisionSignalIds: string[];
  usedRelationshipMemoryIds: string[];
  usedTopicMemoryIds: string[];

  uncertainty: string[];
  generatedEvidenceGaps: EvidenceGap[];
  createdAt: string;
};
```

## SemanticEpisode（P1）

> **用途：** 将多个 EvidenceWindow 与候选证据组织成可重叠、多标签的语义事件，辅助长程关系、画像演化和审计；它不替代原始证据。

```ts
export type SemanticEpisode = {
  id: string;
  workspaceId: string;
  analysisLensId: string;

  sourceDocumentIds: string[];
  evidenceWindowIds: string[];
  messageIds: string[];
  participantPersonIds: string[];

  timeRange: {
    start: string;
    end: string;
  };

  topicLabels: string[];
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
  recognitionConfidence: number;
  reviewPriority: "low" | "medium" | "high";
  reviewStatus: "unreviewed" | "confirmed" | "edited" | "excluded";

  overlapsEpisodeIds: string[];
  createdAt: string;
  updatedAt: string;
};
```

### SemanticEpisode 边界

- SemanticEpisode 是 P1 派生对象，不是对时间线的唯一分区。
- 同一 message/window 可以出现在多个 Episode 中。
- Episode 可以同时标记为 decision + conflict 等多个 interaction types。
- Episode 被排除不自动删除 P0 evidence-backed signals；只有其 underlying evidence 被判定无效时才重新校验 signals。

## CrossWindowLink（P1）

> **用途：** 显式记录当前窗口与历史窗口、消息或 SemanticEpisode 的可能关联，用于处理“上次”“之前答应”等长程引用。

```ts
export type CrossWindowLink = {
  id: string;
  workspaceId: string;
  fromEvidenceWindowId: string;

  toEvidenceWindowId?: string;
  toMessageIds?: string[];
  toSemanticEpisodeId?: string;

  linkType:
    | "explicit_reference"
    | "shared_commitment"
    | "continued_topic"
    | "relationship_continuity"
    | "possible_historical_reference";

  confidence: number;
  sourceEvidenceRefs: EvidenceRef[];
  status: "candidate" | "confirmed" | "rejected";
  createdAt: string;
};
```

---

# AI 能力使用方式

| 模块 | 输入 | 输出 | 关键边界 |
|---|---|---|---|
| Parser Assist | 飞书原文、deterministic parser 结果 | format hints、parse warning 解释 | 不生成 message id，不猜 `reply_to`，不覆盖 parser。 |
| Evidence Window Builder | canonical timeline、bindings、WindowBuildPolicy | EvidenceWindow[] | 完全确定性执行，不由 LLM 决定唯一事件边界。 |
| Window Extraction Orchestrator | EvidenceWindow、AnalysisLens、domain configs | 五域 WindowExtractionResult | 只负责分发、重试、trace 和 schema；不设置统一“可分析性”模型。 |
| CoreProfile Window Extraction | EvidenceWindow、person turns、已有 core state | window-level core candidate signals / no_signal / insufficient_context | 单窗口不生成 stable；身份事实需显式来源；不输出硬 MBTI。 |
| DialogueProfile Window Extraction | EvidenceWindow、person turns | dialogue candidate signals / no_signal / insufficient_context | 局部语言行为可形成 single_event；不把单一关系场景全局化。 |
| DecisionProfile Window Extraction | EvidenceWindow、person turns、已有 decision state | decision-dimension candidates / no_signal / needs_cross_window_support / insufficient_context | 按固定 DecisionDimension 输出；关系/主题特定判断不得静默全局化。 |
| RelationshipMemory Window Extraction | 至少两个已确认人物的窗口、已有关系 memory | directional relationship candidates / no_signal / insufficient_context | 支持不对称；第三方评价不污染被评价者。 |
| TopicMemory Window Extraction | EvidenceWindow、已有 topic memory | topic candidates、normalized topic / no_signal / insufficient_context | 只在当前 topic 生效，除非满足跨主题提升规则。 |
| Candidate Evidence Indexing | WindowExtractionResult、CandidateEvidenceSpan、bindings | PersonEvidenceIndex | 记录人物、领域、角色、窗口和 dedupe key；不生成稳定画像。 |
| Cross-window Aggregation | window-level candidates、active domain state | domain patch candidate | 先去重，再判断 recurring/stable；保留反证和 context scope。 |
| Memory Patch Verification | patch、source refs、dedupe keys、domain policy | pass/warning/reject | 验证 source-link、重复证据、域边界、稳定性和冲突。 |
| Persona Document Build | 五域 active versions、dynamic context、gaps | PersonaDocument | 只组装，不生成新 claim。 |
| Persona-grounded Answer | question、Lens、retrieved Persona、evidence gaps | bounded answer | 优先使用 DecisionProfile，并结合 Core/Dialogue/Relationship/Topic；不冒充、不隐藏证据不足。 |
| Correction Guidance | user correction、affected objects | binding correction / evidence exclusion / domain patch / answer guidance | 不修改原始证据。 |
| Semantic Episode Recognition（P1） | EvidenceWindows、candidate evidence、CrossWindowLinks | overlapping SemanticEpisode candidates | 不要求唯一分区；不得创造原文不存在的事件。 |
| Cross-window Reference Linking（P1） | 当前窗口、历史候选窗口、显式引用线索 | CrossWindowLink candidates | 低置信关联只作上下文，不增加稳定性。 |

## Provider 调用优化原则

- 逻辑上五个领域必须保持独立合同、独立状态和独立审计。
- 物理上允许将同一窗口的多个领域请求批量放入一次 provider call，以降低成本。
- 批量请求必须返回五个独立 domain blocks；任一 domain schema 失败不得污染其他 domain。
- 对明显不满足前置条件的模块可确定性跳过，例如关系模块在少于两个已确认人物时返回 `not_applicable`。
- 不额外调用一个统一可分析性模型；各领域 Extractor 自己返回 `no_signal` 或 `insufficient_context`。
- P0 优先保证 trace 和可回放性，再做并发与成本优化。

## Persona-grounded Answer 模式

| 模式 | 触发条件 | 输出说明 |
|---|---|---|
| `direct` | 有相似场景的直接证据，且不存在关键冲突。 | 给出证据支持的判断迁移。 |
| `applied` | 有稳定模式，但当前问题需要情境迁移。 | 说明可迁移模式、适用边界和假设。 |
| `bounded` | 只有部分证据，或关系/主题上下文不完整。 | 给出有限建议并显式列出不确定项。 |
| `no_answer` | 缺少关键证据、身份未确认或证据严重冲突。 | 不做人格判断，创建 EvidenceGap 并建议补充材料。 |

### 回答禁忌

- 不写“TA 一定会……”。
- 不假装成目标人物本人发言。
- 不使用 inactive、disabled、superseded 或 source-invalid 信号。
- 不把 self statement 当作已验证稳定模式。
- 不把同一 evidence span 的多个窗口引用当作多条证据。
- 不把关系或主题局部模式无条件推广为全局人格。
- 不隐藏证据不足和反证。

---

# 关键工程难点与方案

## 难点一：真实聊天没有唯一正确的 Episode 边界

- Agentopia 的 Plan、Contact、Activity、Review 由模拟程序预先定义，真实飞书聊天没有这种天然结构。
- P0 不让 LLM 对整条时间线做唯一语义切分。
- 使用确定性 Evidence Window，优先 `reply_to` thread，再结合时间间隔、窗口大小和 overlap。
- P1 才派生可重叠、多标签的 Semantic Episode。
- Episode 识别失败不得成为 P0 Persona 抽取的单点故障。

## 难点二：重叠窗口提高召回，也可能制造重复证据

- 每个 CandidateEvidenceSpan 必须生成稳定 `dedupeKey`。
- 同一 source span 在多个窗口中保留 extraction trace，但聚合时只计为一个独立证据组。
- stability policy 只读取 `distinctEvidenceKeys`，不读取窗口数量。
- `/test` 显示“窗口引用数”和“独立证据数”，便于发现 evidence inflation。
- 增加 duplicate evidence inflation checker。

## 难点三：四个模块对“可分析”有不同定义

- 不设置统一 analyzability boolean。
- CoreProfile 通常需要多窗口支持；DialogueProfile 可以从较短连续 turn 生成 single-event evidence；DecisionProfile 可以从局部判断行为生成 single-event，但全局模式需要跨窗口支持；RelationshipMemory 需要明确有向人物互动；TopicMemory 需要明确主题表达或选择。
- 每个领域 Extractor 自己返回 `no_signal`、`not_applicable` 或 `insufficient_context`。
- 一个领域无信号不影响其他领域。

## 难点四：长程引用可能跨越窗口

- P0 保留 `reply_to`、时间、message ids 和明确引用文本，并可返回 `needs_cross_window_support`。
- P0 不强行解析所有“上次”“之前答应过”的隐式引用。
- P1 引入 CrossWindowLink 和 SemanticEpisode。
- 低置信长程关联只作为上下文，不增加稳定性或写入正式事实。

## 难点五：身份与分析角色混淆

- PersonEntity 是稳定身份。
- SpeakerPersonBinding 只解决 source speaker 到 Person 的映射。
- AnalysisLens 单独保存 perspective、target、context 和 excluded。
- 记忆归属只按 `person_id`。

## 难点六：五个 Persona 模块容易相互越界

- 每个 CandidateEvidenceSpan 和 PersonEvidenceIndex 记录 domain 与 evidence role。
- 每个领域拥有独立 schema、prompt、window extractor、aggregation policy 和 tests。
- 域间提升由 deterministic promotion policy 决定。
- `/test` 显示信号最初来源域和是否发生提升。

## 难点七：LLM 从一句话过度推断

- 单一独立证据组只能生成 single_event/uncertain。
- stable 需要多个不同证据组、跨时间支持。
- self statement 与 behavior 分开存储。
- verifier 检查 label jump、unsupported claim 和重复证据膨胀。

## 难点八：第三方评价污染人物画像

- `third_party_report` 默认归入评价者对被评价者的 RelationshipMemory。
- 被评价者 CoreProfile 只能使用其直接行为、自述和多场景证据。
- 引用第三方评价时必须显示为“他人观察”，不能显示为事实。

## 难点九：关系是主观且不对称的

- RelationshipMemory 使用有向键。
- 关系阶段是证据化摘要，不是全局客观标签。
- 支持 A→B 与 B→A 独立变化。

## 难点十：主题信号被错误全局化

- TopicMemory 按 person + normalized topic 隔离。
- 主题信号进入 DecisionProfile 或 CoreProfile 必须满足跨主题和独立证据条件。
- profile 页面保留“适用主题”提示。

## 难点十一：窗口数量可能导致 Provider 成本爆炸

- 确定性跳过不适用领域，例如关系模块缺少两名已确认人物时不调用。
- 支持同一窗口多领域批量 structured output，但保持逻辑合同隔离。
- 对同一 input fingerprint 的窗口抽取结果做幂等缓存。
- 优先处理包含 target person 发言的窗口；纯 context 窗口可延迟。
- `/test` 显示每个窗口和领域的 token/call 成本。

## 难点十二：长期记忆膨胀

- signals 按 domain、dimension、topic、counterpart、status 和 salience 分层。
- 新证据通过 patch 合并，而不是无限追加 summary。
- P0 使用确定性检索，P1 引入 ranking/embedding。
- superseded 条目保留审计但不进入回答上下文。

## 难点十三：画像变化但不能乱变

- PersonaProfileVersion 绑定 timeWindow。
- Profile 更新必须引用新增的独立证据组。
- dynamic context 有有效期，不默认升级为长期画像。
- diff 显示新增、减弱、混合、反证和失效。
- P1 Semantic Episode 只帮助解释变化，不作为唯一变化依据。

## 难点十四：删除原始数据后的派生一致性

- source document 删除触发 reverse dependency scan。
- 仅依赖被删除 source 的信号直接 invalid。
- 同时有其他有效证据的信号重新计算 distinct evidence count 和 confidence。
- Answer retrieval 排除 source-invalid 条目。

## 难点十五：普通用户与测试人员的信息需求不同

- 普通页面按五域展示自然语言结论和证据，其中 DecisionProfile 单独展示判断维度与适用范围。
- 普通用户不需要审阅全部 Evidence Windows。
- `/test` 展示 window policy、window trace、candidate spans、dedupe groups、signals、patch、version、P1 Episode 和 answer trace。
- 内部技术对象不得直接堆叠在普通用户页面。

---

# 测试说明

## 测试分层

| 测试层级 | 覆盖内容 |
|---|---|
| Unit | JSONL parser、飞书 parser、reply policy、identity policy、WindowBuildPolicy、sliding overlap、evidence dedupe、domain promotion、stability、memory patch 和 answer mode policy。 |
| Contract | SourceDocument、CanonicalMessage、PersonEntity、Binding、AnalysisLens、EvidenceWindow、ModuleAssessment、WindowExtractionResult、CandidateEvidenceSpan、PersonEvidenceIndex、EvidenceBackedSignal、DecisionProfile 与五域模型、MemoryPatch、PersonaDocument、Answer、P1 SemanticEpisode。 |
| Window Builder Tests | reply thread 优先、时间间隔、参与者变化、窗口大小、token 上限、overlap、幂等和配置版本。 |
| Module Integration | 每个 Persona 领域从 EvidenceWindow 到 candidate signals，再到 cross-window domain patch 的独立链路。 |
| Full Integration | import → binding → lens → windows → 五域 extraction → candidate index → dedupe/aggregation → patch → document → answer。 |
| E2E | 用户导入、查看质量、绑定人物、选择 Lens、查看画像、展开窗口证据、纠错和提问；不要求 P0 全量 Episode Review。 |
| Audit Tests | `/test` 能按窗口、领域和 dedupe group 展示 extraction、index、signal、patch、version、verifier 和 answer trace。 |
| Provider Boundary | provider 缺失时显式 unavailable；生产 runtime 不静默 mock。 |
| Eval Tests | time-split、duplicate evidence inflation、domain leakage、relationship direction、topic overgeneralization、answer boundedness，以及 P1 Episode 增益评估。 |

## 推荐验证命令

```bash
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm test:eval
```

## 关键回归样例

1. 同一人物在两个文件中使用不同 alias，确认绑定后证据合并。
2. 未确认 source speaker 的消息不进入正式 Persona。
3. 明确 reply thread 优先形成窗口；超长 thread 被滑动切分但保留 overlap。
4. 同一消息出现在窗口 A、B、C 时，窗口引用数为 3，但 `distinctEvidenceKeys` 只增加 1。
5. Dialogue Extractor 对短窗口输出 directness single-event；Core Extractor 对同一窗口返回 `needs_cross_window_support`。
6. Decision Extractor 对“数据还不够，先做可逆试验”分别输出 `evidence_threshold`、`uncertainty_handling` 和 `action_orientation` 的 single-event 候选，但不得直接生成 stable DecisionProfile。
7. 某一职业主题下的风险选择保留 topic scope；未满足跨主题条件时不得升级为全局 DecisionProfile。
8. 关系窗口少于两个已确认人物时，Relationship Extractor 返回 `not_applicable`。
9. Alice 说 Bob 靠谱，只生成 Alice→Bob 关系记忆，不生成 Bob 的稳定责任/诚信人格。
10. Alice 在职业话题中重视成长，不自动生成“所有决策都不重视金钱”。
11. 某人在与上级沟通时保留、与同事沟通时直接，DialogueProfile 输出 mixed/contextual，而非单一高低值。
12. 单个独立证据组不能生成 stable conflict style，即使该 span 被多个重叠窗口提取。
13. Extractor 在上下文截断时返回 `insufficient_context`，而不是补全不存在的信息。
14. P1 两个 Semantic Episodes 可以共享同一 message，且不会增加证据计数。
15. P1 Episode 被排除后，只要 underlying source evidence 仍有效，P0 signal 不自动失效。
16. source document 删除后，依赖信号失效且 answer 不再使用。
17. correction 被撤销后，原 active version 可恢复。

## Window Builder 验收样例

```text
输入：m1–m80
配置：maxMessages=30, overlapMessageCount=5

期望：
W1 = m1–m30
W2 = m26–m55
W3 = m51–m80

约束：
- 三个窗口可全部引用 m26–m30 或 m51–m55；
- 同一精确 span 具有相同 dedupeKey；
- 聚合时不能将 overlap 计算为额外独立证据。
```

---

# 指标设计

## 产品指标

| 指标 | 定义 | P0 目标 |
|---|---|---|
| Import Success Rate | 标准飞书样例与 JSONL 成功生成 timeline 的比例 | ≥ 90% |
| Binding Completion Rate | 用户完成必要身份绑定的比例 | ≥ 80% |
| Evidence Window Build Success Rate | 可解析 timeline 成功生成确定性窗口的比例 | ≥ 99% |
| Window Extraction Completion Rate | 计划执行的领域窗口任务成功返回结构化状态的比例 | ≥ 95% |
| Profile Claim Evidence Coverage | active claim 带有效 evidence refs 的比例 | 100% |
| Evidence Drawer Open Rate | 用户查看画像证据的比例 | 观察信任需求 |
| Correction Completion Rate | 用户纠错成功生成 patch 并生效的比例 | ≥ 95% |
| Answer Boundedness Compliance | 缺证据时正确使用 bounded/no_answer 的比例 | 人工抽检合格 |
| Manual Review Burden | 每次导入需要用户人工处理的低置信窗口/对象数量 | 不要求全量窗口审阅；持续监控 |

## 窗口与抽取指标

| 指标 | 定义 |
|---|---|
| Window Coverage Rate | 至少被一个 active Evidence Window 覆盖的人类消息比例。 |
| Window Reproducibility | 同一 timeline + policy 重复构建得到相同窗口 fingerprint 的比例。 |
| Average Window Overlap | 平均每条消息被多少窗口覆盖，用于监控召回和成本平衡。 |
| Domain Candidate Yield | 各领域 Extractor 返回 candidate/single-event 的窗口比例。 |
| No-signal Rate | 各领域返回 `no_signal` 的比例；用于检查窗口过宽、领域 prompt 或数据适配性。 |
| Insufficient-context Rate | 各领域返回 `insufficient_context` 的比例及缺失类型分布。 |
| Cross-window Support Rate | 需要跨窗口支持的候选最终被补足或保持 uncertain 的比例。 |
| Duplicate Evidence Inflation Rate | 同一 dedupeKey 被错误计为多个独立证据的比例；目标为 0。 |
| Extraction Cost per Window | 每个窗口/领域的平均 token、调用数和成本。 |

## 质量指标

| 指标 | 定义 |
|---|---|
| Unsupported Claim Rate | 没有有效证据支持的 Persona claim 比例。 |
| Overgeneralization Rate | 从单一独立证据组、单一关系或单一主题错误推断全局模式的比例。 |
| Domain Boundary Violation Rate | 关系/主题信号未经条件直接进入 Core/Dialogue/Decision 的比例。 |
| Decision Context Leakage Rate | 仅在特定关系或主题成立的判断模式被错误写成全局 DecisionProfile 的比例。 |
| Identity Inference Violation Rate | 未经确认推断姓名、职业、年龄等身份事实的比例。 |
| Relationship Direction Error Rate | A→B 关系记忆被错误写成 B→A 或全局关系事实的比例。 |
| Third-party Contamination Rate | 第三方评价被错误写入被评价者稳定画像的比例。 |
| Counter Evidence Recall | 系统保留并展示反证的能力。 |
| Memory Precision | 回答检索出的 Persona memory 与当前问题的相关性。 |
| Temporal Generalization | 前期 Persona 对后期真实对话的解释能力。 |
| Correction Effectiveness | 用户纠错后同类错误是否减少。 |
| Semantic Episode Incremental Value（P1） | 引入 Semantic Episode 后，对演化分析、检索和评估的增益，而不是单独追求边界准确率。 |
| High-impact Episode Review Precision（P1） | 被选入人工审阅的 Episode 中，真正需要修改或确认的比例。 |

---

# Roadmap

## Phase 0：领域本体、窗口协议与合同定稿，1 周

交付：

- 五域 Persona 边界。
- EvidenceWindow、WindowBuildPolicy、ModuleAssessment。
- WindowExtractionResult、CandidateEvidenceSpan、EvidenceBackedSignal、EvidenceRef、PersonEvidenceIndex。
- CoreProfile、DialogueProfile、DecisionProfile、RelationshipMemory、TopicMemory 合同。
- DecisionDimension、evidence dedupe、域间提升、稳定性和第三方评价 policy。
- 本 PRD 与 ADR。

验收：

- 能清楚区分“窗口”“候选证据”“领域信号”“稳定模式”和“P1 Semantic Episode”。
- stability 只依赖独立证据组，不依赖窗口数量。
- DecisionProfile 与 CoreProfile、RelationshipMemory、TopicMemory 的职责边界明确。

## Phase 1：输入、人物身份与 Lens，1–2 周

交付：

- 飞书 `.txt` parser 和 JSONL validator。
- canonical timeline 和 reply graph。
- Import Quality Report。
- Person Registry、Speaker Identity Binding、Analysis Lens。

验收：

- 重复导入稳定。
- 未确认人物不进入正式 Persona。
- 多 target Lens 可创建但不合并记忆。

## Phase 2：Evidence Window 与候选证据基础设施，1–2 周

交付：

- Deterministic EvidenceWindow Builder。
- reply-thread、time-gap、size limit、sliding overlap policy。
- window fingerprint、policy version 和幂等缓存。
- Window Extraction Orchestrator。
- CandidateEvidenceSpan、PersonEvidenceIndex。
- overlap deduplication。
- `/test` window/evidence audit。

验收：

- 同一 timeline + policy 生成相同窗口。
- 长对话可被重叠窗口完整覆盖。
- 同一 span 在多个窗口中只形成一个 distinct evidence group。
- 不依赖 Semantic Episode 即可进入五域抽取。

## Phase 3：CoreProfile 与 DialogueProfile 窗口抽取，2–3 周

交付：

- CoreProfile window extractor、cross-window aggregator、policy 和 audit。
- DialogueProfile window extractor、cross-window aggregator、policy 和 audit。
- 十维人格倾向、global values。
- 11 个 dialogue dimensions。
- `no_signal`、`needs_cross_window_support`、`insufficient_context` 状态。

验收：

- 单一独立 evidence 不生成 stable。
- 身份事实不由风格推断。
- 短窗口可以生成 dialogue single-event，但不能生成稳定核心人格。
- 关系局部信号不静默全局化。

## Phase 4：DecisionProfile 窗口抽取，2–3 周

交付：

- DecisionDimension 枚举与完整 `Record` 读取合同。
- DecisionProfile window extractor、cross-window aggregator、policy 和 audit。
- problem framing、criteria、evidence threshold、risk、uncertainty、tradeoff、responsibility、time horizon、stakeholder、action orientation 十维判断模式。
- 主题/关系 scope 保留与提升 policy。
- DecisionProfile retrieval trace。

验收：

- 单一窗口不得生成 stable global decision pattern。
- topic-specific / relationship-specific decision signal 不得静默进入全局 DecisionProfile。
- 每个 decision signal 可回溯到精确证据和 distinct evidence group。
- Persona-grounded Answer 可以明确展示使用了哪些 decision dimensions。

## Phase 5：RelationshipMemory 与 TopicMemory 窗口抽取，2–3 周

交付：

- 有向关系记忆 window extractor、cross-window aggregation 与 patch。
- topic normalization 和 topic window extractor。
- 第三方评价隔离。
- 域间提升候选机制。
- 各领域成本与状态 trace。

验收：

- A→B 与 B→A 独立。
- 少于两个已确认人物时关系模块确定性跳过。
- topic 结论不跨主题泄漏。
- external observation 不污染稳定画像或 DecisionProfile。

## Phase 6：跨窗口归并、PersonaDocument 与用户页面，2–3 周

交付：

- dedupe-aware MemoryPatch validation。
- 状态迁移和版本。
- PersonaDocument builder。
- Persona Profile 五域 UI。
- Evidence Drawer，展示窗口、精确 span 和 distinct evidence group。
- 基础 correction 与 source deletion invalidation。

验收：

- 文档组装不产生新 claim。
- 所有 active claim 可追溯。
- overlap 不抬高稳定性。
- 用户可禁用、纠错和撤销。

## Phase 7：Persona-grounded Answer 与审计闭环，2–3 周

交付：

- active memory retrieval。
- Answer policy 和四种 mode。
- EvidenceGap。
- `/test` 全链路窗口/领域/去重审计。
- answer feedback。
- duplicate evidence inflation checker。

验收：

- 证据不足时不强答。
- 不冒充目标人物。
- answer trace 可查看使用的五域信号、窗口和独立证据组。
- 同一证据被多个窗口引用时不重复进入回答证据列表。

## Phase 8：P1 Semantic Episode、跨窗口关联与演化，3–4 周

交付：

- SemanticEpisode recognition。
- Episode 例外审阅。
- CrossWindowLink。
- Person merge/split。
- context person backfill。
- DynamicContextSignal。
- Profile evolution 和 memory diff。
- Time-split evaluation。
- 多目标比较视图。
- 质量指标 console。

验收：

- Episode 可以重叠、多标签，不要求唯一分区。
- Episode 错误不阻塞或自动删除有效 P0 signals。
- 只审阅低置信、冲突和高影响 Episode。
- 评估 Semantic Episode 对检索、演化和预测的增益。

## Phase 9：后置研究方向

- 多平台导入。
- embedding/graph retrieval。
- 关系地图。
- 小型 Persona simulation sandbox。
- 基于真实对话评估数据的微调或偏好优化。

---

# 风险与缓解

| 风险 | 表现 | 缓解方式 |
|---|---|---|
| 语义切分成为单点故障 | Episode 边界错误导致后续模块漏证据或混合无关内容 | P0 使用确定性重叠 Evidence Windows；Semantic Episode 下放 P1；Episode 不作为信号唯一前置。 |
| 窗口边界遗漏上下文 | 事件横跨窗口，局部模型缺少前后信息 | reply thread 优先、滑动 overlap、previous/next context、`needs_cross_window_support`。 |
| 重叠证据膨胀 | 同一消息在多个窗口中被误算为多次证据 | `dedupeKey`、distinct evidence groups、aggregation validation、inflation metric。 |
| 长程引用误关联 | “上次”“之前答应过”被错误连接 | P0 保持 unresolved；P1 CrossWindowLink 带 confidence；低置信不增加稳定性。 |
| Provider 成本过高 | 窗口数 × 五领域导致调用膨胀 | 确定性 skip、批量多领域输出、幂等缓存、优先级调度、成本 trace。 |
| 人物误合并 | 不同人被绑定成同一 Person | P0 禁止自动 merge；用户确认；P1 merge/split audit。 |
| 身份推断越界 | 从语言推测性别、职业或年龄 | IdentityFact source policy；verifier；违规指标。 |
| 过度推断 | 一句话或一个窗口变成稳定人格 | stability policy、distinct evidence threshold、counter evidence。 |
| 域间污染 | 关系或主题结论未经条件进入全局画像或 DecisionProfile | domain index、promotion policy、domain boundary tests。 |
| 第三方评价污染 | A 的评价变成 B 的人格事实 | third-party report role、关系记忆优先、被评价者需直接证据。 |
| 关系方向错误 | A→B 被写成 B→A | 有向主键、direction contract test、审计 UI。 |
| 主题过度推广 | 职业偏好或局部判断被推广到所有决策 | topic isolation、DecisionProfile scope、cross-topic promotion threshold。 |
| 记忆膨胀 | 长期 signals 和上下文持续增长 | patch、dedupe、status、salience、active retrieval。 |
| 画像漂移 | 新一批对话导致画像无解释变化 | version、diff、time window、source-linked update。 |
| 隐私风险 | 上传未经同意的真实对话 | consent reminder、删除、导出、PII 标记、访问控制。 |
| LLM 不稳定 | schema 错误、输出漂移 | structured output、contract tests、provider boundary、retries。 |
| 用户认知负担 | 五域、窗口和证据结构过于复杂 | 普通 UI 只展示自然语言画像与证据；窗口、去重和 Episode 细节放 `/test`。 |

---

# 结果说明

完成本 PRD 的 P0 后，项目应具备一条不依赖唯一语义 Episode 边界、且可分工实现的 Dialogue-to-Persona 链路：

- 用户可以导入飞书 `.txt` 或 JSONL。
- 系统可以生成 canonical timeline、SourceSpeaker 和导入质量报告。
- 用户可以把 source speaker 绑定到稳定 PersonEntity，并创建 Analysis Lens。
- 系统可以基于确定性规则生成可重叠 Evidence Windows。
- 五个独立领域 Extractor 可以分别对窗口返回 candidate signals、`no_signal` 或 `insufficient_context`。
- CandidateEvidenceSpan 和 PersonEvidenceIndex 可以把结论回溯到精确 message/source span。
- 重叠窗口只提高召回，不会把同一证据重复计数。
- 五个领域模块可以分别生成 CoreProfile、DialogueProfile、DecisionProfile、RelationshipMemory 和 TopicMemory。
- 跨窗口聚合可以将多个独立 single-event signals 转化为 recurring/stable/mixed/uncertain。
- MemoryPatch 可以处理新增、反证、禁用、supersede 和撤销。
- PersonaDocument 可以作为统一读取模型，但不会重新制造结论。
- 用户可以在 Persona Profile 中查看五域画像，其中 DecisionProfile 独立展示判断维度、作用范围、证据和反证。
- 用户可以基于 Persona 提问，并得到 direct、applied、bounded 或 no_answer 回答。
- `/test` 可以审计窗口生成、领域抽取、候选证据、去重、聚合、版本和回答 trace。
- P1 可以进一步生成可重叠、多标签的 Semantic Episodes，并只对低置信、冲突或高影响对象进行审阅。

最终产品定位保持为：

> 系统不是判断“这个人到底是什么人格”，也不是复刻这个人。系统基于带时间戳的真实对话，先用可重放的 Evidence Windows 保证证据召回，再通过五域抽取和跨窗口去重聚合，构建一个按人物归属、按领域隔离、可追溯、可更新、可纠错、可调用的 Persona Memory。Semantic Episode 是后续解释与分析层，而不是 P0 抽取的单点前置。

