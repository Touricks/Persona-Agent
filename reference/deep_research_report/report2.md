# 基于证据记忆的人格 Agent 竞品分层与产品定位研究

## 执行摘要

你的 PRD 已经把产品边界定义得很清楚：这不是普通陪伴 Bot，而是一个**以真实关系资料为输入、以 speaker-neutral canonical timeline 为中间层、以用户手动角色绑定为身份权威、以证据/档案驱动人格对话为输出**的系统；P0 的目标也不是“聊得像”，而是“导入真实关系资料 → 正确绑定人格 → 生成可追溯文本对话”。这意味着，你真正要比较的不是泛化的 AI 角色聊天市场，而是四类不同但会被用户或投资人混淆的产品：**数字分身/知识分身平台、真人记忆/纪念型问答产品、陪伴型人格产品、以及 Agent 记忆基础设施**。

基于公开官方资料与原始文档，结论非常明确：在你给定的名单里，**没有发现一个“能力等价”的全栈直接竞品**，即没有哪家同时把“私有关系材料导入、speaker-neutral 归一化、用户确认身份绑定、源片段级证据追溯、资料不足时显式拒答”做成端到端主产品。最接近你的有两组：一组是 **Delphi、Personal.ai** 这类“数字心智/记忆平台”，它们擅长把创作者知识或个人内容变成可对话分身；另一组是 **HereAfter AI、StoryFile** 这类“真人记忆/纪念型问答”，它们擅长把真实人的采访、录音、照片或视频变成交互内容。但前者缺少“关系身份绑定 + 证据面板”，后者缺少“私有双边聊天导入 + canonical timeline + role binding”的产品结构。

从产品定位看，你最清晰的差异化不应该落在“陪伴人格”或“理想人格创建器”，也不应该在 P0 直接打“专家分身”。最优路径是：**把自己定义为“真实关系记忆”的证据型人格系统**。原因有三层。首先，P0 已经天然围绕真实聊天记录导入、角色绑定和可追溯对话来设计，这和“真实关系记忆”完全同构。其次，和 Delphi、Personal.ai 这类专家分身平台相比，你的核心壁垒不是“内容量”，而是“关系记录 + 绑定正确性 + 证据可回看”。再次，和 Replika、Nomi、Kindroid、Character.AI 这类陪伴/角色聊天产品相比，你可以主动避开“依赖情绪留存、弱证据、强拟人”的风险路径，把信任建立在证据而不是沉浸感上。

因此，本报告的核心建议是：**P0 聚焦“真实关系记忆”**，一句话定位建议为：**“把真实关系资料转成可绑定、可检索、可回溯的人格对话系统。”** 这样既能最大化你现有架构的优势，又能形成与通用 GPT Builder、数字分身平台、陪伴型 AI、开源记忆框架不同的独立品类心智。

## 研究基线与比较框架

### 你的产品真正要比较的对象

从 PRD 看，你的产品核心不是“我能生成一个人格”，而是“我能基于**真实资料**、在**身份绑定正确**的前提下，输出**有证据来路**的人格回应”。PRD 中已经明确了几个决定性的结构：支持微信/飞书导入；导入后先做 **speaker-neutral normalization**，保留原始 speaker label、时间戳、消息顺序与 source span；再由用户手动把说话人绑定到 `ideal_role / user / others`；并通过 profile、memory cards 和证据面板生成可追溯对话；当资料不足时，系统应明确说“当前资料不足以判断”。这些结构共同把你的产品推向“**证据型人格系统**”，而不是“提示词型角色扮演”或“情感陪伴聊天器”。

这直接决定了竞品框架必须分层，而不能混成一个“AI 角色聊天市场”。如果不分层，就会把“能聊天的东西”都看成对手，结果产品定位会被 Character.AI 或 Replika 这种高 DAU、高沉浸但弱证据的产品带偏。更合理的做法，是按**人格来源**与**信任机制**来分。按这个口径，至少要比较四层产品：一层是以采访/个人档案/内容资产形成“真人或专家分身”的产品；一层是以开放式陪伴、角色扮演、情感持续性为卖点的 companion 产品；一层是提供 stateful memory / agent orchestration / self-hosted control 的底层框架；最后才是与你最相关的那一小簇——面向**真实人物、真实材料、真实关系**的记忆型问答系统。

