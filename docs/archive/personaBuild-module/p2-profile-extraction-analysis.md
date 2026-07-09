# P2：画像提取模块重设计分析（借鉴 Agentopia 论文）

日期：2026-07-04
输入材料：`referenceDocument/p1.md`（当前流程与提示词）、Agentopia 论文（arXiv 2606.07513v1）及其代码 `../agentopia/`、`referenceImage/` 三张 UX 截图、`eval/reports/` E2 基线报告、`docs/logs/task_summary/038`。

---

## 0. 结论摘要（TL;DR）

1. **"抽取不完全导致 chat 失败"是三层问题叠加**，不是单点 bug：抽取层单次调用五域全出（无重试、失败全损）、验证层刷掉 38.5% 候选且无补偿、chat 消费层对"任一固定域缺失"一票否决拒答。任何一层单独修复都不够。
2. **论文最值得借鉴的不是"五模块"这个拆分本身**（我们已经有五域），而是它的四条工程纪律：**记忆模块各自独立更新、更新节奏按稳定度分层、记忆缺失不阻塞行为、格式错误带反馈重试**。
3. 有一条我们与论文的本质差异必须守住：论文是自治模拟、记忆可以每周补写；我们 `retention_cleanup` 在合并成功后**丢弃原始源文档**，一次 build 就是抽取的唯一窗口——没抽到的信息永久丢失。这决定了抽取完整性必须在 build 内闭环（补抽），而不能寄希望于"下次再抽"。
4. 建议路线（详见 `p3-profile-extraction-roadmap.md`，**2026-07-04 已改写为 DeepAgent 编排六阶段 B1–B6 版**，取代本文初版提出的 M0–M4）：B1 决策校准与 spike 硬门 → B2 chat 消费判定收窄（目标语义，非止血垫片）→ B3 合同/registry/确定性指针修复/eval 底座 → B4 fixed per-section 通道（永久 fallback + 归因基线）→ B5 agentic extraction runtime + kill criterion → B6 默认切换 + merge 节奏档位 + UI 收口。

---

## 1. 问题现状与证据

### 1.1 UX 表现（referenceImage/）

- **image.png（Profile Preview）**：博士 Version #1（1 个源文档）只有 `role_profile` 和 `topic_memory` 两域有内容；`dialogue_style` / `decision_action` / `relationship_memory` 三域为空（"No verified ... observations yet"）。版本时间线也确认 `Changed role_profile, topic_memory`。
- **image2.png（Chat）**：对博士发送"Hi，好久不见"，Persona 回复"我目前没有可用的个人设定资料，暂时无法按指定人设和你聊天"，reply status 徽章为 `insufficient profile`，Memory used 为 "No memory sections used yet"。
- **image3.png（Persona Chat Message Trace）**：`assess_persona_reply_status` 输出 `status: insufficient_profile, reasonCode: missing_role_profile, signalSource: model, retrievedProfileBlockCount: 0`，`shortBoundaryNote: "No profile blocks were retrieved."`。即使该角色 Preview 中 `role_profile` 有内容，模型驱动检索（LangChain 路径）也取回了 0 个 block，同样被一票否决。

### 1.2 评测硬数字（eval/reports/202607031350-e2baseline-drift，gitCommit b1f65ef，prompt `profile-extract-signal-v2`，真实 provider）

构建完成率：**attempted 10 / completed 6 / failed 4（40% 全损失败）**。失败的 4 个 run 候选数为 0——抽取调用或 schema 解析整体失败，无部分产出。

候选质量（10 runs 合计）：**174 条候选观察，107 条通过验证，67 条被拒（38.5% 拒绝率）**。拒绝原因分布：

| 拒绝原因 | 数量 | 含义 |
| --- | --- | --- |
| `context_role_only_counterpart` | 35 | 把 context 角色当成了观察主体（只能作为对手方） |
| `message_outside_build_scope` | 26 | 引用的 messageId 不在本次 build 范围内 |
| `quote_mismatch` | 6 | 引文无法在原文精确命中 |

