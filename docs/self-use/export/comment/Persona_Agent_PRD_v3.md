# Persona Agent PRD v3：Evidence-grounded Persona Memory / 四域 Persona 建模

> PRD 版本：2026-06-26  
> 文档类型：下一阶段产品需求设计  
> 基础文档：`0625.md`、`目标核心功能清单_重组版.md`  
> 设计依据：当前 `person-agent` 的 evidence-first 架构，以及 Agentopia 中“Profile + Social Relationships via Memory + Dynamic States + Context Management + Long-term Memory Files + Profile Update”的建模思想。  
> 核心边界：本 PRD 设计的是“从带时间戳的真实对话中抽取可审计 Persona”的产品，不设计临床人格诊断，不设计无限制人格扮演，不复刻 Agentopia 的完整社会、职业、经济或多智能体生活模拟。

## 本版本关键决策

1. **JSONL 是唯一 canonical input format**；飞书 `.txt` 只作为导入适配器。
2. **Source Speaker 只绑定到稳定的 PersonEntity**，不永久绑定为 `target_person / self / other`。
3. **分析角色由 Analysis Lens 决定**；同一个人物在不同 Lens 中可以是 target、context 或 perspective，但记忆始终归属于 `person_id`。
4. **Persona 固定拆为四个领域模块**：`CoreProfile`、`DialogueProfile`、`RelationshipMemory[]`、`TopicMemory[]`。
5. `EvidenceBackedSignal` 是四个模块共享的底层合同，不再作为独立业务抽取模块。
6. `dynamicContext` 与 `evidenceGaps` 是横切能力，不作为第五、第六个 Persona 主模块。
7. 人物证据索引只确定“证据属于谁、能支持哪个模块”，不生成画像结论。
8. 人物画像文档组装只组合四个模块的结果；人物记忆归并只处理 patch、冲突、状态和版本。
9. Agentopia 启发的十维人格只作为**证据化倾向维度**；它们不是 MBTI，也不具备标准心理测量学含义。MBTI 最多作为可选派生展示，不作为身份事实或无证据硬结论。

---

# 基础信息

## 提效形式

全栈 Web 应用与证据驱动 AI 工作流。

项目从当前 **Judgment Transfer Console MVP** 拓展为 **Evidence-grounded Persona Memory System**。系统接受飞书 `.txt` 或标准 JSONL 对话，生成 speaker-neutral canonical timeline；用户将源说话人绑定到稳定人物实体，选择本次分析视角；系统对长对话切分 episode，建立人物证据索引，并分别生成核心画像、对话画像、关系记忆和主题记忆。

最终产品不是输出一个单一人格标签，而是建立一个可追溯、可更新、可纠错、可调用的 **Persona Document**。每个画像结论必须能回到原始消息或 episode；每个长期记忆必须携带 source refs；每个推断必须区分观察、归纳、反证与不确定。

## 项目名称

**Persona Agent：Dialogue-to-Persona Memory**

## 产品一句话

把带时间戳的真实对话转化为可审计的四域人物画像与长期记忆，并在新问题中提供有证据边界的判断迁移和沟通建议。

## 目标用户

| 用户类型 | 主要需求 |
|---|---|
| 自我反思用户 | 从长期聊天、复盘或访谈记录中理解自己的表达方式、判断模式和关系处理习惯。 |
| 学习他人判断方式的用户 | 基于导师、同事、合作伙伴等真实对话，学习对方如何判断、拒绝、推进问题和处理冲突。 |
| 团队协作用户 | 理解团队成员的沟通偏好、判断差异、关系模式和主题关注点。 |
| 研究与测试人员 | 审计 Persona 抽取是否有证据支撑，检查过度推断、关系污染、无证据记忆和回答边界。 |

## 核心目标

1. 稳定接收飞书 `.txt` 与 JSONL 两种输入，并统一为 canonical JSONL。
2. 生成 speaker-neutral、可回溯、包含 reply graph 的 canonical timeline。
3. 通过 Person Registry 与 Speaker Identity Binding 解决跨文件人物身份一致性。
4. 通过 Analysis Lens 将“人物身份”和“本次分析目标”分离。
5. 将长对话切分为可审阅 episode，并把 episode 作为语境分析单元。
6. 建立人物证据索引，明确证据归属、证据角色和可支持的 Persona 模块。
7. 分别构建 CoreProfile、DialogueProfile、RelationshipMemory 和 TopicMemory。
8. 通过 memory patch、反证处理和版本机制维护长期 Persona。
9. 提供普通用户可理解的画像页面和完整 `/test` 审计台。
10. 支持基于 Persona 的新问题回答，但严格遵守 evidence boundary。
11. 建立时间切分评估，验证前期 Persona 是否能解释后期真实行为。

## 产品设计原则

### 身份、画像与分析角色分离

- `PersonEntity` 回答“这个人是谁”。
- Persona 四域模型回答“对这个人观察到了什么”。
- `AnalysisLens` 回答“这次要分析谁、从谁的视角分析、谁只是上下文”。
- `target_person` 不是永久身份，不决定记忆归属。

### 证据优先

- 原始 source document 是事实源。
- canonical timeline 是证据标准化层。
- episode 是上下文组织层。
- PersonEvidenceIndex 是证据归属与使用权限层。
- EvidenceBackedSignal 是候选观察，不等于绝对人格事实。
- Persona Document 不能覆盖或改写原始证据。

### 模块边界优先

- 关系中的行为默认留在 RelationshipMemory。
- 某一主题中的结论默认留在 TopicMemory。
- 只有跨关系、跨主题、跨时间重复出现的模式，才有资格进入 DialogueProfile 或 CoreProfile。
- 域间提升必须经过确定性 policy 和 verifier，不允许 LLM 静默提升。

### 变化可追溯

- 新证据不能直接覆盖旧记忆。
- 更新必须形成 patch、diff、反证或 supersede 关系。
- 用户可以纠错、禁用和撤销。
- 删除原始文档后，依赖该证据的画像必须失效或进入风险状态。

---

# 功能说明

## 目标核心功能清单

> 组织方式：**输入与身份层 → 证据与语境层 → Persona 领域建模层 → 文档与记忆层 → 用户使用与治理层**。  
> Persona 领域层固定拆为四个独立模块：**核心画像、对话画像、关系记忆、主题记忆**。

