# 面向循证人格对话的 Persona Agent 竞品研究

## 执行摘要

市场中最强的共性是：**消费级人格产品优化连续性和愉悦感，而基础设施产品优化控制力和可审计性**。ChatGPT Memory 和 Claude Memory/Projects 提升了使用便利性，但目前最明确的编辑与可追溯原语，主要存在于 Letta、Mem0、Dify、LlamaIndex、RAGFlow 这类开发者系统中。

**几乎没有主流人格产品默认提供一等的“为什么这样回答”面板。** 在面向人格的产品中，Delphi 是最清晰的例外：其官网明确表示 Digital Minds 会基于来源材料进行回应，并带有“引用”。在工具侧，Dify 支持“Citation and Attribution”，LlamaIndex 提供 CitationQueryEngine，RAGFlow 强调“可追溯引用”。

**记忆可见性是碎片化的。** ChatGPT 允许用户管理已保存记忆，并要求系统忘记它们；Claude 的记忆功能据报道可在设置中查看和编辑；Letta、Mem0、SillyTavern、Dify 更直接地暴露可编辑的类记忆对象，不过主要面向构建者或高阶用户，而不是普通终端用户。

**用户纠错循环很常见，但只有少数系统会明确地把纠错转化为持久系统变更。** Mem0 是文档最清楚的例子：反馈会被存储，并用于提升记忆准确性和搜索结果，记忆也可以被直接更新或删除。Dify 会把修正后的答案转化为 annotation replies。Letta 支持显式更新 memory block。ChatGPT 支持遗忘和记忆管理，但在本次审阅的来源中，没有清楚记录一个稳健的消息级“纠错变成可信记忆”工作流。

对 Persona Agent 来说，获胜的交互不是“展示所有内部机制”。它应当是**渐进式披露**：默认显示一个简单的 groundedness badge 和一键 evidence drawer，然后只在高级用户需要时，才让他们检查 memory cards、raw spans 和 correction controls。Power-user 系统如 SillyTavern 和 Letta 表明，配置界面会多快变得令人不堪重负；这点尤其重要。

Persona Agent 的**最小可行差异化**应当是：speaker-neutral normalization、用户确认的 role binding、answer-level evidence panel、raw source trace、memory card editing，以及一种把每类纠错映射到确定性系统动作的 correction taxonomy。你当前的 PRD 已经通过 normalization、source spans、evidence panel 和 typed feedback categories 指向了这个方向。

最重要的不要从主流陪伴产品复制的东西，是它们的不透明性。Character.AI 的公开帮助内容仍然把系统描述为有限上下文聊天，可能会编造内容，甚至编造证据；用户反馈看起来也更偏向产品训练，而不是来源扎根。这几乎正好是“evidence-based persona dialogue”的反面。

最重要的不要从基础设施产品复制的东西，是原始开发者暴露面。Letta blocks、Mem0 CRUD 和 retrieval thresholds 很强大，但如果直接呈现给日常用户，会感觉像数据库控件，而不是关系智能。Persona Agent 应该把这些原语翻译成人类可读的卡片、provenance labels 和 correction outcomes。

信任与安全应当被设计成一等产品层，而不是事后补丁。AI relationship products 已经因为情感安全和可靠性受到大量审视；Character.AI 面临过公开安全反弹和未成年人限制，这强化了一个事实：任何具有关系感的人格系统，都需要明确披露、边界控制和拒答流程。

因此，关键产品论点是稳固的：**Persona Agent 应该在证据责任上竞争，而不只是在人格相似度上竞争。** 正确的北极星不是“听起来像他们”，而是**“听起来像他们，而且我能验证为什么。”**

## Persona Agent 竞品分层

定位这个市场格局的一种有用方式，是按产品承诺的**人格类型**来分组。

### 专家和创作者数字分身

Delphi 是给定列表中最清晰的例子。它的产品承诺是把创作者或专家的知识转化为一个“Digital Mind”，并支持创作者提供来源、创作者 refinement，以及回到来源材料的 citations。OpenAI GPTs with knowledge 也属于这一层，但它们更偏配置导向，而不是身份导向；它们支持上传文件和 instructions，但每次对话都是全新开始，并且不使用 saved memory。Personal.ai 的 Persona Studio 与这一层相邻，不过它的公开材料更偏基础设施和记忆平台，而不是引用导向。

### 真实人物与关系记忆人格

ChatGPT Memory、Claude Memory 和 Personal.ai 的“My AI”最接近“长期认识我”的系统。它们的核心价值是跨聊天的偏好持久性和连续性，而不一定是证据 provenance。对 Persona Agent 来说，这一层具有战略重要性，但它需要比这些系统目前强调的内容更强的 source trace 和关系建模。

### 角色扮演人格