### 建议采用的比较维度

建议你后续所有内部评审、投融资材料与对外定位，都坚持使用以下维度，而不是用“有无记忆”“像不像真人”这种过于宽泛的说法。

第一组维度是**数据来源**。你的关键优势是“私有关系资料”，尤其是双边聊天、时间线、说话人结构和 source span。Delphi 强调网站、社交媒体、播客和写作等创作者内容；Personal.ai 支持文件、URL、文本、媒体以及 Google Drive、OneDrive、Gmail、Outlook 等多种 memory upload；HereAfter 和 StoryFile 则更多来自录音、访谈、照片和结构化视频回答。也就是说，别人更像“内容分身”或“采访式记忆”，你的输入更像“关系证据库”。

第二组维度是**记忆证据可追溯性**。这是你最需要坚持的主轴。OpenAI GPTs 可以加入 extra knowledge 和 actions，但其官方定位是“custom versions of ChatGPT”，不是 turn-level evidence system；研究还显示，GPT 知识文件与 Actions 存在知识泄露和数据暴露风险。Personal.ai、Delphi、Replika、Nomi 都强调记忆和连续性，但公开产品定位并没有把“回答后展示证据片段/原文 source span”作为信任核心。StoryFile 会明确说“每个回答都来自真实采访”，这是很强的真实性 framing；但它更接近“采访片段匹配”而不是“聊天证据链”。

第三组维度是**人格绑定模型**。你的 PRD 里最稀缺的设计，其实不是“记忆”本身，而是“绑定正确性优先于 LLM 猜测”，即先 canonicalize，再由用户确认谁是 `ideal_role`、谁是 `user`。大多数平台的人格建模方式是 prompt/backstory/persona directives/character file。OpenAI GPTs 是 instructions + knowledge + actions；Personal.ai 是 persona directives + Memory Core；Replika/Nomi/Kindroid 是用户定义或共同演化的 companion identity；Letta/ElizaOS 更像 agent memory blocks 与 character config。你这里的差异，是**把“身份绑定”从 prompt 工程升级为产品中的显式、可确认、可重复的关键步骤**。

第四组维度是**实时交互与离线生成**。很多 companion 产品和 GPT builder 天然以实时聊天为主，而你的产品其实是“离线人格资料工程 + 在线问答”的混合流程。StoryFile 先拍摄数百个回答，再让观众实时问；HereAfter 先录制人生故事，再让家人提问；Delphi 先同步内容与补问，再让分身工作；Letta、Mem0 则是让状态持续存在于系统中。对你来说，P0 不应该过早追求音视频或实时语音，而应把“导入—归一化—绑定—证据对话”这条离线到在线链路先打穿。

第五组维度是**隐私/合规**。当输入从 public content 变成私有聊天记录时，合规不再是附加项，而是购买决策的一部分。Personal.ai 公开强调 GDPR、HIPAA、SOC 2、ISO 27001、加密与 OAuth；Mem0 的 Trust Center 公开列出 HIPAA、SOC 2 Type I、GDPR 进度，以及数据加密与删除控制；OpenAI GPTs 官方说明与 builders/third-party APIs 的数据边界，但研究也指出 GPT 知识文件和 Actions 可能带来泄露面；HereAfter 明确说只有授权人员可访问，且不会售卖信息；SillyTavern 则走另一条路线：不提供 hosted service，也不程序化追踪用户数据。你自己的定位如果要稳，就必须把“私有关系材料的导入、删除、导出、最小权限、角色授权”写成产品 story，而不是只写在法务页面。

## 竞品分层与分层图

### 竞品分层图