每 run 五域"通过/候选"分布（accepted/total）：

| runId | 总候选 | 通过 | role_profile | dialogue_style | decision_action | relationship_memory | topic_memory |
| --- | --- | --- | --- | --- | --- | --- | --- |
| laoma-e2baseline-1 | 0 | 0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 |
| laoma-e2baseline-2 | 47 | 33 | 10/14 | 4/4 | 9/12 | 5/11 | 5/6 |
| laoma-e2baseline-3 | 0 | 0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 |
| laoma-e2baseline-4 | 26 | 20 | 3/7 | 3/3 | 5/5 | 5/6 | 4/5 |
| laoma-e2baseline-5 | 35 | 28 | 7/11 | 4/4 | 5/6 | 8/9 | 4/5 |
| nefer-e2baseline-1 | 21 | 1 | **0/6** | 0/2 | 0/3 | 0/5 | 1/5 |
| nefer-e2baseline-2 | 0 | 0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 |
| nefer-e2baseline-3 | 0 | 0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 |
| nefer-e2baseline-4 | 24 | 17 | 5/8 | 2/3 | 2/3 | 5/6 | 3/4 |
| nefer-e2baseline-5 | 21 | 8 | **0/6** | 0/1 | 1/3 | 2/6 | 5/5 |

关键观察：`nefer-e2baseline-1` 和 `nefer-e2baseline-5` 的 build 状态是 **completed**，但 `role_profile` 通过数为 0——这样的版本喂给 chat，必然触发 `missing_role_profile` 拒答。**"build 成功"与"chat 可用"之间目前没有任何契约保证。**

Token 成本参考：10 次抽取共 708,401 input tokens / 76,293 output tokens（无缓存命中）。

> 更正 p1.md 的一处记载：仓库实际只有**一个**抽取 prompt 文件（`packages/ai/src/prompts/profile-extract-signal.v1.ts`），其 `promptVersion` 字段值恰为字符串 `"profile-extract-signal-v2"`（`:7`，命名 quirk），surfaceId 仍是 `profile.extract.signal.v1`；merge 也只有 v1。`AI_PROMPT_OVERRIDES` 目前并没有可切换的第二版抽取 prompt。

### 1.3 历史记录与已知 issue

- **输出预算/超时截断**（docs/logs/task_summary/038，2026-07-01）：157 消息的源文档在 2048/8192 输出 token 预算、60/180 秒超时下反复 `incomplete`/本地中止；修复方式是把输出预算提到 32768、超时提到 300 秒——是权宜之计。038 文末已明确写下方向："future production work should still split extraction by chunk/section instead of relying on one large provider request"。本文即该方向的落地设计。
- **同源重跑方差**（docs/logs/issues/relationship_memory_merge_counterpart_resolution/20260703）：同一源文档三次重跑，产出分别为"只有 5 个 topic、无 relationship"、"schema 解析直接失败（expected array, received undefined）"、"只有 role_profile"。单调用抽取的稳定性问题不是长尾，是常态方差。
- **多源 messageId 碰撞**（docs/logs/issues/multisource_evidence_id_collision/20260703）：修复前 40 条候选被刷 37 条（其中 36 条 `message_outside_build_scope`），接受率 3/40；引入 `src{N}:` 源限定前缀修复后接受率升至 27/47（57.4%），但仍有 15 条（32%）`message_outside_build_scope`——属**模型回抄 messageId 失真**，与确定性 bug 无关，是当前拒绝率的主要残留成分。

---

## 2. 失败链路根因（三层）

### L1 抽取层：单次调用五域全出，失败全损

