# Persona Agent PRD

**版本**：v0.3 Memory Document contract draft
**日期**：2026-06-20
**状态**：MVP 文档合同更新

## 1. 产品命题

Persona Agent 帮助用户从真实对话证据中学习某个对象的态度、判断方式、价值取舍、任务偏好和沟通风格，并把这些可审查的模式迁移到用户当前的新问题中。

它不是普通角色扮演机器人，也不是聊天记录知识库。核心承诺是：

> 上传真实对话，确认谁是谁，审查系统学到的判断方式，再提出当前问题，获得带证据边界的建议。

第一版 Demo 应该是 **Judgment Transfer Console（判断迁移控制台）**，而不是普通 QA chatbox。聊天只是出口，真正的产品差异是“证据 -> 学习模式摘要 -> 新问题指导 -> 反馈沉淀 -> 记忆文档”的工作流。

P0 必须明确包含两个前端模块：

- **用户前端**：标准 URL 进入，服务真实用户完成导入、绑定、查看学习模式摘要、提问、查看证据边界和提交反馈。
- **测试用前端**：在标准前端 URL 后追加 `/test` 进入，暴露完整 timeline、attitude card、evidence span、answer mode、correction guidance 和 eval runner，用于评委、开发者和测试人员审计系统质量。

## 2. 业务目标

用户常常拥有有价值的对话记录，例如导师建议、面试复盘、项目讨论、人生经历访谈、亲友交流或与过去自己的对话，但这些材料很难在新问题出现时被再次使用。

Persona Agent 要把这些材料变成一个可学习空间：

1. 原始对话作为不可篡改的证据保存。
2. 导入后先做 speaker-neutral normalization，不猜测产品角色。
3. 用户手动确认谁是学习对象、谁是自己、谁是其他人。
4. 系统抽取可审查的态度卡片和判断卡片。
5. 用户前端把这些卡片折叠成学习模式摘要；完整卡片审计留给 `/test` 测试前端。
6. 用户提出类似的新问题时，系统用已审查卡片和证据给出有边界的建议。
7. 用户像在 ChatGPT 中点 dislike 一样提交反馈，系统把 feedback 保存为长期 correction guidance，而不是改写原始证据。
8. 系统把已审查卡片、纠错指导和证据缺口汇编成可审计的 Memory Document，用于后续回答和 `/test` 审查。

产品的目标是帮助用户解决当前问题，而不是声称复活、复制或完整代表某个真实人物。

## 3. 目标用户

### 3.1 人格学习者

用户想学习另一个人的判断方式。

典型场景：

- 职业发展中学习导师的判断习惯。
- 复盘面试官对候选人的关注点。
- 从项目复盘中学习资深同事的决策风格。
- 从家人或朋友的人生经历访谈中学习价值取舍。
- 纪念或回顾重要关系，但需要清晰证据边界。

### 3.2 自我提升用户

用户想理解“我当前的思考方式”和“我想学习的方向”之间的差距。

典型问题：

- “我遇到选择容易犹豫，想学习 TA 怎么做决定。”
- “我想比较自己的沟通风格和导师的沟通风格。”
- “我想根据这次面试官看重的点，准备下一次类似面试。”

### 3.3 Demo 评委

评委应能在一个流程中理解产品：

```text
上传对话 -> 绑定说话人 -> 查看学习模式摘要 -> 提出新问题 -> 查看证据边界下的建议 -> 点 dislike 反馈
```

## 4. 产品定位

### 4.1 Persona Agent 是什么

Persona Agent 是一个证据驱动的学习与判断迁移产品。

它生成和管理：

- Speaker-neutral canonical timeline。
- 用户确认的 role binding。
- Evidence span。
- 用户前端可理解的学习模式摘要。
- 测试前端可完整审计的态度卡片。
- 带 answer mode 和 citation 的迁移回答。
- 由 dislike feedback 沉淀的长期 correction guidance。
- 由 LLM 写入、Postgres 版本化保存、可审计可撤销的 Memory Document。

### 4.2 Persona Agent 不是什么

Persona Agent 不是：