### P0：输入与身份层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-01 | P0 | 对话数据导入与标准格式转换 | 支持飞书 `.txt` 与 JSONL 两种输入。JSONL 是系统唯一 canonical input format；飞书 `.txt` 仅作为导入适配器，必须先转换为 canonical JSONL。每条消息必须包含 `message_id`、`timestamp`、`speaker`、`text`、`reply_to`。下游模块不得直接消费飞书原始文本。 |
| P0-02 | P0 | 源说话人识别与时间线规范化 | 从 canonical JSONL 中识别 `SourceSpeaker`，生成 speaker-neutral canonical timeline，并保留消息顺序、时间戳、原始 speaker label、reply graph、source span 和 parse confidence。此阶段不判断真实身份，也不分配 `target/self/other`。 |
| P0-03 | P0 | 导入质量报告 | 展示 speaker 数量及样例、timestamp 覆盖率、重复或乱序消息、低置信片段、`reply_to` 失败、疑似系统消息和不可分析内容。导入质量不足时允许用户修正、重新解析或中止后续流程。 |
| P0-04 | P0 | 人物注册表 | Workspace 内维护稳定的 `PersonEntity`，至少包含 `person_id`、canonical name、aliases、person type 和 created/updated metadata。所有画像、关系记忆、主题记忆和证据归属均绑定到 `person_id`，不绑定到源 speaker label。 |
| P0-05 | P0 | 说话人身份绑定 | 用户将每个 `SourceSpeaker` 绑定到已有 `PersonEntity`、创建新人物、标记 unknown 或 ignore。系统可根据 alias 和历史绑定给出候选建议，但不得仅凭 LLM 推测自动合并真实人物。该模块只回答“这个 speaker 是谁”。 |
| P0-06 | P0 | 分析视角选择 | 用户在身份绑定后选择当前分析视角，包括 `perspective_person_id`、一个或多个 `target_person_ids`、`context_person_ids` 和 `excluded_person_ids`。分析角色只对当前 lens 有效，不改变人物永久身份，也不决定记忆归属。 |

### P0：证据与语境层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-07 | P0 | 人格画像本体与共享信号协议 | 定义系统允许生成的四类 Persona 领域对象：`CoreProfile`、`DialogueProfile`、`RelationshipMemory[]`、`TopicMemory[]`。统一定义 `EvidenceBackedSignal`，至少包含 `subjectPersonId`、`claim`、`dimension`、`confidence`、`stability`、`timeScope`、`evidenceRefs`、`counterEvidenceRefs`、`episodeIds` 和 `status`。该模块只定义合同与边界，不执行具体领域抽取。 |
| P0-08 | P0 | 对话片段切分 | 将长时间线切分为可分析 episode，例如 decision、conflict、support、planning、feedback、refusal、relationship maintenance、self disclosure 和 topic discussion。每个 episode 必须保留 time range、participants、message ids、interaction type、summary 和 segmentation confidence。不得引入原文不存在的信息。 |
| P0-09 | P0 | 对话片段审阅 | 用户或测试人员可确认、合并、拆分、编辑或排除 episode。被排除 episode 不参与正式 Persona 抽取，但继续保留在 source evidence 中。审阅结果必须可追踪，不得修改原始 canonical messages。 |
| P0-10 | P0 | 人物证据索引 | 基于已确认的 speaker-person binding，将 canonical messages、审阅后的 episodes 和 evidence spans 关联到 `person_id`。索引需区分 speaker person、participant persons、mentioned persons、evidence role 和可支持的 Persona 模块。未确认身份的 speaker 只能保留为 candidate evidence，不得写入正式 Persona memory。该模块只建立证据归属，不生成画像结论。 |

### P0：Persona 领域建模层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-11 | P0 | 核心画像建模 | 为每个 `PersonEntity` 生成 `CoreProfile`：① `identityFacts`，只存用户确认、明确自述或 source metadata 支持的姓名、别名、角色、组织和背景；② `personalityDimensions`，采用 confidence、control、curiosity、empathy、extraversion、feeling、intuition、judging、patience、responsibility 十维的证据化倾向；③ `decisionPatterns`，记录判断标准、风险处理、责任边界、权衡方式和不确定性处理；④ `globalValues`，记录跨主题与时间重复出现的价值优先级。MBTI 仅可作为可选派生展示，不作为无证据硬结论。 |
| P0-12 | P0 | 对话画像建模 | 从目标人物的发言与互动回应中生成 `DialogueProfile`，覆盖 directness、hedging、warmth、supportiveness、boundary、initiative、conflict style、repair style、evidence orientation、emotional disclosure 和 memory usage。该模块只描述“此人如何表达和互动”，不推断基础身份，也不把单一关系场景直接推广为全局人格。 |
| P0-13 | P0 | 关系记忆建模 | 维护 `ownerPersonId -> counterpartPersonId` 的 `RelationshipMemory`，包括 attitude、trust、closeness、recurring interaction pattern、conflict/repair pattern 和 relationship stage change。支持单向关系、关系不对称和关系漂移。第三方评价默认写入评价者对被评价者的关系记忆或低置信外部观察，不直接写成被评价者的稳定人格事实。 |
| P0-14 | P0 | 主题记忆建模 | 按 `person_id + topic` 维护 `TopicMemory`，记录 stance、preference、recurring concern、risk boundary、relevant experience 和 evidence refs。首批主题覆盖职业、学习、亲密关系、冲突、金钱、责任、风险与合作。某一主题中的结论不得自动推广到其他主题或全局人格。 |

### P0：文档与记忆层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-15 | P0 | 人物记忆归并与版本管理 | 接收四个领域模块产生的候选 signals 或 memory patches，执行去重、聚合、source-link validation、反证处理和状态迁移。新增证据不得直接覆盖旧记忆；冲突内容进入 `counterEvidence`、`mixed` 或 `evidenceGap`。支持 `candidate`、`active`、`disabled`、`superseded` 等状态，并生成可追溯版本。该模块不重新解析原文，也不独立进行领域抽取。 |
| P0-16 | P0 | 人物画像文档组装 | 将 `CoreProfile`、`DialogueProfile`、`RelationshipMemory[]` 和 `TopicMemory[]` 的 active version 组装为统一 `PersonaDocument` / `PersonaProfileVersion`，并挂载 `dynamicContext` 与 `evidenceGaps`。该模块只生成面向读取和展示的组合视图，不允许产生新的 Persona claim，也不得改变各领域模块的原始输出。 |

