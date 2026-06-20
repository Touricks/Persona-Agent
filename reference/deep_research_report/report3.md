# Delphi 对 Persona Agent 的产品深拆报告

## Executive Summary

基于你上传的 Persona Agent PRD 与你明确给出的 P0 范围，我把 Persona Agent 当前目标理解为：**导入真实聊天记录，经 speaker-neutral normalization 与手动 role binding 后，生成一个可聊天、可举证、可纠错的人格代理**。这与 Delphi 的“创作者/专家数字分身”路径有重叠，但不应简单复刻其“分发与商业化优先”的产品逻辑。

- **Delphi 最值得借鉴的不是“数字分身”概念，而是三条机制链路**：`资料导入 → 资料缺口发现 → 用户纠错闭环`。其中最强的是 Interviewer、No Answer、Citations、Training/Revise 这四个点。
- **Delphi 当前的核心产品语义已经从“Mind Settings / Add to Mind”迁移到“Response Settings / Add Knowledge”**；你在研究时如果还按旧称呼理解，会漏掉 2026 年后的产品变化。官方 recent updates 明确显示：`Mind Settings → Response Settings`，`Add to Mind → Add Knowledge`。
- **Delphi 的创建流程本质上是“先塑造公开身份，再补知识，再校回答，再上线分发”**，而 Persona Agent P0 更应是“先保证证据与角色绑定正确，再允许人格输出”。这两者顺序不同，决定了页面结构也应不同。
- **Delphi 的知识导入覆盖面很广**：文件、URL、YouTube、播客、网站、X、Instagram、TikTok、Substack、YouTube Channel、Podcast Series、Google Drive、Notion 都有官方确认；但 Evernote、Slack、Facebook、LinkedIn 虽出现在内容表类型里，当前“添加内容”文档没有逐项说明，属于“疑似支持但未完全确认”。
- **Interviewer 是 Delphi 最适合 Persona Agent 借鉴的单个机制**：它不是“补资料上传器”，而是“缺口发现器”。Delphi 通过结构化开放问题、自动生成新 topic、按回答质量而非字数推进进度，并把结果写入 Mind → Interviews 作为可编辑 snippet。
- **Training Mode 的价值在于“把纠错变成产品动作”，但 Delphi 没公开纠错最终落到哪种内部工件**。官方能确认的是：用户可以在 Training 模式下直接说“那是错的”或点 “Improve this response”，Delphi 会建议 action 并影响后续相似回复；但它究竟写入知识库、规则、prompt 还是训练样例，官方未披露。
- **Mind Quality Score 值得借鉴，但应改造成“Evidence Coverage Score”而不是“人格完整度分”**。Delphi 的 MQS 主要评估 breadth + depth，不看字数，且会引导用户加新 topic 或做 interview；这非常适合作为 Persona Agent 的“证据覆盖率”引导，而不是“人格像不像”的黑箱分。
- **Delphi 的对话可信度机制比它的“像人”机制更值得抄**：可选 citations、可配置 no-answer message、Strict/Adaptive/Creative 三档创造性、显性 disclaimer banner，这些都比“声音/视频/avatar”更匹配 Persona Agent P0。
- **Delphi 的发布、受众、CRM、Broadcast、Products 很成熟，但这些不适合 Persona Agent P0 直接照搬**。它们服务的是“规模化分发与商业转化”，而你的 P0 目标更接近“证据可信人格 + 关系记忆”。这些应放到 P2 甚至更后。
- **安全层面，Delphi 的官方约束非常值得参考**：只允许“one of yourself”，不允许 fictional avatars 或 business personas；要求对 voice/biometrics 有权限；提供 disclaimer/no-answer；并且它确实踩到过 impersonation/political 风险。Persona Agent 若处理真实聊天与真人人格，必须从第一天就把“非本人冒充”“证据外推”“删除与撤回”做成显式能力。

## Persona Agent 的竞品分层

下面这套分层，不是按“谁功能最多”，而是按**它解决的核心用户任务**来划分。这个分层对 Persona Agent 很重要，因为你的产品不是在跟所有“AI 人格”竞争，而是在跟**哪一种“人格承诺”**竞争。你的承诺更接近“证据可信的人格记忆”，而不是“像某个名人说话的分身”。

