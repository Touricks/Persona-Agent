# Persona Agent PRD v2：Evidence-grounded Persona Memory / Person Registry & Analysis Lens

> PRD 版本：2026-06-25 v2  
> 文档类型：下一阶段产品需求设计  
> 模板来源：基于 `0625.md` 新 PRD 修改。  
> 本次修订重点：将原先 `target_person / self / other / ignore` 作为 speaker binding 结果的设计，调整为 **Source Speaker → Person Entity → Analysis Lens / Target Set** 三层模型。  
> 核心边界：系统不自动识别真实身份，不做临床人格诊断，不做无限制人格扮演，不复刻完整多智能体生活模拟系统。系统目标是从带时间戳的真实对话中构建可追溯、可合并、可更新、可纠错、可调用的 persona memory。

---

# 基础信息

## 提效形式

全栈 Web 应用与证据驱动 AI 工作流。

下一阶段项目从当前 **Judgment Transfer Console MVP** 拓展为 **Evidence-grounded Persona Memory System**。系统接受两类标准输入：**飞书 `.txt`** 与 **JSONL**。其中 JSONL 是唯一 canonical input format；飞书 `.txt` 导入后必须被转换为同一 JSONL schema。转换后的对话进入 speaker-neutral timeline，并经用户确认 source speaker 到 workspace 内稳定人物实体 `PersonEntity` 的绑定后，系统再进行 episode segmentation、persona signal extraction、relationship memory extraction、topic memory extraction 与 persona-grounded answer。

本版本最重要的产品建模修正是：

> **source speaker 不再被永久绑定为 `target_person`、`self`、`other`。  
> source speaker 只绑定到稳定的 `PersonEntity`。  
> `target_person` 是一次分析任务中的 lens / target set，不是人物身份本身。**

这样可以支持多目标人物、跨文件同一人物合并、别名合并、历史对话回填，以及“今天是上下文人物、明天变成目标人物”的自然工作流。

## 项目名称

**Persona Agent：Dialogue-to-Persona Memory / Person Registry Edition**

## 产品一句话

把带时间戳的真实对话转化为以 `PersonEntity` 为中心、可审计、可合并、可调用的人物 persona memory，并在新问题中提供有证据边界的判断迁移与沟通建议。

## 目标用户

| 用户类型 | 需求 |
|---|---|
| 自我反思用户 | 希望从自己的长期聊天记录、复盘记录或访谈文本中理解自己的表达方式、判断模式与关系处理习惯。 |
| 学习他人判断方式的用户 | 希望基于导师、同事、合作伙伴或优秀样本的真实对话，学习对方如何判断、沟通、拒绝、推进问题。 |
| 多目标分析用户 | 希望一次分析多个目标人物，例如多位导师、团队成员、候选人或合作伙伴，并区分共同模式与差异模式。 |
| 研究/测试人员 | 希望审计 persona 抽取是否有证据支撑，检查 LLM 是否过度推断、编造记忆或违反证据边界。 |
| 产品/团队协作用户 | 希望在团队沟通场景中理解不同人的沟通偏好、冲突风格、协作模式和关系不对称。 |

## 核心目标

1. 支持用户导入飞书 `.txt` 与 JSONL 两种标准输入。
2. 飞书 `.txt` 必须转换为 canonical JSONL；下游模块只消费 canonical JSONL。
3. 将原始对话转为 speaker-neutral、可回溯的 canonical timeline。
4. 在 workspace 内维护稳定的 `PersonEntity` registry，用于跨文件合并同一人物。
5. 让用户确认 source speaker 到 `PersonEntity` 的身份绑定，而不是绑定成固定产品角色。
6. 让用户通过 `AnalysisLens` 选择本次要分析的一个或多个 target persons。
7. 将长对话切分为 episode，用 episode 作为 persona 抽取的最小语境单元。
8. 从 episode 中抽取 evidence-backed persona signals，包括对话态度、判断模式、价值优先级、关系记忆、主题记忆和动态状态信号。
9. 将 persona signals 与 memory entries 按 `person_id` 聚合为可版本化的 Persona Memory Document。
10. 支持 context person 后续被提升为 target，并基于历史 canonical timeline 触发 backfill extraction。
11. 提供用户可理解的 Persona Profile 页面，展示个人画像、多目标共同模式、差异模式、证据和最近变化。
12. 支持基于 persona memory 的新问题回答，但回答必须带 evidence boundary。
13. 建立 `/test` 审计台，用于查看 source speakers、person bindings、analysis lenses、episodes、signals、memory、profile versions、verifier findings 和 eval 指标。
14. 建立 time-split evaluation，用前期对话抽 persona，用后期对话验证预测和迁移质量。

---

# 功能说明

## 目标核心功能清单