```mermaid
flowchart LR
    PA[Persona Agent<br/>基于证据记忆的人格 Agent]

    subgraph L1[最接近的比较层]
        D[Delphi]
        PAI[Personal.ai]
        HA[HereAfter AI]
        SF[StoryFile]
    end

    subgraph L2[平台替代与能力参考层]
        GPT[OpenAI GPTs]
        LETTA[Letta]
        MEM0[Mem0]
        ELIZA[ElizaOS]
        ST[SillyTavern]
    end

    subgraph L3[高风险但高流量的陪伴层]
        CAI[Character.AI]
        REP[Replika]
        NOMI[Nomi]
        KIND[Kindroid]
    end

    PA -->|专家/数字分身替代| D
    PA -->|记忆平台替代| PAI
    PA -->|真人记忆场景替代| HA
    PA -->|采访式真人问答替代| SF

    PA -->|通用 Builder 替代| GPT
    PA -->|State / Memory 基础设施| LETTA
    PA -->|Memory Infra| MEM0
    PA -->|Agent OS / 开源骨架| ELIZA
    PA -->|本地角色工作台| ST

    PA -->|情感陪伴市场噪音与风险对照| CAI
    PA -->|情感陪伴产品逻辑| REP
    PA -->|高沉浸 companion 范式| NOMI
    PA -->|“无过滤”陪伴范式| KIND
```

这张图表达的是“**应被纳入比较，但比较目的不同**”，而不是“谁都和你一样”。Delphi、Personal.ai、HereAfter AI、StoryFile 之所以进入最接近层，是因为它们真的会出现在“为什么不直接用别家做数字人/记忆人”的讨论中；GPTs、Letta、Mem0、ElizaOS、SillyTavern 是替代路径或能力参考；Character.AI、Replika、Nomi、Kindroid 则更适合作为**风险反例或留存机制参考**，而不是你应该跟随的主定位。

### 各层的判断理由

**最接近的比较层**里有两种不同方向。Delphi 与 Personal.ai 都在讲“你的知识/记忆/数字心智可以变成可对话对象”：Delphi 让用户连接网站、社媒、播客、写作和文档来“digitize your mind”，还支持 voice calling、Slack、CRM、API、WhatsApp/SMS 等；Personal.ai 则把 Memory Core、identity、directives、memory upload 和 privacy/governance 做成基础平台。这两者与 Persona Agent 的相似点是“把内容资产转成一个持续可对话的 persona”；但它们的核心输入更多是**创作者内容或多源个人数据**，而不是**双边关系记录中的证据时间线**。

同一层里的 HereAfter AI 与 StoryFile，则更靠近“真实人的记忆被保留下来并被问答访问”的方向。HereAfter 的逻辑是用虚拟采访者和录音/照片把人生故事组织起来，再让授权家人用语音提问；StoryFile 的逻辑是先拍摄结构化回答，再实时匹配观众问题，明确宣称“每个回答都来自真实采访”。这两者和你的相似点是“强调真实性”和“对某个具体人建立交互通道”，但它们都不是围绕微信/飞书聊天记录、说话人归一化与用户绑定来设计。

**平台替代与能力参考层**里的 OpenAI GPTs、Letta、Mem0、ElizaOS、SillyTavern，更像“如果别人不用你，可能会拼搭出的替代方案”。OpenAI GPTs 允许 instructions、extra knowledge、actions 与 internal-only GPT；Letta 提供 stateful agents、memory blocks、shared/archival memory 和 self-hosted remote API；Mem0 提供 drop-in persistent memory、自托管与多框架集成；ElizaOS 提供 persistent memory、plugins 与 deploy anywhere；SillyTavern 则是本地安装的 power-user 前端，支持多模型 API、lorebooks、TTS、第三方扩展，且不提供 hosted service。它们都很有参考价值，但都没有把“关系材料导入 + 角色绑定 + 证据面板”做成核心产品体验。

**高风险但高流量的陪伴层**则是你最该主动切开的品类。Replika 的叙事是“AI friend to do life with”，强调 always remembers what matters、通话、自定义与自拍；Nomi 明确卖点是 AI friend/girlfriend/boyfriend/friend with a soul，强调 memory、emotion、unfiltered chats、proactive messaging、voice、group chat 和 ideal partner；Kindroid 在高质量报道中被描述为订阅型、偏“private thoughts”的无过滤 companion；Character.AI 则已经因为未成年人安全问题建立了专门 Safety Center 并对 teen safety 采取措施。它们共享一个强逻辑：**以情感连续性与陪伴沉浸感为产品中心**。这和你的 P0 目标不是一回事，甚至在风险管理上方向相反。

## 竞品矩阵与直接竞品判定

### 竞品矩阵

> 说明：表中“可追溯性”专指**是否把回答与可回看的原始证据建立产品级链接**，不是泛指“有记忆”。未在官方/原始资料中明确的商业模式、定价、用户规模，统一记为“不明”。