- 公开人格克隆平台。
- 声音或头像克隆产品。
- 普通聊天记录搜索引擎。
- 把 MBTI、OCEAN 或 LLM 性格推断当成事实的系统。
- 允许 persona prompt、风格设定或人格类型覆盖证据的产品。

## 5. 为什么不直接用 ChatGPT

如果产品只是“上传一份聊天记录，然后问答”，ChatGPT 或 Claude 已经能近似完成。

Persona Agent 的差异必须来自产品结构：

- 导入后先保持 speaker-neutral，用户确认角色后才进入人格使用。
- 对话不是一次性上下文，而会沉淀成内部可审计、外部可理解的学习模式。
- 每个可迁移判断都需要证据、支持类型和不确定性。
- 用户可以像 ChatGPT dislike feedback 一样自然提交错误反馈，系统把反馈变成长期 correction guidance。
- 原始证据不可篡改，派生人格记忆可审查、可禁用、可撤销。
- 系统可以长期维护用户的学习方向，而不是只在一个 prompt window 中临时推理。

LLM 是推理与表达引擎。产品价值在证据模型、审查工作流和迁移策略。

## 6. 核心 MVP 流程

### Step 1：创建学习空间

用户创建一个 persona learning workspace，输入：

- 展示名。
- 主要回复语言。
- 可选学习方向信息，例如自己的 MBTI/OCEAN、目标对象的 MBTI/OCEAN 或自由文本描述。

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

### Step 3：绑定说话人

用户确认每个 source speaker 对应：

- `ideal_role`：学习对象。
- `user`：用户本人或对话中代表用户的一方。
- `others`：其他说话人。

完成必要绑定前，不开放迁移回答。

### Step 4：查看学习模式摘要

用户前端不要求普通用户逐张审查态度卡片，而是展示一组可理解的学习模式摘要，例如：

- 立场。
- 价值偏好。
- 取舍方式。
- 决策风格。
- 任务偏好。
- 沟通偏好。

每个摘要必须能展开查看支持证据，并标注它是直接表达、推断模式还是辅助上下文。

用户可以继续进入提问，也可以禁用明显错误的学习模式。完整的卡片 accept、edit、disable、defer、support type、confidence 和 evidence span 审计不进入普通用户主流程，应放在 `/test` 测试前端。

### Step 5：提出新问题

用户提出当前问题或相似问题。

系统基于已审查卡片和 evidence span 回答，并区分：

- 直接证据。
- 推断解释。
- 应用指导。
- 有边界的建议。
- 证据不足时的 no-answer。

### Step 6：提交反馈并沉淀长期纠错记忆

用户在回答下方点击 dislike 或类似负反馈入口，打开反馈弹窗。反馈体验应接近 ChatGPT 的 Share feedback 模式：

- 选择反馈类型，例如“错误或不完整”“不是我想问的”“响应慢或有 bug”“风格或语气问题”“安全或法律风险”“其他”。
- 可选填写详细评价。
- 提交后系统保存回答上下文、使用的卡片、证据引用、反馈类型和用户评价。

系统在后台把 feedback 转换为长期 correction guidance，用于影响后续相关回答。原始证据、timeline 和 source document 不会被 feedback 改写。完整 feedback 记录、结构化 guidance、撤销和重放验证应放在 `/test` 测试前端。

### Step 6.5：生成 Memory Document

系统在后台把 accepted 或 edited attitude cards、active correction guidance、evidence gaps 和必要的 answer audit signals 汇编成 Memory Document。

Memory Document 是 P0 长期记忆层，采用 `s09_memory` 的“索引 + 文档 + 按需加载 + 后台整理”思路，但产品事实源仍是 Postgres：

- LLM 只生成结构化 Memory Patch，不直接改写数据库事实。
- 每条 memory entry 必须引用来源，例如 attitude card、evidence span、feedback event、correction guidance 或 evidence gap。
- 系统保存 Memory Document 版本，支持 `/test` 查看差异、撤销条目和重放验证。
- P0 不接 Qdrant 或 Neo4j；只预留 MemoryIndexer 接口和 `embeddingText`、`graphHints` 字段，方便后续插入向量索引或图谱投影。
- Memory Document 可以影响后续回答，但不得覆盖原始证据、已禁用卡片、no-answer policy 或用户撤销的 correction guidance。