- `apps/worker/src/profile-extraction-service.ts:23`：`profileExtractionMaxOutputTokens = 32768`，一次调用（`:53-63`）喂入全部消息，要求同时产出五域全部信号。
- **最高频的失败模式恰好是唯一完全不重试的模式**：provider 网络/超时错误抛 `WorkerProviderError`，按 `apps/worker/src/errors.ts` 分类走 BullMQ 重试（attempts 3）；但**模型输出 schema 解析失败**抛 `WorkerFinalValidationError`（`profile-extraction-service.ts:80-101`），是终态、不重试、也没有带反馈的重问。E2 基线 4 个全损 run 全部是 `WORKER_FINAL_VALIDATION` + `parseStatus=rejected`——"模型答了但答歪了"这一最常见失败被当成不可恢复错误。对比 merge 步骤：2 次尝试 + 确定性回退（`profile-merge-service.ts:291,368-370`），韧性完全不对称。
- **推理档位错配**：抽取调用固定 `reasoningEffort: "minimal"`（`apps/worker/src/profile-extraction-provider.ts:62-77`）——用最低推理档处理"五域同时抽取 + 严格 schema + messageId 逐字回抄"这种高约束任务，与 schema 失败率和回抄失真率直接相关。
- **注意力与输出预算摊薄**：一个 prompt 同时承担五种抽取任务，长对话下模型倾向优先产出信息密度最高的域（`role_profile`/`topic_memory`），其余域候选稀少甚至为 0（§1.2 表；§1.3 同源重跑方差）。五域共享 32768 输出预算，任何一域想要详尽都会挤占其他域。
- prompt 本身（`packages/ai/src/prompts/profile-extract-signal.v1.ts:10-13`）只有两句通用指令，没有任何 per-section 的抽取标准、示例或"该域没有证据时如何表达"的出口——模型对"五域各自要什么"只能靠 section 枚举名猜。

### L2 验证层：确定性刷掉 38.5%，无补偿机制

- `packages/db/src/profile-build-repository.ts:1464-1521` 的确定性校验本身是正确的产品红线（引文精确命中、角色类别匹配、build 范围约束、去重），问题在于**刷掉之后没有任何补偿**：没有把拒绝原因反馈给模型重抽的机会，被刷掉的域直接从"薄"变"空"。
- 拒绝原因高度集中（top2 占 91%）且**可修正**：
  - `message_outside_build_scope`（26 条）主体是模型回抄 messageId 失真（多源碰撞 bug 修复后仍占拒绝的 32%，见 §1.3）。其中"quote 能在 build 范围内唯一精确命中、仅 messageId 抄错"的子集，甚至**不需要调模型**——后端可用 quote 反查唯一 canonical 消息、确定性修复指针后再验证（红线不放松：仍要求唯一命中）。
  - `context_role_only_counterpart`（35 条）说明模型对"target vs context 角色谁能做观察主体"规则理解不稳（规则本体在 `profile-build-repository.ts:1544-1577`）。这正是论文 error-feedback 机制（§B.3：错误原样反馈给下一轮，"Action: [原文]\nError: [错误描述]"）最擅长纠正的错误类型。

### L3 消费层：chat 对缺失域一票否决

- `packages/deepagent-runtime/src/orchestrator.ts:155`：固定检索计划遍历 `["role_profile", "dialogue_style", "decision_action"]` 三域；
- `packages/db/src/persona-chat-read-repository.ts:391-398`：某域没有 block 时抛 `PROFILE_BLOCK_NOT_FOUND`；
- `orchestrator.ts:400-409`：捕获后记入 `missingProfileSignals`；
- `orchestrator.ts:597`：**`missingProfileSignals.length > 0 || retrievedProfileBlockIds.length === 0` 即锁定 `insufficient_profile`**，最终回复分支直接拒答。
- 后果一：五域中只要 `dialogue_style` 或 `decision_action` 任一为空——哪怕 `role_profile` 内容充分——chat 一律拒答。短对话源天然聊不出全部五域，这是常态而非异常。
- 后果二：系统无法区分"**该角色本来就没有此维度的证据**"（正常状态，论文中 agent 缺某类记忆照样行动）与"**抽取失败导致该域空**"（质量事故）。当前没有 per-section 状态读模型，Preview、chat、eval 三方都只能看到"空"。
- 后果三：LangChain 模型驱动检索路径（`orchestrator.ts:305-335`）如果模型没调 `get_role_profile_block` 或调用失败，`profileBlockIds` 为空，同样触发一票否决（image3 即此场景：`signalSource: model`、0 blocks）。检索策略的波动被直接放大成用户可见的拒答。

