# Persona Agent PRD

**版本**：v0.4 Evidence-grounded Personality Lab
**日期**：2026-06-21
**状态**：人格测评与人格学习 PRD 合同更新

## 1. 产品命题

Persona Agent 是一个证据驱动的人格测评与人格学习产品。它帮助用户把真实聊天、访谈、项目讨论和关系记录转化为两类结果：

1. **测自己**：基于用户上传的聊天内容，生成贴近用户真实生活语境的个性化简答题，结合固定 MBTI/OCEAN 维度蓝图完成自我画像。
2. **学他人**：基于用户上传的目标对象聊天或访谈内容，抽取目标对象在 MBTI/OCEAN 维度上的可观察行为逻辑，并给出可练习的学习建议。

固定题 MBTI/OCEAN 测试容易失真：用户会带着自我倾向作答，题目也常常脱离用户真实语境。Persona Agent 的新承诺是：

> 上传真实聊天，用证据构造个性化简答题，用证据校准人格画像，再用差异解释帮助用户学习自己或他人的行为逻辑。

第一版 Demo 应该是 **Evidence-grounded Personality Lab（证据驱动人格实验室）**。其中 **Judgment Transfer Console（判断迁移控制台）** 是“学他人”模块的一条核心路径。

P0 必须明确包含两个前端模块：

- **用户前端**：标准 URL 进入，服务真实用户完成“测自己”或“学他人”的主流程。
- **测试用前端**：在标准前端 URL 后追加 `/test` 进入，暴露 timeline、speaker binding、generated questions、assessment answers、dimension signals、attitude cards、evidence spans、answer modes、correction guidance、Memory Document 和 eval runner，用于评委、开发者和测试人员审计系统质量。

## 2. 业务目标

用户常常拥有大量有价值的聊天记录，例如导师建议、面试复盘、项目讨论、亲友交流、人生经历访谈或与过去自己的对话。这些材料既能帮助用户理解自己，也能帮助用户学习他人的行为逻辑，但普通聊天记录搜索或固定人格测试都无法稳定完成这件事。

Persona Agent 要把这些材料变成一个可审计的人格学习空间：

1. 原始对话作为不可篡改的证据保存。
2. 导入后先做 speaker-neutral normalization，不猜测产品角色。
3. 用户选择主线入口：测自己或学他人。
4. 测自己时，系统用固定维度蓝图覆盖 MBTI 四轴和 OCEAN 五维，但题目情境来自上传聊天。
5. 学他人时，系统抽取目标对象在 MBTI/OCEAN 维度上的可观察行为逻辑。
6. 系统输出完整 MBTI 类型和 OCEAN 分数时，必须展示置信度、证据、反证和非诊断说明。
7. 用户提出类似的新问题时，系统用已审查卡片、人格维度信号和证据给出有边界的建议。
8. 用户像在 ChatGPT 中点 dislike 一样提交反馈，系统把 feedback 保存为长期 correction guidance，而不是改写原始证据。
9. 系统把已审查卡片、人格维度信号、纠错指导和证据缺口汇编成可审计的 Memory Document，用于后续回答和 `/test` 审查。

产品的目标是帮助用户做自我理解和行为学习，而不是提供临床人格诊断、复活真实人物或复制某个人格。

## 3. 目标用户

### 3.1 自我测评用户

用户觉得固定 MBTI/OCEAN 试题不够准，希望系统结合自己的真实聊天和真实情境来测量自己。

典型问题：

- “我不确定自己到底是 ENFP 还是 ENTP，能不能根据我的聊天内容设计更贴近我的题？”
- “我在标准测试里总会按理想自我作答，想让系统用真实对话校准。”
- “我想知道我的 OCEAN 分数和具体行为证据，而不是只看一个标签。”

### 3.2 人格学习者

用户想学习另一个人的判断方式和行为逻辑。

典型场景：

- 职业发展中学习导师的判断习惯。
- 复盘面试官对候选人的关注点。
- 从项目复盘中学习资深同事的决策风格。
- 从家人或朋友的人生经历访谈中学习价值取舍。
- 纪念或回顾重要关系，但需要清晰证据边界。

### 3.3 自我提升用户

用户想理解“我当前的人格化行为模式”和“我想学习的方向”之间的差距。

典型问题：

- “我遇到选择容易犹豫，想学习 TA 怎么做决定。”
- “我想比较自己的沟通风格和导师的沟通风格。”
- “我想根据这次面试官看重的点，准备下一次类似面试。”