### Step 7：测试前端审计

测试者或开发者可在标准前端 URL 后追加 `/test` 进入测试用前端。测试前端不是普通用户主流程，它用于验证：

- Canonical timeline 是否 speaker-neutral。
- Role binding 是否正确阻断或解锁迁移回答。
- Attitude card 是否有 evidence span、support type、confidence 和 review status。
- Disabled card 是否不会进入迁移回答。
- Answer mode 是否为 `direct`、`applied`、`bounded` 或 `no_answer`。
- Dislike feedback 是否生成长期 correction guidance，并影响后续相关回答。
- Memory Document 是否生成了有来源引用的长期记忆条目，并在后续回答中被可审计地使用。
- Demo transfer questions 是否达到评测指标。

## 7. 用户故事

### US1：导入对话并绑定角色（用户前端）

作为用户，我希望上传真实对话并确认每个说话人是谁，这样后续回答才能基于正确对象的证据。

验收标准：

- 系统可以导入微信风格或飞书风格 `.txt` 文件。
- timeline 保留 source label、timestamp、message order 和原文。
- normalization 阶段不推断产品角色。
- 用户必须绑定学习对象和自己后才能进入迁移回答。
- 用户可以回到已解锁的前序阶段查看或重新提交输入。

### US2：查看学习模式摘要（用户前端）

作为用户，我希望看到系统从目标对象对话中学到的少量关键判断模式摘要，并能展开查看证据或禁用明显错误的模式，这样我可以放心进入新问题提问，而不需要像测试人员一样逐张审查内部卡片。

验收标准：

- 系统只从已绑定目标对象的证据及相关上下文中生成学习模式摘要。
- 每个摘要可以展开查看证据片段和支持类型。
- 用户可以继续进入提问，也可以禁用明显错误的学习模式。
- 用户前端不要求用户逐张 accept、edit、defer 内部 attitude card。
- 被禁用模式不得用于后续迁移回答，除非用户重新启用。

### US2T：审计态度卡片和证据支持（测试用前端 `/test`）

作为测试者、评委或开发者，我希望在 `/test` 中完整查看 attitude cards、support type、confidence、evidence spans 和 review status，这样我可以验证抽取质量、证据链和 disabled-card 行为。

验收标准：

- `/test` 可以列出每张 attitude card 的 claim、category、support type、confidence、review status 和 evidence span。
- 测试者可以 accept、edit、disable、defer 或重新启用卡片。
- `/test` 可以验证被禁用卡片不会进入后续迁移回答。
- `/test` 可以对比用户前端展示的学习模式摘要与底层 attitude cards。

### US3：询问相似的新问题（用户前端）

作为用户，我希望提出一个新问题，并获得基于已审查判断模式的建议，这样我能把过去对话转化为当前决策帮助。

验收标准：

- 回答展示使用了哪些态度卡片。
- 回答引用支持这些卡片的 evidence span。
- 回答区分直接证据和迁移应用。
- 当证据方向有用但不足以强结论时，系统给出 bounded guidance。
- 当安全迁移不可行时，系统拒答或提示需要更多证据。

### US4：通过 dislike feedback 纠错（用户前端）

作为用户，我希望像使用 ChatGPT 一样对回答点 dislike，选择反馈类型并可选输入评价，这样系统能把我的反馈保存为长期纠错记忆，但我不需要管理数据库或内部卡片。

验收标准：

- 回答下方提供 dislike 或等价负反馈入口。
- 反馈弹窗提供类型选项，例如“错误或不完整”“不是我想问的”“响应慢或有 bug”“风格或语气问题”“安全或法律风险”“其他”。
- 用户可以填写可选的详细评价。
- 系统保存回答上下文、反馈类型、用户评价、使用的卡片和 evidence span，以便转换为长期 correction guidance。
- 原始证据不会被纠错改写。
- 后续相关回答会遵守长期 correction guidance。
- `/test` 可以查看、撤销和重放验证该 feedback 生成的 correction guidance。