| 优先级 | 功能模块 | 目标实现说明 |
|---|---|---|
| P0 | 对话数据导入与 canonical JSONL 标准化 | 支持飞书 `.txt` 与 JSONL 两种输入。JSONL 是系统唯一 canonical input format；飞书 `.txt` 通过 parser 转换为 canonical JSONL 后再进入后续流程。每条消息必须包含 `message_id`、`timestamp`、`speaker`、`text`、`reply_to`。 |
| P0 | Source Speaker Extraction | 从 canonical timeline 中识别 source speakers。source speaker 只代表某份 source document 中的原始说话人标签，不等于真实人物，也不等于产品角色。 |
| P0 | Speaker-neutral Timeline Normalization | 将原始对话转为 canonical timeline。绑定前不分配 `target_person`、`self`、`other`，只保留 `sourceSpeakerLabel`、message metadata、source span 和 parse confidence。 |
| P0 | Person Registry | Workspace 内维护稳定的 `PersonEntity`。每个人有 `person_id`、display name、aliases、person type、merge history。所有 persona memory 都绑定到 `person_id`，不绑定到 source speaker label。 |
| P0 | Speaker Identity Binding | 用户把每个 `SourceSpeaker` 绑定到已有 `PersonEntity`、创建新 `PersonEntity`、标记 unknown 或 ignore。系统可基于 alias 提供建议，但不得仅凭 LLM 推测自动合并人物。 |
| P0 | Analysis Lens / Target Set Selection | 用户在身份绑定后选择本次分析视角。一个 lens 可以包含 `self_person_id`、一个或多个 `target_person_ids`、`context_person_ids` 和 `excluded_person_ids`。`target_person` 是分析视角，不是永久身份。 |
| P0 | Person-scoped Memory Consolidation | Persona signals、dialogue attitude、topic memory、relationship memory 按 `person_id` 写入。多文件中同一人物的证据通过 confirmed speaker-person binding 自动合并。 |
| P0 | Import Quality Report | 导入完成后展示 parse warnings、timestamp 覆盖率、speaker 数量、乱序消息、低置信片段、reply_to 解析失败、疑似系统消息和不可分析片段。 |
| P0 | Episode Segmentation | 将长对话切分为互动 episode，如 decision、conflict、support、planning、feedback、refusal、relationship_maintenance、self_disclosure、topic_discussion。 |
| P0 | Persona Signal Extraction | 从 episode 中抽取 evidence-backed signals。每条 signal 必须包含 subjectPersonId、claim、dimension、confidence、stability、timeScope、evidenceRefs、counterEvidenceRefs。 |
| P0 | Dialogue Attitude Modeling | 独立抽取对话态度：directness、hedging、warmth、supportiveness、boundary、initiative、conflict style、repair style、evidence orientation、emotional disclosure、memory usage。 |
| P0 | Relationship Memory Modeling | 不建立全局固定关系标签，而是维护 `ownerPersonId -> counterpartPersonId` 的 relationship memory。支持单向关系、关系不对称、关系漂移和关系阶段变化。第三方评价默认写入评价者的 relationship memory，不直接污染被评价者 persona。 |
| P0 | Topic Memory Modeling | 针对职业、学习、亲密关系、冲突、金钱、责任、风险等主题记录态度、偏好、经验、反复关注点和证据。 |
| P0 | Persona Memory Document | 为每个 `PersonEntity` 生成分层 memory document：general、dialogue_attitude、decision_patterns、relationships、topics、dynamic_context、evidence_gaps。每条 memory entry 必须有 source refs。 |
| P0 | Persona Profile Page | 面向普通用户展示可解释画像，包括稳定表达方式、判断模式、关系处理方式、价值优先级、系统记住了什么、哪些结论不确定。支持单人 profile 与多 target lens profile。 |
| P0 | Evidence Drawer | 用户点击 profile claim 或 memory entry 时，可以看到支持证据、反证、时间范围、episode 来源、source document 和置信度。 |
| P0 | Persona-grounded Answer | 用户提交新问题时，系统基于当前 `AnalysisLens` 的 target persons、active memory entries、persona signals、relationship memory 和 evidence policy 生成有边界的回答。 |
| P0 | Evidence Gap Handling | 证据不足时，不强行推断 persona，而是生成 evidence gap，并给出建议补充的问题或材料。 |
| P0 | `/test` Persona Audit | 测试页面展示 source speakers、person registry、speaker-person bindings、analysis lenses、episodes、persona signals、memory entries、profile versions、verifier findings、answer evidence coverage。 |
| P0 | Feedback & Correction | 用户可对 profile claim、memory entry、answer、speaker-person binding 进行纠错、禁用或补充证据，系统生成可撤销 correction guidance 或 memory patch。 |
| P0 | Privacy & Consent Boundary | 在导入真实对话前提示数据权利和同意要求；支持 source document 删除、derived memory 删除、profile 导出。 |
| P1 | Person Merge / Split | 当用户发现重复 Person 时，可将 `from_person_id` 合并到 `into_person_id`；合并后保留所有 evidence refs、bindings、audit log，并重新聚合 memory。必要时支持误合并后的 split。 |
| P1 | Backfill Extraction | context person 后续被加入 target set 时，系统可从历史 source documents 中回填抽取其 persona signals 和 memory entries。 |
| P1 | Profile Evolution | 基于时间戳生成 profile version，支持查看 persona 在不同时间段的变化。 |
| P1 | Time-split Evaluation | 用前 70% 时间段构建 persona，用后 30% 测试预测后续态度、判断方向和回应风格。 |
| P1 | Active Memory Retrieval | 基于当前问题和当前 AnalysisLens 检索相关 relationship memory、topic memory、dialogue attitude signals 和 evidence gaps。 |
| P1 | Memory Diff UI | 展示 memory patch 对长期记忆的新增、修改、禁用和 supersede 关系。 |
| P1 | Dynamic Context Signal | 从近期对话中抽取压力、疲劳、冲突、目标变化等短期状态信号，但不把它们写成长期人格事实。 |
| P2 | Multi-source Import | 支持更多平台导出格式，如 Slack、Discord、Telegram、CSV、meeting transcript。 |
| P2 | Graph Hints / Relationship Map | 在不依赖复杂图数据库的前提下，展示人物关系、主题关系和证据连接。 |
| P2 | Small Simulation Sandbox | 小规模模拟 2–3 个 persona 在固定场景下的互动，用作研究与评估，不作为主流程。 |
| P2 | Embedding / Graph Retrieval | 在核心闭环稳定后接入 embedding retrieval 或 graph retrieval，提高长期记忆召回。 |

## 核心功能验收标准

### 对话数据导入与标准化

- JSONL 每一行必须能通过 schema validation。
- 飞书 `.txt` 导入后必须转换为同一 JSONL schema。
- 每条消息必须有 `message_id`、`timestamp`、`speaker`、`text`、`reply_to`。
- `message_id` 在同一 source document 内必须唯一。
- `reply_to` 必须是数组，数组内 id 必须存在。
- 不允许 `reply_to` 指向自身。
- 不允许 `reply_to` 指向当前消息之后的消息，除非系统显式支持乱序修复。
- 飞书 `.txt` 无法识别回复关系时，`reply_to` 置为空数组并生成 warning。
- 下游模块只能消费转换后的 canonical JSONL，不直接消费飞书 `.txt` 原文。

### Person Registry 与 Speaker Identity Binding

- 每个 source speaker 必须绑定到已有 `PersonEntity`、新建 `PersonEntity`、unknown 或 ignore。
- speaker binding 不再输出 `target_person / self / other` 作为永久角色。
- 系统可以基于 alias 提供 binding suggestion，但 suggestion 默认不是 confirmed。
- 高风险合并场景必须由用户确认，不允许 LLM 自动合并真实人物。
- 同一 source document 内同一个 source speaker 只能绑定到一个 `PersonEntity`。
- 同一 `PersonEntity` 可以跨多个 source document 拥有多个 source speaker aliases。
- `PersonEntity.aliases` 可由用户确认的 source speaker labels 自动追加。
- 绑定完成前不得生成正式 persona profile。

### Analysis Lens / Target Set

- 用户必须在身份绑定后选择本次分析的 `AnalysisLens`。
- `AnalysisLens.targetPersonIds` 可以包含 1 个或多个 person。
- `contextPersonIds` 不等于 `other`；context person 的 canonical messages 与 evidence 仍保留。
- context person 后续可以被加入 target set，并触发 backfill extraction。
- 一个 workspace 可以有多个 lens，例如“学习张老师”“比较张老师和陈老师”“团队沟通地图”。

### Memory 合并与隔离

- Persona memory 以 `person_id` 为主键聚合，不以 source speaker label 或 target role 聚合。
- 多文件中同一人物的 signals 和 memory entries 自动进入同一个 `PersonaMemoryDocument`，前提是绑定到同一个 confirmed `person_id`。
- 第三方评价默认写入评价者对被评价者的 relationship memory，不能直接作为被评价者的稳定 persona fact。
- Person merge 后必须生成新的 memory document version，并保留 merge audit log。
- Person merge 不直接丢弃冲突 claim；冲突内容转为 counter evidence、context-specific pattern 或 evidence gap。

## 标准输入格式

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

系统内部 canonical timeline 在上述字段外，还应保留 source document、source span、parse confidence、import format、message type 等 metadata。

## 目标端到端流程