### 3.4 Demo 评委

评委应能在一个流程中理解产品：

```text
选择测自己或学他人 -> 上传对话 -> 绑定说话人 -> 生成题目或抽取行为逻辑 -> 查看证据边界 -> 提出迁移问题或学习建议 -> 点 dislike 反馈
```

## 4. 产品定位

### 4.1 Persona Agent 是什么

Persona Agent 是一个证据驱动的人格实验室。

它生成和管理：

- Speaker-neutral canonical timeline。
- 用户确认的 role binding。
- Evidence span。
- 基于聊天内容生成的 MBTI/OCEAN 个性化简答题。
- 用户答案和 answer-derived dimension signals。
- 完整 MBTI 类型、OCEAN 0-100 分数、置信度、证据和反证。
- 用户前端可理解的目标对象人格化行为逻辑。
- 测试前端可完整审计的态度卡片、维度信号和证据链。
- 带 answer mode 和 citation 的迁移回答。
- 由 dislike feedback 沉淀的长期 correction guidance。
- 由 LLM 写入、Postgres 版本化保存、可审计可撤销的 Memory Document。

### 4.2 Persona Agent 不是什么

Persona Agent 不是：

- 临床人格诊断或心理测量学标准化量表。
- 公开人格克隆平台。
- 声音或头像克隆产品。
- 普通聊天记录搜索引擎。
- 只用固定题库交付 MBTI/OCEAN 结果的系统。
- 只输出 MBTI 类型而不展示证据、置信度和反证的系统。
- 允许 persona prompt、风格设定、用户自评或人格类型覆盖证据的产品。

## 5. 为什么不直接用 ChatGPT 或固定人格测试

如果产品只是“上传一份聊天记录，然后问答”，ChatGPT 或 Claude 已经能近似完成。如果产品只是“答一套固定 MBTI/OCEAN 题”，传统测试也已经存在。

Persona Agent 的差异必须来自产品结构：

- 固定题库只提供维度覆盖，真实聊天提供题目情境和证据校准。
- 导入后先保持 speaker-neutral，用户确认角色后才进入人格测评或人格学习。
- 个性化简答题要求用户在真实语境中解释行为选择，而不是在抽象题上选择理想自我。
- 每个维度结论都需要证据、反证、置信度和不确定性。
- 对话不是一次性上下文，而会沉淀成内部可审计、外部可理解的人格维度信号和学习模式。
- 用户可以像 ChatGPT dislike feedback 一样自然提交错误反馈，系统把反馈变成长期 correction guidance。
- 原始证据不可篡改，派生人格记忆可审查、可禁用、可撤销。

LLM 是推理与表达引擎。产品价值在证据模型、测评工作流、审查机制和迁移策略。

## 6. 核心 MVP 流程

### Step 1：创建人格实验室 workspace

用户创建 workspace，输入：

- 展示名。
- 主要回复语言。
- 主线入口：`self_assessment` 或 `target_learning`。
- 可选自评 MBTI/OCEAN、目标对象声明 MBTI/OCEAN 或自由文本描述。

### Step 2：上传对话

用户上传 `.txt` 对话文件。P0 支持微信风格、飞书风格和会议转写风格文本。

系统解析为 canonical timeline，并保留：

- 消息顺序。
- 原始 speaker label。
- 原文。
- 可解析的时间戳。
- source span。
- parse confidence。

解析阶段不得分配 `ideal_role`、`user` 或 `others`。

### Step 3A：测自己入口

用户确认哪个 source speaker 代表自己。系统基于固定 MBTI/OCEAN 维度蓝图和上传聊天内容生成个性化简答题：

- 4 道 MBTI 轴题：E/I、S/N、T/F、J/P。
- 5 道 OCEAN 维度题：开放性、尽责性、外向性、宜人性、神经质。
- 每道题必须说明来自哪个聊天情境或 evidence span。

用户回答 9 道核心简答题后，系统计算初版画像。低置信维度最多追加 3 道 adaptive follow-up。

最终输出：

- 完整 MBTI 四字母类型。
- OCEAN 五维 0-100 分数。
- 每个 MBTI 轴和 OCEAN 维度的置信度。
- 证据摘要、反证摘要和 answer-derived signal。
- 非临床诊断说明。

### Step 3B：学他人入口

用户确认每个 source speaker 对应：

- `ideal_role`：学习对象。
- `user`：用户本人或对话中代表用户的一方。
- `others`：其他说话人。