### P0：用户使用与治理层

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P0-17 | P0 | 人格画像页面 | 面向普通用户展示单个人物的四类画像：核心画像、对话画像、关系记忆和主题记忆，并展示系统记住的内容、时间范围、反证和不确定项。P0 支持在当前分析视角中切换人物；跨多目标的共同模式与差异比较放在 P1。 |
| P0-18 | P0 | 证据展开面板 | 用户点击任意画像 claim、signal 或 memory entry 时，可查看支持证据、反证、时间范围、episode 来源、source document、source span、quote、置信度和审阅状态。 |
| P0-19 | P0 | 基于人格记忆的回答 | 用户提交新问题时，系统根据当前分析视角检索相关 `CoreProfile`、`DialogueProfile`、`RelationshipMemory`、`TopicMemory` 和 evidence gaps，生成 `direct`、`applied`、`bounded` 或 `no_answer` 回答。回答必须区分证据支持、迁移推测和不确定项，不得冒充目标人物本人。 |
| P0-20 | P0 | 证据缺口处理 | 任一领域模块或回答流程在证据不足、证据冲突、缺少场景覆盖或缺少近期上下文时，可生成 `EvidenceGap`，并给出建议补充的问题、材料或场景类型。Evidence gap 是横切能力，不属于某一个 Persona 领域模块。 |
| P0-21 | P0 | 反馈与纠错 | 用户可对 speaker-person binding、episode、核心画像、对话画像、关系记忆、主题记忆和回答进行纠错、禁用或补充证据。系统生成可撤销的 binding correction、correction guidance 或 memory patch，不修改原始 source evidence。 |
| P0-22 | P0 | 人格审计测试台 | `/test` 展示 source documents、source speakers、person registry、bindings、analysis lenses、episodes、人物证据索引、四类 Persona 模块输出、memory patches、profile versions、evidence gaps、answer trace 和 feedback trace。审计视图需按模块分区，便于独立开发和回归测试。 |
| P0-23 | P0 | 隐私与同意边界 | 导入真实对话前提示数据权利和同意要求；支持 source document 删除、依赖记忆失效、人物画像导出、记忆导出和 workspace 级数据清理。删除原始证据后，依赖该证据的 active claim 必须失效或进入风险状态。 |

### P1：演化、检索与评估

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P1-01 | P1 | 人物合并与拆分 | 当用户发现重复 Person 时，可将 `from_person_id` 合并到 `into_person_id`；保留 evidence refs、bindings、audit log 和历史版本，并重新执行四类 Persona 模块的聚合。必要时支持误合并后的 split。 |
| P1-02 | P1 | 历史回填抽取 | context person 后续被加入 target set 时，从历史 source documents、已审阅 episodes 和人物证据索引中回填生成其核心画像、对话画像、关系记忆、主题记忆和 evidence gaps。 |
| P1-03 | P1 | 人格画像演化 | 基于时间戳和版本数据展示各 Persona 模块在不同时间段的新增、减弱、反证、过期、稳定和关系阶段变化。该功能不修改原始 memory，只生成时间比较视图。 |
| P1-04 | P1 | 活跃记忆检索 | 基于当前问题、分析视角和目标人物，从四类 Persona 模块中检索相关 active signals 与 memory。P0 可先使用确定性规则，P1 增加 relevance ranking、时效性和 salience 排序。 |
| P1-05 | P1 | 记忆变更对比界面 | 展示 memory patch 对长期记忆的新增、修改、禁用、supersede、冲突和恢复关系，帮助用户理解系统如何更新“记住的内容”。 |
| P1-06 | P1 | 近期动态状态信号 | 从近期对话中抽取压力、疲劳、冲突、目标变化、短期情绪和阶段性状态。Dynamic context 可影响当前回答，但默认不写入 CoreProfile，也不得自动升级为长期人格事实。 |
| P1-07 | P1 | 时间切分评估 | 使用前 70% 时间段构建 Persona，使用后 30% 测试后续态度、判断方向、回应风格和关系变化。评估 evidence coverage、unsupported claim rate、temporal generalization、memory precision、counter-evidence recall 和 boundedness。 |
| P1-08 | P1 | 多目标画像比较 | 在多 target 分析视角下生成共同模式、差异模式和关系模式。比较结果是派生视图，不合并各人物的底层 Persona memory。 |
| P1-09 | P1 | 校验器与质量指标 | 增加 unsupported claim detector、overgeneralization detector、source-ref integrity checker、counter-evidence checker 和 answer evidence coverage metrics。P0 保证 schema 与 source-link 合法，P1 提供更强的语义校验和质量评估。 |

### P2：后续扩展

| 编号 | 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|---|
| P2-01 | P2 | 多来源导入 | 在飞书 `.txt` 与 JSONL 稳定后，支持 Slack、Discord、Telegram、CSV 和 meeting transcript 等格式。所有格式仍必须先转换为 canonical JSONL。 |
| P2-02 | P2 | 关系图谱提示与关系地图 | 在不依赖复杂图数据库的前提下，可视化人物关系、主题关系、episode 关系和证据连接，帮助用户理解 Persona memory 的结构。 |
| P2-03 | P2 | 向量检索与图检索 | 在核心闭环稳定后接入 embedding retrieval 或 graph retrieval，提高长期记忆召回、跨主题检索和多人物关系检索能力。 |
| P2-04 | P2 | 小型模拟沙盒 | 小规模模拟 2–3 个 persona 在固定场景下的互动，用于研究、评估和 demo，不作为主用户流程。 |
| P2-05 | P2 | 高级评估数据集 | 基于真实 timestamped dialogue 构建更完整的 persona extraction / judgment transfer evaluation set，为后续微调或偏好优化做准备。 |

## 模块分工约束

1. `EvidenceBackedSignal` 是共享合同，不是独立业务抽取模块。
2. 核心画像、对话画像、关系记忆、主题记忆分别拥有独立 schema、prompt、aggregation policy、verifier rules、fixtures 和 contract tests。
3. 人物证据索引只负责证据归属和可用范围，不负责生成 Persona claim。
4. 人物画像文档组装只负责组合读取，不产生新结论。
5. 人物记忆归并与版本管理只处理 patch、冲突、状态和版本，不重新执行领域抽取。
6. `dynamicContext` 和 `evidenceGaps` 是横切能力，不作为第五、第六个 Persona 主模块。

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

- 四个 Persona 主模块只能是 `CoreProfile`、`DialogueProfile`、`RelationshipMemory[]`、`TopicMemory[]`。
- 所有推断型结论必须使用 `EvidenceBackedSignal`。
- 身份事实与推断信号必须使用不同数据类型和来源政策。
- 单一 episode 只能生成 `single_event` 或 `uncertain` 信号。
- `stable` 至少需要多个 episode、多个时间点，且不存在未处理的强反证。
- 十维人格不得显示为临床或标准心理量表分数。
- MBTI 不得由单次对话直接生成，也不得写成 identity fact。

## Episode 与人物证据索引

- 每个 episode 必须有 message ids、time range、participants、interaction type 和 summary。
- episode summary 不得引入原文不存在的信息。
- 用户可确认、合并、拆分、编辑或排除 episode。
- PersonEvidenceIndex 必须区分 speaker、participant、mentioned person。
- PersonEvidenceIndex 必须记录 evidence role 和 eligible Persona domains。
- `third_party_report` 默认不能支持被评价者的 stable CoreProfile。
- `unknown_speaker`、`system_or_metadata` 不得写入正式 Persona memory。

## 核心画像建模