Character.AI 和 SillyTavern 代表了最强的角色扮演传统。它们暴露非常丰富的人格创作原语，但 grounding model 是 prompt-driven 和 lore-driven，而不是 evidence-audited。尤其是 SillyTavern，通过 character cards、world info 和 RAG attachments 具备高度可配置性，但它优化的是控制和沉浸，而不是用户友好的信任 UX。

### 情感陪伴 AI

Character.AI 和 Personal.ai 也部分处于这一类，虽然它们的公开定位不同。这是安全压力最高的类别，因为没有明确证据边界的情感连续性，会鼓励过度信任。Persona Agent 应谨慎借鉴连续性和温暖感，同时让不确定性和证据状态更加可读。

### 纪念与数字遗产 AI

这个类别在本次审阅的来源中服务不足，但它显然与你的 PRD 相关。Delphi 的网站包含一个“Immortal”产品链接，暗示它至少邻近长期身份/遗产用例，但本次审阅的公开来源没有提供足够细节来评估该工作流。因此，这是一个机会空间，而不是成熟的 benchmark 集合。

### 通用 GPT 和 agent 配置系统

ChatGPT + GPTs、Claude Projects 和 Dify 属于这里。它们首先不是人格产品，但提供了可复用原语：uploaded knowledge、project-scoped context、annotations、logs 和 retrieval settings。它们给 Persona Agent 的最大启发是结构性的：**knowledge、memory 和 feedback 应该是不同对象，并拥有不同控制。**

### 开源记忆与 agent 框架

Letta、Mem0、LlamaIndex、RAGFlow 以及 SillyTavern 的部分能力，定义了可编辑记忆对象、检索内部机制和评估的前沿。这些系统中已经存在 Persona Agent 的 evidence panel、memory card model 和 groundedness eval 所需的最佳构件。

## 竞品矩阵

下表综合了审阅过的官方/公开来源。**“未记录”表示我无法在审阅过的官方或高置信公开来源中验证该功能；它并不证明该功能不存在。**