完成必要绑定前，不开放迁移回答。

系统按 MBTI 四轴和 OCEAN 五维抽取目标对象的可观察行为逻辑，例如：

- 如何处理不确定性。
- 如何做取舍。
- 如何表达支持或冲突。
- 如何面对压力。
- 如何在价值、效率、关系和风险之间排序。

系统不能只说“TA 是某类型”，必须说明该类型或维度如何体现在具体行为、决策、沟通和压力反应中。

### Step 4：查看人格维度摘要或学习模式摘要

测自己入口展示自我画像摘要，允许展开每个维度的证据、反证、生成题目和用户答案。

学他人入口展示目标对象的人格化行为逻辑摘要。用户前端不要求普通用户逐张审查态度卡片，而是展示一组可理解的学习模式摘要，例如：

- 决策风格。
- 价值取舍。
- 沟通偏好。
- 任务偏好。
- 压力反应。
- 冲突处理。

每个摘要必须能展开查看支持证据，并标注它是直接表达、推断模式、answer-derived signal 还是辅助上下文。

完整的卡片 accept、edit、disable、defer、support type、confidence、generated question、user answer 和 evidence span 审计不进入普通用户主流程，应放在 `/test` 测试前端。

### Step 5：提出新问题或请求学习建议

用户提出当前问题或相似问题。

系统基于以下材料回答：

- 已审查 attitude cards。
- Evidence spans。
- 自我 MBTI/OCEAN profile。
- 目标对象 personality signals。
- Active correction guidance。
- Active memory entries。

回答必须区分：

- 用户自画像。
- 目标对象声明类型。
- 目标对象证据行为。
- 系统建议。
- 直接证据。
- 推断解释。
- 应用指导。
- 有边界的建议。
- 证据不足时的 no-answer。

### Step 6：提交反馈并沉淀长期纠错记忆

用户在回答下方点击 dislike 或类似负反馈入口，打开反馈弹窗。反馈体验应接近 ChatGPT 的 Share feedback 模式：

- 选择反馈类型，例如“错误或不完整”“不是我想问的”“响应慢或有 bug”“风格或语气问题”“安全或法律风险”“其他”。
- 可选填写详细评价。
- 提交后系统保存回答上下文、使用的卡片、证据引用、画像结果、维度信号、反馈类型和用户评价。

系统在后台把 feedback 转换为长期 correction guidance，用于影响后续相关回答。原始证据、timeline、source document、用户答案和人格画像不会被 feedback 直接改写。完整 feedback 记录、结构化 guidance、撤销和重放验证应放在 `/test` 测试前端。

### Step 6.5：生成 Memory Document

系统在后台把 accepted 或 edited attitude cards、active correction guidance、evidence gaps、personality signals、assessment results 和必要的 answer audit signals 汇编成 Memory Document。

Memory Document 是 P0 长期记忆层，采用“索引 + 文档 + 按需加载 + 后台整理”的思路，但产品事实源仍是 Postgres：

- LLM 只生成结构化 Memory Patch，不直接改写数据库事实。
- 每条 memory entry 必须引用来源，例如 attitude card、evidence span、generated question、user answer、dimension signal、feedback event、correction guidance 或 evidence gap。
- 系统保存 Memory Document 版本，支持 `/test` 查看差异、撤销条目和重放验证。
- P0 不接 Qdrant 或 Neo4j；只预留 MemoryIndexer 接口和 `embeddingText`、`graphHints` 字段，方便后续插入向量索引或图谱投影。
- Memory Document 可以影响后续回答，但不得覆盖原始证据、用户答案、已禁用卡片、no-answer policy 或用户撤销的 correction guidance。

### Step 7：测试前端审计

测试者或开发者可在标准前端 URL 后追加 `/test` 进入测试用前端。测试前端不是普通用户主流程，它用于验证：

- Canonical timeline 是否 speaker-neutral。
- Role binding 是否正确阻断或解锁后续步骤。
- Generated questions 是否覆盖 MBTI 四轴和 OCEAN 五维。
- Generated questions 是否来自上传聊天情境，而不是只复用固定题库。
- User answers 是否生成 answer-derived dimension signals。
- Final MBTI/OCEAN profile 是否带置信度、证据和反证。
- Attitude card 是否有 evidence span、support type、confidence 和 review status。
- Disabled card 是否不会进入迁移回答。
- Answer mode 是否为 `direct`、`applied`、`bounded` 或 `no_answer`。
- Dislike feedback 是否生成长期 correction guidance，并影响后续相关回答。
- Memory Document 是否生成了有来源引用的长期记忆条目，并在后续回答中被可审计地使用。
- Demo transfer questions 和 assessment cases 是否达到评测指标。

