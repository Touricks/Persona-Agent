# 设计讨论记录：sender 词表对齐 system/user/assistant/tool

Status: 方向已裁决（2026-07-09，用户确认），待 tech-designer 出正式方案与切片
Upstream: problem-survey.md（形态目录 F1–F9 与分叉证据）

## 讨论中澄清的三个事实

1. **ProviderResponseMessage 不是领域消息类型**，是 Ark endpoint 所讲 OpenAI Responses 协议的 wire 适配格式（出站 `messageToResponseInputItems`，model.ts:139；入站 responses-shapes.ts:32）。每请求现造、不落库、不到前端。不可删除只可圈禁在 packages/ai + model.ts 适配层内。真正要统一的是 PersonaChatMessage ↔ BaseMessage 两套。
2. **`assistant_system` 是预留但从未启用的枚举值**：全链路无生产者（insert 站点只有 user / persona_agent），唯一消费语义是导入管线按"trace-only 行"跳过（import-repository.ts:566）。潜在 bug：web 二值渲染（PersonaChatPage.tsx:1139）会把它标成 Persona 回复。
3. **LangChain 词表是 `human/ai/tool/system`**，不是 `user/assistant`。改为 system/user/assistant/tool 对齐的是 provider 词表；映射从 3 套收敛为 2 套（LangChain↔契约一张集中映射表），不会归零。

## 已裁决方向

**D1. sender 词表**：`user | assistant | system | tool`（替换 `user | persona_agent | assistant_system`）。

**D2. 可见性独立成字段**：新增 `channel: "chat" | "trace"`，role 不承载可见性。
- 最终 persona 回复 = `assistant` + `channel: chat`（chat 可见，带 replyStatus）
- 检索环中间轮 = `channel: trace`（不以气泡形式进 chat 流，trace 面板显示，仍传前端）
- **可见性按 sender 细分**（2026-07-09 澄清，用户原始需求原文："assistant在chat阶段不可见……tool在chat阶段以'已搜索xxx记忆'出现"）：
  - `assistant` + trace（带 tool_calls 的思考轮）：chat 流完全不可见，仅 trace 面板
  - `tool` + trace（工具结果轮）：chat 流以本地化摘要 chips 呈现（"已搜索xxx记忆"，非气泡），trace 面板显示完整结构
- `assistant_system` 废除，语义被 `channel: trace` 吸收；导入 skip 规则从 `sender === "assistant_system"` 改为 `channel !== "chat"`

**D3. 中间轮落库为消息行**（用户裁决，选完整统一而非轻量 trace-渲染方案）：user/assistant/tool 全部进 chat message 表，靠 channel 区分。trace 面板与 chat 流同源。

**D4. 存量迁移**：一次性 SQL migration 把 `sender='persona_agent'` 改写为 `'assistant'`，同时给 sender（和 channel）列加 CHECK 约束——顺带解决 problem-survey §5e 的 DB 裸 text 无约束问题。

**D5. tool 消息内容结构化**：chat 阶段的"已搜索xxx记忆"是 UI 渲染结果，不是落库文本。tool 消息存结构化 payload（toolName / toolKind / 结构化 summary），UI 走 `t()` 双语渲染（i18n 纪律：禁止把中文文案烤进 DB）。`text: z.string().min(1)` 需演进为内容 union（文本 | tool 摘要）。

**D7. reply_status 类工具的 tool_result 在 chat 流沉默**（2026-07-10 用户裁决，S3 复核后）：`emit_persona_reply_signals` 等 toolKind=reply_status 的 tool_result 行不渲染 chat 流 chip（每轮必出 ⇒ 零信息量，稀释 chips 语义）；chip 出现即等价"该轮检索过记忆/工作区数据"。trace 面板不受影响，完整显示全部中间轮。检索类工具 chips（searched/history/empty/failed）维持 D2 修订版行为；`list_workspace_roles` 因查询对象是角色注册表而非记忆，使用独立文案（不得标"已搜索…记忆"）。