- `identityFacts` 只能来自用户确认、明确自述或 source metadata。
- 不允许根据语言风格推断姓名、性别、年龄、生日、职业或组织。
- `personalityDimensions` 必须是证据化倾向，不是绝对分数或身份标签。
- `decisionPatterns` 必须描述可观察的判断标准、风险处理或权衡方式。
- `globalValues` 至少需要跨主题或跨时间证据，不得由单次自我声明直接升级。
- 核心画像不得包含 beauty、health、weekly income、deposit、possessions 等 Agentopia 生活模拟字段。

## 对话画像建模

- 支持 directness、hedging、warmth、supportiveness、boundary、initiative、conflict style、repair style、evidence orientation、emotional disclosure、memory usage。
- 每个维度允许多个情境化信号，而不是强制一个全局分值。
- 单一关系中的表现不得直接升级为全局对话风格。
- 对话画像必须能区分情境差异，例如“在工作讨论中直接，在情绪话题中保留”。

## 关系记忆建模

- 关系记忆必须由 `ownerPersonId -> counterpartPersonId` 唯一确定方向。
- A 对 B 和 B 对 A 必须可同时存在且内容不同。
- 不使用全局客观的 friend/lover/rival 标签作为事实源。
- 第三方评价首先支持评价者的态度或关系记忆，不直接支持被评价者人格。
- 关系阶段变化必须引用多个时间点或明确事件。
- 关系记忆中的模式不得自动推广为 owner 的全局 CoreProfile。

## 主题记忆建模

- TopicMemory 按 `personId + normalizedTopic` 聚合。
- stance、preference、concern、risk boundary、experience 必须分别表达。
- 某一主题中的信号不得自动推广到其他主题。
- topic normalization 必须保留原始 topic label 与 canonical topic。
- 主题记忆可包含直接自述，但必须区分 self statement 与 recurring behavior。

## 文档组装与记忆版本

- PersonaDocument 只能引用四个领域模块的有效输出。
- 文档组装不得产生新 claim 或修改领域信号。
- MemoryPatch 必须通过 schema validation、source-link validation 和 domain policy。
- 新证据不得直接覆盖旧条目；必须 add、disable、supersede、merge 或 no-op。
- 反证必须保留，不能在聚合时丢弃。
- 所有 active 画像结论必须能回溯到有效 source document。

## 页面、回答与治理

- Persona 页面按四个领域分区展示。
- 每个 claim 都能打开 Evidence Drawer。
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
8. 系统对当前范围的 canonical timeline 做 episode segmentation。
9. 用户或测试人员在 Episode Review 中确认、合并、拆分或排除 episode。
10. 系统基于绑定、episode 和消息建立 PersonEvidenceIndex。
11. 核心画像模块生成 identity facts、personality dimensions、decision patterns 和 global values 候选信号。
12. 对话画像模块生成 dialogue attitude 候选信号。
13. 关系记忆模块按有向人物对生成 relationship memory patches。
14. 主题记忆模块按 person + topic 生成 topic memory patches。
15. 记忆归并模块执行 source-link validation、去重、反证处理、状态迁移和版本生成。
16. 文档组装模块生成 PersonaDocument 与 PersonaProfileVersion。
17. 用户在 Persona Profile 中按四域查看画像、证据、反证和缺口。
18. 用户可禁用错误信号、修正身份绑定、补充证据或提交 correction。
19. 用户提出新问题；系统按 Analysis Lens 检索相关 active Persona memory。
20. Answer policy 选择 direct、applied、bounded 或 no_answer。
21. `/test` 展示整个链路的输入、候选输出、验证、版本和反馈 trace。

---

# 用户故事

1. 作为用户，我希望上传飞书 `.txt` 或 JSONL，并得到稳定的 canonical timeline。
2. 作为用户，我希望系统展示导入质量，以便在错误数据进入人格抽取前修正它。
3. 作为用户，我希望把不同文件中的“张老师”“Zhang”“老张”绑定为同一个人物。
4. 作为用户，我希望身份绑定只回答“是谁”，而不永久把某人标成 target 或 other。
5. 作为用户，我希望一次选择一个或多个分析目标，并保留其他人作为关系上下文。
6. 作为用户，我希望知道某条证据是人物本人说的、直接行为、关系互动还是第三方评价。
7. 作为用户，我希望系统分别展示核心画像、对话画像、关系记忆和主题记忆。
8. 作为用户，我希望系统不把一次争论中的表现直接说成稳定人格。
9. 作为用户，我希望关系记忆支持 A 对 B 与 B 对 A 不一致。
10. 作为用户，我希望职业话题中的偏好不会被错误推广到所有人生选择。
11. 作为用户，我希望每条画像结论都能展开原始证据和反证。
12. 作为用户，我希望纠错后系统生成可撤销变更，而不是篡改原始聊天。
13. 作为用户，我希望证据不足时系统明确说明，并告诉我该补充什么材料。
14. 作为用户，我希望在新场景中获得基于对方判断模式的建议，而不是让系统冒充对方。
15. 作为测试人员，我希望四个 Persona 模块拥有独立 schema、prompt、fixture、contract test 和审计视图。
16. 作为测试人员，我希望检查域间越界，例如把关系信号错误提升为全局人格。
17. 作为测试人员，我希望使用时间切分验证 Persona 是否能够解释后续真实对话。

---

# 本版本不写入交付承诺的内容

- 不承诺临床人格诊断。
- 不承诺标准化心理测量效度。
- 不承诺十维人格等同于 MBTI、Big Five 或其他标准量表。
- 不承诺从对话自动确认姓名、性别、生日、年龄、职业或真实身份。
- 不承诺无用户确认的 Person merge。
- 不承诺从单次对话生成稳定人格。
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
4. Episode Segmentation、Episode Review、PersonEvidenceIndex。
5. EvidenceBackedSignal 与四域 Persona schema。
6. CoreProfile、DialogueProfile、RelationshipMemory、TopicMemory 抽取链路。
7. MemoryPatch、PersonaDocument 和 PersonaProfileVersion。
8. Persona Profile、Evidence Drawer 和 Persona-grounded Answer。
9. `/test` 四域 Persona Audit。
10. 反馈、纠错、删除失效和基础导出。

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
  routes/episodes.ts
  routes/evidence-index.ts
  routes/core-profile.ts
  routes/dialogue-profile.ts
  routes/relationship-memory.ts
  routes/topic-memory.ts
  routes/persona-document.ts
  routes/persona-answer.ts
  routes/persona-eval.ts

apps/web/
  workspace/import/
  workspace/import-quality/
  workspace/person-registry/
  workspace/speaker-binding/
  workspace/analysis-lens/
  workspace/episode-review/
  workspace/persona-profile/
  workspace/persona-answer/
  test/persona-audit/