| 产品 | 分层 | 数据来源 | 记忆证据可追溯性 | 人格绑定模型 | 实时交互 / 离线生成 | 隐私 / 合规 | 目标场景 | 商业模式 | 技术栈 / 可扩展性 | 竞争角色 | 依据 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Delphi** | 数字分身 | 社媒、网站、播客、写作、文档、视频等内容资产 | 弱 | 创作者/专家的单一 Digital Mind；通过补问和语音样本 refine | 聊天 + 语音；先训练后分发 | 公开资料中未见证据级隐私/合规主叙事 | 专家、教练、作者、公众人物的知识分身 | Free / $79 / $299 / Custom | Slack、CRM、API、WhatsApp/SMS、定制应用 | **策略直接竞品** | |
| **Personal.ai** | 记忆平台 / Persona Builder | 文件、URL、文本、媒体、Google Drive、OneDrive、Gmail、Outlook 等 | 弱到中 | Persona Studio / Persona Directives / Memory Core；非关系角色绑定 | DM / Channels / Stateful AI | GDPR、HIPAA、SOC 2、ISO 27001、加密、OAuth | 个人 AI、企业 persona、memory infra | 不明 | 文档/API/权限/多集成，平台化强 | **策略直接竞品** | |
| **OpenAI GPTs** | 通用 Builder 平台 | Instructions、extra knowledge、third-party actions、企业内部数据集 | 弱 | Prompt / Knowledge / Actions；无 speaker-neutral 绑定 | 实时聊天为主 | Builders 看不到用户聊天；第三方 API 发送需用户选择；但知识文件/Actions 存在泄露研究风险 | 通用定制助手 | ChatGPT 计划内能力；builder 收益细则不明 | 封闭平台 + Actions 生态 | **功能参考** | |
| **Character.AI** | 角色聊天 / 娱乐 | 用户创建角色与持续聊天为主 | 弱 | 角色设定/社区发布 | 实时聊天 | 官方重点放在 Safety Center、家长工具与 teen safety | 娱乐、角色聊天、社区角色 | 不明 | 封闭消费应用 | **风险反例** | |
| **Replika** | AI 陪伴 | 用户持续对话、兴趣、关系、计划与自定义 | 弱 | “Rep” 持续陪伴身份；非真人证据绑定 | 实时聊天、通话、自拍等 | 公开首页未以证据合规为核心卖点 | 陪伴、情绪支持、自我成长 | 不明 | 封闭消费应用 | **风险反例** | |
| **Nomi** | AI 陪伴 | 自定义 backstory、用户偏好、链接、图片、持续聊天 | 弱 | 理想朋友/伴侣/导师；非证据绑定 | 聊天、语音、主动消息、群聊、自拍 | 官方宣称匿名聊天、不向第三方共享，且强调“unfiltered” | 朋友、伴侣、导师型陪伴 | 免费起；订阅存在；官方价格不明 | Companion API / partnerships 存在，但产品整体封闭 | **风险反例** | |
| **Kindroid** | AI 陪伴 | 官方公开细节检索受限；公开报道显示为可定制陪伴型对话 | 弱 | 用户定义的 Kin；非证据绑定 | 实时陪伴聊天 | 高质量报道中创始人将其定位为“private thoughts”；合规公开口径有限 | 陪伴、关系、角色互动 | 订阅型；当前官方定价不明 | 封闭消费应用；公开开发资料有限 | **风险反例** | |
| **HereAfter AI** | 真人记忆 / 纪念 | 人生故事录音、照片、访谈式采集 | 中 | 真实人物身份固定；由授权家人访问，不做 speaker 绑定 | 先录制后问答；语音问答 | 仅授权者可访问；明确称不售卖信息 | 家庭记忆、纪念、代际传承 | $3.99 / $5.99 / $7.99 月付；另有一次性方案 | 封闭应用 | **场景直接竞品** | |
| **StoryFile** | 真人记忆 / 机构互动 | 结构化采访、专业拍摄、数百条视频回答 | 中 | 采访对象身份固定 | 先录制后实时视频响应 | 机构/博物馆方案；公开合规细节不明 | 博物馆、机构历史、遗产记录 | Demo 销售；公开价格不明 | 机构级视频交互系统 | **场景直接竞品** | |
| **SillyTavern** | 本地角色工作台 | 本地角色卡、lorebooks、各类 LLM API、图像/TTS 后端 | 弱 | 手工 persona / roleplay 配置 | 实时聊天为主 | 不提供 hosted service，不程序化追踪用户数据 | Power users、角色扮演、实验 | 免费开源 | 本地安装、第三方扩展强、支持多 API | **功能参考** | |
| **Letta** | Stateful Agent 框架 | Messages、memory blocks、tools、PDF、外部存储 | 中 | Agent + memory blocks；不是关系身份绑定 | 实时 stateful agent；支持长执行 | 完全开源、可无登录运行、支持 self-host / BYOR | 开发者构建 stateful agents | Free / Pro $20 / Enterprise | API、memory、self-host、BYOR 扩展强 | **功能参考** | |
| **Mem0** | Memory Infra | 应用交互记忆；多框架/多 agent 持久化记忆层 | 中 | 不直接做人格绑定；是 memory layer | 主要作为后台基础设施 | Self-host；HIPAA compliant；SOC 2 Type I compliant；GDPR in progress | 开发者、客服、医疗、教育等 | Start free；细项定价此处不展开 | 框架无关、自托管、审计日志、多集成 | **功能参考** | |
| **ElizaOS** | Agentic OS | Character files、plugins、persistent memory | 弱到中 | Character/personality config；非关系绑定 | 多场景 autonomous agents | 开源、可本地/Docker/Cloud/自建部署 | Agent OS、companion、NPC、研究/运营 agent | 免费开源 | 90+ plugins、TypeScript、deploy anywhere | **功能参考** | |