| 产品 | 定位 | 创建流程 | 导入数据 | 记忆结构 | 关系建模 | 证据/引用 | 用户纠错 | 安全机制 | 商业化 | 对 Persona Agent 的启发 | 不要复制 | 来源链接 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Delphi** | 专家/创作者数字分身 | 连接来源，回答简短 refinement Q&A，可选添加 voice sample | 文档、网站、社交账号、视频 | 基于来源的“Digital Mind”；公开文档未暴露 card schema | 公开文档中较弱；更偏“专业知识”而不是人际关系记忆 | **是**；官网表示回应来自 source material，且“with citations” | 已记录创作者侧 refinement；未记录听众侧 correction loop | “Strict guardrails”、真实人物验证网络、内容所有权信息 | 面向专家/创作者的 SaaS | 证明人格产品可以把 *citations* 作为真实性的一部分来营销 | 不应让 lead-gen/专家变现主导核心信任体验 | |
| **Character.AI** | 娱乐/角色扮演聊天机器人平台 | 用 descriptions、examples、ratings 创建角色 | 主要是手动角色创建；审阅的公开帮助未记录持久 memory manager | 历史上受上下文限制；公开帮助称角色会遗忘，因为 recent context 有限 | 风格化角色扮演强；显式关系证据模型弱 | **没有可靠 grounding UX**；帮助中心警告角色会编造，甚至提供假证据 | 存在通用会话反馈和举报；数据可能帮助模型改进 | 模型训练控制、举报、安全中心；安全压力下出现年龄保证和青少年限制 | Freemium + subscription | 提醒我们反馈和角色创作很重要 | 不要为了“好玩”牺牲可验证性，也不要允许不透明的假证据行为 | |
| **ChatGPT Memory** | 具备跨聊天个性化的通用助手 | 记忆会自动发生，也可通过显式 remembered facts 产生 | 聊天历史和 saved memories | Saved memories 保存在单独 notepad 中；也存在 reference chat history | 以用户为中心的偏好和类 profile 记忆，而不是人格关系图 | 审阅文档中没有专门的 memory citation UX | **是**，通过“forget”、管理记忆，以及聊天级 remember/forget 指令 | Temporary chat、memory toggles、独立 saved-memory controls | 消费级 SaaS tiers | 可编辑记忆控制和用户信任设置的强基线 | 不要只把记忆可见性埋在设置里；Persona Agent 需要 in-chat provenance，而不只是 memory settings | |
| **Claude Memory / Projects** | 通用助手 + 项目工作区 | 创建 project，添加 project instructions 和 knowledge；公开报道称符合条件用户可自动记忆 | 文档、代码、文本、文件进入 project knowledge | Project knowledge base + project instructions；Team/Enterprise 用户的 memory 据报道可在设置中编辑 | 适合工作上下文连续性；较少显式 person-to-person relationship modeling | Projects 文档未记录内置 source citation UI；审阅到的 memory 文章更强调连续性，而不是 provenance | 据报道可在设置中编辑/禁用 memory；project knowledge 和 instructions 可编辑 | Project sharing permissions；据报道 incognito chats 可排除 memory；workspace controls | 付费计划，尤其 Pro/Team/Enterprise | instructions、project knowledge 和 memory scopes 的强分离 | 不要把 workspace/project knowledge 与真正的人格记忆混为一谈 | |
| **OpenAI GPTs Knowledge** | ChatGPT 内的 no-code configured assistants | Builder UI，含 instructions、knowledge files、capabilities、preview、version history | 每个 GPT 最多上传 20 个文件 | 上传文件知识，但**没有 saved memory**；每次聊天都是全新开始 | 关系建模很少；主要是 behavior + tools + files | 可被指示引用上传内容，但 citation behavior 不是一等 system panel 强制保证 | Builder 可编辑 files/instructions，并在 preview 中测试；未记录 end-user correction-to-memory loop | Workspace permissions、隐私和 app/action confirmations | 付费 builder access + GPT sharing/store | 很好地示范 instructions 与 knowledge 分离 | 不要只依赖 prompt instructions 做 provenance；用户需要显式 source trace objects | |
| **Personal.ai** | 记忆平台和演化 AI identity | 选择产品层：My AI、Persona Studio、Memory Core | 文档/知识作为 context；experiences/interactions 作为 memory | 明确的记忆架构：encoding、stabilizing、storing、retrieving、updating；relationship memory 被命名为一种类型 | 架构营销中的概念性关系模型强；审阅文档中 consumer-visible evidence model 弱 | 审阅来源中未记录 citation/source-trace UX | Builder 侧可控制 memory behavior 和 guardrails；未记录 end-user correction loop | 强调隐私/安全/治理；集中式治理和权限 | 基础设施 + builder platform + end-user app | 很好地区分 **memory**、**context** 和 **identity** | 不要只有抽象记忆叙事，而没有具体证据控制 | |
| **Letta / MemGPT memory blocks** | Stateful agent framework | 用 memory blocks 和 tools 创建 agents | Files、archives、shared blocks、archival memory | **最佳显式 schema**：memory blocks 具有 label、description、value、limit；shared memory；archival memory | 可在独立 blocks 中建模 persona 与 human；支持 agents 间共享记忆 | 开发者侧 trace/eval tools；默认不是精致的消费级 citation drawer | **是**；blocks 可编辑，agents 可更新它们，HITL 可 gate actions | Read-only blocks、HITL approvals、structured evals | 开源/开发者平台 | Persona Agent 的 Memory Card IA 和 authority levels 的优秀基础 | 不要把原始 block labels/descriptions 直接暴露给普通用户 | |
| **Mem0** | 面向 agents/apps 的 memory layer | 通过 API/dashboard 添加、搜索、更新、删除 memories | conversations、project data、direct imports；平台文档中有 multimodal support | CRUD memory objects、graph memory、advanced retrieval、decay、audit logs | Entity-scoped memory 可按 user/agent/app/run 分区 | 没有消费级 citation UI；有强 observability 和 retrieval scoring | **是**；feedback API、update/delete flows、dashboard visibility | Governance、audit logs、retention controls、memory decay、evaluation | Dev platform / infra SaaS | 文档最完整的从 feedback 到 memory/search improvement 的 correction loop | 不要把 infra-level vocabulary 直接泄露到日常聊天 UX | |
| **SillyTavern character card / lorebook / world info** | 面向角色扮演和控制的 power-user local frontend | 创建 character card，添加 personas、lorebooks、RAG data bank | Character cards、world info/lorebooks、Data Bank 中的 docs | 高度显式可编辑结构：character description、scenario、notes、world info entries、persona lore、chat lore | 通过按 character/persona/chat 分配 prompt/lore 实现强建模 | RAG chunks 会被插入，但未记录一等 citation UX | 是，通过手动编辑 cards/lorebooks/prompts；不是 guided correction loop | 本地/自管理；最小集中式安全；power-user controls 占主导 | 免费/开源 | 显式可编辑 memory/lore objects 和 scoped lore sources 的重要启发 | 不要复制旋钮密集的专家 UI；对多数用户太复杂 | |
| **LlamaIndex** | RAG / agent framework | 在代码中构建 indexes 和 query engines | 文档进入 indexes | Response objects 带有 `source_nodes`；evaluator framework 用于 faithfulness/relevancy | 没有原生 relationship model；由 builder 定义 | **是**，通过 CitationQueryEngine 和可检查 source nodes | Builder 侧 correction 和 eval，而不是 end-user product flow | Faithfulness 和 relevancy evaluators | Dev framework | claim-to-source mechanics 和 groundedness eval 的最强参考 | 不要把 retrieved nodes 等同于可信 persona memory，除非有 relationship-aware filters | |
| **Dify** | 带 knowledge 和 monitoring 的可视化 app/workflow 平台 | 创建 knowledge base，连接到 app，调 retrieval，启用 citation features | 文件进入 knowledge base；logs/conversations 产生 annotations | Knowledge bases、retrieval logs、annotation library | 不是人格系统，但支持 app-level metadata filters 和 curated response memory | **是**；文档明确说可启用“Citation and Attribution” | **是**；把 responses 编辑成 annotations，批量导入 Q&A，跟踪 similarity/hit rate | Logs、monitoring、annotation controls | 开源 + cloud | logs-to-annotation loop 是把好答案和纠错转化为 reusable assets 的最佳 operational loop | 不要只用 canned annotation replies 替代 evidence；source trace 应和“approved answer”分开 | |
| **RAGFlow** | 开源 RAG engine | 构建 datasets/RAG workflows；支持 human intervention in chunking | 异构文档 | Dataset/chunk oriented，而非 persona memory oriented | 不强调 person-modeling | **是**；README 强调 grounded answers、key references 和 traceable citations | 强调 human intervention in chunking/retrieval；审阅来源中未充分记录 answer-level correction loop | Chunk visualization、human intervention、enterprise options | 开源 + cloud | citation drawer 和 reference trace 在 retrieval-heavy systems 中的强示例 | 不要把 RAG-document citation 与 persona-evidence provenance 混淆；persona 还需要 speaker/time/relationship trace | |