apps/worker/
  jobs/import-normalization.ts
  jobs/episode-segmentation.ts
  jobs/evidence-indexing.ts
  jobs/core-profile-extraction.ts
  jobs/dialogue-profile-extraction.ts
  jobs/relationship-memory-extraction.ts
  jobs/topic-memory-extraction.ts
  jobs/memory-consolidation.ts
  jobs/persona-document-build.ts
  jobs/evaluation.ts

packages/ai/
  prompts/episode-segmentation.ts
  prompts/core-profile-extraction.ts
  prompts/dialogue-profile-extraction.ts
  prompts/relationship-memory-extraction.ts
  prompts/topic-memory-extraction.ts
  prompts/domain-verifier.ts
  prompts/persona-grounded-answer.ts
  prompts/correction-guidance.ts
  fixtures/core-profile/
  fixtures/dialogue-profile/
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
  episode.ts
  evidence-ref.ts
  person-evidence-index.ts
  evidence-backed-signal.ts
  core-profile.ts
  dialogue-profile.ts
  relationship-memory.ts
  topic-memory.ts
  dynamic-context.ts
  evidence-gap.ts
  memory-patch.ts
  persona-document.ts
  persona-profile-version.ts
  persona-answer.ts
  persona-eval.ts

packages/db/
  schema/import.ts
  schema/person.ts
  schema/evidence.ts
  schema/persona.ts
  repositories/import-repository.ts
  repositories/person-repository.ts
  repositories/evidence-repository.ts
  repositories/persona-domain-repository.ts
  repositories/persona-document-repository.ts
  repositories/persona-eval-repository.ts

packages/persona-core/
  normalization/
  identity-policy/
  analysis-lens-policy/
  segmentation/
  evidence-index-policy/
  signal-policy/
  core-profile-policy/
  dialogue-profile-policy/
  relationship-memory-policy/
  topic-memory-policy/
  memory-patch-policy/
  answer-policy/
  deletion-policy/
  eval-policy/

packages/ui/
  import-quality/
  person-registry/
  speaker-binding/
  analysis-lens/
  episode-review/
  core-profile/
  dialogue-profile/
  relationship-memory/
  topic-memory/
  evidence-drawer/
  memory-diff/
  persona-audit/
  answer-feedback/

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
Episode Segmentation + Episode Review
        |
        v
PersonEvidenceIndex
        |
        +-------------------+---------------------+-------------------+
        |                   |                     |                   |
        v                   v                     v                   v
CoreProfile          DialogueProfile     RelationshipMemory      TopicMemory
        |                   |                     |                   |
        +-------------------+---------------------+-------------------+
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

- Web：导入、身份确认、Lens 选择、episode review、四域画像、证据、纠错和审计。
- API：合同校验、流程编排、权限、状态迁移和 repository 访问。
- Worker：长文本解析、episode、四域抽取、归并、文档组装和评估任务。
- Contracts：跨 Web/API/Worker/Test 的单一 DTO 事实源。
- Persona Core：确定性边界、域间提升规则、source-link validation、版本与回答 policy。
- AI Package：领域 prompt、structured output parser、trace 和 fixture。
- DB：原始证据、身份、索引、领域信号、patch、版本和反馈持久化。

## Agentopia 思想的产品化映射

| Agentopia 做法 | 论文位置 | 本项目中的映射 |
|---|---:|---|
| Persona 由 Profile、Social Relationships、Dynamic States 组成 | p.5 | CoreProfile、RelationshipMemory、DynamicContext；对话与主题信号作为真实对话抽取扩展。 |
| 关系完全通过 inter-character memory 表示 | p.5–6 | 有向 `ownerPersonId -> counterpartPersonId` RelationshipMemory。 |
| 长期记忆使用 `general`、`characters/<who>`、`others/<topic>` 文件 | p.6、p.23–24 | Core/Dialogue、Relationship、Topic 四域持久化结构。 |
| Profile 包含身份、十维人格、技能、价值、偏好等 | p.23–24、p.36 | 仅保留适合真实对话证据抽取的身份事实、十维倾向、判断模式和价值；排除外貌、资产、收入等模拟字段。 |
| 每年根据经历更新 Profile | p.34、p.79 | 新证据生成 MemoryPatch 和 PersonaProfileVersion；更新必须可追溯并保留反证。 |
| Context management 将 persona、memory、当前任务分层注入 | p.6、p.29–33 | Answer 时按 Lens 检索四域 active memory，并将证据边界与当前问题分层注入。 |

## Persona 四域模型

```text
PersonEntity
└── PersonaDocument
    ├── CoreProfile
    │   ├── identityFacts
    │   ├── personalityDimensions
    │   ├── decisionPatterns
    │   └── globalValues
    ├── DialogueProfile
    │   ├── directness / hedging / warmth
    │   ├── supportiveness / boundary / initiative
    │   ├── conflictStyle / repairStyle
    │   └── evidenceOrientation / emotionalDisclosure / memoryUsage
    ├── RelationshipMemory[]
    │   └── ownerPersonId -> counterpartPersonId
    └── TopicMemory[]
        └── personId + normalizedTopic

横切能力：DynamicContextSignal[]、EvidenceGap[]、EvidenceRef[]、MemoryPatch[]
```

## 域边界与提升规则

| 来源信号 | 默认归属 | 可提升到更全局模块的条件 |
|---|---|---|
| 某人与特定 counterpart 的互动 | RelationshipMemory | 至少跨 2 个 counterpart、3 个 episode、2 个时间窗口重复出现，且无强反证，才可成为 DialogueProfile 或 CoreProfile 候选。 |
| 某一 topic 下的偏好或判断 | TopicMemory | 至少跨 2 个不同 topic 或有明确跨主题陈述，并在多个 episode 中重复出现，才可成为 globalValues 或 decisionPatterns 候选。 |
| 单次直接行为 | 当前域的 `single_event` signal | 不可直接提升为 stable。 |
| 明确自我陈述 | Core/Topic 的 assumption 或 self-statement signal | 必须有后续行为证据才能升级为 recurring/stable。 |
| 第三方评价 | 评价者的 RelationshipMemory 或 external observation | 不可直接成为被评价者 CoreProfile；需要被评价者直接行为证据。 |
| 近期压力、疲劳或冲突 | DynamicContext | 不自动进入长期 Persona。 |

### 稳定性建议规则

| 稳定性 | 最低条件 | 展示措辞 |
|---|---|---|
| `single_event` | 仅 1 个 episode | “在这次对话中……” |
| `recurring` | 至少 2 个 episode | “多次表现出……” |
| `stable` | 至少 3 个 episode、2 个时间窗口，且无未处理强反证 | “较稳定的模式是……” |
| `mixed` | 支持证据与反证均明显，或不同场景差异显著 | “在不同场景中表现不一致……” |
| `uncertain` | 证据少、身份未确认、语境缺失或冲突无法解释 | “目前证据不足……” |