**D6. 所有权方向：contracts 是持久真值，BaseMessage 是派生运行时视图**（2026-07-09 补充裁决）。
对齐后 chat 消息行 ↔ BaseMessage 映射双向无损，但持久真值留在 contracts/db，**不以 LangChain 序列化形态入库**：
- 进程边界（决定性）：回复生成异步跨进程——API 进程落库用户消息 + outbox，worker 进程取活后从 repository 重读历史（orchestrator.ts:230-232）；`BaseMessage[]` 只是 worker 单次 runLangChainRetrieval 的局部变量（agent.ts:79），无任何常驻进程持有它，物理上当不了跨轮/跨进程真值
- 依赖面：全仓库仅 deepagent-runtime 依赖 `@langchain/*`；存 BaseMessage 会把 db/api/web 拖进框架依赖或退化为 blob，durable 数据被第三方序列化格式绑架（换框架数据陪葬）
- SQL 承重：replyStatus/sender 是类型化列，幂等去重直接靠列查询（trace-repository.ts:431-438/:681）；塞 additional_kwargs = 松散袋反模式，blob 杀死 D4 的 CHECK 约束
- 消费方：import/trace console/web/eval 消费类型化行，不应认识 LangChain

心智模型：逻辑消息一个真值（契约 schema 行），三个派生视图——PersonaChatMessage DTO（API 读投影，已存在）、BaseMessage[]（deepagent-runtime 内一对无损适配函数 `toBaseMessages`/`fromAIMessage`，**替代 formatRecentMessages 字符串拍平，杀掉 F7**）、provider wire 项（圈禁 packages/ai）。

D6 目标形态一句话：**一张表 + 两个纯函数投影**——消息行是唯一需要 schema 治理/迁移/约束的资产；BaseMessage[]（`toBaseMessages`/`fromAIMessage`）与 provider wire 项（`messageToResponseInputItems`）都是每次调用现造、用完即弃的函数输出，不是并行维护的类型真值。

D6 连带后果：
- ToolMessage 重建需要 tool_call_id 持久化 → problem-survey 方向 B（tool-call id 统一）升级为承重项
- 现有拍平是有意的 token 压缩；换真多轮 BaseMessage[] 历史后，loop 的 token 预算与 provider 行为需 tech-designer 重新评估

## 方案必须覆盖的涟漪面（tech-designer 切片时逐条核对）

- [ ] contracts：personaChatMessageSchema 词表 + channel + 内容 union；集中导出 LangChain↔契约角色映射表（替换散落 if 分支）
- [ ] DB：migration（值改写 + CHECK + channel 列）；4 份手写 row 接口合一（problem-survey 方向 C 一并做）
- [ ] orchestrator：`requireUserMessage`、`composeRecentHistoryBlock`、`formatRecentMessages` 按 `channel === "chat"` 过滤，防中间轮污染 prompt 历史；检索环中间轮的持久化写入点
- [ ] import 管线：skip 规则改 channel 判定；`sourceSpeakerLabel` 取值随 persona_agent→assistant 变化，核对 canonical 期望与 fixtures
- [ ] web：二值渲染改为按 channel + sender 渲染；tool chips 文案走 `t()` 补 en/zh；trace 面板改读同源消息
- [ ] 测试与 fixtures：sender 字面量全量更新；Postman 版本化集合补 chat 消息 API 的新 envelope
- [ ] problem-survey §7 中 A（词表+映射表）、B（tool-call id 命名）、C（row 合一）、D（历史格式化器合一）与本方向的合并执行关系由方案裁决

## 显式排除

- 不动 F4/F5 wire 适配格式（协议决定），只收紧 model.ts:173-187 的手写 cast（problem-survey 方向 E）
- F6 生成入参的"溶解"设计维持（deliberate）