### 直接竞品、功能参考、风险反例

更精确地说，你面对的不是“一个直接竞品集合”，而是**两类直接竞品 + 两类参考对象**。

**直接竞品**应分成两类看。第一类是**策略直接竞品**：Delphi 与 Personal.ai。它们会在“数字分身”“数字心智”“个人 AI”“memory-based AI”叙事里和你正面相撞，因为它们都承诺把人的内容与经验变成可以持续交互的对象。第二类是**场景直接竞品**：HereAfter AI 与 StoryFile。它们虽然不做微信/飞书聊天导入，但它们在“真实人物被记住、被提问、被再度访问”这一用户心智上，和你抢的是同一笔预算或同一种需求。

**功能参考**则是 OpenAI GPTs、Letta、Mem0、ElizaOS、SillyTavern。它们不是你应该“一句话对标”的产品，但它们分别代表了五个你必须吸收的能力方向：GPTs 代表 builder 体验与 actions 生态；Letta 代表 state persistence、self-host 与 long-running execution；Mem0 代表 memory infrastructure 与 framework-agnostic integration；ElizaOS 代表 pluginized agent OS；SillyTavern 代表 power-user configuration、本地控制与多后端编排。它们都值得拆功能，但不适合作为你的品类归属。

**风险反例**主要是 Character.AI、Replika、Nomi、Kindroid。它们不一定是“坏产品”，但它们会把团队带向错误的优化目标：把留存建立在情绪依赖、拟人深度、无条件陪伴和无证据连续性上，而不是建立在资料真实性、回答可核查、边界明确和资料不足时的克制上。特别是 Character.AI 的 teen safety 压力、Nomi 的“unfiltered”表达、Kindroid 在公开报道中的“private thoughts”立场，以及 Replika 对 emotional intelligence / flourishing / relationship continuity 的强调，都说明 companion 类产品的成长逻辑与“证据型人格 Agent”的信任逻辑不是同一条道路。

## 定位建议

如果只用一句话来定位，我建议是：

**Persona Agent 是一个把真实关系资料转成可绑定、可检索、可回溯的人格对话系统。**

这个一句话有四个关键点，而且都和竞品拉开了清晰边界。第一，它说的是“**真实关系资料**”，不是“公开内容”“通用知识”“自定义 prompt”或“理想伴侣设定”，因此天然区别于 Delphi、GPTs、Character.AI、Nomi 这几类以创作者内容、builder 配置或陪伴设定为核心输入的产品。第二，它说的是“**可绑定**”，把 speaker-neutral timeline 之后的角色绑定提升为产品级步骤，而不是让模型自己猜测谁是谁；这与你 PRD 的身份治理逻辑完全一致。第三，它说的是“**可检索、可回溯**”，把证据面板、source span、memory cards 和“资料不足以判断”做成卖点，而不是做成后台调试工具。第四，它说的是“**人格对话系统**”，既保留了“人格”带来的吸引力，又用“系统”而不是“陪伴者/恋人/分身”降低误解。