## 对研究问题的直接回答

### 哪些产品明确向用户展示记忆

清楚记录的例子包括 **ChatGPT Memory**、符合条件用户可用的 **Claude Memory**、**Letta** memory blocks、**Mem0** dashboard memory inspection、**SillyTavern** character/lore objects，以及 **Dify** annotations。ChatGPT 暴露 saved memory management；Claude memory 据公开报道可在设置中查看/编辑；Letta 和 Mem0 为 builders 暴露显式 memory objects；SillyTavern 暴露 character cards 和 lorebooks；Dify 暴露 annotation entries 和 logs。

**Delphi** 会显示 answer citations，但审阅的公开材料没有验证 user-facing memory card browser。**OpenAI GPTs** 向 builder 暴露 uploaded knowledge files，但不是持久 user-memory manager，并且 GPTs 明确每次对话从头开始。审阅的 **Character.AI** 公开文档没有验证显式 memory manager。**Personal.ai** 大量讨论 memory architecture，但审阅的公开材料没有验证 consumer-facing memory-card UI。

### 哪些产品允许用户编辑记忆

文档中最强的编辑支持来自 **ChatGPT Memory** 的 forgetting/manage controls、公开报道中的 **Claude Memory**、**Letta** 的 block updates 和 read-only flags、**Mem0** 的 update/delete APIs 与 dashboard workflows、**SillyTavern** 的 editable cards/lorebooks，以及 **Dify** 从 logs/conversations 创建或编辑的 annotations。

对于 **OpenAI GPTs**，builders 可以编辑 knowledge 和 instructions，但这是 GPT configuration，而不是 dynamic chat memory。对于 **Character.AI**，审阅文档展示了 conversation feedback 和 training settings，而不是清晰的 personal memory editor。

### 哪些产品展示回答依据或引用

在人格产品中，**Delphi** 是文档最强的例子：它明确宣传来自 source material 的 citations。在 knowledge/RAG 系统中，**Dify** 支持 Citation and Attribution，**LlamaIndex** 提供带可检查 source nodes 的 CitationQueryEngine，**RAGFlow** 强调 key references 和 traceable citations。**SillyTavern** 会注入相关 chunks，但未记录一等 citation UX。**Character.AI** 明确警告 responses 可能包含 fake evidence，这凸显了缺少 grounded citation guarantees。

### 哪些产品允许用户纠正答案

有三种模式。

第一种是 **ad hoc conversational correction**，如 ChatGPT 和 Claude memory controls，用户可以纠正或告诉系统遗忘，不过在审阅来源中，完整记录的长期流程有限。

第二种是 **structured answer correction**，最佳代表是 **Dify annotations**，用户可以把 conversations 或 logs 中的答案编辑成“perfect answer”；以及 **Mem0**，用户可以提供带原因的正/负反馈，然后更新或删除 memories。

第三种是 **prompt/lore correction**，由 **SillyTavern** 和 **Letta** 展示：用户或 builder 直接修改 character definitions、lore 或 memory blocks。

### 哪些产品会把纠错转化为长期记忆、训练样本、规则或证据降权

文档最清楚的案例是 **Mem0**、**Dify** 和 **Letta**。

Mem0 存储反馈，并用它提升 memory accuracy 和 search；它还支持 direct update/delete，以及一种 memory decay mechanism，在搜索时温和降低 stale memories 的权重。

Dify 会把修正后的 responses 转化为 **annotations**，作为 curated answer library，可对语义相似的问题绕过 generation。