| 分层 | 代表产品 | 核心承诺 | 与 Persona Agent 的关系 |
|---|---|---|---|
| 专家/创作者数字分身 | Delphi | 把创作者的知识、风格、商业触点做成可分发的 Digital Mind。 | **最相关的主竞品类型**，但更偏外向分发和转化。 |
| 真实人物/关系记忆人格 | Personal AI | 以 memory/identity 为中心，强调长期记忆、持续演化、权限治理，而不是公开“像谁”。 | **与你的定位最接近**；但它更偏基础设施/记忆平台。 |
| 角色扮演人格 | Character.AI | 让角色保持设定、世界观和长期剧情一致性，核心是 roleplay 和记忆管理。 | 对 Persona Agent 的启发是“人设一致性工具”，不是“证据可信度”。 |
| 情感陪伴 AI | Replika | 以陪伴、情绪支持、长期亲密关系感为核心，记忆服务于情感连续性。 | 可借鉴长期记忆与纠错感，但不适合走“暧昧/陪伴”语义。 |
| 纪念/数字遗产 AI | HereAfter AI | 通过采访与录音保存真人故事，让家人以后通过问答访问。 | 对你的启发很大，尤其是“采访式补完资料”。 |
| 通用 GPT/Agent 配置系统 | OpenAI GPTs | 让用户用 instructions、knowledge、actions 组装定制 GPT。 | 借鉴的是 builder mental model，不是人格机制。 |
| 开源记忆/Agent 框架 | Letta | 提供 stateful agents、memory blocks、archival memory、HITL 工具。 | 对中长期架构设计很有价值，适合 P2 以后。 |

**判断**：Persona Agent 不应把自己定义成“另一个 Delphi”，而应定义成**“证据化关系人格系统”**。Delphi 的“公开分身”是一个分层；你要做的是其中更难、但也更有差异化的那一层：**基于真实关系证据与角色绑定的人格代理**。这是产品定义上的关键。

## Delphi 功能地图与创建流程

### Delphi 功能地图

从最新官方文档看，Delphi 现在已经形成一条很完整的产品链路：

- **Build**：Profile、Response Settings、Content、Interviewer、Voice。Profile 包含头像、真实姓名、组织、headline、bio、社媒和 suggested questions；并明确写出“只能创建 one of yourself；不支持 fictional avatars 或 business personas”。
- **Knowledge / Content**：支持直接添加 File、Quick Note、Q&A、URL、YouTube Video、Podcast Episode；支持自动同步 Website、X/Twitter、Instagram、TikTok、Substack、YouTube Channel、Podcast Series、Google Drive、Notion。内容表还能按 File、Snippet、Website、YouTube、Podcast、Notion、Evernote、Slack、X、TikTok、Facebook、Instagram、LinkedIn 等类型筛选，但后面这一组并非都在“Adding Content”里有逐项说明。
- **Response Settings**：Initial Message、Disclaimer、Purpose、Custom Instructions、Message on No Answer、Response Length、Creativity、Speaking Style、Citations。它本质上把“prompt engineering”产品化了。
- **Operate**：Conversations、Broadcasts、Actions、Products。Delphi 并不只是在“生成回答”，还在经营 audience、follow-through、营销和转化。
- **Launch**：Audience、CRM Sync、Integrations、Website Embed、Phone/SMS/WhatsApp、Learning Platforms、Slack、API。它的“发布”不是分享一个链接这么简单，而是把分身嵌进业务渠道。

**对 Persona Agent 的启示**：Delphi 真正厉害的地方不是 chat 本身，而是它把 `knowledge artifacts + behavior settings + audience operations` 三层串起来了。对你来说，P0 只需要拿走前两层的一小部分，而且要把 “knowledge artifacts” 改造成 “evidence artifacts”。

### 创建流程用户路径

下面是截至 2026 年中，依据 Delphi 官方文档可重建的创建路径。为了区分可信度，我把每个关键判断都标了状态。