建议在定位文案下，用以下几条支撑点反复统一团队口径。

其一，**输入是证据，不是设定**。你的 P0 支持微信/飞书聊天导入，再做 canonical timeline。与 Delphi 的 creator content、HereAfter 的访谈录音、Nomi 的 backstory 相比，你的输入更接近“关系原始材料”。

其二，**身份绑定由用户确认，不把 LLM 猜测当真相**。这点几乎可以视为你的产品哲学。大多数产品允许配置 persona，但很少把“角色确认”当成确定性流程；而你的产品把它放在对话前置步骤里，这是减少身份污染和错误归因的核心。

其三，**回答必须能回到原文或明确承认不知道**。StoryFile 会说“每个回答来自真实采访”，这是很强的真实性示范；但你需要更进一步，把 turn-level source span、evidence panel、事实/推测/陪伴标签做出来，让用户能检查“为什么这么答”。这会成为你相对 GPTs、Delphi、Personal.ai 的真正 moat。

其四，**目标是理解一个人，不是沉浸式拥有一个人**。Replika、Nomi、Kindroid、Character.AI 都高度强调关系强度与情绪连续性；你的产品应该反过来，把“理解 TA 的表达、价值观、历史建议与判断方式”放在前面。这样既符合 PRD，也更能降低伦理与依赖风险。

其五，**隐私是产品卖点，不只是法务条款**。当 Personal.ai、Mem0 已经公开把合规、加密和治理写成产品页面的一部分，而 OpenAI GPTs 的知识文件与 Actions 已被研究指出存在攻击面时，你如果要导入私有聊天记录，就不能只讲“厉害”，必须同时讲“可控”。尤其是导出、删除、下载 canonical JSON、证据禁用与角色复绑能力，都应该进入主叙事。

## P0 聚焦、关键指标与最小可行边界

### 建议聚焦方向

在“真实关系记忆”“专家分身”“陪伴人格”“理想人格创建器”四个选项里，**P0 应明确聚焦“真实关系记忆”**。这是最符合你当前产品真相、也最容易形成市场差异的一项。

首先，它和现有架构高度一致。你的 P0 已经围绕微信/飞书导入、speaker-neutral normalization、用户绑定 `ideal_role / user / others`、可追溯文本对话来设计；这套流程天然要求输入来自真实关系材料，而不是虚构人格模板。把 P0 聚焦到“真实关系记忆”，可以让产品、算法、前端和评测目标全部沿一条线收敛。

其次，它能形成最强的**可验证闭环**。如果做“专家分身”，你会立刻进入 Delphi 与 Personal.ai 的叙事区，那里的竞争点是 creator content 覆盖、公开内容导入、分发渠道与 monetization，对你的 speaker-binding 和 source-span 优势帮助不大。相反，“真实关系记忆”天然有地面真相：原消息、角色身份、历史建议、共同经历都可以拿来评测 groundedness 和 attribution correctness。

再次，它能规避“陪伴人格”的错误竞争。Nomi、Replika、Kindroid、Character.AI 已经把陪伴型产品做成一个高度情绪驱动、强沉浸、强连续对话的赛道。若你在 P0 就进入这条赛道，团队会很容易开始追求“聊得更黏”“更像恋人”“更主动找你”，而这些目标会直接侵蚀你的证据和边界系统。对于基于私有聊天记录的产品来说，这是危险的路径。

最后，“理想人格创建器”更适合作为 P1 或 P2，而不是 P0 的中心。原因很简单：理想人格没有天然 ground truth，角色绑定问题也会弱化，证据面板会更难讲清楚“证据是什么”。它适合作为你在掌握了 evidence system 之后的扩展玩法，而不是用来定义第一性价值。

### 建议采用的 KPIs

下面这些指标，建议直接写进你的 P0 验收表，因为它们和 PRD 的成功定义一致。