1. 用户创建 workspace，填写展示名和项目目标。
2. 用户上传飞书 `.txt` 或 JSONL 格式的带时间戳对话。
3. 系统进行 parser detection，生成 canonical JSONL、canonical timeline 和 Import Quality Report。
4. 系统识别 source speakers，并展示每个 source speaker 的样例消息。
5. 用户进入 Person Registry Binding：将 source speakers 绑定到已有 Person、新建 Person、标记 unknown 或 ignore。
6. 系统保存 confirmed speaker-person bindings，并更新 Person aliases。
7. 用户创建或选择 `AnalysisLens`，指定本次分析的一个或多个 target persons、self person、context persons、excluded persons。
8. 系统对当前 lens 覆盖的 timeline 做 episode segmentation，并展示可编辑 episode review。
9. 系统从 episode 中按 `subjectPersonId` 抽取 persona signals、dialogue attitude signals、relationship memories、topic memories 和 evidence gaps。
10. Aggregator 按 `person_id` 聚合多个 signals，生成或更新每个人的 Persona Memory Document 与 profile version。
11. 对多 target lens，系统额外生成 shared patterns、difference patterns 和 cross-person interaction patterns，但不把多个 target 混成一个人格。
12. Verifier 检查所有 claims 是否有 evidence、是否过度推断、是否违反证据边界、是否出现身份混淆或第三方评价污染。
13. 用户进入 Persona Profile Page，查看单人画像、多目标共同/差异模式、证据、反证和不确定项。
14. 用户可以禁用错误 claim、提交 correction、补充证据、修改 speaker-person binding、或要求系统重新聚合。
15. 用户提出新问题，例如“按照张老师的判断方式，他会怎么看这个方案？”或“张老师和陈老师会分别怎么看？”
16. 系统基于当前 AnalysisLens 检索 active memory、relevant signals、relationship memory、topic memory 和 evidence gaps，生成 evidence-bounded answer。
17. 用户对回答进行 dislike 或 correction，系统生成 correction guidance 或 memory patch。
18. context person 后续被加入 target set 时，系统提示可基于历史 source documents 触发 backfill extraction。
19. 测试人员在 `/test` 查看导入、绑定、lens、抽取、聚合、检索、回答和评估全过程。

## 用户故事

1. 作为用户，我希望上传飞书 `.txt` 或 JSONL 对话，以便系统从真实行为证据中理解人物。
2. 作为用户，我希望系统先把飞书 `.txt` 转成标准 JSONL，以便后续处理稳定、可测试、可回溯。
3. 作为用户，我希望先确认每个 source speaker 是哪个人，而不是一开始就决定谁是 target 或 other。
4. 作为用户，我希望同一个人在不同文件中出现不同名字时，可以合并到同一个 Person，避免记忆分裂。
5. 作为用户，我希望一次选择一个或多个 target persons，分别查看他们的画像、共同模式和差异模式。
6. 作为用户，我希望今天只是上下文人物的人，明天也可以被加入 target set 并从历史对话中回填分析。
7. 作为用户，我希望系统告诉我导入质量如何，包括哪些消息无法解析、哪些时间戳有问题、哪些 reply_to 无法映射、哪些 speaker 可能重复。
8. 作为用户，我希望长对话被拆成清晰的 episode，以便我知道系统从哪些互动场景中抽取 persona。
9. 作为用户，我希望看到某个人的对话态度，例如直接程度、保留程度、安慰方式、冲突处理方式和边界感。
10. 作为用户，我希望系统能区分“稳定人格倾向”和“某次对话中的短期状态”。
11. 作为用户，我希望系统能区分“某人自己表现出的模式”和“别人对他的评价”。
12. 作为用户，我希望每个人物画像结论都能展开看到原话证据和反证。
13. 作为用户，我希望系统能说“证据不足”，并告诉我需要补充什么对话材料，而不是编造人格判断。
14. 作为用户，我希望能禁用或纠正错误的 persona claim，避免后续回答继续使用。
15. 作为用户，我希望在新场景中获得“基于此人判断模式的建议”，而不是让系统假装成这个人说话。
16. 作为测试人员，我希望查看每个 source speaker 到 Person 的绑定、每个 lens 的 target set、每个 persona signal 的 evidence refs、counter evidence、confidence、stability 和 verifier 结果。
17. 作为测试人员，我希望用 time-split evaluation 验证前期 persona 是否能解释后期对话中的真实行为。

## 本版本不写入交付承诺的内容

- 不承诺临床人格诊断。
- 不承诺标准化心理测评效度。
- 不承诺自动识别真实身份。
- 不承诺无用户确认的 speaker-person binding。
- 不承诺仅凭 LLM 自动合并 Person。
- 不承诺 persona claim 一定准确，只承诺 claim 可追溯、可纠错、可撤销。
- 不承诺模拟目标人物本人进行 unrestricted chat。
- 不承诺支持所有聊天平台导出格式。
- 不承诺图数据库、向量数据库或长期生产部署已完成。
- 不承诺基于模拟轨迹训练 LLM。
- 不承诺 Agentopia 式世界、位置、经济、职业、奖励系统的完整实现。

---

# 交付材料

## PRD 交付范围

本 PRD 面向下一阶段开发，目标交付为：

1. 飞书 `.txt` 与 JSONL 输入协议。
2. Canonical JSONL、canonical timeline 与 Import Quality Report。
3. Source Speaker Extraction。
4. Person Registry 与 Speaker Identity Binding。
5. Analysis Lens / Target Set Selection。
6. Episode Segmentation。
7. Persona Signal Extraction 与 Verifier。
8. Person-scoped Persona Memory Document 与 Profile Version。
9. Persona Profile 用户页面。
10. Persona-grounded Answer。
11. `/test` Persona Audit。
12. 基础 time-split evaluation。

## 产品演示/Demo 视频链接

待补充。

## 技术栈演示视频链接

待补充。

## 源代码仓库链接

待补充。

## 本地运行说明

沿用当前项目运行约定：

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

Persona extraction、verifier、profile aggregation、answer generation 依赖文本 LLM Provider：

```bash
TEXT_BASE_URL=
TEXT_ENDPOINT_ID=
TEXT_API_KEY=
```

当 provider 不可用时：

- 用户主流程应显示 `provider-unavailable`。
- 测试 fixture 可以显式使用 mock provider。
- 生产/演示 runtime 不得静默切换到硬编码 mock。

## 建议目录结构