### 根因小结

```
单调用五域全出（L1）──→ 部分域候选稀少/整体失败
        │                        │
        ▼                        ▼
验证刷掉38.5%无补偿（L2）──→ 域从"薄"变"空"（且源文档已被 retention 丢弃，无法补救）
        │
        ▼
chat 任一域缺失即拒答（L3）──→ 用户看到"无法按人设聊天"
```

---

## 3. 论文的人物记忆建模：结构与可借鉴思想

### 3.1 论文的记忆结构（正文 §3.1、附录 §A.2、§B.8；代码 `../agentopia/`）

论文正文把 persona 拆为 **profile + 社会关系 + 动态状态** 三个组件；代码则落成**五个相互独立的持久化存储**（`src/agents/data_manager.py:112-155` 建目录）——这是"五模块"口径的来源。除 profile 是覆盖写 JSON 外，其余全部 append-only JSONL、每行带时间戳且强制单调递增（`data_manager.py:169`）：

| 模块 | 内容 | 存储形式 | 更新时机与方式 |
| --- | --- | --- | --- |
| ① Profile | 背景故事、性格 10 维、天赋 9 维、技能、职位、资产初值；字段分"不可变/可变"两组（`src/agents/prompts.py:1930-1952`） | `profile/year=YYYY.json`，覆盖写 | **每模拟年一次**，god 模型基于"当前 profile + 全年周记"增量修订（`src/world/god.py:2139-2161`）；量化字段硬夹紧**性格 ±5/年、天赋 ±3/年** |
| ② 动态状态 | vitality、fulfillment 四维、技能、资产 | `state.jsonl` 追加 | 每次活动后由环境模型结算（`data_manager.py:2499`）+ 每周衰减 |
| ③ 周记（短期记忆） | 一周经历 Summary+Reflection（各 ≤300 词） | `memory/weekly_diary.jsonl` 追加 | **每周 Review 阶段**，每 agent 一次专门调用（`src/agents/role_agent.py:1090`） |
| ④ 记忆文件（长期记忆） | `general.jsonl` 个人笔记计划；`characters/<who>.jsonl` 每人一文件（**关系网络就存在这里，不单独建关系存储**）；`others/<name>.jsonl` 任意主题 | `memory/scratchpad/` 追加；每条 = summary（≤100 词）+ full（≤1000 词）两级 | agent 自治，工具三件套 list/read/update_scratchpad（`src/agents/functions.py:15-82`）；`characters/<who>` 在首次见面时系统自动初始化首印象（`data_manager.py:1480`） |
| ⑤ 联系记录 | 人际消息往来 | `contact/<person>.jsonl` 追加 | Contact 阶段系统写入 |

上下文注入（§B.8）分三层：roleplay prompt（人设全量 + **记忆文件摘要按访问新近度排序、characters 上限 50 个/others 10 个、当前交互对象强制包含**（`data_manager.py:1592,1660-1679`）+ 近 5 周周记）、stage prompt（阶段指令）、message history（函数调用循环最多 8 轮，最后一轮强制出文本）。注入只用每条记忆的 **summary 层**，full 层靠 agent 主动 `read_scratchpad` 按需取；且读取只返回该文件**最新一行**（`data_manager.py:1803`）——append-only + 只读最新 = 天然的"新版本覆盖旧认知"遗忘机制。**写文件前必须先读过该文件**（read-before-write，`functions.py:48` 强制）。

> 代码里还有一个模板与 README 声明的 `memory/history.jsonl`（"long-term life history"），但全仓库无任何读写引用，是未接线的死设计——借鉴时不要把它当成已验证模块。

### 3.2 我们五域与论文模块的对应