| KPI | 定义 | 为什么重要 |
|---|---|---|
| 导入解析成功率 | 在受支持的微信 Markdown / 飞书 TXT 文件中，成功解析 speaker、timestamp、message order 的比例 | 验证“资料可进入系统” |
| Canonical 完整率 | 成功导入后，speaker、timestamp、message order、source span 保留完整的比例 | 验证 speaker-neutral normalization 是否可靠 |
| 角色绑定完成率 | 成功导入后，用户完成 `ideal_role` / `user` 绑定的比例 | 验证关键产品动作是否可完成 |
| 角色绑定纠错率 | 首次绑定后，用户需要重新绑定的比例 | 反向衡量绑定 UI 与 summary 是否足够清楚 |
| 有证据回答率 | 对事实性问题，回答中能挂上至少一个有效 source span 的比例 | 验证“不是黑盒聊天” |
| Unsupported Claim Rate | 用户或评测集判定为“TA 没说过 / 证据不支持”的回答占比 | 这是你比 companion 产品更核心的质量指标 |
| 资料不足时正确拒答率 | 明明没有证据时，系统能否说“不足以判断”而不乱补 | 直接决定信任 |
| 证据面板打开率 | 用户在对话后点击查看证据的比例 | 验证可追溯性是否真的被使用 |
| 纠错闭环修复率 | 用户做出事实/风格/边界纠错后，在后续相似问题中被修复的比例 | 验证 memory / policy 回流是否有效 |
| 首次可信对话时长 | 从上传文件到完成第一次带证据对话的中位时间 | 衡量 P0 端到端可用性 |

这些指标与 PRD 中的 P0 测试点是一致的：PRD 已明确要求导入后 speaker、timestamp、message order 不丢失；normalization 不出现 `ideal_role`；role binding 后结果确定；并提供最小证据面板。你的 KPI 只需要把这些要求转成量化门槛即可。

如果需要给出更可执行的初期阈值，我建议 P0 先盯住这样一组目标：**导入解析成功率 ≥ 85%，Canonical 完整率 ≥ 99%，角色绑定完成率 ≥ 70%，有证据回答率 ≥ 75%，Unsupported Claim Rate ≤ 10%，资料不足时正确拒答率 ≥ 80%，首次可信对话中位时长 ≤ 15 分钟**。这一组目标不算保守，但足以逼迫团队在“证据与绑定”上做正确取舍。这个阈值是基于你 PRD 的结构性目标推导出来的产品建议。

### P0 最小可行边界

下面这份边界清单，建议直接作为 P0 的范围锁定文档。

| 保留到 P0 | 暂不进入 P0 |
|---|---|
| 微信 Markdown / 飞书 TXT 的一对一聊天导入 | 群聊深度建模与复杂 `others` 管理 |
| speaker-neutral canonical timeline 生成与下载 | 自动决定谁是 `ideal_role` 的黑盒自动绑定 |
| 用户确认 `ideal_role / user / others` 绑定 | 未经确认的身份推断直接进入对话 |
| 基础 Profile 编辑 | 复杂公开身份、组织、职业图谱 |
| 文本聊天 | 实时语音、voice cloning、照片记忆 |
| 最小证据面板：引用原消息片段 / 回看原文 source span | 多模态证据推理 |
| 事实 / 推测 / 资料不足 标签 | 情绪化主动消息、恋爱/陪伴机制优化 |
| 用户纠错入口：事实、风格、关系、边界 | 大规模公开分享、人格商店、社区分发 |
| 数据导出与基础删除能力 | 广泛外部渠道分发、Slack/Discord/WhatsApp 集成 |
| 基础评测：正确性、绑定一致性、证据支持率 | monetization、粉丝问答、营销线索收集 |

我会再补一条比功能更重要的**原则边界**：P0 阶段不要把“像不像 TA”作为首 KPI，而要把“**是否答得出证据、是否绑定得对、是否在证据不足时克制**”作为首 KPI。因为一旦你把“像”放在前面，系统就会自然滑向 companion 逻辑；一旦你把“为什么这么说”放在前面，系统才会稳稳站在 evidence persona 这个位置上。这个判断直接来自你的 PRD 目标，也与 Delphi、Personal.ai、HereAfter、StoryFile、GPTs 和 companion 类产品的差异结构相吻合。