Letta 允许对 memory blocks 进行长期更新，包括 shared blocks 和 read-only rules，因此 corrections 可以变成 persistent memory 或 policy。

Character.AI feedback 可能贡献于模型改进，但审阅来源没有显示从“this answer is wrong”到“this memory/rule/source changed for me”的用户可追踪路径。ChatGPT 同样记录了 memory management 和 forgetting，但审阅来源中没有完整的 correction-to-evidence-reweighting pipeline。

### 哪些产品支持 memory usage、memory score、coverage score 或 source confidence

**消费级产品在这里较弱；开发者系统较强。**

LlamaIndex 暴露结构化评估，包括 pass/fail、numerical score、feedback、faithfulness 和 relevancy evaluators，并且可按 source node 评估。Letta Evals 展示 average scores 和 pass rates。Mem0 暴露 memory evaluation、memory search scoring、feedback analytics 和 decay-adjusted score behavior，虽然不是每个内部因素都公开展示。Dify 暴露 retrieval testing、retrieval records 和 annotation similarity/hit-rate analytics。

这意味着 Persona Agent 有一个真实的空白机会：很少有面向终端用户的人格产品，能以简单、人类可读的方式，清楚展示 **memory usage**、**coverage**、**confidence** 或 **groundedness**。

## 推荐交互模型

你的 PRD 已经正确地把 speaker-neutral normalization、role binding、source spans、evidence panel 和 typed correction categories 放在中心。我会做的主要升级，是形式化一个**三层信任模型**：**answer → evidence panel → memory cards**。

### Evidence panel 建议

P0 的**最小 evidence panel**应该只包含回答用户真实问题所需的字段：*为什么 agent 这样说？*

| 字段 | P0 | 为什么重要 |
|---|---|---|
| **Answer status** | 是 | `Grounded`、`Partially grounded` 或 `Insufficient evidence` 提供即时信任框架。 |
| **Response mode** | 是 | `Fact`、`Interpretation`、`Style imitation`、`Empathy/companionship`、`Decline/unknown`。这能区分“发生了什么”和“人格可能如何回应”。 |
| **Top supporting sources** | 是 | 展示 1 到 3 个片段，而不是所有 retrieved chunks。 |
| **Source provenance** | 是 | 文件/来源名、speaker、timestamp/date、chat/session。没有 speaker/time 的人格证据是不够的。 |
| **Raw source trace** | 是 | 一键从 snippet 跳到完整原文片段或完整对话窗口。 |
| **User actions** | 是 | `Supports answer`、`Irrelevant`、`Wrong source`、`Don’t use again`。 |
| **Confidence / groundedness score** | P1 | 基础 UX 可用后有价值；如果校准不好，首版会太嘈杂。 |
| **Coverage score** | P1 | 在 persona 层面有帮助：“这个 topic 上我们有多少证据？” |
| **Retrieval reason / why chosen** | P1 | 对调试和 power users 有用，但不是所有用户都需要。 |
| **Contradiction alert** | P1 | 如果 evidence 冲突，显示“Sources disagree”，而不是过度综合。 |

设计原则应当是：chat bubble 满足用户的情感或实际需求，而 evidence panel 回答理性问题 **“why this answer?”** 这是 Persona Agent 与普通陪伴产品之间的关键区别。

### Memory Card 信息架构

**Memory Card** 应该是位于 raw evidence 与 generated answer 之间的单元。它必须让普通用户能理解，同时又足够结构化，可用于 retrieval、ranking 和 correction。

| 字段组 | 推荐字段 |
|---|---|
| **Identity** | `memory_id`、title、short canonical statement |
| **Type** | `episode`、`fact`、`preference`、`relationship`、`opinion`、`style cue`、`boundary rule`、`uncertain inference` |
| **Scope** | subject = `persona / user / other`、visibility scope、topic tags |
| **Temporal** | event time、first seen、last verified、freshness |
| **Relational** | related person(s)、relationship label、interaction context |
| **Content** | concise human-readable summary、optional longer interpretation |
| **Evidence** | linked source spans、source count、import batch、original conversation/session references |
| **Trust** | confidence、groundedness status、contradiction flag、disputed flag |
| **Control** | status = `active / muted / archived / blocked`、editable notes、owner/editor |
| **System fields** | extraction method、retrieval frequency、last used、correction history |

这里有两条实用规则很重要。

第一，**不是所有 memory card 都应当平等**。“他偏好简洁回答”和“他在 2025-03-01 说过 X”不应拥有相同的证据地位。事实、偏好和风格线索应当有视觉区分。

第二，**memory cards 应该 source-first，而不是 summary-first**。Card summary 很有用，但只有当用户能检查原始支持证据时，card 才值得信任。这正是你的 source-span 和 memory-editor requirements 所暗示的方向。

### Feedback taxonomy