我们的五域定义在 `packages/contracts/src/persona-document.ts`（roleProfile `:18-23`、dialogueStyleProfile `:25-30`、decisionActionProfile `:32-37`、relationshipMemories `:39-45`、topicMemories `:47-53`）：

| 我们的 section | 论文对应物 | 证据密度特点 |
| --- | --- | --- |
| `role_profile` | profile 的 details/values/core_motivation/conflicts | 高——自我陈述、身份事实在多数对话中都有 |
| `dialogue_style` | profile 的 appearance_and_impression + personality 数值维度 | 低——需要跨多条消息归纳语言风格模式 |
| `decision_action` | general.jsonl 中的目标/计划 + 活动决策记录 | 中——依赖对话中出现决策场景 |
| `relationship_memory` | `characters/<who>.jsonl`（每人一文件） | 中——依赖对话中提及具体对手方 |
| `topic_memory` | agent 自建主题文件（`others/<topic>`） | 高——任何对话都有话题 |

五域的证据密度天然不均匀。**同一段对话"聊不出五域俱全"是常态**，论文的设计从头到尾都接受这一点：memory files 有多少写多少，roleplay prompt 有什么注入什么，从不因为某类记忆缺失而拒绝行动。

### 3.3 可借鉴的工程纪律（T1–T6）

- **T1 记忆模块独立更新**。论文中不存在"一次 LLM 调用更新全部记忆"的操作：每个记忆文件单独 read/update，profile 更新是独立的 god 模型调用，周记又是独立的 role 模型调用。单元失败互不传染。→ 映射到我们：五域拆分独立抽取通道。
- **T2 更新节奏按稳定度分层 + 防漂移夹紧**。profile（稳定身份）每年一次修订式更新，且量化字段硬夹紧 ±5/±3（`god.py` 后处理校验）；characters/general（动态记忆）随时追加；周记每周重写。稳定的东西低频修订并限制变化幅度，动态的东西高频增量追加。→ 映射到我们：`role_profile` 走修订式合并，`relationship_memory`/`topic_memory` 走追加式合并。
- **T3 记忆缺失不阻塞行为 + 注入检索分离**。摘要自动注入（recency 排序 + 上限 50 + 当前互动对象保底），全文按需检索；哪怕 agent 只有 profile 没有任何记忆文件也照常行动。→ 映射到我们：chat fail-soft，`empty_no_evidence` 不算 missing。
- **T4 错误带反馈重试 + 失败保持既有状态**。三层韧性：通用生成重试后切 fallback model（`src/utils.py:1041`）；response validation loop 最多 3 次**带失败原因反馈**重生成（`src/agents/response_validator.py:398`）；年度 profile 更新校验最终失败时**保留原 profile 不变、无副作用**（`god.py:2214-2221`）。→ 映射到我们：验证拒绝原因回填给补抽调用；extract 增加域级有界重试；域失败时保留该域现有内容而不是产出空域。
- **T5 read-before-write**。更新记忆前必须先读该文件，保证更新建立在既有内容上而不是盲写（`functions.py:48` 强制）。→ 我们 merge 步骤已经等价实现（当前 PersonaDocument 渲染进 merge prompt），保持即可。
- **T6 增长控制**。摘要注入上限（characters 50/others 10）、物品上限 50 强制丢弃、fulfillment 每周衰减、append-only 只读最新行的隐式遗忘。→ 映射到我们：subsection 条目上限与压缩合并（远期）。注意论文代码对**记忆文件数量与单文件长度并无硬上限**（只有显示上限与软性词数指导）——这是它的增长隐患，我们做增长控制时应补足而非照抄（p3 §10 非目标，同角色 ≥3 版本后另立计划）。

### 3.4 不可照抄的本质差异（D1–D4）

