# 项目提交文档

> 反向 PRD 版本：2026-06-25  
> 来源边界：仅根据当前 `person-agent` TypeScript 项目中已经存在的代码、合同、测试、运行文档和本地演示页面整理。旧项目内容不纳入本文件。未具备当前实现证据的能力不写成交付内容。

# 基础信息

## 提效形式

全栈 Web 应用与证据驱动 AI 工作流。

当前项目是一个面向人格学习与人格测评方向的 **Persona Agent** 重启实现。已落地的主干能力集中在 **Judgment Transfer Console**：用户导入真实对话，系统生成 speaker-neutral timeline，用户绑定说话人角色，查看基于证据的学习模式，并在有健康 LLM Provider 配置时生成带证据边界的迁移回答。

项目的更大产品方向是 **Evidence-grounded Personality Lab**。其中“测自己”的 MBTI/OCEAN 个性化简答题流程目前已有 PRD、合同测试与 fixture 资产，但尚未作为完整用户前端流程交付，因此本提交文档只把它列为当前测试资产与后续扩展方向，不把它写入核心交付功能。

## 项目名称

**Persona Agent：Evidence-grounded Personality Lab / Judgment Transfer Console MVP**

# 功能说明

## 当前核心功能清单

| 优先级 | 功能模块 | 当前实现说明 |
| --- | --- | --- |
| P0 | Workspace 创建与人格方向声明 | 支持创建学习空间，填写展示名、主要回复语言、人格维度抽取集合，并录入自我/目标对象 MBTI、OCEAN 或自由文本倾向。系统把这些内容标记为 `user_provided_assumption`，不允许覆盖证据。 |
| P0 | 文本导入与 speaker-neutral normalization | 支持 `.txt` 文本导入和粘贴，当前解析器覆盖微信风格、飞书风格、会议转写风格和未知文本。解析结果保留消息顺序、原始 speaker label、source text、source span、timestamp 与 parse confidence，并在绑定前不分配 `ideal_role`、`user`、`others`。 |
| P0 | Speaker binding | 用户必须把 source speaker 绑定到 `ideal_role` 与 `user`，其他说话人可标为 `others`。绑定完成前，后续迁移回答不应作为可用主流程。 |
| P0 | Learned pattern summary | 绑定后，标准用户前端展示简化后的学习模式摘要。用户可以展开 evidence drawer 查看支持证据，也可以禁用明显错误的模式。 |
| P0 | `/test` 态度卡片审计 | 测试前端提供 attitude card 表格，可查看 claim、category、support kind、confidence、review status 和 evidence spans，并支持 edit、disable、defer 等审计操作。 |
| P0 | Transfer answer | 用户可以提交新问题。系统基于已审查卡片、evidence spans、active memory entries 和 personality signals 构造迁移回答输入；回答模式包含 `direct`、`applied`、`bounded`、`no_answer`。当 `.env.local` 没有健康 `TEXT_*` provider 配置时，用户界面明确显示 `provider-unavailable`，不静默使用硬编码 mock。 |
| P0 | Dislike feedback 与 correction guidance | 支持针对回答提交 dislike feedback，保存反馈类型、用户补充说明、回答上下文、使用的卡片和证据引用，并转为可撤销的 correction guidance。 |
| P0 | Evidence gap | 当问题证据不足时，系统有 evidence gap 合同、记录策略和审计接口，避免把“缺证据”误写成人格事实。 |
| P0 | Memory Document 边界 | 已定义 Memory Document、Memory Entry、Memory Patch、Memory Patch Application 和 no-op MemoryIndexer 边界。Memory entry 必须有 source refs，Memory Patch 需通过 schema 校验后才可成为活跃长期记忆。 |
| P0 | Personality memory extraction 合同 | 已支持 personality dimension set、personality extraction run、personality signal、orientation snapshot、dimension graph hints 等合同和内存仓储。人格信号必须引用 evidence spans，不能只从用户自评或目标声明生成 memory fact。 |
| P1 | AI input 管理 | LLM-facing prompt builder、structured output provider、demo fixture、eval fixture 集中在 AI package 中，生产/演示路径禁止使用硬编码 mock provider 作为交付能力。 |
| P1 | Self-assessment 合同测试资产 | 已有自我测评 fixture：聊天片段、9 道 MBTI/OCEAN 个性化简答题、用户答案、answer-derived signals、最终 MBTI/OCEAN 画像、证据与反证。当前仅作为合同测试资产，不作为已完成用户流程。 |