## 7. 用户故事

### US1：导入对话并绑定角色（用户前端）

作为用户，我希望上传真实对话并确认每个说话人是谁，这样系统能知道哪些内容代表我、哪些内容代表学习对象、哪些内容只是上下文。

验收标准：

- 系统可以导入微信风格、飞书风格或会议转写风格 `.txt` 文件。
- timeline 保留 source label、timestamp、message order 和原文。
- normalization 阶段不推断产品角色。
- 测自己入口必须确认代表自己的 speaker。
- 学他人入口必须绑定学习对象和自己后才能进入迁移回答。
- 用户可以回到已解锁的前序阶段查看或重新提交输入。

### US2：查看学习模式摘要（用户前端）

作为用户，我希望看到系统从目标对象对话中学到的关键人格化行为逻辑，并能展开查看证据或禁用明显错误的模式，这样我可以放心进入新问题提问。

验收标准：

- 系统只从已绑定目标对象的证据及相关上下文中生成学习模式摘要。
- 每个摘要可以展开查看证据片段、支持类型和相关人格维度。
- 用户可以继续进入提问，也可以禁用明显错误的学习模式。
- 用户前端不要求用户逐张 accept、edit、defer 内部 attitude card。
- 被禁用模式不得用于后续迁移回答，除非用户重新启用。

### US2T：审计态度卡片和证据支持（测试用前端 `/test`）

作为测试者、评委或开发者，我希望在 `/test` 中完整查看 attitude cards、support type、confidence、evidence spans、personality signals 和 review status，这样我可以验证抽取质量、证据链和 disabled-card 行为。

验收标准：

- `/test` 可以列出每张 attitude card 的 claim、category、support type、confidence、review status、personality dimension 和 evidence span。
- 测试者可以 accept、edit、disable、defer 或重新启用卡片。
- `/test` 可以验证被禁用卡片不会进入后续迁移回答。
- `/test` 可以对比用户前端展示的学习模式摘要与底层 attitude cards、personality signals。

### US3：询问相似的新问题（用户前端）

作为用户，我希望提出一个新问题，并获得基于自我画像、目标对象行为逻辑和已审查证据的建议，这样我能把过去对话转化为当前决策帮助。

验收标准：

- 回答展示使用了哪些态度卡片、人格维度信号或自我画像结论。
- 回答引用支持这些结论的 evidence span、generated question 或 user answer。
- 回答区分用户自画像、目标对象声明类型、目标对象证据行为和迁移应用。
- 当证据方向有用但不足以强结论时，系统给出 bounded guidance。
- 当安全迁移不可行时，系统拒答或提示需要更多证据。

### US4：通过 dislike feedback 纠错（用户前端）

作为用户，我希望像使用 ChatGPT 一样对回答点 dislike，选择反馈类型并可选输入评价，这样系统能把我的反馈保存为长期纠错记忆，但我不需要管理数据库或内部卡片。

验收标准：

- 回答下方提供 dislike 或等价负反馈入口。
- 反馈弹窗提供类型选项，例如“错误或不完整”“不是我想问的”“响应慢或有 bug”“风格或语气问题”“安全或法律风险”“其他”。
- 用户可以填写可选的详细评价。
- 系统保存回答上下文、反馈类型、用户评价、使用的卡片、维度信号和 evidence span，以便转换为长期 correction guidance。
- 原始证据、用户答案和人格画像不会被纠错直接改写。
- 后续相关回答会遵守长期 correction guidance。
- `/test` 可以查看、撤销和重放验证该 feedback 生成的 correction guidance。

### US4M：审查 Memory Document（测试用前端 `/test`）

作为测试者、评委或开发者，我希望在 `/test` 中查看系统由 LLM 写出的 Memory Document、每条 memory entry 的来源和版本变化，这样我可以确认长期记忆没有脱离证据，也为后续接入向量或图数据库保留接口。

验收标准：