当前 PRD 的 correction categories 很强。我会把它们稍微扩展成一种 taxonomy，让每个错误都能直接映射到系统动作。

| Feedback type | 用户可见措辞 | 系统动作 | 长期效果 |
|---|---|---|---|
| **Unsupported fact** | “他们从没说过这个。” | 标记 answer span unsupported；检查 cited sources | 对 source/use 降权；创建 counterexample |
| **Wrong source** | “这个引用不能支持该主张。” | 解除 claim-source link | 降低 evidence weight；改进 retrieval supervision |
| **Outdated memory** | “这以前是真的，但现在不是了。” | 更新或 supersede memory card | 替换 card；保留历史 |
| **Wrong interpretation** | “你从证据中过度推断了。” | 标记 claim 为 interpretation error | 降低该 topic 的推断激进程度 |
| **Style mismatch** | “他们不会这样说。” | 添加 style correction | 更新 style cues，而不是 factual memory |
| **Relationship mismatch** | “这更像导师关系，不是恋爱/朋友关系。” | 更新 relationship model | 改变未来语气和建议框架 |
| **Boundary violation** | “不要以他们的身份回答这个话题。” | 添加 boundary rule | 持久拒答或 disclaimer policy |
| **Privacy / sensitivity concern** | “不要在聊天中暴露这段记忆。” | 将 card 静音或从 generation 中隐藏 | 持久 blocked-memory list |
| **Coverage gap** | “你缺少重要先例/上下文。” | 请求补充 evidence 或 interview answer | 添加缺失 memory card 或 source |
| **Preferred answer** | “问到这个时，用这个答案。” | 创建 curated response 或 reusable rule | 面向 recurring queries 的 annotation-like fast path |

这个 taxonomy 有意区分**事实**、**风格**、**关系**、**边界**和**覆盖缺口**。如果把它们折叠成通用 thumbs-down，系统会学错东西。Mem0 和 Dify 是这里的好参考，因为它们把 feedback 当成结构化信号，而不只是 sentiment。

### 纠错入口应该放在哪里

最佳设计是**多入口、单路由**。

主要纠错入口应该放在**聊天消息**上，因为用户通常最先在那里感到失败。

最高价值的次级纠错入口应该放在 **evidence panel** 内，因为许多失败其实是 source-selection failure，而不是 answer failure。

**Memory editor** 应是高级修复界面，面向想长期 curate 系统的人。

所以规则是：

- **Chat message** 处理快速、情绪化的“这个回答不对劲”。
- **Evidence card** 处理“这个来源或推理不对”。
- **Memory editor** 处理“这个底层记忆对象需要持久变更”。

这是在不损失控制力的情况下保持简单性的最清晰方式。

### 如何避免展示过多复杂性

关键是按**意图**分层可见性，而不是按用户类型分层。

默认视图只应显示：
- answer，
- 一个小的 trust status chip，
- 一个“Why this answer”入口，
- 以及可能的一个 top citation preview。

展开视图应显示：
- 1 到 3 个 evidence snippets，
- provenance metadata，
- 以及 correction options。

高级视图应显示：
- full memory card，
- all linked sources，
- confidence/dispute state，
- correction history，
- 以及 editor controls。

SillyTavern 是一个有用的反模式：它证明高级控制很有价值，但也展示了 memory/persona UI 会多快变得对普通用户过密。Persona Agent 应该保留这些系统的能力，而不是复制它们的暴露程度。

## 功能优先级、P0、P1 和 P2

### 功能优先级表

评分尺度：**1 = 低，5 = 高**。对于**工程成本**和**安全风险**，分数越高越糟。

| Feature | User value | Differentiation | Demo impact | Engineering cost | Safety risk | Technical feasibility | Fit with evidence-first persona |
|---|---:|---:|---:|---:|---:|---:|---:|
| Speaker-neutral normalization + role binding | 5 | 5 | 4 | 3 | 2 | 5 | 5 |
| Minimal evidence panel | 5 | 5 | 5 | 3 | 2 | 4 | 5 |
| Raw source trace viewer | 5 | 4 | 4 | 3 | 2 | 5 | 5 |
| Memory card editor | 4 | 5 | 4 | 4 | 2 | 4 | 5 |
| Correction taxonomy + deterministic routing | 5 | 5 | 4 | 4 | 2 | 4 | 5 |
| Inline citations in answer text | 4 | 4 | 5 | 3 | 1 | 4 | 4 |
| Groundedness / faithfulness eval | 4 | 4 | 3 | 4 | 1 | 4 | 5 |
| Coverage score / persona score | 4 | 4 | 3 | 4 | 1 | 3 | 5 |
| Interview mode for evidence gaps | 4 | 4 | 4 | 3 | 2 | 4 | 4 |
| Memory graph | 3 | 4 | 4 | 5 | 2 | 3 | 4 |
| Voice clone / multimodal persona | 2 | 3 | 5 | 5 | 5 | 3 | 2 |
| Exposed chain-of-thought viewer | 1 | 1 | 2 | 3 | 4 | 5 | 1 |