## 当前端到端使用流程

1. 用户进入 workspace 创建页，填写展示名、语言、人格维度抽取集合，以及可选的自我/目标对象倾向说明。
2. 用户进入 workspace flow，导入或粘贴 `.txt` 对话，并选择导入格式。
3. 系统执行 speaker-neutral normalization，展示 timeline review、source speakers 与 parse warnings。
4. 用户进入绑定步骤，把 source speakers 映射为 `ideal_role`、`user`、`others`。
5. 系统展示 learned pattern summary，用户可展开查看 evidence，或禁用错误模式。
6. 用户提出迁移问题；如果 API runtime 中有健康 `TEXT_BASE_URL`、`TEXT_ENDPOINT_ID`、`TEXT_API_KEY`，系统使用配置的 provider 生成回答；否则前端显示 `provider-unavailable`。
7. 用户可对回答提交反馈，系统保存 feedback event 与 correction guidance。
8. 测试人员可通过 `/test/workspaces/:workspaceId` 查看 attitude card、evidence span、card review transition 等审计信息。

## 当前用户故事

1. 作为用户，我希望创建一个人格学习 workspace，并声明自己的学习方向，以便系统知道我想从谁身上学习什么，但不把我的声明当作事实证据。
2. 作为用户，我希望导入真实聊天或访谈文本，以便系统基于真实对话而不是抽象 prompt 做学习和迁移。
3. 作为用户，我希望在系统分析前确认说话人角色，以免系统把导师、我本人和其他人混在一起。
4. 作为用户，我希望看到简洁的 learned pattern summary，而不是被迫审查所有内部态度卡片。
5. 作为用户，我希望能展开查看某个学习模式背后的原话证据，以便判断这个模式是否可信。
6. 作为用户，我希望能禁用明显错误的学习模式，以免后续回答继续使用它。
7. 作为用户，我希望向系统提出一个新问题，并得到带证据边界的建议，而不是得到人格扮演式回答。
8. 作为用户，我希望当证据不足时系统明确说不够，而不是编造目标对象会怎么做。
9. 作为用户，我希望能像 ChatGPT dislike 一样反馈错误回答，以便系统把纠错沉淀到后续回答中。
10. 作为测试人员，我希望在 `/test` 查看 attitude cards、evidence spans、review transitions 和 Memory Document 边界，以便审计系统是否遵守证据优先。

## 当前不写入交付承诺的内容

- 不承诺临床人格诊断。
- 不承诺心理测量学意义上的标准化量表效度。
- 不承诺已经完成“测自己”的完整前端工作流、answer scoring 和 profile result 展示。
- 不承诺 Qdrant、Neo4j 或 Graphiti 已接入；当前只保留 MemoryIndexer 边界和 `embeddingText` / `graphHints` 字段。
- 不承诺所有 runtime 数据已通过真实 Postgres repository 持久化；当前已有 Drizzle schema 和 in-memory repository，数据库 client 仍处于 restart boundary。
- 不承诺完整 BullMQ worker 消费链路已生产化；当前 worker 提供队列注册和 dispatcher 边界。
- 不承诺公网常驻部署或演示视频链接。

# 交付材料

## 产品演示/Demo 视频链接



## 技术栈演示视频链接



## 源代码仓库链接



## 本地运行说明

### 依赖环境