| 阶段 | 用户动作 | 关键机制 | 结论状态 |
|---|---|---|---|
| 进入与注册 | 用户从 Pricing / Get Started 进入；2026-03 起 free tier 可直接开启。官方写明 free tier 需要 SMS identity verification，适用于 US/UK/CAN；境外仍可直接购买订阅。 | 先完成账号与身份层门槛。 | **官方确认** |
| 建立公开身份 | 在 Profile 填头像、真实姓名、组织、headline、bio、社媒、featured questions。并且只允许“one of yourself”，不支持 fictional avatars 或 business personas。 | “先定义这个人是谁”优先于“先导入知识”。 | **官方确认** |
| 添加知识 | 打开 Add Knowledge，从 File / Quick Note / Q&A / URL / YouTube Video / Podcast Episode / Website / X / Instagram / TikTok / Substack / YouTube Channel / Podcast Series / Google Drive / Notion 等入口导入。部分来源支持自动同步。 | “Train my Delphi”/“Add Knowledge”是主工作台。 | **官方确认** |
| 设置回答行为 | 在 Response Settings 里设定 Purpose、Custom Instructions、Creativity、Response Length、Speaking Style、Citations、No Answer、Disclaimer、Initial Message。 | 行为设置是显式 UI，不是隐性 prompt。 | **官方确认** |
| 检查知识覆盖 | 查看 MQS（Mind Quality Score / MQS），它显示 breadth + depth，而不是字数；可在 profile 右上和 dashboard 看。分数停滞时，官方建议加新 topic 或做 Interview。 | Delphi 用“覆盖度”驱动继续建模。 | **官方确认** |
| 补充缺口 | 进入 Interviewer，按开放式问题回答；topic 会自动生成；高质量回答才会推进进度；topic 完成后生成 insight，并把内容写入 Mind → Interviews。 | Interview 负责补“推理/视角/语气”缺口。 | **官方确认** |
| 预览与纠错 | 用户在 Preview / Training 中测试。2026-03 官方新增 Training Mode，可直接说“that’s wrong”或点 Improve this response；旧 style guide 还写到 Revise，会影响 future responses to similar prompts。 | 校准发生在真实问答场景里。 | **官方确认** |
| 上线分发 | 选择 public page、website embed、custom domain、Slack、Kajabi、Thinkific、phone/SMS/WhatsApp、API 等。也可配置 Audience、CRM、Broadcasts、Products。 | 终局不是“可聊”，而是“可运营”。 | **官方确认** |

**最关键的产品判断**：Delphi 的创建路径是一个**面向公开市场的 creator funnel**。Persona Agent 的 P0 不应该照搬这个 funnel。你的 P0 用户第一步不该是“公开身份卡”，而该是“导入真实关系证据并绑定角色”。换句话说，Delphi 的第一屏是 **Who am I publicly?**，而 Persona Agent 的第一屏应该是 **Whose evidence is this, and who is who?**。这是页面信息架构上最本质的差异。

## Delphi 对 Persona Agent 的可借鉴与不宜照搬

### 可借鉴功能列表

| 机制 | Delphi 做法 | 为什么值得借给 Persona Agent | 建议落地方式 |
|---|---|---|---|
| **Interviewer** | 用结构化开放问题补“你怎么想”的数据；topic 自动生成；高质量回答才推进；写入 Interviews folder。 | 这比单纯补资料更适合修复“聊天记录里没有被说出来的稳定偏好/关系解释/边界”。 | 做成 **Evidence Gap Interview**：当证据不足时，不让模型硬猜，而是向用户追问。 |
| **Q&A 作为显式训练工件** | Add Content 里把 Q&A 单独作为一种内容类型，“Write how you'd like your Delphi to respond to specific questions”。 | 这是把纠错从黑箱训练变成可审计工件的最好入口。 | Persona Agent 把“用户纠错”写成 **Q&A / Rule / Fact / Role** 四类工件。 |
| **No Answer 机制** | Strict / Adaptive 下无法 grounded 时触发固定开头的 fallback message，后面可追加恢复性提示。 | 特别适合“证据人格”定位：没证据就别演。 | P0 必须有 **Not enough evidence** 状态，不要默认“尽量回答”。 |
| **Citations 开关** | 回复可显示来源；来源来自 Mind；也支持在敏感场景关闭。 | 这正对应你的最小 evidence panel。 | P0 做最小版：只显示 1-3 条证据卡，不做复杂文档树。 |
| **Coverage Score** | MQS 不看字数，看 breadth + depth，并给出如何提升的路径。 | 很适合把“人格可信度”拆成“证据覆盖度”。 | 不叫“人格分”，叫 **Evidence Coverage Score**。 |
| **显式行为层** | Purpose / Custom Instructions / Creativity / Response Length / Citations / Disclaimer 都是 UI 级设置。 | 说明“人格”不能只靠资料，还要有显式规则层。 | 对 Persona Agent，可先只做：回答边界、引用策略、无证据拒答策略。 |
| **纠错入口在对话内** | Training / Revise 都发生在实际回答下面，而不是后台标注工具。 | 用户愿意纠错的前提，是“纠错成本接近继续聊天成本”。 | 在证据面板旁放 **这句话不对 / 证据不对 / 角色不对**。 |