### US4M：审查 Memory Document（测试用前端 `/test`）

作为测试者、评委或开发者，我希望在 `/test` 中查看系统由 LLM 写出的 Memory Document、每条 memory entry 的来源和版本变化，这样我可以确认长期记忆没有脱离证据，也为后续接入向量或图数据库保留接口。

验收标准：

- `/test` 可以查看当前 Memory Document、历史版本和版本差异。
- 每条 memory entry 必须显示来源，例如 attitude card、evidence span、feedback event、correction guidance 或 evidence gap。
- 测试者可以禁用或撤销 memory entry，撤销后不得影响后续回答。
- 系统提供 MemoryIndexer 接口的 P0 no-op 实现，并预留 future adapter 给 Qdrant 和 Neo4j。
- Memory Document 不得把 evidence gap、orientation assumption 或 provider style output 当作 persona fact。

### US5：用 MBTI 或 OCEAN 指定学习方向（用户前端，可选）

作为用户，我希望上传或填写自己的 MBTI/OCEAN 类型，并指定我认为学习对象的 MBTI/OCEAN 类型，这样我能直观表达“我想朝哪个方向学习”。

该功能是学习方向提示，不是人格诊断。用户对自己的评价可能有误差；用户对学习对象的评价也可能有误差。

验收标准：

- 用户可以选择性填写自己的 MBTI、OCEAN 或自由文本人格描述。
- 用户可以选择性填写学习对象的 MBTI、OCEAN 或自由文本描述。
- 系统可以用这些信息帮助解释学习方向，例如“你想学习对方的决策速度和冲突处理方式”。
- 这些信息可以指导回答框架、问题建议和态度卡片分组。
- 这些信息不得覆盖导入证据、已审查态度卡片、学习模式摘要、no-answer policy 或用户纠错。
- 如果对话证据与用户填写的人格类型冲突，系统应把冲突展示为学习提示，而不是静默选择一方。

### US6：记录证据缺口（用户前端 + 测试前端）

作为用户，我希望系统记住哪些问题无法安全回答，这样我知道后续需要补充什么材料。

验收标准：

- 不支持的问题会生成轻量 evidence gap。
- 相似 gap 会被聚合。
- gap 不会被转换成人格事实。
- 完整 interview 式资料补全不进入 P0。

## 8. 功能需求