- Node.js `>=25`
- pnpm `10.14.0`
- Docker / Docker Compose
- 本仓库自有 PostgreSQL 与 Redis 服务

### 启动依赖服务

在项目根目录启动本项目自己的数据库和队列依赖：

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

如果本地 `3000` 已被占用，项目协作约定中可使用 `3100` 作为 Web 端口。

### Provider 配置

迁移回答依赖文本 LLM Provider。API runtime 从根目录 `.env.local` 读取：

```bash
TEXT_BASE_URL=
TEXT_ENDPOINT_ID=
TEXT_API_KEY=
```

当这些配置健康时，provider-backed E2E 必须使用真实提供的接口。当配置缺失或不可用时，provider-backed 流程必须显式返回或跳过 `provider-unavailable`，不得静默切换到硬编码 mock。

## 目录结构

```text
apps/api/         Hono API、provider env、workspace/card/correction/memory/answer routes
apps/web/         Next.js + React 用户前端与 /test 审计前端
apps/worker/      队列名称注册、worker dispatcher 与 runtime env 边界
packages/ai/      Prompt builders、structured output provider、demo/eval fixtures
packages/contracts/ Zod 合同、共享 DTO、状态机、job payload
packages/db/      Drizzle schema、repository interface、in-memory implementation
packages/persona-core/ normalization、evidence、answer policy、memory policy
packages/ui/      MUI workflow、evidence、card audit、answer、correction 组件
tests/            unit / contract / integration / e2e 行为测试
reference/test_example/ 人格记忆与自我测评测试 fixture
docs/             架构、数据边界、状态机、评估与治理文档
```

# 技术说明

## 系统架构

当前系统是 TypeScript monorepo，采用前后端分离和 shared contract 架构：

```text
Next.js Web / /test audit
        |
        v
Hono API routes
        |
        v
persona-core deterministic policies + AI provider request builders
        |
        v
contracts schemas + repository boundary
        |
        v
Drizzle schema / in-memory repositories / future Postgres persistence
```

核心边界：

- Web 负责用户流程与测试审计页面。
- API 负责请求校验、状态迁移、provider 接入和 repository 编排。
- Worker 负责后台任务边界，目前实现为队列注册与 dispatcher。
- Contracts 是跨 Web/API/Worker/Tests 的 Zod 单一 DTO 事实源。
- Persona Core 保存证据优先的确定性规则，不让 provider 输出覆盖产品边界。
- AI Package 管理 prompt、provider structured output、demo fixture 与 eval input。
- DB Package 定义 Drizzle schema 与 repository interface，当前 restart 模式下主要通过 in-memory implementation 支撑测试与 demo。

## 核心数据模型

当前合同和 schema 覆盖以下实体：

- Persona Workspace
- Orientation Assumption
- Source Document
- Canonical Timeline Message
- Speaker Binding
- Evidence Span
- Attitude Card
- Learned Pattern Summary
- Transfer Question
- Transfer Answer
- Feedback Event
- Correction Guidance
- Evidence Gap
- Memory Document
- Memory Document Version
- Memory Entry
- Memory Patch Application
- Personality Extraction Run
- Personality Signal

关键约束：

- 原始对话与 normalized timeline 是证据源，不被 feedback 或 memory patch 改写。
- 角色绑定必须由用户确认。
- `selfOrientation`、`targetOrientation` 和 MBTI/OCEAN 声明只能作为 assumption。
- Transfer answer 必须携带 answer mode 和 evidence/citation 边界。
- Memory entry 必须保留 source refs。
- Personality signal 必须引用 evidence spans，并记录 confidence 和 counter evidence。

## AI 能力使用方式

当前项目的 AI 能力以文本 LLM Provider 为主，集中在 AI Package：