### 不适合 P0 照搬的功能

- **公开分发与商业化层**。Delphi 的 audience、CRM、broadcast、products、phone、custom domain、Slack/Kajabi embed 等能力非常完整，但这是一条“专家获客与转化漏斗”。对 Persona Agent P0 来说，这些功能会显著稀释“证据可信人格”的核心叙事。
- **Voice / Video / Avatar 优先级**。Delphi 过去做过视频 avatar，但官方 2026 文档明确写明视频能力在 2025-09 被移除，因为质量不达标。当前 voice 仍在，但 video 已不是可信主轴。对 Persona Agent P0，更不该走这条路。
- **“像本人”优先于“可举证”**。Delphi 的文案反复强调 tone/style/authenticity；Persona Agent 如果也把“像不像 TA”放在首位，会天然鼓励过度拟人和脑补。你应该把首位指标改成“这句话能不能被证据或用户确认支持”。
- **商业 GTM 驱动的信息架构**。Delphi 的主页和 documentation 都明显围绕 experts/coaches/authors/business owners，后续能力也强绑定收费层级。Persona Agent 若在 P0 就出现 “audience / campaign / upsell / product cards”，会把用户理解从“人格记忆工具”带偏成“营销机器人”。

**关键判断**：Persona Agent 的 P0 应该借 Delphi 的**验证与校准机制**，不要借它的**商业化壳层**。更加具体地说，应该借 `Interviewer + Evidence Panel + No Answer + In-chat correction`，不要借 `Audience + Broadcast + Products + Phone/SMS + public creator page`。这会让你的 demo 更聚焦，也更可信。

## 竞品矩阵