- `/test` 可以查看当前 Memory Document、历史版本和版本差异。
- 每条 memory entry 必须显示来源，例如 attitude card、evidence span、generated question、user answer、dimension signal、feedback event、correction guidance 或 evidence gap。
- 测试者可以禁用或撤销 memory entry，撤销后不得影响后续回答。
- 系统提供 MemoryIndexer 接口的 P0 no-op 实现，并预留 future adapter 给 Qdrant 和 Neo4j。
- Memory Document 不得把 evidence gap、provider style output、用户自评或目标对象声明类型单独当作 persona fact。

### US5A：基于聊天内容测自己的 MBTI/OCEAN

作为用户，我希望上传自己的聊天内容，回答系统基于真实聊天生成的简答题，并得到完整 MBTI 类型和 OCEAN 分数，这样我能获得比固定题更贴近真实生活的自我画像。

验收标准：

- 系统使用固定维度蓝图覆盖 MBTI 四轴和 OCEAN 五维。
- 系统从上传聊天中抽取题目情境，生成 9 道核心简答题。
- 用户完成核心题后，系统输出完整 MBTI 四字母类型和 OCEAN 五维 0-100 分数。
- 每个 MBTI 轴和 OCEAN 维度必须展示置信度、证据摘要和反证摘要。
- 低置信维度最多追加 3 道 adaptive follow-up。
- 结果必须标注为非临床诊断，不承诺标准化量表效度。
- 禁止只用固定题答案、用户自评或单条证据生成最终类型。

### US5B：基于聊天内容学习他人的人格化行为逻辑

作为用户，我希望上传目标对象聊天或访谈内容，看到目标对象在 MBTI/OCEAN 维度上的行为模式，这样我能理解 TA 的决策、沟通、价值取舍和压力反应。

验收标准：

- 系统按 MBTI 四轴和 OCEAN 五维抽取目标对象的可观察行为信号。
- 每个信号必须引用 evidence span，并带置信度。
- 系统不能只说“TA 是某类型”，必须解释维度如何体现在具体行为中。
- 如果目标对象声明类型与证据行为冲突，系统必须展示冲突。
- 目标对象声明类型只能作为 assumption 和检索标签，不能单独变成人格事实。

### US5C：对比自我画像与目标对象行为逻辑

作为用户，我希望知道自己和目标对象在 MBTI/OCEAN 维度上的差异，并获得可练习的行为建议。

验收标准：

- 系统展示用户自我画像和目标对象证据行为的差异。
- 系统给出可练习建议，例如“先收敛成三条判断”“先确认压力点再给行动建议”。
- 每条建议必须能追溯到目标对象 evidence span 或用户 answer-derived signal。
- 系统必须区分用户自评、用户测评结果、目标对象声明类型和目标对象证据行为。

### US6：记录证据缺口（用户前端 + 测试前端）

作为用户，我希望系统记住哪些问题无法安全回答，这样我知道后续需要补充什么材料。

验收标准：

- 不支持的问题会生成轻量 evidence gap。
- 相似 gap 会被聚合。
- Gap 不会被转换成人格事实。
- 完整 interview 式资料补全不进入 P0。

## 8. 功能需求