### P0 结论

**P0 必须做**
- Speaker-neutral normalization
- 用户确认的 role binding
- Source-span retention
- Minimal evidence panel
- Raw source trace viewer
- Typed correction capture
- Basic memory card list，即便 extraction 部分是手动的
- 清晰的“insufficient evidence”行为，而不是 speculative roleplay

这些功能最直接地验证核心论点：导入证据可以产生既**有说服力又可检查**的人格回答。

**P0 可以裁剪**
- Memory graph
- Automatic interview mode
- Coverage score
- Trust/confidence numerics
- Non-essential analytics dashboards
- Multimodal memory
- Voice features

这些会提高深度，但不是证明产品独特价值所必需的。

### P1 结论

**P1 应添加**
- Automatic memory card extraction + review queue
- Inline citations
- Source filters
- Confidence / groundedness labels
- Topic coverage / persona score
- Interview mode for evidence gaps
- 面向重复问题的 Dify-style correction-to-curated-answer path
- Mem0/Letta-style durable correction effects on memory objects

这是 Persona Agent 开始同时超越 generic memory assistants 和 raw RAG tools 的阶段。

### P2 结论

**P2 可以稍后添加**
- Memory graph
- Advanced analytics
- Shared/multi-user persona governance
- Multimodal evidence
- Distribution channels
- Versioning and experiments
- Selective proactivity

### 不推荐

两件事应主动降级优先级。

第一是早期阶段的**voice cloning**。它的安全和同意负担明显高于 text persona，并且会分散 evidence-product thesis 的注意力。

第二是**暴露 chain-of-thought**。用户需要 provenance，而不是隐藏推理转储。你的 PRD 提到 folded thought display，但对这个产品来说，更好的原语是 **source trace + answer-type tags + correction affordances**，而不是 chain-of-thought exposure。

## 信任、安全与 PRD 变更

### 最小信任与安全计划

因为 Persona Agent 处理真实人物、亲密历史和关系推断，最小安全层应包括明确披露、范围限制，以及 correction-first refusal behavior。

#### P0 页面

| 页面/界面 | 应该做什么 |
|---|---|
| **Persona creation disclosure** | 解释 agent 是基于可用证据的 AI reconstruction，而不是该人本身 |
| **Import consent / sensitivity check** | 警告私密或第三方内容，并询问上传者是否有权使用这些数据 |
| **Chat header trust state** | 显示“Evidence-based persona” + source coverage status |
| **Evidence drawer** | 让用户检查并挑战 answer 的依据 |
| **Memory editor / blocked topics** | 允许静音敏感 memories 并设置 topic boundaries |
| **Safety fallback modal** | 当用户要求证据不支持的确定性，或要求对真实人物进行不安全模拟时触发 |

#### P0 文案

**Creation disclosure**
> This persona is an AI interpretation built from the material you provide. It may reflect patterns in the evidence, but it is not the original person and should not be treated as their definitive intent or consent.

**Low-evidence answer state**
> I can answer in their style, but the available evidence for this topic is weak. I’ll separate what is directly supported from what is my best interpretation.

**Boundary warning**
> This topic is outside the allowed simulation boundary for this persona. I can summarize documented evidence, but I won’t roleplay a definitive answer for them here.

**Correction CTA**
> Something off? Correct the answer, source, style, or relationship model.

#### P0 政策

- 不隐藏确定性：unsupported responses 必须说明。
- 不静默覆盖记忆：实质性 corrections 应该可 review。
- 不对真实人物作无来源敏感主张。
- 不在 blocked topics 上进行 persona simulation。
- Memory muting 必须比 memory creation 更容易。
- 对 memorial / grief / dependency-sensitive use cases，默认更多 disclaimers、更少拟人化确定性。

这些 guardrails 不仅来自良好设计卫生，也受到 AI companion 市场中已经可见的更广泛安全压力支撑。

#### 拒答示例

**Unsupported certainty**
> I can’t say “this is definitely what they would do” because the current evidence doesn’t support that level of certainty. I can show the closest related messages and summarize the pattern they suggest.

**Blocked topic**
> I can summarize what the record shows about this topic, but I won’t impersonate them giving a direct answer here because this topic is restricted for this persona.

**Privacy-sensitive request**
> I can’t surface private or sensitive memories from the imported material in this context. If you want, I can provide a higher-level summary without quoting the underlying source.

### 我会立即对 PRD 做的变更

你的 PRD 方向很强。我会做如下强化、降级和新增。

#### 应该强化什么

强化 **evidence object model**。当前 PRD 明确想要 evidence、source spans 和 memory cards，但它应该显式定义 evidence schema，包括：`claim_id`、`source_span_id`、`speaker`、`time`、`confidence`、`support_type` 和 `dispute_status`。否则 evidence panel 可能变成纯 UI，而不是一个真实产品原语。