- **D1 写入者不同**：论文是自治 agent 在模拟中自己写自由文本记忆，容错靠 environment model 的 response filtering；我们是从对话证据离线抽取，**evidence-grounded 确定性验证（引文精确命中、角色类别、build 范围）是产品红线，必须保留**。借鉴 T1/T4 是在验证红线之内做，不是放松验证。
- **D2 补写机会不同（最关键）**：论文 agent 每周都有 Review 补写记忆的机会，某周漏记下周还能补；我们 `retention_cleanup` 在合并成功后丢弃/脱敏原始源文档，**一次 build 是抽取的唯一窗口**。所以完整性保障必须在 build 内部闭环（per-section 重试 + 补抽），并且 retention 策略需要与 per-section 终态联动（部分域失败时不应丢源，现有 `retain_for_debug_window` 枚举 `packages/contracts/src/core.ts:21-25` 已预留支持）。
- **D3 记忆形态不同**：论文自由文本 JSONL 无审计；我们有 schema、PersonaVersionCommit、trace、Screen-to-Contract 约束。拆分通道时每域仍走注册 surface/prompt/schema 与幂等重放，不引入自由格式。
- **D4 规模与成本结构不同**：论文一个 agent 一周十几次调用是常态、成本摊在模拟里；我们一次 build 是用户可感知的同步等待（当前 90–160 秒），拆分带来的成本与延迟要有对策（§4 P1 成本讨论）。

---

## 4. 设计提案

### P1 五域拆分为独立抽取通道（对齐 T1，解 L1）

把 `extract_profile_patch` 从一次调用改为 **per-section 并行调用**，每域：

- 专属 prompt（v3 注册）：包含该域的抽取标准、正/反例、target-vs-context 主体规则重申、以及明确的空出口——"若无该域证据，返回空 signals 并在 warnings 说明"，把"没证据"变成合法输出而不是沉默缺失；
- 专属输出预算（如每域 8192）替代五域共享 32768；
- 独立失败域：单域 provider 失败/解析失败只标记该域 `failed`，不再拖垮整个 run；
- 每域一次有界重试（补齐 extract 与 merge 之间的韧性不对称）。

**候选方案**：

| 方案 | 调用数 | 优点 | 缺点 |
| --- | --- | --- | --- |
| A：五域各一调用 | 5 | prompt 特化收益最大、失败隔离最细、输出预算独立 | input token ~5x |
| B：两组调用（自我表达组 `role_profile`+`dialogue_style`+`decision_action` / 关系话题组 `relationship_memory`+`topic_memory`） | 2 | 成本折中（~2x） | 组内仍有摊薄；隔离粒度粗 |

**推荐 A**，理由：五域抽取标准差异大（风格归纳 vs 事实抽取 vs 关系建模），prompt 特化是命中率的主要杠杆；40% 全损失败的隔离价值远超 token 成本；输入侧成本可用 provider prompt caching 缓解（五个调用共享完全相同的消息 payload 前缀，当前 E2 基线 `cachedInputTokens: 0`，说明缓存尚未利用——这本身就是优化点）。若供应商不支持缓存且成本敏感，B 作为退路。

**连续性如何保住**（当初选择单次调用的动机）：
1. 五个调用共享同一 `requestHash` 对应的 canonical 消息集与 speaker bindings，输入完全一致；
2. 跨域一致性本来就不由 extract 保证——merge 阶段 per-target 拿着全部已验证观察和当前 PersonaDocument 做决策，那里才是一致性的收口（现状已如此）；
3. 同域去重现有 `verify_candidate_signals` 已做；跨域重复（同一事实进 `role_profile` 又进 `topic_memory`）本就是合法的多视角记录，论文中 profile 与 memory files 也存在同样冗余。

### P2 per-section 状态与部分成功一等公民（对齐 T3，解"空"语义缺失）

- 每域记录 `sectionStatus: extracted | empty_no_evidence | failed_provider | failed_validation`，持久化到 build 步骤/trace，进入 read model；
- run 终态新增 `completed_partial`（`profileBuildRunStatusSchema`，`packages/contracts/src/profile-build.ts:70-77`）：核心产出（至少 `role_profile` 成功）存在但有域失败时使用；
- Preview 五域卡片显示状态徽章（区分"无证据"与"抽取失败"，对应 image.png 的折叠卡）；
- retention 联动：仅当所有域终态均为 `extracted`/`empty_no_evidence` 时才执行丢源；存在 `failed_*` 域时按 `retain_for_debug_window` 保留，给补抽留窗口（守住 D2）。