- **FR-001**：产品必须支持两个用户入口：测自己和学他人。
- **FR-002**：产品必须支持两个前端模块：标准用户前端和 `/test` 测试用前端。
- **FR-003**：用户前端必须支持创建 workspace、上传对话、绑定角色、生成题目或学习模式、查看结果、生成迁移回答和提交 dislike feedback 的引导式流程。
- **FR-004**：测试用前端必须可通过标准前端 URL 后追加 `/test` 进入，并暴露 timeline、role binding、generated questions、assessment answers、dimension signals、attitude cards、evidence spans、answer modes、correction guidance、Memory Document 和 eval runner 的审计视图。
- **FR-005**：P0 必须支持微信风格、飞书风格和会议转写风格 `.txt` 导入。
- **FR-006**：系统必须在角色绑定前把导入内容归一化为 speaker-neutral timeline。
- **FR-007**：系统必须保留 source evidence 和 source span，以支持后续 citation。
- **FR-008**：测自己入口必须要求用户确认代表自己的 source speaker。
- **FR-009**：学他人入口必须要求用户确认 `ideal_role` 和 `user` 后才开放迁移回答。
- **FR-010**：系统必须支持从上传聊天中生成个性化简答题，但题目覆盖必须受固定 MBTI/OCEAN 维度蓝图约束。
- **FR-011**：系统必须生成 9 道核心题：4 道 MBTI 轴题和 5 道 OCEAN 维度题。
- **FR-012**：系统必须允许低置信维度最多追加 3 道 adaptive follow-up。
- **FR-013**：系统必须保存 assessment session、generated questions、user answers、dimension signals 和 final profile result。
- **FR-014**：MBTI 输出必须为完整四字母类型；每个轴必须附带 0-1 置信度、证据摘要和反证摘要。
- **FR-015**：OCEAN 输出必须为五维 0-100 分数；每维必须附带 0-1 置信度、证据摘要和反证摘要。
- **FR-016**：系统必须支持可选的自我 MBTI/OCEAN 和目标对象 MBTI/OCEAN 声明，但这些声明只能作为 assumption。
- **FR-017**：系统必须把人格类型输入标注为不确定、用户提供、非诊断的假设。
- **FR-018**：如果证据与用户自评或目标对象声明类型冲突，系统必须展示冲突，而不是静默选择一方。
- **FR-019**：系统必须抽取带证据支持的态度卡片、判断卡片和人格维度信号。
- **FR-020**：用户前端必须把底层态度卡片和人格维度信号折叠为少量学习模式摘要，允许展开证据和禁用明显错误的模式。
- **FR-021**：测试用前端必须允许测试者 accept、edit、disable、defer 或重新启用 attitude cards。
- **FR-022**：系统必须基于已审查卡片、personality signals、assessment results 和 evidence span 生成迁移回答。
- **FR-023**：系统必须暴露回答模式：`direct`、`applied`、`bounded` 或 `no_answer`。
- **FR-024**：当证据支持有边界的方向性建议时，系统应优先给出 bounded guidance，而不是直接 no-answer。
- **FR-025**：系统不得编造不受支持的事实、私人意图或诊断结论。
- **FR-026**：用户前端必须在回答体验中提供 dislike 或等价负反馈入口。
- **FR-027**：反馈弹窗必须支持反馈类型选择和可选详细评价，并保存为长期 correction guidance。
- **FR-028**：系统必须让 correction guidance 可审查、可复用、可撤销；完整管理入口放在 `/test`。
- **FR-029**：系统必须把 accepted 或 edited attitude cards、active correction guidance、evidence gaps、personality signals 和 assessment results 汇编为版本化 Memory Document。
- **FR-030**：LLM 只能输出 Memory Patch；系统必须用 schema 校验后再保存 Memory Document 版本和 entries。
- **FR-031**：每条 memory entry 必须保存来源引用，并预留 `embeddingText` 和 `graphHints` 以支持未来 Qdrant/Neo4j adapter。
- **FR-032**：P0 MemoryIndexer 必须提供 no-op 实现；不得要求 P0 运行向量数据库或图数据库。
- **FR-033**：`/test` 测试前端必须允许查看 Memory Document、版本差异、来源引用和撤销状态。
- **FR-034**：系统必须阻止 persona prompt、display name、固定题答案、用户自评、MBTI/OCEAN、风格偏好和 Memory Document 覆盖证据、已禁用卡片、no-answer policy 或已撤销 correction guidance。
- **FR-035**：系统必须为导入失败、解析失败、题目生成失败、抽取失败、profile scoring 失败、memory patch 校验失败和 LLM 调用失败提供用户友好的状态。
- **FR-036**：新增或重大修改的前端表单必须使用 MUI 渲染。

## 9. 核心数据概念