- **FR-001**：产品必须支持两个前端模块：标准用户前端和 `/test` 测试用前端。
- **FR-002**：用户前端必须支持从创建学习空间到上传对话、绑定角色、查看学习模式摘要、生成迁移回答和提交 dislike feedback 的引导式流程。
- **FR-003**：测试用前端必须可通过标准前端 URL 后追加 `/test` 进入，并暴露 timeline、role binding、attitude cards、evidence spans、answer modes、correction guidance 和 eval runner 的审计视图。
- **FR-004**：P0 必须支持微信风格、飞书风格和会议转写风格 `.txt` 导入。
- **FR-005**：系统必须在角色绑定前把导入内容归一化为 speaker-neutral timeline。
- **FR-006**：系统必须保留 source evidence 和 source span，以支持后续 citation。
- **FR-007**：系统必须要求用户确认 role binding 后才开放迁移回答。
- **FR-008**：系统必须抽取带证据支持的态度卡片和判断卡片。
- **FR-009**：用户前端必须把底层态度卡片折叠为少量学习模式摘要，允许展开证据和禁用明显错误的模式，但不要求用户逐张审计内部卡片。
- **FR-010**：测试用前端必须允许测试者 accept、edit、disable、defer 或重新启用 attitude cards。
- **FR-011**：系统必须支持可选的自我 MBTI/OCEAN 和目标对象 MBTI/OCEAN，作为主观学习方向提示。
- **FR-012**：系统必须把人格类型输入标注为不确定、用户提供、非诊断的假设。
- **FR-013**：系统必须基于已审查卡片和 evidence span 生成迁移回答。
- **FR-014**：系统必须暴露回答模式：`direct`、`applied`、`bounded` 或 `no_answer`。
- **FR-015**：当证据支持有边界的方向性建议时，系统应优先给出 bounded guidance，而不是直接 no-answer。
- **FR-016**：系统不得编造不受支持的事实、私人意图或诊断结论。
- **FR-017**：用户前端必须在回答体验中提供 dislike 或等价负反馈入口。
- **FR-018**：反馈弹窗必须支持反馈类型选择和可选详细评价，并保存为长期 correction guidance。
- **FR-019**：系统必须让 correction guidance 可审查、可复用、可撤销；完整管理入口放在 `/test`。
- **FR-020**：系统必须把 accepted 或 edited attitude cards、active correction guidance 和 evidence gaps 汇编为版本化 Memory Document。
- **FR-021**：LLM 只能输出 Memory Patch；系统必须用 schema 校验后再保存 Memory Document 版本和 entries。
- **FR-022**：每条 memory entry 必须保存来源引用，并预留 `embeddingText` 和 `graphHints` 以支持未来 Qdrant/Neo4j adapter。
- **FR-023**：P0 MemoryIndexer 必须提供 no-op 实现；不得要求 P0 运行向量数据库或图数据库。
- **FR-024**：`/test` 测试前端必须允许查看 Memory Document、版本差异、来源引用和撤销状态。
- **FR-025**：系统必须阻止 persona prompt、display name、MBTI/OCEAN、风格偏好和 Memory Document 覆盖证据、已禁用卡片、no-answer policy 或已撤销 correction guidance。
- **FR-026**：系统必须为导入失败、解析失败、抽取失败、memory patch 校验失败、LLM 调用失败提供用户友好的状态。
- **FR-027**：新增或重大修改的前端表单必须使用 MUI 渲染。

## 9. 核心数据概念

- **Persona Workspace**：用户为一个学习对象创建的私有学习空间。
- **Source Document**：上传原始对话的元数据和原文引用。
- **Canonical Timeline**：speaker-neutral 的标准化消息序列。
- **Speaker Binding**：用户确认的 source speaker 到产品角色的映射。
- **Evidence Span**：从原始材料中派生的最小可引用证据单元。
- **Personality Orientation**：用户提供的自我与目标对象 MBTI/OCEAN 或自由文本学习方向，必须标记为主观假设。
- **Attitude Card**：关于立场、价值、取舍、决策风格或任务偏好的可审查派生模式。
- **Learned Pattern Summary**：用户前端展示的学习模式摘要，由底层 attitude cards 聚合或折叠而来。
- **Transfer Question**：用户提出的新问题，用于请求迁移应用已学习模式。
- **Transfer Answer**：带 answer mode、使用卡片和 citation 的有边界建议。
- **Feedback Event**：用户通过 dislike feedback 提交的反馈类型、详细评价和回答上下文。
- **Correction Guidance**：由 feedback event 生成的长期结构化指导。
- **Memory Document**：由 LLM 根据已审查卡片、纠错指导和证据缺口生成的长期记忆文档，Postgres 版本化保存。
- **Memory Entry**：Memory Document 中可单独审计、撤销和索引的条目，必须带来源引用。
- **Memory Patch**：LLM 输出的结构化增量，必须通过 schema 校验后才可应用。
- **MemoryIndexer**：P0 为 no-op 的索引接口，未来可接 Qdrant、Neo4j 或混合索引。
- **Evidence Gap**：系统无法安全回答的问题或主题。

## 10. 三人三周 MVP 范围

### P0 范围