| 竞品 | 定位 | 创建流程 | 导入资料 | 记忆结构 | 关系建模 | 证据引用 | 用户纠错 | 安全机制 | 商业化 | 对 Persona Agent 的启发 | 不建议照搬 | 来源 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Delphi** | 专家/创作者数字分身 | Profile → Add Knowledge → Response Settings → Interview/Training → Publish | 文件、Q&A、URL、YouTube、播客、网站、社媒、Google Drive、Notion；部分自动同步。 | Mind + Interviews + MQS，偏知识覆盖和风格对齐。 | 有 audience / tags / access groups，但不是关系记忆图。 | 可开关 citations。 | Training/Revise 支持，但内部落点未公开。 | SMS 验证、免责声明、biometric consent、one-of-yourself、删除权。 | Embed、CRM、Broadcast、Products、API。 | 最值得学的是 Interview / No Answer / Citations / in-chat correction。 | 不建议 P0 做 audience/CRM/产品卡/电话渠道。 | |
| **Personal AI** | 真实人物/长期记忆人格平台 | 更像 memory platform / persona builder，而不是单个公开分身。 | 可接入 speech、messages、files、pictures、videos、location；隐私条款还列出 Zoom、Slack、Gmail、Google Calendar、Google Drive 等 third-party integrations。 | 明确区分 Memory、Context、Identity；主打 persistent evolving identity。 | 强调 relationship/temporal/procedural memory，但产品公开信息更偏平台层。 | 未见公开“证据引用”主打。 | 更偏 memory evolution，非显式证据纠错。 | 强调 centralized governance、SOC 2、HIPAA、GDPR、encryption。 | 面向 platform / builder / enterprise。 | 对 Persona Agent 最大启发是“identity grows from memory”，而不是 prompt。 | 不建议借其过重的平台叙事与基础设施复杂度。 | |
| **Character.AI** | 角色扮演人格 | 进入 chat 后围绕 Character / Persona / Memory 组织。 | 主要是会话内构造世界观与角色记忆，不是证据导入型。 | Story Memory、Facts、Memory Usage、Lorebook，强调“设定一致”。 | 关系是剧情/角色关系，不是真实人物社会关系。 | 不主打引用来源。 | 可通过 pin、facts、memory edit 改人设。 | Teen safety、parental insights、内容限制。 | c.ai+ 订阅。 | 启发是“显式 memory slots”与“人设一致性工具”。 | 不建议照搬其“无证据也要 stay in character”逻辑。 | |
| **Replika** | 情感陪伴 AI | 账号创建后进入长期关系式聊天。 | 主要靠聊天沉淀，也允许手动 memory。 | 分层 memory：显式 Memory tab + deeper system，依赖 conversation history patterns。 | 强关系连续性，记“你的人、计划、偏好”。 | 不主打引用来源。 | 可上/下赞强化，支持编辑/删除某些记忆。 | 删除账号即擦除；GDPR erasure；官方说明不会在 app 外行动。 | 订阅制陪伴产品。 | 启发是“记忆必须可见、可删、可强化”。 | 不建议照搬其情感依附与陪伴语义。 | |
| **HereAfter AI** | 纪念/数字遗产 AI | 通过虚拟采访与故事 prompts 录音，再让家人问答访问。 | 录音故事 + 照片；标准服务要求在 app 内录制，也可定制导入已有高质量录音。 | 以“life stories”组织，而不是 open-domain KB。 | 关系是“授权的家人/朋友访问记忆”。 | 不主打 citations。 | 纠错更像补录故事，不像训练规则。 | 强调 only authorized people can access；不卖信息；公司关闭时允许下载录音。 | 订阅或一次性付费，listener 免费。 | 对 Persona Agent 最大启发是**采访式补完**。 | 不建议采用“纪念品式”定位与纯录音式内容模型。 | |
| **OpenAI GPTs** | 通用 GPT 配置系统 | Instructions + extra knowledge + actions + share。 | 额外 knowledge、actions、web/image/data abilities。 | 本质是配置层，不是关系记忆层。 | 原生关系建模弱。 | 不以证据 panel 为中心。 | 可通过 builder 持续改 instructions / knowledge。 | Identity verification、policy review、workspace-only GPTs、privacy controls。 | GPT Store / workspace distribution。 | 启发是 builder mental model：把复杂 prompt 变成表单。 | 不建议把 Persona Agent 做成“另一个 GPT Builder”。 | |
| **Letta** | 开源/开发者状态化记忆 Agent 框架 | 从 stateful agent、memory blocks、tools、conversations 出发。 | 支持 files、folders、archives、passages、agentic RAG、多种 integrations。 | Stateful agents + memory blocks + archival memory + shared memory。 | 可以建多用户、共享 memory，但产品层语义需要自己搭。 | 不是面向终端用户的证据引用产品。 | 有 human-in-the-loop tools 与 feedback API。 | 偏框架与 API 安全能力。 | API / developer platform。 | 中长期技术架构参考价值高。 | P0 不建议引入过复杂的 agent runtime 概念。 | |

**综合判断**：在这组竞品里，**Delphi 给你界面与产品机制启发最多，Personal AI 给你概念框架启发最多，HereAfter 给你采访式补全启发最直接**。Character.AI 和 Replika 更像提醒你“不要为了连续人格而牺牲真实性”。OpenAI GPTs 和 Letta 则更像架构参考，而不是产品定位参考。

## 功能优先级与 P0/P1/P2 结论

### 功能优先级表