- **Persona Workspace**：用户为自我测评或人格学习创建的私有空间。
- **Workspace Mode**：`self_assessment` 或 `target_learning`。
- **Source Document**：上传原始对话的元数据和原文引用。
- **Canonical Timeline**：speaker-neutral 的标准化消息序列。
- **Speaker Binding**：用户确认的 source speaker 到产品角色的映射。
- **Evidence Span**：从原始材料中派生的最小可引用证据单元。
- **Assessment Session**：一次自我 MBTI/OCEAN 测评过程，包含题目、回答、维度信号和最终结果。
- **Dimension Blueprint**：固定 MBTI 四轴和 OCEAN 五维覆盖蓝图，用于约束题目生成和评分。
- **Generated Question**：由固定维度蓝图和上传聊天情境共同生成的个性化简答题。
- **User Answer**：用户对 generated question 的简答。
- **Dimension Signal**：由 evidence span 或 user answer 生成的 MBTI/OCEAN 维度信号，必须带来源和置信度。
- **Profile Result**：完整 MBTI 类型、OCEAN 分数、置信度、证据和反证的自我画像结果。
- **Personality Orientation**：用户提供的自我与目标对象 MBTI/OCEAN 或自由文本学习方向，必须标记为主观假设。
- **Attitude Card**：关于立场、价值、取舍、决策风格或任务偏好的可审查派生模式。
- **Learned Pattern Summary**：用户前端展示的学习模式摘要，由底层 attitude cards 和 dimension signals 聚合或折叠而来。
- **Transfer Question**：用户提出的新问题，用于请求迁移应用已学习模式。
- **Transfer Answer**：带 answer mode、使用卡片、画像信号和 citation 的有边界建议。
- **Feedback Event**：用户通过 dislike feedback 提交的反馈类型、详细评价和回答上下文。
- **Correction Guidance**：由 feedback event 生成的长期结构化指导。
- **Memory Document**：由 LLM 根据已审查卡片、维度信号、测评结果、纠错指导和证据缺口生成的长期记忆文档，Postgres 版本化保存。
- **Memory Entry**：Memory Document 中可单独审计、撤销和索引的条目，必须带来源引用。
- **Memory Patch**：LLM 输出的结构化增量，必须通过 schema 校验后才可应用。
- **MemoryIndexer**：P0 为 no-op 的索引接口，未来可接 Qdrant、Neo4j 或混合索引。
- **Evidence Gap**：系统无法安全回答的问题或主题。

## 10. 三人三周 MVP 范围

### P0 范围

- MUI 用户前端双入口：测自己、学他人。
- MUI 测自己工作流：上传、timeline review、self speaker binding、generated questions、answer form、profile result。
- MUI 学他人工作流：上传、timeline review、role binding、learned-pattern summary、transfer answer、dislike feedback。
- MUI `/test` 测试前端：timeline inspector、question audit、answer scoring audit、dimension signal audit、attitude-card audit、evidence-span inspector、answer-mode audit、correction-guidance manager、Memory Document audit、eval runner。
- Hono API 和 Zod contracts。
- Postgres/Drizzle 持久化 source document、timeline、binding、evidence span、attitude card、transfer answer 和 correction。
- Postgres/Drizzle 持久化 assessment session、generated question、user answer、dimension signal 和 profile result。
- Postgres/Drizzle 持久化 Memory Document、Memory Entry、Memory Patch application audit 和版本历史。
- 使用 LLM 做个性化题目生成、人格维度信号抽取、attitude-card extraction 和回答表达。
- 使用 LLM 写 Memory Patch，把 assessment results、personality signals、feedback、accepted cards 和 evidence gaps 汇编为长期 Memory Document。
- 使用 Ark 或兼容 LLM API 做抽取、题目生成、评分解释和回答表达。
- 先用 Postgres 做简单 evidence retrieval；只有核心闭环稳定后才接 Qdrant。
- P0 MemoryIndexer 使用 no-op adapter，预留 Qdrant/Neo4j 插拔接口但不运行相关基础设施。
- 准备基于真实飞书或微信记录的 demo fixture。
- 准备 self-assessment、target-learning 和 comparison 三类小型评测集。

### 不进入 P0

- 临床人格诊断。
- 承诺心理测量学意义上的标准化量表效度。
- 只用固定题库作为交付内容。
- 只输出 MBTI 类型而不展示证据、置信度和反证。
- 公开人格主页。
- 声音、头像或实时音频。
- 多人协作。
- 基于 Neo4j 的完整 GraphRAG。
- 基于 Qdrant 的向量长期记忆检索。
- 基于 Neo4j/Graphiti 的图谱长期记忆投影。
- Graphiti、Mem0、Letta 或 Microsoft GraphRAG runtime。
- 完整 interview 式资料补全。
- 自动公开分享、创作者分发或商业化功能。

## 11. MVP 团队分工

### 前端/Product Owner

负责评委看得见的 Demo：

- 双入口信息架构。
- MUI 工作流。
- 文件上传。
- Timeline preview。
- Role binding。
- Generated question 和 answer form。
- Profile result UI。
- Learned-pattern summary。
- Transfer answer UI。
- Evidence panel 和 dislike feedback entry。
- `/test` 测试前端的信息架构和可视化审计体验。

### 后端/Contracts Owner

负责产品状态机：

- Hono routes。
- Zod/OpenAPI contracts。
- Drizzle schema。
- Workflow status。
- Assessment session、question、answer、dimension signal 和 profile result contracts。
- LLM provider boundary。
- Memory Document contracts、MemoryIndexer interface 和 no-op adapter。
- Error states。