### P3 验证反馈补抽闭环（对齐 T4，解 L2）

分两级，先零成本确定性修复，再有界补抽：

- **第 0 级（不调模型）确定性指针修复**：quote 能在 build 范围内**唯一**精确命中、仅 messageId 回抄失真的候选（多源碰撞修复后仍占拒绝的 32%），由后端用 quote 反查 canonical 消息、修复 evidencePointer 后重新验证。红线不放松：反查必须唯一命中，否则维持拒绝。
- **第 1 级 有界补抽**：verify 之后按域统计，触发条件为 `accepted == 0 && candidates > 0`（全被刷掉）或拒绝率超阈值（如 >60%）；补抽 prompt = 该域 v3 prompt + 上一轮被拒候选的（claim, 拒绝原因）清单——直接对应论文 §B.3 的 error-feedback 格式；`context_role_only_counterpart` 与残余的 messageId 失真都是模型可据此自我纠正的错误类型；每域至多一轮。
- 补抽结果同样过 `verify_candidate_signals`，通过者并入；仍失败则该域标 `failed_validation`，run 走 `completed_partial`；
- 幂等：补抽输出持久化到步骤 `outputSummary`，重投递时重放不再调 provider（与现有 merge 决策重放同构）。

### P4 chat 消费策略 fail-soft（对齐 T3，解 L3）

- `insufficient_profile` 判定收窄：仅当**核心域 `role_profile` 缺失**（或全部检索为空）才拒答；`dialogue_style`/`decision_action`/`relationship_memory`/`topic_memory` 缺失时继续回答，在 trace 与 UI 记录降级说明（复用现有 `shortBoundaryNote`）；
- `empty_no_evidence` 状态的域不计入 `missingProfileSignals`（读接口对"域空"返回类型化空 block 或专用错误码，替代一律 `PROFILE_BLOCK_NOT_FOUND`，`packages/db/src/persona-chat-read-repository.ts:391-398`）；
- LangChain 检索路径检索为空时，先回退固定检索计划再判 `insufficient_profile`，检索策略波动不再直接放大为拒答（`orchestrator.ts:305-351` 已有 fallback 骨架，需把"检索到 0 块"也纳入回退条件）；
- 该项改的是产品语义（拒答 → 降级回答），实施前需与产品确认边界文案。
- 相邻已知缺口（同区域顺带评估）：`needs_clarification` 的兜底歧义检测只认 7 个英文短语、中文覆盖为零（docs/logs/issues/needs_clarification_module_ambiguous），中文产品形态下该分支实际不可达。

### P5 记忆节奏分层合并（对齐 T2，中期；2026-07-04 经用户反馈细化为四档位，最终定义见 p3 §1.5/§7）

- `relationship_memory` 走**文件式**（追加式加强版）——对应论文 `characters/<who>.jsonl` 每人一文件追加模型：per-counterpart append-only entries 按导入序（build 序）分层，旧 entry 永不改写，观点演化 = 新 entry 与旧共存；
- `topic_memory`（按 topicKey）走**追加式**；
- `dialogue_style` / `decision_action` 走**追加 + 去重 + per-build 修改上限**（纯追加会积累近重复模式与新旧矛盾噪声；merge_into 只吸收 examples 不改写 summary）；
- `role_profile`（身份、价值观）走**修订式**低频合并——对应论文年度 profile update，且修订量受确定性 per-build 上限硬夹紧（对应论文 ±5/±3）；
- 现有 merge 决策枚举与 subsection 路由（`profile-build.ts:315-332`）不变；档位规则全部落在 `applyMergeDecisions` 确定性后校验（prompt 档位仅软辅助）。