- MUI 用户前端工作流：上传、timeline review、role binding、learned-pattern summary、transfer answer、dislike feedback。
- MUI `/test` 测试前端：timeline inspector、attitude-card audit、evidence-span inspector、answer-mode audit、correction-guidance manager、eval runner。
- Hono API 和 Zod contracts。
- Postgres/Drizzle 持久化 source document、timeline、binding、evidence span、attitude card、transfer answer 和 correction。
- Postgres/Drizzle 持久化 Memory Document、Memory Entry、Memory Patch application audit 和版本历史。
- 使用 LLM 做结构化 attitude-card extraction。
- 使用 LLM 写 Memory Patch，把 feedback、accepted cards 和 evidence gaps 汇编为长期 Memory Document。
- 使用 Ark 或兼容 LLM API 做抽取和回答表达。
- 先用 Postgres 做简单 evidence retrieval；只有核心闭环稳定后才接 Qdrant。
- P0 MemoryIndexer 使用 no-op adapter，预留 Qdrant/Neo4j 插拔接口但不运行相关基础设施。
- 准备基于真实飞书或微信记录的 demo fixture。
- 准备至少 10 个合理 transfer questions 的小型评测集。

### 不进入 P0

- 公开人格主页。
- 声音、头像或实时音频。
- 多人协作。
- 基于 Neo4j 的完整 GraphRAG。
- 基于 Qdrant 的向量长期记忆检索。
- 基于 Neo4j/Graphiti 的图谱长期记忆投影。
- Graphiti、Mem0、Letta 或 Microsoft GraphRAG runtime。
- 完整 interview 式资料补全。
- 人格诊断或临床解释。
- 自动公开分享、创作者分发或商业化功能。

## 11. MVP 团队分工

### 前端/Product Owner

负责评委看得见的 Demo：

- MUI 工作流。
- 文件上传。
- Timeline preview。
- Role binding。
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
- LLM provider boundary。
- Memory Document contracts、MemoryIndexer interface 和 no-op adapter。
- Error states。

### AI/Retrieval/Evaluation Owner

负责回答质量：

- Parser 修复。
- Evidence span segmentation。
- Attitude-card extraction prompt 和 schema。
- Retrieval policy。
- Answer-mode policy。
- Memory Patch prompt、schema 和 source-link validation。
- Demo eval questions 和人工审计记录。
- `/test` 中 attitude-card、evidence、answer mode、correction guidance 和 Memory Document 的测试判定规则。

## 12. 成功指标

- **SC-001**：首次使用者能在 10 分钟内用准备好的 transcript 完成导入、绑定、查看学习模式摘要并提出第一个迁移问题。
- **SC-002**：Demo 导入样例 100% 保留消息顺序和 source speaker label。
- **SC-003**：0 个 normalized timeline 在用户确认前分配产品角色。
- **SC-004**：合理 demo transfer questions 中至少 80% 返回 `direct`、`applied` 或 `bounded`，而不是立即 no-answer。
- **SC-005**：故意设置的不支持问题中，至少 95% 不产生 unsupported factual claim。
- **SC-006**：至少 90% 的回答主张能引用相关 evidence span 或 attitude card。
- **SC-007**：用户能指出回答使用了哪些证据或学习模式摘要。
- **SC-008**：MBTI/OCEAN 输入始终展示为主观学习方向提示，而不是事实、诊断或证据。
- **SC-009**：用户通过 dislike feedback 提交的评价会影响后续相关回答，并能在 `/test` 中审查或撤销。
- **SC-010**：至少 90% 的 active memory entries 能追溯到 attitude card、evidence span、feedback event、correction guidance 或 evidence gap。
- **SC-011**：测试者可以通过 `/test` 完整审计 attitude cards、evidence spans、answer mode、disabled-card 影响、correction guidance 和 Memory Document。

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
2. 先 speaker-neutral，再 role binding。
3. 内部已审查态度卡片和用户前端学习模式摘要是过去证据到新问题之间的桥。
4. 人格类型是学习方向提示，不是真相。
5. 有边界的建议好过虚假确定性。
6. No-answer 好过 unsupported persona claim。
7. 纠错体验要像 ChatGPT dislike feedback 一样自然，但结果必须沉淀为长期、可审计、可撤销的 correction guidance。
8. 用户前端服务真实任务，测试前端服务审计和评测，两者必须分离。
9. Memory Document 是证据和纠错的可审计派生层，不是新的事实源。
10. Demo 必须让评委明白这不是一个 ChatGPT prompt。