```text
apps/api/
  routes/persona-import.ts
  routes/person-registry.ts
  routes/speaker-bindings.ts
  routes/analysis-lenses.ts
  routes/persona-episodes.ts
  routes/persona-signals.ts
  routes/persona-profile.ts
  routes/persona-answer.ts
  routes/persona-eval.ts

apps/web/
  workspace/import/
  workspace/person-registry/
  workspace/speaker-binding/
  workspace/analysis-lens/
  workspace/episode-review/
  workspace/persona-profile/
  workspace/persona-answer/
  test/persona-audit/

apps/worker/
  jobs/import-normalization.ts
  jobs/source-speaker-extraction.ts
  jobs/person-binding-suggestion.ts
  jobs/episode-segmentation.ts
  jobs/persona-extraction.ts
  jobs/profile-aggregation.ts
  jobs/person-merge-reaggregation.ts
  jobs/verifier.ts
  jobs/evaluation.ts

packages/ai/
  prompts/episode-segmentation.ts
  prompts/persona-signal-extraction.ts
  prompts/dialogue-attitude-extraction.ts
  prompts/relationship-memory-extraction.ts
  prompts/persona-profile-aggregation.ts
  prompts/persona-verifier.ts
  prompts/persona-grounded-answer.ts
  prompts/person-binding-suggestion.ts
  fixtures/persona-extraction/
  fixtures/time-split-eval/

packages/contracts/
  persona-import.ts
  timeline.ts
  source-speaker.ts
  person-registry.ts
  speaker-person-binding.ts
  analysis-lens.ts
  episode.ts
  persona-signal.ts
  persona-memory.ts
  persona-profile.ts
  persona-answer.ts
  persona-eval.ts

packages/db/
  schema/persona.ts
  repositories/person-registry-repository.ts
  repositories/persona-import-repository.ts
  repositories/persona-memory-repository.ts
  repositories/persona-eval-repository.ts

packages/persona-core/
  normalization/
  evidence/
  person-resolution/
  segmentation/
  persona-policy/
  memory-policy/
  answer-policy/
  eval-policy/

tests/
  unit/
  contract/
  integration/
  e2e/
  eval/
```

---

# 技术说明

## 系统架构

目标系统继续采用 TypeScript monorepo、前后端分离、shared contract、deterministic core + LLM provider 的架构。

```text
Next.js Web / Persona Profile / /test Persona Audit
        |
        v
Hono API routes
        |
        v
persona-core deterministic policies
        |
        v
AI provider request builders + structured output parser
        |
        v
contracts schemas + repository boundary
        |
        v
Drizzle schema / in-memory repository / Postgres repository
```

核心原则：

- 原始对话是事实源。
- JSONL 是唯一 canonical input format。
- Canonical timeline 是证据索引层。
- Source speaker 是源文件局部标签，不是人物身份。
- PersonEntity 是 workspace 内稳定人物实体。
- AnalysisLens 是当前分析视角，不是永久人物身份。
- Episode 是 persona 抽取的最小语境单元。
- Persona signal 是证据化观察，不是人格事实。
- Persona Memory Document 是长期记忆层，但不能覆盖原始证据。
- LLM 只生成候选结构化输出，最终是否写入由 schema、policy、verifier 和用户反馈决定。

## Persona 建模思想

本 PRD 将“一个人”建模为七层结构：

```text
Person Model
├── Person Entity
│   ├── person_id / display_name / aliases
│   ├── person_type
│   └── user-confirmed identity bindings
├── Identity Profile
│   ├── known context / role notes
│   └── user-provided assumptions
├── Stable Persona Signals
│   ├── communication style
│   ├── decision pattern
│   ├── value priority
│   └── conflict / repair style
├── Relationship Memories
│   ├── ownerPersonId -> counterpartPersonId
│   ├── person-specific attitude
│   ├── trust / closeness / role pattern
│   └── asymmetric relationship evidence
├── Topic Memories
│   ├── topic-specific stance
│   ├── recurring concern
│   └── preference / risk boundary
├── Dynamic Context Signals
│   ├── recent stress / fatigue / conflict
│   ├── short-term goal or transition
│   └── time-bounded state
└── Evidence Gaps
    ├── insufficient scenarios
    ├── missing counterexamples
    └── questions to ask next
```

与 Agentopia 的差异：

| Agentopia | 本项目 |
|---|---|
| 先生成 fictional persona，再让 agent 生活模拟。 | 从真实对话证据中归纳 persona。 |
| Profile、social relationships、dynamic states 共同构成人物。 | PersonEntity、identity profile、persona signals、relationship/topic memory、dynamic context 共同构成人物。 |
| 关系通过 inter-character memory 表示。 | 关系通过 `ownerPersonId -> counterpartPersonId` relationship memory 表示，支持单向和不对称关系。 |
| Memory files 由 agent 自主读写。 | Memory entries 由 LLM 生成候选 patch，但必须经过证据校验和用户审计。 |
| Yearly profile update 基于模拟经历。 | Profile version update 基于时间戳对话和新增证据。 |
| 目标是 long-term life simulation。 | 目标是 evidence-grounded persona extraction 与 judgment transfer。 |

## 核心数据模型

### SourceDocument

```ts
export type SourceDocument = {
  id: string;
  workspaceId: string;
  filename?: string;
  importFormat: "feishu_txt" | "jsonl";
  rawTextHash: string;
  canonicalJsonlHash?: string;
  createdAt: string;
  language?: string;
  parseStatus: "pending" | "parsed" | "warning" | "failed";
};
```

### CanonicalInputMessage

```ts
export type CanonicalInputMessage = {
  message_id: string;
  timestamp: string;
  speaker: string;
  text: string;
  reply_to: string[];
};
```

### CanonicalTimelineMessage

```ts
export type CanonicalTimelineMessage = {
  id: string;
  sourceDocumentId: string;
  sourceMessageId: string;
  orderIndex: number;
  timestamp: string;
  sourceSpeakerLabel: string;
  sourceSpeakerId: string;
  personId?: string;
  text: string;
  replyTo: string[];
  sourceSpan: {
    startOffset: number;
    endOffset: number;
    lineStart?: number;
    lineEnd?: number;
  };
  parseConfidence: number;
  threadId?: string;
  messageType: "user_message" | "system_message" | "attachment_marker" | "unknown";
};
```

### SourceSpeaker

```ts
export type SourceSpeaker = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  rawLabel: string;
  messageIds: string[];
  sampleMessageIds: string[];
  messageCount: number;
  detectedAliases?: string[];
  bindingStatus: "unbound" | "suggested" | "confirmed" | "ignored" | "unknown";
};
```

### PersonEntity

```ts
export type PersonEntity = {
  id: string;
  workspaceId: string;
  displayName: string;
  aliases: string[];
  personType: "self" | "known_person" | "unknown_person";
  notes?: string;
  status: "active" | "merged" | "deleted";
  mergedIntoPersonId?: string;
  createdAt: string;
  updatedAt: string;
};
```

### SpeakerPersonBinding

```ts
export type SpeakerPersonBinding = {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  personId?: string;
  bindingStatus: "suggested" | "confirmed" | "rejected" | "ignored" | "unknown";
  suggestionReason?: string;
  confidence?: number;
  confirmedByUser: boolean;
  confirmedAt?: string;
  createdAt: string;
};
```

### AnalysisLens

```ts
export type AnalysisLens = {
  id: string;
  workspaceId: string;
  name: string;
  lensType:
    | "single_person"
    | "multi_target"
    | "self_reflection"
    | "compare_people"
    | "relationship_analysis"
    | "team_persona_map";
  selfPersonId?: string;
  targetPersonIds: string[];
  contextPersonIds: string[];
  excludedPersonIds: string[];
  sourceDocumentIds: string[];
  createdAt: string;
  updatedAt: string;
};
```

### PersonDocumentExtractionStatus