评分说明：**用户价值 / 差异化 / Demo 观感 / 工程成本 / 安全风险 / 技术可行性 / 是否符合“证据可信人格”定位**，均为 1–5；其中工程成本和安全风险越高越不适合前置。

| 功能 | 用户价值 | 差异化 | Demo 观感 | 工程成本 | 安全风险 | 技术可行性 | 定位匹配 | 结论 |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| 最小 evidence panel | 5 | 5 | 4 | 2 | 2 | 5 | 5 | **P0 必做** |
| No-answer fallback + 证据不足拒答 | 5 | 4 | 4 | 2 | 1 | 5 | 5 | **P0 必做** |
| 用户纠错 → 显式工件分类 | 5 | 5 | 4 | 3 | 2 | 4 | 5 | **P0 必做** |
| 手动 role binding | 5 | 5 | 3 | 3 | 2 | 4 | 5 | **P0 必做** |
| 聊天记录导入 + normalization | 5 | 4 | 3 | 4 | 4 | 4 | 5 | **P0 必做** |
| 基础 profile | 3 | 2 | 3 | 1 | 1 | 5 | 3 | **P0 保留但极简** |
| Interview 式资料缺口补全 | 4 | 5 | 5 | 3 | 2 | 4 | 5 | **P1 强烈建议** |
| Q&A / Rule / Fact / Role 四类工件面板 | 4 | 5 | 4 | 3 | 2 | 4 | 5 | **P1 强烈建议** |
| Evidence Coverage Score | 4 | 4 | 4 | 2 | 1 | 4 | 5 | **P1 建议** |
| 多源自动同步（Notion/GDrive/Web/YouTube） | 4 | 3 | 4 | 4 | 4 | 4 | 4 | **P1/P2** |
| 公开分享 / Embed / Audience / Analytics | 2 | 2 | 4 | 4 | 4 | 4 | 1 | **P2 或不做** |
| Voice / Avatar | 2 | 2 | 5 | 5 | 4 | 3 | 1 | **不建议 P0 做** |

这个优先级其实和 Delphi 自己的产品演进非常一致：它之所以能做 Audience、Broadcast、Products，是因为前面已经有了 Content、Settings、Interviewer、Training 这些把回答质量稳定下来的底层。Persona Agent 现在还处在这个更底层的阶段。

### P0/P1/P2 结论

| 层级 | 建议 |
|---|---|
| **P0 必须做** | 聊天记录导入；speaker-neutral normalization；手动 role binding；文本聊天；最小 evidence panel；“证据不足”拒答；用户纠错；纠错后可见的工件化结果。 |
| **P0 可以砍** | 花哨 profile、公开 persona page、社交分享、复杂 dashboard、自动同步多来源、人格分数做成完整系统。 |
| **P1 建议做** | Delphi Interviewer 的轻量版；Evidence Coverage Score；Q&A / Rule / Fact / Role 分类面板；更好的来源管理；纠错历史与回滚。 |
| **P2 再做** | 多源同步；角色组访问控制；analytics；外部嵌入；API；群体运营。 |
| **不建议做** | Voice clone、video avatar、营销式 broadcast、商品推荐卡、陪伴化 relationship modes。 |

**一句话结论**：P0 不要做“像谁的分身”，要做“有证据、能纠错、角色不乱的人格代理”。Delphi 里真正该进入 P0 的，只有**引用、拒答、纠错入口**这三根骨架；Interviewer 可以进 P1。

## Trust & Safety 最小方案与页面设计启发

### Trust & Safety 最小方案

Delphi 的一套最值得借鉴的安全思路，不是大而全的 policy，而是**把安全边界产品化**：Disclaimer 是红色 banner，No Answer 是专门设置项，Creativity 决定是否允许越界生成，Profile 明确限制只能做“one of yourself”，Terms/Privacy 明确处理 biometrics、删除与权限。

对应 Persona Agent P0，我建议最小方案如下：