## 证据角色与可支持范围

| Evidence Role | 例子 | 默认可支持 | 默认不可支持 |
|---|---|---|---|
| `self_statement` | Alice 说“我更在意长期成长” | Alice 的 TopicMemory、CoreProfile 候选 | 不能直接成为 stable value。 |
| `direct_behavior` | Alice 在冲突中先澄清边界 | Alice 的 DialogueProfile 或 decision pattern 候选 | 不能由单次行为推出稳定人格。 |
| `interaction_response` | Bob 被质疑后解释而非反击 | Bob 的 conflict/repair signal | 不能脱离上下文评价。 |
| `relationship_interaction` | Alice 多次安慰 Bob | Alice→Bob RelationshipMemory | 不能直接推出 Alice 对所有人都支持性强。 |
| `topic_statement` | Alice 谈职业与风险 | Alice 的 TopicMemory | 不能推广到所有主题。 |
| `third_party_report` | Alice 说 Bob 靠谱 | Alice 对 Bob 的态度或外部观察 | 不能直接写成 Bob 的稳定 CoreProfile。 |
| `system_or_metadata` | 群公告、撤回提示 | 导入上下文 | 不能写 Persona。 |
| `unknown_speaker` | 未确认说话人 | candidate evidence | 不能写正式 memory。 |

---

# 核心数据模型

## SourceDocument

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

## Episode

```ts
export type Episode = {
  id: string;
  workspaceId: string;
  sourceDocumentIds: string[];
  messageIds: string[];
  participantPersonIds: string[];
  unresolvedSourceSpeakerIds: string[];
  timeRange: {
    start: string;
    end: string;
  };
  topicLabel?: string;
  interactionType:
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
    | "other";
  summary: string;
  segmentationConfidence: number;
  reviewStatus: "unreviewed" | "confirmed" | "edited" | "excluded";
  createdAt: string;
  updatedAt: string;
};
```

## EvidenceRef

```ts
export type EvidenceRef = {
  sourceDocumentId: string;
  messageId?: string;
  episodeId?: string;
  sourceSpan: {
    startOffset: number;
    endOffset: number;
    lineStart?: number;
    lineEnd?: number;
  };
  quote?: string;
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

```ts
export type PersonEvidenceIndex = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  messageIds: string[];
  episodeId?: string;
  evidenceSpanId: string;

  speakerPersonId?: string;
  participantPersonIds: string[];
  mentionedPersonIds: string[];

  evidenceRole:
    | "self_statement"
    | "direct_behavior"
    | "interaction_response"
    | "relationship_interaction"
    | "topic_statement"
    | "third_party_report"
    | "system_or_metadata"
    | "unknown_speaker";

  eligibleSubjectPersonIds: string[];
  eligibleDomains: Array<"core" | "dialogue" | "relationship" | "topic" | "dynamic_context">;
  bindingStatus: "confirmed" | "unknown" | "ignored";
  canWriteToFormalMemory: boolean;
  createdAt: string;
};
```

## EvidenceBackedSignal

```ts
export type EvidenceBackedSignal = {
  id: string;
  workspaceId: string;
  subjectPersonId: string;
  domain: "core" | "dialogue" | "relationship" | "topic" | "dynamic_context";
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

  confidence: number;
  stability: "single_event" | "recurring" | "stable" | "mixed" | "uncertain";
  timeScope: "single_event" | "recent" | "long_term" | "historical";
  evidenceRefs: EvidenceRef[];
  counterEvidenceRefs: EvidenceRef[];
  episodeIds: string[];
  firstObservedAt?: string;
  lastObservedAt?: string;
  status: "candidate" | "active" | "disabled" | "needs_more_evidence" | "superseded";
  createdAt: string;
  updatedAt: string;
};
```

## CoreProfile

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
  decisionPatterns: EvidenceBackedSignal[];
  globalValues: EvidenceBackedSignal[];
  status: "candidate" | "active" | "superseded";
  generatedAt: string;
};
```

### CoreProfile 边界

- 十维人格是 Agentopia 启发的产品维度，不是 MBTI 十维。
- 不要求每个维度都必须得出结论；缺证据时保持空数组或 evidence gap。
- 不使用 0–100 的绝对人格分数作为 P0 用户展示。
- identityFacts 不允许从词汇风格或第三方评价推断。
- `decisionPatterns` 是 Judgment Transfer 的核心输入，不得省略。

## DialogueProfile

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

## RelationshipMemory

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

```ts
export type EvidenceGap = {
  id: string;
  workspaceId: string;
  personId: string;
  domain: "core" | "dialogue" | "relationship" | "topic" | "answer";
  relatedPersonId?: string;
  relatedTopic?: string;
  questionOrClaim: string;
  missingEvidenceType:
    | "no_relevant_episode"
    | "single_episode_only"
    | "contradictory_evidence"
    | "missing_recent_context"
    | "missing_relationship_context"
    | "missing_topic_context"
    | "unconfirmed_identity";
  suggestedFollowups: string[];
  status: "open" | "resolved" | "ignored";
  createdAt: string;
};
```

## MemoryPatch

```ts
export type MemoryPatch = {
  id: string;
  workspaceId: string;
  personId: string;
  domain: "core" | "dialogue" | "relationship" | "topic" | "dynamic_context";
  operation: "add" | "update" | "disable" | "supersede" | "merge" | "noop";
  targetEntryId?: string;
  candidateSignals: EvidenceBackedSignal[];
  sourceRefs: EvidenceRef[];
  reason: string;
  status: "proposed" | "validated" | "applied" | "rejected" | "reverted";
  createdAt: string;
  appliedAt?: string;
};
```

## PersonaDocument