```ts
export type PersonDocumentExtractionStatus = {
  id: string;
  workspaceId: string;
  personId: string;
  sourceDocumentId: string;
  extractionStatus: "not_requested" | "queued" | "extracted" | "skipped" | "failed";
  lastExtractionRunId?: string;
  createdAt: string;
  updatedAt: string;
};
```

### PersonMergeDecision

```ts
export type PersonMergeDecision = {
  id: string;
  workspaceId: string;
  fromPersonId: string;
  intoPersonId: string;
  decidedByUser: boolean;
  reason?: string;
  migratedBindingIds: string[];
  newMemoryDocumentVersionIds: string[];
  createdAt: string;
};
```

### Episode

```ts
export type Episode = {
  id: string;
  workspaceId: string;
  sourceDocumentIds: string[];
  analysisLensId?: string;
  timeRange: {
    start: string;
    end: string;
  };
  participantPersonIds: string[];
  participantSourceSpeakerIds: string[];
  topic: string;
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
  messageIds: string[];
  summary: string;
  segmentationConfidence: number;
  userReviewStatus: "unreviewed" | "confirmed" | "edited" | "excluded";
};
```

### PersonaSignal

```ts
export type PersonaSignal = {
  id: string;
  workspaceId: string;
  subjectPersonId: string;
  analysisLensId?: string;
  episodeIds: string[];
  dimension:
    | "communication_style"
    | "dialogue_attitude"
    | "decision_pattern"
    | "conflict_style"
    | "repair_style"
    | "relationship_attitude"
    | "value_priority"
    | "topic_preference"
    | "memory_usage"
    | "dynamic_state";
  claim: string;
  observationType: "direct_observation" | "inferred_pattern" | "user_provided_assumption" | "third_party_report";
  confidence: number;
  stability: "single_event" | "recurring" | "stable" | "uncertain";
  timeScope: "single_event" | "recent" | "long_term" | "historical";
  evidenceRefs: EvidenceRef[];
  counterEvidenceRefs: EvidenceRef[];
  lastObservedAt: string;
  reviewStatus: "active" | "disabled" | "deferred" | "needs_more_evidence";
};
```

### DialogueAttitudeSignal

```ts
export type DialogueAttitudeSignal = {
  id: string;
  personaSignalId: string;
  personId: string;
  attitudeDimension:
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
  level: "low" | "medium" | "high" | "mixed" | "unknown";
  claim: string;
  evidenceRefs: EvidenceRef[];
  counterEvidenceRefs: EvidenceRef[];
  confidence: number;
};
```

### RelationshipMemoryEntry

```ts
export type RelationshipMemoryEntry = {
  id: string;
  workspaceId: string;
  ownerPersonId: string;
  counterpartPersonId: string;
  claim: string;
  relationshipAspect:
    | "trust"
    | "closeness"
    | "respect"
    | "affection"
    | "conflict"
    | "collaboration"
    | "dependency"
    | "boundary"
    | "role_pattern"
    | "other";
  supportType: "direct_interaction" | "speaker_attitude" | "third_party_report" | "inferred_pattern";
  sourceRefs: EvidenceRef[];
  confidence: number;
  salience: number;
  status: "active" | "disabled" | "superseded" | "candidate";
  validFrom?: string;
  validTo?: string;
  createdFromEpisodeIds: string[];
  createdAt: string;
  updatedAt: string;
};
```

### MemoryEntry

```ts
export type MemoryEntry = {
  id: string;
  workspaceId: string;
  ownerPersonId: string;
  memoryType:
    | "episodic"
    | "semantic_persona"
    | "relationship"
    | "topic"
    | "preference"
    | "communication_pattern"
    | "decision_pattern"
    | "dynamic_context"
    | "evidence_gap";
  subject?: string;
  relatedPersonIds?: string[];
  claim: string;
  sourceRefs: EvidenceRef[];
  confidence: number;
  salience: number;
  status: "active" | "disabled" | "superseded" | "candidate" | "invalid";
  validFrom?: string;
  validTo?: string;
  createdFromEpisodeIds: string[];
  embeddingText?: string;
  graphHints?: string[];
  createdAt: string;
  updatedAt: string;
};
```

### PersonaMemoryDocument

```ts
export type PersonaMemoryDocument = {
  id: string;
  workspaceId: string;
  personId: string;
  version: number;
  sections: {
    general: MemoryEntry[];
    dialogueAttitude: MemoryEntry[];
    decisionPatterns: MemoryEntry[];
    relationships: Record<string, RelationshipMemoryEntry[]>;
    topics: Record<string, MemoryEntry[]>;
    dynamicContext: MemoryEntry[];
    evidenceGaps: MemoryEntry[];
  };
  sourceDocumentIds: string[];
  sourceBindingIds: string[];
  generatedAt: string;
  verifierStatus: "pass" | "warning" | "failed";
};
```

### LensProfileVersion

```ts
export type LensProfileVersion = {
  id: string;
  workspaceId: string;
  analysisLensId: string;
  version: number;
  timeWindow: {
    start: string;
    end: string;
  };
  individualProfileVersionIds: string[];
  sharedPatterns: PersonaSignal[];
  differencePatterns: PersonaSignal[];
  relationshipPatterns: RelationshipMemoryEntry[];
  uncertainty: EvidenceGap[];
  sourceRefs: EvidenceRef[];
  generatedAt: string;
};
```