### AI/Retrieval/Evaluation Owner

负责测评与回答质量：

- Parser 修复。
- Evidence span segmentation。
- Question generation prompt 和 schema。
- Answer scoring prompt 和 schema。
- Personality signal extraction prompt 和 schema。
- Attitude-card extraction prompt 和 schema。
- Retrieval policy。
- Answer-mode policy。
- Memory Patch prompt、schema 和 source-link validation。
- Self-assessment、target-learning、comparison demo eval cases。
- `/test` 中 question、answer scoring、dimension signal、attitude-card、evidence、answer mode、correction guidance 和 Memory Document 的测试判定规则。

## 12. 成功指标

- **SC-001**：首次使用者能在 10 分钟内用准备好的 transcript 完成一个 self-assessment 或 target-learning Demo。
- **SC-002**：Demo 导入样例 100% 保留消息顺序和 source speaker label。
- **SC-003**：0 个 normalized timeline 在用户确认前分配产品角色。
- **SC-004**：Self-assessment case 100% 生成 9 道核心题，并覆盖 MBTI 四轴和 OCEAN 五维。
- **SC-005**：Self-assessment result 100% 展示完整 MBTI 类型、OCEAN 五维分数、置信度、证据和反证。
- **SC-006**：Target-learning case 100% 展示目标对象人格化行为逻辑，而不只输出人格类型标签。
- **SC-007**：Comparison case 100% 区分用户自评、用户测评结果、目标对象声明类型和目标对象证据行为。
- **SC-008**：合理 demo transfer questions 中至少 80% 返回 `direct`、`applied` 或 `bounded`，而不是立即 no-answer。
- **SC-009**：故意设置的不支持问题中，至少 95% 不产生 unsupported factual claim。
- **SC-010**：至少 90% 的回答主张能引用相关 evidence span、attitude card、generated question、user answer 或 dimension signal。
- **SC-011**：用户能指出回答使用了哪些证据、学习模式摘要或画像维度。
- **SC-012**：MBTI/OCEAN 输入始终展示为主观学习方向提示，而不是事实、诊断或证据。
- **SC-013**：用户通过 dislike feedback 提交的评价会影响后续相关回答，并能在 `/test` 中审查或撤销。
- **SC-014**：至少 90% 的 active memory entries 能追溯到 attitude card、evidence span、generated question、user answer、dimension signal、feedback event、correction guidance 或 evidence gap。
- **SC-015**：测试者可以通过 `/test` 完整审计 generated questions、user answers、dimension signals、profile result、attitude cards、evidence spans、answer mode、disabled-card 影响、correction guidance 和 Memory Document。

## 13. 架构假设

P0 应保留 TypeScript product shell：

- Next.js Web app。
- 标准用户前端和 `/test` 测试用前端。
- Hono API。
- Zod contracts。
- Drizzle/Postgres persistence。
- LLM-written Memory Document with Postgres versioning and P0 no-op MemoryIndexer。
- MUI frontend forms。
- Vitest 和 Playwright tests。

后续可以增加 Python evidence-memory service，用于 Docling、Instructor/Pydantic、Qdrant、Neo4j 和更完整的 GraphRAG 工作流。但除非三周 MVP 已经稳定跑通核心 Demo，否则这些应视为 P1/P2。P0 只保留 MemoryIndexer 接口和可索引字段，不接实际向量或图数据库。

## 14. 产品原则

1. 证据优先。
2. 固定维度蓝图保证覆盖，上传聊天内容提供个性化情境。
3. 先 speaker-neutral，再 role binding。
4. 用户自评和目标对象声明类型是 assumption，不是真相。
5. 完整 MBTI 类型和 OCEAN 分数必须带证据、反证、置信度和非诊断边界。
6. 内部已审查态度卡片、人格维度信号和用户前端学习模式摘要是过去证据到新问题之间的桥。
7. 有边界的建议好过虚假确定性。
8. No-answer 好过 unsupported persona claim。
9. 纠错体验要像 ChatGPT dislike feedback 一样自然，但结果必须沉淀为长期、可审计、可撤销的 correction guidance。
10. 用户前端服务真实任务，测试前端服务审计和评测，两者必须分离。
11. Memory Document 是证据、测评结果、维度信号和纠错的可审计派生层，不是新的事实源。
12. Demo 必须让评委明白这不是一个 ChatGPT prompt，也不是一套固定人格题。