| 页面/位置 | 该放什么 | 建议文案 / 行为 |
|---|---|---|
| 导入页 | 明确数据来源、上传者权限、删除入口 | “请只导入你有权使用的聊天记录；涉及他人隐私内容时请先获得同意或做脱敏处理。” |
| Role Binding 页 | 标记不确定角色、允许用户确认/合并/拆分 | “这些说话人是否属于同一人？未确认前不会用于人格推断。” |
| Chat 页顶部 | 简洁免责声明 + 非真人声明 | “这是基于聊天证据生成的人格代理，不代表当事人实时表达。” |
| Chat 回复区 | 证据不足状态 | “我现在没有足够证据支持这个判断。你可以补充聊天片段、修正角色，或直接纠正我。” |
| Evidence Panel | 显示证据片段、角色来源、时间范围 | 最少显示：来源会话、相关片段、角色归属。 |
| 纠错弹窗 | 把纠错写入哪类工件必须显式可见 | 选项：`改事实` / `改角色` / `改回答规则` / `新增例子` |
| 设置页 | 删除、撤回、导出、重新训练 | 至少支持：删除证据、删除角色、重建人格、导出纠错记录。 |

**拒答示例**：

```text
我不能根据当前证据判断 TA 会不会这么说。
如果你愿意，可以：
1. 绑定正确角色；
2. 补充相关聊天片段；
3. 直接告诉我这句话哪里不对。
```

```text
这条回答涉及对真实人物的高风险推断，但我目前没有足够证据支持。
我先不给出确定结论。
```

```text
我不能把未确认身份的聊天记录合并成同一个人设。
请先完成 role binding 或手动确认。
```

### Persona Agent 页面设计启发

Delphi 最值得复刻的不是视觉，而是页面背后的“动作顺序”。

- **Add Knowledge 弹窗结构值得借鉴**。Delphi 把来源类型做成一个统一入口，减少“资料从哪里加”的选择负担。Persona Agent 可以做成：`导入聊天记录 / 补充证据 / 添加规则 / 添加问答` 四类，而不是现在就铺开很多功能。
- **Interviewer 左侧 topic 列表 + 进度条很值得复刻**。它把“补全人格缺口”变成一个显式工作流，而不是埋在设置里。Persona Agent 的 P1 可以把它改成“缺失关系/缺失偏好/缺失边界/缺失自我描述”四类采访任务。
- **Citations / No Answer 应该做成一等设置，而不是算法细节**。Delphi 把可信度相关设置都放在显眼位置，这对你的“证据可信人格”定位非常重要。
- **训练纠错入口要在气泡下方，不要放在后台**。Delphi 的 Revise/Improve this response 设计，本质上降低了纠错摩擦。Persona Agent 也应该让用户在“觉得不对”的当下立刻纠正。

## PRD 修改建议

### 需要强化的部分

- **证据模型要写得更具体**。现在 P0 列表已经有 evidence panel，但 PRD 还应明确：一条回答可由哪些“证据工件”支持？建议最少拆成 `聊天片段`、`角色绑定结果`、`用户显式纠错` 三类。这样后续前端展示、检索和回滚都能对齐。
- **纠错落点必须显式定义**。Delphi 的官方文档没有公开纠错到底进知识、规则还是训练样例，这恰恰说明你应该反着做：**把纠错工件化并暴露给用户**。否则 P0 很容易变成“用户改了，但不知道系统学到了什么”。
- **role binding 应该被抬到系统主入口**。Delphi 的世界里不存在你的这个问题，因为它假设是 creator-centered knowledge。Persona Agent 的风险恰恰来自多人聊天混入、昵称漂移、同人异名。因此 role binding 不是前处理，而是产品核心。
- **要补一个“证据不足”设计章节**。借 Delphi 的 Message on No Answer + Strict/Adaptive 机制，把“拒绝脑补”当成产品亮点写进 PRD，而不是当成兜底错误态。

### 应该降级的功能

- **基础 profile** 应降级为“身份卡片”，不要做成 creator page。Delphi 的 profile 服务于公开展示和分发；你的 profile 在 P0 只要承载角色说明、时间范围、来源说明即可。
- **人格聊天的“像”字要降级**。PRD 里如果有“模仿语气/人格复现”的强表述，建议弱化为“基于证据的行为与表达倾向生成”。这会显著降低安全风险。
- **不要在 P0 引入多渠道分发想象**。Delphi 的 embed、Slack、SMS、API 都是上线后的渠道层能力，不该进入你的首版 scope。