### PersonaProfileVersion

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
  profileSummary: string;
  stableTraits: PersonaSignal[];
  dialogueAttitudes: DialogueAttitudeSignal[];
  decisionPatterns: PersonaSignal[];
  relationshipHighlights: RelationshipMemoryEntry[];
  topicHighlights: MemoryEntry[];
  uncertainty: EvidenceGap[];
  sourceRefs: EvidenceRef[];
  generatedAt: string;
};
```

### EvidenceRef

```ts
export type EvidenceRef = {
  sourceDocumentId: string;
  messageId?: string;
  episodeId?: string;
  personId?: string;
  sourceSpan: {
    startOffset: number;
    endOffset: number;
    lineStart?: number;
    lineEnd?: number;
  };
  quote?: string;
  supportKind:
    | "direct_quote"
    | "behavioral_pattern"
    | "recurring_event"
    | "counter_evidence"
    | "third_party_report";
};
```

### EvidenceGap

```ts
export type EvidenceGap = {
  id: string;
  workspaceId: string;
  personId?: string;
  analysisLensId?: string;
  questionOrClaim: string;
  missingEvidenceType:
    | "no_relevant_episode"
    | "single_episode_only"
    | "contradictory_evidence"
    | "missing_recent_context"
    | "missing_relationship_context"
    | "missing_topic_context"
    | "missing_person_binding"
    | "ambiguous_person_identity";
  suggestedFollowups: string[];
  status: "open" | "resolved" | "ignored";
  createdAt: string;
};
```

## AI 能力使用方式

| 模块 | 输入 | 输出 | 关键边界 |
|---|---|---|---|
| Dialogue Parser Assist | raw text、格式提示 | parse warnings、format hints | 不覆盖 deterministic parser 结果，只辅助解释问题。 |
| Person Binding Suggestion Prompt | source speaker samples、person registry aliases | suggested bindings | 只能生成建议，不能自动确认或合并人物。 |
| Episode Segmentation Prompt | canonical messages、confirmed person bindings、analysis lens | episode candidates | 不得引入原文没有的事实。 |
| Persona Signal Extraction Prompt | episode、messages、subject person | persona signal candidates | 每条 signal 必须有 evidenceRefs。 |
| Dialogue Attitude Extraction Prompt | episode、speaker turns、subject person | attitude dimensions | 不输出绝对人格标签。 |
| Relationship Memory Extraction Prompt | 两人互动 episode、历史 relationship memory | relationship memory patch | 使用 `ownerPersonId -> counterpartPersonId`，支持单向和不对称关系。 |
| Topic Memory Extraction Prompt | topic episodes | topic memory patch | 区分长期主题偏好和单次表达。 |
| Persona Aggregator Prompt | signals、counter evidence、active memory | profile version candidate | 聚合时必须保留不确定项。 |
| Lens Aggregator Prompt | 多 target profiles、signals、relationship memories | shared/difference patterns | 不把多个人合成一个混合人格。 |
| Persona Verifier Prompt | candidate claims、evidence refs、bindings | pass/warning/reject | 检查无证据 claim、过度推断、身份混淆、第三方评价污染、冒充风险。 |
| Persona-grounded Answer Prompt | user question、analysis lens、active memory、relevant evidence | answer | 回答必须区分证据、推测和边界。 |
| Correction Guidance Prompt | user correction、affected claims、affected bindings | correction guidance / memory patch | 不直接改原始证据。 |

## Persona-grounded Answer 模式

| 模式 | 触发条件 | 输出说明 |
|---|---|---|
| `direct` | 有明确证据支持目标人物在相似场景中的表达或判断。 | 直接给出基于证据的判断迁移。 |
| `applied` | 有相似模式，但当前场景需要迁移。 | 说明可迁移模式、适用边界和需要补充的信息。 |
| `bounded` | 有部分证据，但不足以得出强结论。 | 给出有限建议，并明确不确定项。 |
| `no_answer` | 缺少关键证据、证据冲突严重、或人物身份未确认。 | 不做人格判断，生成 evidence gap 和追问建议。 |

回答禁忌：

- 不写“TA 一定会……”。
- 不假装成目标人物本人说话。
- 不使用没有 source refs 的 memory entry。
- 不使用未确认 person binding 生成强结论。
- 不把用户自评、目标声明或一次性表达当作稳定人格事实。
- 不把第三方评价直接写成被评价者的人格事实。
- 不隐藏证据不足。

---

# 关键工程难点与方案

## 难点一：source speaker、人物身份和分析角色容易混淆

解决方案：

- 先生成 speaker-neutral timeline。
- source speaker 只表示源文件里的原始说话人标签。
- 用户将 source speaker 绑定到稳定 `PersonEntity`。
- `target_person` 只存在于 `AnalysisLens.targetPersonIds` 中，不作为 speaker binding 结果。
- `/test` 显示 source speaker、binding suggestion、confirmed person、lens membership 和未绑定风险。

## 难点二：多 target 与跨文件记忆合并容易混乱

解决方案：

- Memory 永远按 `person_id` 合并，不按 source speaker label 或 target role 合并。
- 同一人物在多个文件中出现时，只要 source speakers 绑定到同一 `PersonEntity`，就合并进入同一个 Persona Memory Document。
- 多 target lens 只生成 shared/difference/cross-person patterns，不创建混合人格 memory。
- context person 可以后续加入 target set，并触发 backfill extraction。

## 难点三：系统可能错误合并或拆分人物

解决方案：

- P0 只允许 alias-based suggestion，用户确认后才写入 binding。
- 高风险合并必须人工确认。
- P1 提供 Person Merge / Split。
- Person merge 保留 audit log、source binding history、旧 memory versions 和 conflicting evidence。
- merge 后重新聚合，而不是简单拼接 summary。

## 难点四：LLM 容易从一句话过度推断人格

解决方案：

- 单次 episode 只能生成 `single_event` 或 `uncertain` signal。
- 稳定 trait 必须来自多个 episode 或多个时间段。
- 每个 claim 必须有 evidenceRefs。
- Aggregator 必须处理 counterEvidenceRefs。
- Verifier 拦截 unsupported claim、label jump、clinical claim。

## 难点五：第三方评价会污染被评价者 persona

解决方案：

- `Alice 说 Bob 靠谱` 默认证明 Alice 对 Bob 的看法，不直接证明 Bob 客观靠谱。
- 第三方评价进入 `RelationshipMemoryEntry`，supportType = `third_party_report` 或 `speaker_attitude`。
- 被评价者 persona 只有在存在直接行为证据或多方独立证据时，才可以形成低置信或中置信候选 signal。
- Verifier 检查 third-party claim 是否错误写入 subject persona。

## 难点六：关系是主观且不对称的

解决方案：

- 不设计全局关系标签。
- 每个 person 维护自己的 relationship memory。
- 支持 A 对 B 的记忆和 B 对 A 的记忆不一致。
- Profile 页面显示“系统观察到的关系模式”，而不是“客观关系事实”。

## 难点七：长期记忆会膨胀，检索上下文会变重

解决方案：

- Memory entry 分 type、topic、relationship、salience 和 status。
- Answer 时只检索和当前 AnalysisLens、当前问题相关的 active memory。
- 长期 memory 与原始 timeline 分离存储。
- Memory patch 通过 read-before-write 等价策略：更新前必须读取当前 active memory。
- 支持 memory supersede，而不是直接覆盖旧条目。

## 难点八：persona 会随时间变化，但不能乱变

解决方案：

- Profile version 绑定 timeWindow。
- Stable signals 与 dynamic context signals 分开。
- 近期状态只影响当前 answer，不默认写入长期 persona。
- Profile update 必须引用新增 evidence。
- 年度/阶段性 profile diff 必须展示“新增、减弱、反证、过期”。

## 难点九：普通用户需要简单可信，测试人员需要完整审计

解决方案：

- 用户页面显示 profile summary、evidence drawer、disable/correct。
- `/test` 页面显示 source speaker、person binding、analysis lens、episode、signal、memory、verifier、eval 的完整内部结构。
- 普通用户看到“人物—结论—证据—不确定”，测试人员看到“schema—policy—trace”。

## 难点十：真实对话涉及隐私和同意

解决方案：

- 导入前显示数据权利提示。
- Workspace 级别支持删除 source document。
- 删除 source document 后，依赖该 source 的 memory entry 进入 invalid 或 disabled 状态。
- 支持 profile 导出和 memory 导出。
- 支持 PII 标记和手动脱敏。

---

# 测试说明

## 测试分层

| 测试层级 | 覆盖内容 |
|---|---|
| Unit | Feishu parser、JSONL parser、reply_to validation、speaker-neutral normalization、source speaker extraction、person registry policy、speaker-person binding policy、analysis lens policy、source span、episode policy、answer mode policy、evidence gap policy、memory patch validation。 |
| Contract | SourceDocument、CanonicalInputMessage、CanonicalTimelineMessage、SourceSpeaker、PersonEntity、SpeakerPersonBinding、AnalysisLens、Episode、PersonaSignal、RelationshipMemoryEntry、MemoryEntry、PersonaProfileVersion、LensProfileVersion、PersonaGroundedAnswer、EvaluationRun schema。 |
| Integration | import → timeline → source speaker → person binding → lens → episode → signal → memory → profile → answer 全链路 API。 |
| E2E | 用户上传对话、查看导入质量、绑定 source speaker 到 Person、创建 target set、查看 profile、展开证据、禁用 claim、提交新问题、提交反馈。 |
| Audit Tests | `/test` 页面能显示 source speakers、person registry、bindings、lenses、episode、signal、memory、profile、verifier 和 eval trace。 |
| Provider Boundary Tests | Provider 缺失时显式 provider-unavailable，不静默 mock。 |
| Eval Tests | time-split persona extraction 与后期对话预测评估。 |

## 推荐验证命令

```bash
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm test:eval
```

## 关键验收标准

### 导入验收

- 同一个文件重复导入结果一致。
- 每条 canonical message 都能回溯到 source span。
- timestamp 乱序、缺失、重复 speaker、低置信 parser、reply_to 无法映射都产生 warning。
- 绑定前不生成正式 persona profile。

### Person Registry 验收

- 每个 workspace 至少可以创建、编辑、禁用 PersonEntity。
- 每个 source speaker 可以绑定到已有 Person 或创建新 Person。
- 系统建议绑定时必须展示依据，例如 alias match 或历史确认记录。
- 绑定建议不等于确认结果。
- 同一个 person 跨文件出现时，可以通过别名与用户确认聚合。
- unknown 和 ignored speaker 不进入正式 persona extraction。

### Analysis Lens 验收

- 用户可以创建 single-person lens 与 multi-target lens。
- targetPersonIds 支持多个 person。
- contextPersonIds 保留但不作为本轮目标输出。
- 被加入 target set 的 context person 可以触发 backfill extraction。
- 删除或禁用 person 后，相关 lens 必须提示失效或要求修复。

### Episode 验收

- 每个 episode 必须有 message id 范围和 time range。
- Episode participantPersonIds 来自 confirmed bindings。
- Episode summary 不引入原文没有的事实。
- 用户可以合并、拆分、排除 episode。
- Persona signal 必须引用 episode 或 message evidence。

### Persona Signal 验收

- 每条 signal 至少一个 evidence ref。
- 低证据 signal 标记为 `uncertain` 或 `single_event`。
- 有反证时 confidence 下降。
- 不从用户 assumption 直接生成 memory fact。
- 不从第三方评价直接生成被评价者 stable trait。
- 不输出临床诊断或绝对人格结论。

### Memory 验收

- 每个 memory entry 必须有 source refs。
- Memory patch 必须通过 schema validation 和 source-link validation。
- Memory entry 必须归属到 ownerPersonId。
- Relationship memory 必须同时记录 ownerPersonId 与 counterpartPersonId。
- 用户可以禁用 memory entry。
- Answer 只能使用 active memory。
- 删除 source document 后，相关 memory entry 必须失效或提示风险。

### Persona Profile 验收

- Profile 页面至少包含：稳定表达方式、判断模式、关系处理方式、价值优先级、系统记住了什么、证据缺口。
- 每个 profile claim 都可以展开 evidence drawer。
- Profile 不显示为绝对人格诊断。
- Profile version 可以说明时间范围。
- 多 target lens profile 必须区分 individual profile、shared pattern、difference pattern，不允许合成一个混合人格。

### Answer 验收

- Answer 必须输出 mode：`direct`、`applied`、`bounded` 或 `no_answer`。
- Answer 必须区分证据支持、迁移推测和不确定项。
- 证据不足或人物身份未确认时触发 evidence gap。
- 不允许冒充目标人物本人。
- 多 target answer 必须逐人区分，或明确说明共同模式与差异模式。

### Evaluation 验收

- 支持以 timestamp 切分 train/test 时间段。
- 支持评估 evidence coverage、unsupported claim rate、temporal generalization、memory precision、counter evidence recall、answer boundedness。
- 支持评估 person binding error 对 persona extraction 的影响。
- `/test` 能查看 eval 输入、输出、评分和失败样例。

---

# 指标设计

## 产品指标

| 指标 | 定义 | 目标 |
|---|---|---|
| Import Success Rate | 成功解析并生成 timeline 的导入比例 | MVP ≥ 90% 标准格式样例 |
| Person Binding Completion Rate | 用户完成 source speaker 到 Person 的绑定比例 | MVP ≥ 80% |
| Target Set Creation Rate | 用户完成 AnalysisLens 创建并选择 target set 的比例 | MVP ≥ 75% |
| Profile Claim Evidence Coverage | profile claim 中带有效 evidence refs 的比例 | 100% |
| User Correction Rate | 用户禁用或纠正 claim 的比例 | 用于监控抽取质量，不设越低越好 |
| Binding Correction Rate | 用户修改系统建议 binding 的比例 | 用于监控 identity suggestion 质量 |
| Answer Boundedness Rate | 证据不足时触发 bounded/no_answer 的比例 | 人工抽检合格 |
| Evidence Drawer Open Rate | 用户查看证据的比例 | 用于判断信任需求 |

## 质量指标

| 指标 | 定义 |
|---|---|
| Unsupported Claim Rate | 没有证据支持的人格 claim 比例。 |
| Overgeneralization Rate | 从单个 episode 推断稳定人格的比例。 |
| Person Binding Error Rate | source speaker 被绑定到错误 Person 的比例。 |
| Third-party Contamination Rate | 第三方评价被错误写入被评价者 stable persona 的比例。 |
| Counter Evidence Recall | 系统是否能保留并展示反证。 |
| Memory Precision | 检索出的 memory 是否与当前问题和当前 lens 相关。 |
| Temporal Generalization | 前期 persona 是否能解释后期对话行为。 |
| Correction Effectiveness | 用户纠错后，类似错误是否减少。 |

---

# Roadmap

## Phase 0：产品边界与 schema 定稿，1 周

目标：明确系统从“人格测评/迁移回答”升级为“对话证据驱动 persona memory”，并完成 person registry 相关 schema 修订。

交付：

- 本 PRD v2。
- 输入格式协议。
- PersonEntity、SourceSpeaker、SpeakerPersonBinding、AnalysisLens、PersonaSignal、Episode、MemoryEntry、PersonaProfileVersion 合同草案。
- 不做 clinical diagnosis、不做 unrestricted impersonation、不自动识别真实身份的产品声明。

## Phase 1：输入协议、Person Registry 与 Binding，1–2 周

目标：稳定接收飞书 `.txt` 与 JSONL，并建立 source speaker 到 Person 的身份绑定流程。

交付：

- Feishu `.txt` parser。
- JSONL parser。
- canonical timeline。
- source span 和 parse confidence。
- SourceSpeaker extraction。
- Person Registry UI。
- Speaker Identity Binding UI。
- Import Quality Report UI。

验收：

- 飞书 `.txt` 和 JSONL 可稳定导入。
- 低质量导入有明确 warning。
- 用户能将 source speaker 绑定到已有 Person 或新建 Person。
- 绑定前不进入 persona extraction。

## Phase 2：Analysis Lens 与 Episode Segmentation，1–2 周

目标：用户能够选择一个或多个 target persons，并把长对话切成可分析互动单元。

交付：

- AnalysisLens schema。
- Target Set Selection UI。
- episode detector。
- interaction type classifier。
- episode summary。
- episode review UI。
- `/test` source speaker / binding / lens / episode audit。

验收：

- 支持 single target 与 multi target lens。
- 每个 episode 有 message ids、time range 和 participantPersonIds。
- 用户可合并、拆分、排除 episode。
- Episode summary 不引入原文不存在的信息。

## Phase 3：Persona Signal Extraction，2–3 周

目标：按 person_id 抽取对话态度、判断模式、关系记忆和主题记忆。

交付：

- dialogue attitude extractor。
- decision pattern extractor。
- relationship memory extractor。
- topic memory extractor。
- counter evidence extractor。
- confidence/stability policy。
- third-party contamination policy。
- persona signal audit table。

验收：

- 每条 signal 有 evidence refs。
- 单次证据不生成 stable trait。
- 第三方评价不直接污染被评价者 persona。
- 有反证时 profile 展示不确定或 mixed。

## Phase 4：Person-scoped Persona Memory Document，2 周

目标：把 signal 聚合为按 person_id 管理、可检索、可更新、可撤销的长期记忆。

交付：

- memory entry schema。
- relationship memory schema。
- memory patch schema。
- memory document sections。
- active/disabled/superseded/invalid 状态。
- source-link validation。
- person-scoped memory consolidation。
- P1 准备：person merge re-aggregation job 边界。

验收：

- Memory entry 全部可追溯到证据。
- 同一 Person 跨文件 evidence 自动聚合。
- 更新不直接覆盖旧记忆。
- 用户可禁用错误 memory。

## Phase 5：Persona Profile Page 与 Persona-grounded Answer，2–3 周

目标：让用户能理解单人 persona、多 target 共同/差异模式，并能在新问题中使用它。

交付：

- Persona Profile Page。
- Lens Profile Page。
- Evidence Drawer。
- evidence gap display。
- persona-grounded answer API。
- multi-target answer mode。
- answer feedback UI。

验收：

- 用户能看到结论、证据、反证、不确定项。
- 多 target profile 不混合人格。
- Answer 有 mode 和 evidence boundary。
- 证据不足时生成追问，而不是强答。

## Phase 6：Verifier 与 Evaluation Console，2–4 周

目标：建立质量评估和审计闭环。

交付：

- persona verifier。
- unsupported claim detector。
- overgeneralization detector。
- identity confusion detector。
- third-party contamination detector。
- time-split evaluation。
- `/test` evaluation console。

验收：

- 可查看失败样例。
- 可统计 evidence coverage、unsupported claim rate、person binding error、temporal generalization。
- 可用于回归测试。

## Phase 7：Person Merge / Backfill / 隐私删除，2–3 周

目标：完善真实使用中的人物合并、历史回填和数据治理。

交付：

- Person merge UI。
- Person merge audit log。
- merge 后 memory re-aggregation。
- context person → target person backfill extraction。
- source document 删除。
- derived memory 失效策略。
- workspace export。
- memory export。
- PII 标记。
- consent reminder。

验收：

- 误建重复 Person 后可以合并。
- 合并不丢失 evidence refs。
- 被提升为 target 的 context person 可以从历史数据回填。
- 删除原始证据后，依赖该证据的 claim 不再作为 active memory 使用。
- 用户可导出系统记住的内容。

## Phase 8：后置研究方向

目标：在核心 evidence pipeline 稳定后探索 Agentopia-inspired 功能。

可选方向：

- 2–3 个 persona 的小型场景模拟。
- persona 对话策略对比。
- relationship map 可视化。
- embedding retrieval。
- graph memory。
- 用 eval 数据做微调或偏好优化。

---

# 风险与缓解

| 风险 | 表现 | 缓解 |
|---|---|---|
| 过度推断 | 从一句话推出稳定人格 | confidence/stability policy + verifier + counter evidence。 |
| 证据污染 | 用户 assumption 被写成事实 | assumption 与 evidence 分表，MemoryEntry 禁止只引用 assumption。 |
| 身份混淆 | source speaker 绑定到错误 Person | Person Registry、binding suggestion 仅作建议、用户确认、binding audit、correction。 |
| 多目标混合 | 多个 target 被聚合成一个人格 | Memory 按 person_id 聚合，lens 只生成 shared/difference patterns。 |
| 第三方评价污染 | Alice 评价 Bob 的话被写成 Bob 的稳定人格 | third-party supportType、relationship memory isolation、verifier。 |
| 冒充风险 | 系统像目标人物本人说话 | Answer policy 禁止 first-person impersonation。 |
| 隐私风险 | 上传未经同意的真实对话 | 导入前 consent reminder，支持删除与导出。 |
| 长上下文成本 | memory 越来越大 | 分层 memory、active retrieval、salience、supersede。 |
| 用户不理解内部结构 | profile 太技术化 | 普通页面展示简明画像，审计细节放 `/test`。 |
| LLM 输出不稳定 | schema 不合规、claim 漂移 | structured output parser、contract tests、provider boundary tests。 |

---

# 结果说明

完成本 PRD v2 所定义的下一阶段后，项目应从当前的 Judgment Transfer Console MVP 发展为一条完整的 Dialogue-to-Persona 链路，并解决多人物、多文件、跨别名的记忆合并问题：

- 用户可以导入飞书 `.txt` 或 JSONL 格式、带时间戳的真实对话。
- 系统可以生成 canonical JSONL、speaker-neutral timeline 和导入质量报告。
- 用户可以将 source speaker 绑定到 workspace 内稳定的 PersonEntity。
- 用户可以创建单人或多人 AnalysisLens，选择一个或多个 target persons。
- 系统可以将长对话切分为 episode。
- 系统可以按 person_id 抽取对话态度、判断模式、关系记忆、主题记忆和证据缺口。
- 系统可以生成 Person-scoped Persona Memory Document 和 Persona Profile。
- 多文件中同一人物的记忆通过 confirmed speaker-person binding 自动合并。
- 多 target lens 可以展示共同模式和差异模式，但不会把多个人混成一个人格。
- 每个 persona 结论都能展开证据、反证和不确定项。
- 用户可以基于 persona memory 提出新问题，并获得 evidence-bounded answer。
- 用户可以纠错、禁用、修改绑定和补充证据。
- 测试人员可以通过 `/test` 审计导入、绑定、lens、抽取、聚合、记忆、回答和评估全过程。

最终产品定位应保持清晰：

> 系统不是判断“这个人到底是什么人格”，也不是把某个 source speaker 直接标成 target/self/other。  
> 系统是基于带时间戳的真实对话，把 source speakers 绑定到稳定人物实体，再构建可追溯、可更新、可调用、可纠错的人物 persona memory。