强化以下内容之间的区别：
- **raw evidence**
- **memory card**
- **profile field**
- **rule/boundary**
- **generated answer**

这种分离正是 Letta、Mem0 和 Dify 等系统在结构上做对的地方。

强化 **correction routing spec**。对每种 feedback type，定义确定性写入行为：
- update memory，
- attach counter-evidence，
- create annotation，
- add boundary，
- mute source，
- 或 open manual review。

#### 应该降级什么

把 **thought chain display** 从产品需求降级为 internal debug-only 或 power-user-only。用户需要 provenance，而不是隐藏推理展示。

把 **Memory Graph** 从近期野心降级为后期增强。它视觉上有吸引力，但 evidence panels 和 memory cards 会更早提供产品价值。

降低早期阶段的**广泛 multimodal ambition**。文本证据质量和信任机制比增加更多模态界面更重要。

#### 应该新增什么

在生成时添加 **answer-type tagging**：`supported fact`、`interpreted pattern`、`style rendering`、`low-evidence empathy`、`refusal`。这会让 UX 和 evals 都更干净。

添加 **contradiction handling**。如果两个 source spans 冲突，UI 应该说明冲突，而不是把它们合并成一个自信 memory。

添加 **memory status states**：`active`、`disputed`、`muted`、`archived`、`blocked`。

给 chat 添加 **topic coverage state**：“strong evidence”、“limited evidence”或“no evidence”。

添加 **claim-level evals**，而不仅是 answer-level evals。LlamaIndex-style faithfulness 很有用，但 Persona Agent 还需要评估“这句话是否越过了证据”。

### 首先应该原型化哪些页面

最高优先级原型顺序是：

- **Import + normalization timeline preview**
- **Speaker binding page**
- **Chat with evidence drawer**
- **Memory card editor / review queue**
- **Correction flow from message → evidence → memory action**

这个顺序匹配你的核心风险：证明人格对话可以端到端保持可读和可信。

### 哪些竞品流程最值得复刻

最有价值的不是复刻整个产品，而是具体 UX patterns。

复刻 **ChatGPT 的 memory management clarity** 用于基础 controls，但把这些 controls 移到更接近 answer surface 的位置。

复刻 **Dify 的 logs-to-annotation loop**，作为把 corrections 转化为 reusable intelligence 的模型。

概念上复刻 **Letta 的 memory block separation**，但把它呈现为人类友好的 memory cards，而不是 developer blocks。

复刻 **RAGFlow / Delphi 的 citation promise**，作为每个重要答案都能指回真实支持材料的基线预期。

在 backend 和 eval stack 中复刻 **LlamaIndex 的 source-node discipline**，即便用户永远不会看到 “source_nodes” 这个词。

### PRD-ready 交互文案

下面是可以直接放入产品规格或早期线框图的文案。

**Chat trust chip**
- `Grounded in 3 sources`
- `Partially grounded`
- `Low evidence`
- `No reliable evidence`

**Evidence drawer header**
- `Why this answer`
- `Based on these memories and source moments`

**Answer mode labels**
- `Directly supported`
- `Pattern inferred from multiple sources`
- `Style rendering only`
- `Evidence insufficient`

**Memory card actions**
- `Keep using`
- `Edit summary`
- `Mark disputed`
- `Mute from future answers`
- `Open original conversation`

**Correction menu**
- `This fact is wrong`
- `This source doesn’t support the answer`
- `This sounds unlike them`
- `The relationship is modeled incorrectly`
- `This topic should be off-limits`
- `You’re missing a key source`

**Low-evidence fallback**
> I found related material, but not enough direct evidence to answer confidently as this persona. I can show the closest references or give a cautious interpretation.

**Contradiction fallback**
> The available sources don’t agree on this point. I’ll show the conflicting evidence instead of forcing a single answer.

**Boundary refusal**
> I can summarize the documented record here, but I won’t simulate a definitive first-person answer for this topic.

### 开放问题与限制

本次审阅的公开来源中，仍有一些领域文档不足。

**Character.AI memory**：我没有找到高置信的官方公开文档，能清楚描述当前显式 memory-manager UI 或 answer-grounding system，因此我保守看待它的记忆能力。

**Claude memory**：我通过 Anthropic help center 验证了 Projects，但一些详细 memory-edit 行为来自公开报道，而不是审阅集合中非常详细的 Anthropic support article。

**RAGFlow docs**：live docs 在审阅会话中只能部分访问，因此 citation UX findings 主要依赖 public README 和 product site messaging。

即便存在这些限制，产品方向仍然清晰：最大的机会是把**消费级关系 UX**与**开发者级 provenance primitives**结合起来。这个组合在今天的市场中仍然大体缺失。