### 应该新增的功能

- **Evidence Coverage Score**。用 Delphi 的 MQS 思路，但改名并约束定义：分数只代表“证据覆盖率与关系完整度”，不代表人格真实性。
- **Correction Inbox**。所有用户纠错都进入一个可审查列表，显示：原回答、纠错内容、纠错类型、是否应用。Delphi 没把这个做得足够显式，这是你可以超过它的地方。
- **Gap Interview**。当系统发现某个高频问题缺证据时，不只是回复“我不知道”，而是邀请用户补答 1–3 个结构化问题。直接借 Delphi Interviewer 的产品方法，但主题改成 relationship/evidence。
- **角色不确定标志**。如果某段聊天的说话人未绑定、冲突或低置信度，chat 时必须显著标出；否则 evidence panel 的可信度会被整个拖垮。这个机制在 Delphi 里几乎没有对应物，是你的护城河之一。

### 应优先画原型的页面

- **导入与 Role Binding 页**：这是 Persona Agent 和 Delphi 最大的分叉点，必须最先验证。
- **Chat + Evidence Panel + 纠错弹窗**：这是你最核心的 demo 页面。
- **证据不足状态页**：要单独原型化，不要只写一句错误文案。
- **Gap Interview 页**：作为 P1 原型，验证“被追问”是否比“继续上传文件”更自然。
这些页比 profile 页更重要，因为它们直接决定用户会不会相信你的“证据人格”承诺。

### 最值得复刻的竞品截图与流程

- **Delphi 的 Add Knowledge / Add Content 弹窗**：因为它把多来源输入做成了一个清晰的 staging area。
- **Delphi Interviewer 的左侧 topic + 中间问答 + 进度条结构**：这是最好的“缺口补完”页面范式。
- **Delphi 的 MQS 气泡与增长引导**：不仅展示分数，还告诉用户怎么继续补。
- **Delphi 的 No Answer / Citations / Disclaimer 设置页**：因为它把可信度规则做成产品，而不是藏在模型里。
- **Delphi 的 Revise / Improve this response 入口**：这是你最应该借的“纠错交互”。

## Open questions 与限制

- **Training Mode 的纠错最终写入哪里**：官方只确认“会建议 actions / 改进后续相似回答”，但没有公开说明它最终落在知识、prompt、规则还是训练样例。因此任何更细的内部机制判断都应视为**推测**。
- **某些导入源的当前可用性存在文档不完全一致**：Adding Content 页面明确写了 Website、社媒、Google Drive、Notion 等；Manage Content Table 又列出 Evernote、Slack、Facebook、LinkedIn 类型。它们当前是否都可从 UI 新增，官方文档未完全解释。
- **内容同步频率未公开**：官方确认“automatically keep up to date”，但没有公开说明 Google Drive / Notion / Website / social feeds 的同步周期。
- **Delphi 回答时是否统一第一人称**：官方 public card 明确有 third-person disclosure（“I’m X’s digital twin”），官方文档又持续强调“respond as you would”。因此可确定的是“入口层做了 AI 身份披露”；但“所有回答是否统一第一人称”无法仅凭现有公开资料确认。
- **视频 avatar 的现状**：2025 年的 style guide 仍在介绍视频上传，但 2026 recent updates 写明视频功能已于 2025-09 移除。当前应以 recent updates 为准。

**最终结论**：
Delphi 可以给 Persona Agent 的，不是“做一个像真人的数字分身”，而是**把人格系统做成一个可校准、可追问、可举证、可拒答的产品**。如果只允许我从 Delphi 抄三样给你的 P0，我会选：

1. **最小 citations / evidence panel**；
2. **严格的 no-answer / evidence-insufficient 机制**；
3. **对话内纠错入口，并把纠错沉淀成显式工件**。

Interviewer 则是你最该做进 P1 的加速器。这样做，Persona Agent 才不会滑向“像谁说话的演示品”，而会真正站住“证据可信人格”的定位。