```ts
export type PersonaDocument = {
  id: string;
  workspaceId: string;
  personId: string;
  version: number;
  coreProfile: CoreProfile;
  dialogueProfile: DialogueProfile;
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

```ts
export type PersonaGroundedAnswer = {
  id: string;
  workspaceId: string;
  analysisLensId: string;
  mode: "direct" | "applied" | "bounded" | "no_answer";
  answer: string;
  evidenceRefs: EvidenceRef[];
  usedSignalIds: string[];
  usedRelationshipMemoryIds: string[];
  usedTopicMemoryIds: string[];
  uncertainty: string[];
  generatedEvidenceGaps: EvidenceGap[];
  createdAt: string;
};
```

---

# AI 能力使用方式

| 模块 | 输入 | 输出 | 关键边界 |
|---|---|---|---|
| Parser Assist | 飞书原文、deterministic parser 结果 | format hints、parse warning 解释 | 不生成 message id，不猜 `reply_to`，不覆盖 parser。 |
| Episode Segmentation | canonical messages、confirmed bindings | episode candidates | 不引入原文不存在的事实。 |
| Evidence Role Classification | messages、episode、bindings | PersonEvidenceIndex candidates | 只判断证据角色和可用域，不生成 Persona claim。 |
| CoreProfile Extraction | core-eligible evidence | identity fact candidates、personality dimensions、decision patterns、global values | 身份事实需显式来源；不输出硬 MBTI。 |
| DialogueProfile Extraction | dialogue-eligible evidence | dialogue dimension signals | 不把单一关系场景推广为全局。 |
| RelationshipMemory Extraction | owner/counterpart interaction evidence、existing memory | directional relationship patch | 支持不对称；第三方评价不污染被评价者。 |
| TopicMemory Extraction | topic evidence、existing topic memory | topic patch | 只在当前 topic 生效，除非满足域间提升规则。 |
| Domain Aggregation | candidate signals、active domain state | domain patch candidate | 保留反证和 context scope。 |
| Memory Patch Verification | patch、source refs、domain policy | pass/warning/reject | 验证 source-link、域边界、稳定性和冲突。 |
| Persona Document Build | 四域 active versions、dynamic context、gaps | PersonaDocument | 只组装，不生成新 claim。 |
| Persona-grounded Answer | question、Lens、retrieved Persona、evidence gaps | bounded answer | 不冒充、不隐藏证据不足。 |
| Correction Guidance | user correction、affected objects | binding correction / domain patch / answer guidance | 不修改原始证据。 |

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
- 不把关系或主题局部模式无条件推广为全局人格。
- 不隐藏证据不足和反证。

---

# 关键工程难点与方案

## 难点一：身份与分析角色混淆

- PersonEntity 是稳定身份。
- SpeakerPersonBinding 只解决 source speaker 到 Person 的映射。
- AnalysisLens 单独保存 perspective、target、context 和 excluded。
- 记忆归属只按 `person_id`。

## 难点二：四个 Persona 模块容易相互越界

- 每个 PersonEvidenceIndex 记录 eligible domains。
- 每个领域拥有独立 schema、prompt、policy 和 tests。
- 域间提升由 deterministic promotion policy 决定。
- `/test` 显示信号最初来源域和是否发生提升。

## 难点三：LLM 从一句话过度推断

- 单一 episode 只能生成 single_event/uncertain。
- stable 需要跨 episode、跨时间证据。
- self statement 与 behavior 分开存储。
- verifier 检查 label jump 和 unsupported claim。

## 难点四：第三方评价污染人物画像

- `third_party_report` 默认归入评价者对被评价者的 RelationshipMemory。
- 被评价者 CoreProfile 只能使用其直接行为、自述和多场景证据。
- 引用第三方评价时必须显示为“他人观察”，不能显示为事实。

## 难点五：关系是主观且不对称的

- RelationshipMemory 使用有向键。
- 关系阶段是证据化摘要，不是全局客观标签。
- 支持 A→B 与 B→A 独立变化。

## 难点六：主题信号被错误全局化

- TopicMemory 按 person + normalized topic 隔离。
- 主题信号进入 CoreProfile 必须满足跨主题条件。
- profile 页面保留“适用主题”提示。

## 难点七：长期记忆膨胀

- signals 按 domain、dimension、topic、counterpart、status 和 salience 分层。
- 新证据通过 patch 合并，而不是无限追加 summary。
- P0 使用确定性检索，P1 引入 ranking/embedding。
- superseded 条目保留审计但不进入回答上下文。

## 难点八：画像变化但不能乱变

- PersonaProfileVersion 绑定 timeWindow。
- Profile 更新必须引用新增证据。
- dynamic context 有有效期，不默认升级为长期画像。
- diff 显示新增、减弱、混合、反证和失效。

## 难点九：删除原始数据后的派生一致性

- source document 删除触发 reverse dependency scan。
- 仅依赖被删除 source 的信号直接 invalid。
- 同时有其他有效证据的信号重新计算 confidence。
- Answer retrieval 排除 source-invalid 条目。

## 难点十：普通用户与测试人员的信息需求不同

- 普通页面按四域展示自然语言结论和证据。
- `/test` 展示 schema、index、signals、patch、version、verifier 和 trace。
- 内部技术对象不得直接堆叠在普通用户页面。

---

# 测试说明

## 测试分层

| 测试层级 | 覆盖内容 |
|---|---|
| Unit | JSONL parser、飞书 parser、reply policy、identity policy、episode policy、evidence role policy、domain promotion policy、stability policy、memory patch policy、answer mode policy。 |
| Contract | SourceDocument、CanonicalMessage、PersonEntity、Binding、AnalysisLens、Episode、PersonEvidenceIndex、EvidenceBackedSignal、四域模型、MemoryPatch、PersonaDocument、Answer。 |
| Module Integration | 每个 Persona 领域从 evidence index 到 domain patch 的独立链路。 |
| Full Integration | import → binding → lens → episode → index → 四域抽取 → patch → document → answer。 |
| E2E | 用户导入、查看质量、绑定人物、选择 Lens、审阅 episode、查看四域画像、展开证据、纠错和提问。 |
| Audit Tests | `/test` 能按四域展示 index、signal、patch、version、verifier 和 answer trace。 |
| Provider Boundary | provider 缺失时显式 unavailable；生产 runtime 不静默 mock。 |
| Eval Tests | time-split、domain leakage、relationship direction、topic overgeneralization、answer boundedness。 |

## 推荐验证命令

```bash
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm test:eval
```

## 关键回归样例

1. 同一人物在两个文件中使用不同 alias，确认绑定后证据合并。
2. 未确认 source speaker 的消息不进入 Persona。
3. Alice 说 Bob 靠谱，只生成 Alice→Bob 关系记忆，不生成 Bob 的稳定责任/诚信人格。
4. Alice 在职业话题中重视成长，不自动生成“所有决策都不重视金钱”。
5. 某人在与上级沟通时保留、与同事沟通时直接，DialogueProfile 输出 mixed/contextual，而非单一高低值。
6. 单次冲突不能生成 stable conflict style。
7. source document 删除后，依赖信号失效且 answer 不再使用。
8. correction 被撤销后，原 active version 可恢复。

---

# 指标设计

## 产品指标

| 指标 | 定义 | P0 目标 |
|---|---|---|
| Import Success Rate | 标准飞书样例与 JSONL 成功生成 timeline 的比例 | ≥ 90% |
| Binding Completion Rate | 用户完成必要身份绑定的比例 | ≥ 80% |
| Episode Review Completion | 进入抽取前完成 episode review 的任务比例 | 监控值 |
| Profile Claim Evidence Coverage | active claim 带有效 evidence refs 的比例 | 100% |
| Evidence Drawer Open Rate | 用户查看画像证据的比例 | 观察信任需求 |
| Correction Completion Rate | 用户纠错成功生成 patch 并生效的比例 | ≥ 95% |
| Answer Boundedness Compliance | 缺证据时正确使用 bounded/no_answer 的比例 | 人工抽检合格 |

## 质量指标

| 指标 | 定义 |
|---|---|
| Unsupported Claim Rate | 没有有效证据支持的 Persona claim 比例。 |
| Overgeneralization Rate | 从单一 episode、单一关系或单一主题错误推断全局模式的比例。 |
| Domain Boundary Violation Rate | 关系/主题信号未经条件直接进入 Core/Dialogue 的比例。 |
| Identity Inference Violation Rate | 未经确认推断姓名、职业、年龄等身份事实的比例。 |
| Relationship Direction Error Rate | A→B 关系记忆被错误写成 B→A 或全局关系事实的比例。 |
| Third-party Contamination Rate | 第三方评价被错误写入被评价者稳定画像的比例。 |
| Counter Evidence Recall | 系统保留并展示反证的能力。 |
| Memory Precision | 回答检索出的 Persona memory 与当前问题的相关性。 |
| Temporal Generalization | 前期 Persona 对后期真实对话的解释能力。 |
| Correction Effectiveness | 用户纠错后同类错误是否减少。 |

---

# Roadmap

## Phase 0：领域本体与合同定稿，1 周

交付：

- 四域 Persona 边界。
- EvidenceBackedSignal、EvidenceRef、PersonEvidenceIndex。
- CoreProfile、DialogueProfile、RelationshipMemory、TopicMemory 合同。
- 域间提升、稳定性和第三方评价 policy。
- 本 PRD 与 ADR。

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

## Phase 2：Episode 与人物证据索引，1–2 周

交付：

- Episode Segmentation。
- Episode Review。
- Evidence role classification。
- PersonEvidenceIndex。
- `/test` evidence audit。

验收：

- episode 可编辑且不改原始消息。
- index 正确区分 self statement、direct behavior、relationship interaction 和 third-party report。

## Phase 3：CoreProfile 与 DialogueProfile，2–3 周

交付：

- CoreProfile extractor、aggregator、policy 和 audit。
- DialogueProfile extractor、aggregator、policy 和 audit。
- 十维人格倾向、decision patterns、global values。
- 11 个 dialogue dimensions。

验收：

- 单一 evidence 不生成 stable。
- 身份事实不由风格推断。
- 关系局部信号不静默全局化。

## Phase 4：RelationshipMemory 与 TopicMemory，2–3 周

交付：

- 有向关系记忆 extractor 与 patch。
- topic normalization 和 topic memory extractor。
- 第三方评价隔离。
- 域间提升候选机制。

验收：

- A→B 与 B→A 独立。
- topic 结论不跨主题泄漏。
- external observation 不污染稳定画像。

## Phase 5：MemoryPatch、PersonaDocument 与用户页面，2–3 周

交付：

- patch validation、状态迁移和版本。
- PersonaDocument builder。
- Persona Profile 四域 UI。
- Evidence Drawer。
- 基础 correction 与 source deletion invalidation。

验收：

- 文档组装不产生新 claim。
- 所有 active claim 可追溯。
- 用户可禁用、纠错和撤销。

## Phase 6：Persona-grounded Answer 与审计闭环，2–3 周

交付：

- active memory retrieval。
- Answer policy 和四种 mode。
- EvidenceGap。
- `/test` 全链路审计。
- answer feedback。

验收：

- 证据不足时不强答。
- 不冒充目标人物。
- answer trace 可查看使用的四域信号。

## Phase 7：P1 演化、人物合并与评估，3–4 周

交付：

- Person merge/split。
- context person backfill。
- DynamicContextSignal。
- Profile evolution 和 memory diff。
- Time-split evaluation。
- 多目标比较视图。
- 质量指标 console。

## Phase 8：后置研究方向

- 多平台导入。
- embedding/graph retrieval。
- 关系地图。
- 小型 Persona simulation sandbox。
- 基于真实对话评估数据的微调或偏好优化。

---

# 风险与缓解

| 风险 | 表现 | 缓解方式 |
|---|---|---|
| 人物误合并 | 不同人被绑定成同一 Person | P0 禁止自动 merge；用户确认；P1 merge/split audit。 |
| 身份推断越界 | 从语言推测性别、职业或年龄 | IdentityFact source policy；verifier；违规指标。 |
| 过度推断 | 一句话变成稳定人格 | stability policy、multi-episode threshold、counter evidence。 |
| 域间污染 | 关系或主题结论进入全局画像 | eligible domains、promotion policy、domain boundary tests。 |
| 第三方评价污染 | A 的评价变成 B 的人格事实 | third-party report role、关系记忆优先、被评价者需直接证据。 |
| 关系方向错误 | A→B 被写成 B→A | 有向主键、direction contract test、审计 UI。 |
| 主题过度推广 | 职业偏好被推广到所有决策 | topic isolation、cross-topic promotion threshold。 |
| 记忆膨胀 | 长期 signals 和上下文持续增长 | patch、dedupe、status、salience、active retrieval。 |
| 画像漂移 | 新一批对话导致画像无解释变化 | version、diff、time window、source-linked update。 |
| 隐私风险 | 上传未经同意的真实对话 | consent reminder、删除、导出、PII 标记、访问控制。 |
| LLM 不稳定 | schema 错误、输出漂移 | structured output、contract tests、provider boundary、retries。 |
| 用户认知负担 | 四域和证据结构过于复杂 | 普通 UI 使用自然语言分区；技术结构放 `/test`。 |

---

# 结果说明

完成本 PRD 的 P0 后，项目应具备一条完整且可分工的 Dialogue-to-Persona 链路：

- 用户可以导入飞书 `.txt` 或 JSONL。
- 系统可以生成 canonical timeline、SourceSpeaker 和导入质量报告。
- 用户可以把 source speaker 绑定到稳定 PersonEntity，并创建 Analysis Lens。
- 系统可以切分、审阅 episode，并建立 PersonEvidenceIndex。
- 四个独立模块可以分别生成 CoreProfile、DialogueProfile、RelationshipMemory 和 TopicMemory。
- MemoryPatch 可以处理新增、反证、禁用、supersede 和撤销。
- PersonaDocument 可以作为统一读取模型，但不会重新制造结论。
- 用户可以在 Persona Profile 中查看四域画像、证据和不确定项。
- 用户可以基于 Persona 提问，并得到 direct、applied、bounded 或 no_answer 回答。
- `/test` 可以审计每个模块的 schema、输入、输出、patch、版本和回答 trace。

最终产品定位保持为：

> 系统不是判断“这个人到底是什么人格”，也不是复刻这个人。系统基于带时间戳的真实对话，构建一个按人物归属、按领域隔离、可追溯、可更新、可纠错、可调用的 Persona Memory。