### P6 增长控制（对齐 T6，远期）

多次 build 累积后：subsection 条目上限 + 超限触发压缩合并（LLM 归纳同类条目，保留 evidence 引用集合）；`topic_memory` topicKey 数量上限 + 新近度排序（对应论文 limit-50 摘要注入）。在多 build 场景成为常态前不急。

---

## 5. 关键权衡与风险

| 权衡点 | 分析 | 结论 |
| --- | --- | --- |
| 成本：input ~5x | E2 基线 10 runs 708k input tokens；方案 A 直算约 3.5M。但五调用共享同一消息前缀，provider prompt caching 命中后增量成本主要在输出侧；且 40% 全损重跑的隐性成本已经在支付 | 接受 A，落地时先验证缓存命中；不支持缓存则退 B |
| 延迟 | 五调用并行，墙钟时间 ≈ 最慢一域 + 补抽一轮，与现状同量级（现状 90–160s） | 可接受 |
| 幂等与重放 | per-section 步骤粒度进入 `profile_build_steps`（步骤名如 `extract_profile_patch:role_profile`），重投递按域重放已持久化输出 | 与现有 BullMQ 重投递语义兼容，需迁移 |
| 一致性 | 连续性收口在 merge（per-target 全量视角），extract 拆分不动摇它 | 见 P1"连续性如何保住" |
| retention 红线 | 部分域失败时丢源 = 永久丢失该域证据 | P2 的 retention 联动是硬约束，不是可选项 |
| chat 语义变化 | 拒答 → 降级回答是用户可感知的产品行为变化 | B2 实施前需产品确认；trace 完整记录降级保证可解释 |
| 数值人格指标 | 消费端数字可指导说话习惯，但抽取端无法用引文 ground 一个 0-100 打分（`unsupported_numeric_or_frequency_claim` 红线即该立场） | **不引入模型产出数值**（用户已确认，p3 ADR-015）；强度分档在渲染侧从 `person_evidence_index` 证据计数确定性派生，不进 PersonaDocument |
| 评测护栏 | 现有 E2 只看 build 完成率与候选质量，缺 per-section 覆盖指标 | eval-harness 新增 `sectionCoverage`（每域 accepted>0 的 run 占比）与 `chatReadiness`（build 后 role_profile 可检索的 run 占比），B3 落地并先对 E2 历史报告自校准，作为 B4/B5 验收门槛 |

---

## 6. 与论文思想的映射总表

| 论文机制 | 论文出处 | 我们的落点 | 路线图 |
| --- | --- | --- | --- |
| 记忆文件独立管理 | §3.1 Memory Files | per-section 抽取通道 | B4 |
| 错误反馈重试 | §B.3 Error Feedback | 确定性指针修复（B3）+ dry-run verify 工具在环反馈（B5，取代初版"二次补抽调用"） | B3/B5 |
| fallback 再生成 | §5.1 Models | extract 域级有界重试 + fixed 通道永久熔断 | B4 |
| 记忆缺失不阻塞 | §B.8 Context Mgmt | 抽取侧空出口（emit noEvidence 合法）+ chat 仅 role_profile 缺失才拒答 | B2/B4 |
| profile 年度修订 vs 文件周度追加 | §3.2 / §B.11 | 四档位：`role_profile` 修订式 / topic 追加式 / dialogue+decision 追加+去重+修改上限 / relationship **文件式**（per-counterpart entries 按导入序分层，对应 characters/<who>.jsonl）；**勘误：±5/±3 式夹紧落在 applyMergeDecisions 确定性后校验硬上限，prompt 档位只是软辅助**；另补合并侧 carry-forward（域 failed 时该域保持上一版本，不产出空域） | B6 |
| read-before-write | §3.1 | merge 已等价实现（文档随 prompt 注入） | 保持 |
| 摘要注入上限 + 新近度 | §B.8 | subsection 容量与压缩 | 非目标（p3 §10） |

开发路线图详见同目录 `p3-profile-extraction-roadmap.md`。