| 模块 | 当前用途 |
| --- | --- |
| Attitude card extraction prompt | 把 evidence spans 转成可审计态度卡片的 provider request |
| Transfer answer prompt | 把问题、证据、cards、memory entries、personality signals 转成迁移回答 request |
| Correction guidance prompt | 把用户反馈转为长期 correction guidance |
| Memory patch prompt | 生成结构化 Memory Patch，再由合同校验后应用 |
| Personality memory extraction prompt | 基于 MBTI/OCEAN 维度抽取人格信号和 memory patch |
| Structured output provider | 统一 provider 请求、response name、temperature、schema parse 与 trace metadata |
| Demo/eval fixtures | 为用户前端、测试前端和行为测试提供固定输入资产 |

生产/演示 runtime 不允许静默使用硬编码 mock provider。mock provider 只能作为测试 fixture 显式存在。

## 关键工程难点与当前方案

### 难点一：证据导入不能提前绑定人格角色

聊天记录中的“说话人 1 / 说话人 2 / Mentor / Student”不一定对应产品角色。系统先生成 speaker-neutral timeline，再由用户绑定 `ideal_role`、`user`、`others`，避免模型在解析阶段误判。

### 难点二：普通用户需要简洁摘要，测试人员需要完整审计

标准用户前端只展示 learned pattern summary、证据展开和禁用入口。完整 attitude card 状态、support kind、confidence、edit/disable/defer transition 放到 `/test`，降低主流程复杂度，同时保留评测可解释性。

### 难点三：LLM 输出不能覆盖证据边界

项目把 answer-mode policy、orientation override policy、memory validation、evidence gap policy 放在 deterministic core 中。Provider 只负责生成结构化表达，不能把用户自评、目标声明或证据缺口变成事实。

### 难点四：长期记忆必须可追溯

Memory Document 不直接作为事实源覆盖数据库事实。LLM 只能提交 Memory Patch；每条 Memory Entry 必须带 source refs，并通过 schema 与 source-link validation 后才能成为 active entry。

### 难点五：人格维度抽取需要区分声明与证据

MBTI/OCEAN 声明可能有用，但只能是 assumption。Personality signal 需要引用具体 evidence span，并保留 confidence、counter evidence 和 dimension tags，后续用于 retrieval 和差异化建议。

# 测试说明

## 测试分层

| 测试层级 | 当前覆盖 |
| --- | --- |
| Unit | normalization、timeline parser、answer mode policy、orientation policy、provider boundary、memory patch validation、evidence gap policy、learned pattern summary 等确定性规则 |
| Contract | workspace/import/binding、attitude cards、transfer answer、feedback corrections、Memory Document、personality memory extraction、self-assessment fixture schema |
| Integration | API provider answer、role binding、attitude-card audit、transfer answer、feedback correction、memory document write、evidence gap |
| E2E | 导入绑定、飞书文本解析、learned summary、card audit、transfer answer provider boundary、dislike feedback、Memory Document、orientation、evidence gap |

## 推荐验证命令

```bash
pnpm typecheck
pnpm test
pnpm test:e2e
```

Provider-backed E2E 会根据 `.env.local` 的 `TEXT_*` 健康状态决定是否调用真实接口或显式显示 provider unavailable。

# 结果说明

当前项目已经具备一条可审计的 Judgment Transfer Console MVP 骨架：

- 可以创建 workspace 并记录人格方向假设。
- 可以导入文本并生成 speaker-neutral timeline。
- 可以绑定 source speakers 到产品角色。
- 可以展示 learned pattern summary、evidence drawer 和 `/test` card audit。
- 可以在健康 provider 配置下生成 evidence-bounded transfer answer。
- 可以记录 dislike feedback、correction guidance、evidence gaps 和 Memory Document 边界。
- 可以通过合同和 fixture 验证人格维度 memory extraction 与 self-assessment 数据结构。

下一阶段如果要把 Evidence-grounded Personality Lab 做完整，需要优先补齐“测自己”用户流程：assessment session、question generation、user answer persistence、answer scoring、profile result 展示，以及 `/test` 中对题目生成依据、答案评分和最终画像的审计。
