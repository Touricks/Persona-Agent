# E5 验收报告 — 会话情景记录 + 导入时摘要 + 用户人格闭环 + synthetic 排除（2026-07-05）

Phase: E5 扩展版（原任务书 §7 + 用户批准的范围扩展，计划文件 twinkling-honking-goblet）
Status: 完成
范围扩展说明（用户裁决）：在原 E5（sessions.summary + 导入时摘要 + 情景记录头）之上，前移两块 E6 内容——①用户人格闭环（`workspace_roles.identity_kind` user_self/imported 分离 + 两处创建人物 UI + owner 锁定）；②synthetic 排除（canonical `origin` 列 + 提取资格验证器硬拒）。相应地 **E6 范围收缩为**：roleplay 语义与双重拒绝、创建会话身份选择组件、C2 对话者真值、relationship 定向供给（session 的 interlocutor_mode/counterpart_role_id 两列已在 0009 预埋、零接线）。

---

## 1. 实现总览

### E5-0 迁移与契约（evergreen 0000 + ALTER 0009 双写，仓库惯例）
- `migrations/0009_chat_session_summary_identity_origin.sql`：`persona_chat_sessions` += summary / interlocutor_mode(default 'self') / counterpart_role_id（后两列 E6 预埋零接线）；`workspace_roles` += identity_kind(default 'imported') + partial unique index（一 workspace 一个 user_self）；`canonical_conversation_messages` += origin(default 'human')。0000 同形双写；已入 `persona_schema_migrations` 日志。
- contracts：personaChatSessionSchema += 三 optional 字段；agentChatTranscriptImportResultSchema += sessionSummary；source-role += workspaceRoleIdentityKindSchema/identityKind；gate-metadata 三 DTO 同步。两个 session row-mapper（persona-chat-trace-repository/trace-console-repository）扩形。

### E5-1 registry 摘要面（e5-registry 交付）
- 新 surface `persona.chat_session.summarize.v1` + prompt v1（中文情景摘要四要素、禁止照抄、JSON {summary}）+ input/output schema（均 modelFacing closed）+ providerTool 注册（toolName summarize_chat_session，allowedCallers [agent_chat_import, admin]，trace_only）+ binding/pair；`ArkChatSessionSummarizeProvider`（packages/ai/src/client/，api/worker 共用）。registry.test modelFacing 清单 +2、posture 测试新增；synthetic_speech_excluded 的 remediation 条目（modelFixable=false）与 agent-chat-import output schema 的 sessionSummary 同步。

### E5-2 导入链摘要（三段式）
- `importAgentChatTranscript` 重构：①前置读/校验/幂等（无事务）→ ②`ChatSessionSummarizer`（必填注入依赖）生成 + `findCopiedNGram` 防复制守卫（无事务，**provider 调用绝不在 BEGIN 后**）→ ③单事务写入全部导入行 + `UPDATE persona_chat_sessions SET summary`。幂等重放零再生成、响应回填存量摘要。失败语义：`CHAT_SUMMARY_GENERATION_FAILED`/`CHAT_SUMMARY_COPY_REJECTED` → 零写入、API 502、worker 可重试（不包 FinalInvariant）。
- 注入：api runtime-services（options 注入口 + 懒初始化 Ark 默认实现，经 server.ts 透传）；dev-worker 静态构造；三处测试注入边界 stub。

### E5-3 情景记录头
- `list_history_sessions` 头行有摘要时追加 `; summary: ...`（singleLineText）；普通会话行无 summary 段（负空间断言）。

### E5-4 用户人格闭环（e5-web 交付）
- 后端：role-repository 全链落带 identity_kind；partial unique 23505 按 constraint 名分派 `USER_SELF_ROLE_ALREADY_EXISTS`（409）。
- Web：共享 `CreatePersonDialog`（人物名称/备注/类型/「这是我本人」勾选，self 固定 target）；Roles 页独立创建按钮 + chat 导入面板「新建我的人物」内嵌入口（创建后自动选为 Memory owner）；owner 候选 user_self 置顶锁定；导入成功区显示「将被记住的内容概要」。docs/logs/logs.md 补 Testing policy 说明（结构化 specific form）。

### E5-5 synthetic 排除（ADR-003 A2 纵切四点）
- 写入：导入链 persona_agent 消息 origin='synthetic'（message_type 维持结构类别不动，origin 为唯一权威）。
- 读取：listExtractionMessages SELECT += origin；ProfileExtractionCanonicalMessage += origin（必填，编译期爆炸面全数同步）。
- 验证器：证据循环在 quote 匹配**之前**硬拒 synthetic 消息 → 新 rejectionReason `synthetic_speech_excluded`（contracts 枚举 + ai remediation modelFixable=false）；干跑与权威路径同判（单测断言）。
- 渲染：提取 payload 中 synthetic 行加 `[合成上下文] ` 前缀（模型知其仅为上下文）。

## 2. 计划偏离（3 项，均记录理由）
1. **防复制守卫阈值 8→12 归一化字符**：实测真实摘要因自然引用博士 8 字金句（「倦怠的体面退路，」）被误杀；任务书原文"零重叠**或阈值内**"允许阈值解释——12+ 连续字符可靠指示句级复制（规则本意），8-11 字为中文自然重叠区间。prompt 仍要求全改述。
2. **摘要 provider maxOutputTokens 512→4096**：doubao reasoning 吃输出预算（E1 judge 同款教训），512 实测 `providerStatus: incomplete`。
3. **摘要 prompt 强化禁引用条款**（金句/比喻必须转述 + 示例）：阈值 12 下模型仍整句引用金句被正确拦截，prompt 加固后一次通过。过程中我引入过一个字符串引号语法错误（中文直引号），已修并全绿。

## 3. 验收标准 → 命令 → 输出摘录

| 标准 | 操作 | 输出摘录 |
|---|---|---|
| 导入 E2E：导入→会话带摘要 | UI：创建「枫（我本人）」→ Import chat into memory（owner 自动锁定枫）→ Confirm；API 重放 | sessionSummary 441 字改述摘要（无 12+ 字连续引用）；`persona_chat_sessions.summary` 落库；幂等重放同摘要零再生成 |
| 新会话经 history 工具接上话头（PRD 故事5） | 新会话「我们上次聊到的那件事，你还记得吗？」 | trace `chat_trace_eb9febeb-760e-4cf7-a73a-202e8856e8f6`：模型自选 `list_history_sessions:succeeded`（情景头含摘要行）→ `get_history_messages:succeeded` → answered「你是说换研究方向、想去做偏应用的那件事？我当然记得…」精确召回并追问 |
| 摘要防复制断言 | 守卫单测（复制 stub → COPY_REJECTED 零写入）+ 真实链路两次拦截实录（§2） | db 测试 5/5；实录 error message 含命中片段 |
| 负空间：普通聊天/归档/定时零摘要 | SQL + 单测 | 失败路径后 summary IS NULL 断言；普通会话头行无 summary 段断言；无任何自动生成点 |
| 用户人格闭环 | UI 全链 | 截图 evidence/e5-create-self-person.png（「枫（我本人）」创建即锁定 Memory owner）；确认门显示 Memory owner: 枫 |
| 一 workspace 一个"我" | newman + api 测试 | `USER_SELF_ROLE_ALREADY_EXISTS` 409 typed（newman 11/11 含该 case） |
| synthetic 不作任何域证据 | 沉淀 build `profile_build_run_8a387d1f` 后 SQL | 源内 synthetic 行=2（标记生效）；verified 观察引用 synthetic 证据=**0**；验证器单测（含金句 verbatim quote 仍拒 + 干跑同判） |
| 沉淀后目标人格五域 diff 为空 | persona_heads 对照 | 博士 head 不动（仍 E4 的 `persona_commit_480cb7ac…`）；build targets=[枫] contexts=[博士] |
| 用户 profile 真实构建（含对他人的看法/他人眼中的自己域机制） | 枫的新 commit | `persona_commit_c48abbb5272d9dfc147e426499f1ab34`（relationship/PCV 机制经 E2 管线自然工作） |
| Postman 全路径 | `newman run docs/logs/postman/version/202607060030-chat-e5-session-summary-self-persona.json` | **11/11 assertions**（identityKind 往返、409、导入 sessionSummary、幂等重放、404 typed） |
| 回归尾栏 | typecheck/test/lint/diff-check 真退出码 | 0 / 0（**585 tests**）/ 0 / 0 |

## 4. 佐证材料
- 截图：`evidence/e5-create-self-person.png`、`evidence/e5-story5-cross-session-recall.png`
- Postman：`docs/logs/postman/version/202607060030-chat-e5-session-summary-self-persona.json`
- 关键 id：沉淀会话 summary 见 `persona_chat_sessions`（E5 沉淀会话）；沉淀 build `profile_build_run_8a387d1f`；枫 commit `persona_commit_c48abbb5`；跨会话回忆 trace `chat_trace_eb9febeb`
- 单测新增：db 摘要四用例（成功/幂等零调用/抄写拒绝零写入/失败零写入）、synthetic 排除（含干跑一致）、情景头摘要行 + 负空间、identityKind 全链、CreatePersonDialog/owner 锁定 web 用例

## 5. 观察与遗留
1. 摘要生成对"金句引用"有结构性倾向——prompt 加固后通过，但换模型需复核；守卫是硬闸，最坏情形是导入需重试（typed 502，零写入）。
2. E6 剩余范围（收缩后）：roleplay 语义 + 双重拒绝、创建会话身份选择组件（interlocutor_mode/counterpart_role_id 接线）、C2 对话者真值、relationship 定向供给。
3. 枫的 profile 由 2 轮对话构建，内容较薄（正常——多次沉淀会经 B6a append 层叠增长）；owner 锁定使后续沉淀恒定指向枫。
4. `user_messages_only_with_agent_context` 命名与实现的偏差（persona 消息也入 canonical，仅 origin 区分）维持现状——语义由 origin 列承载后命名歧义已无实害，改名属化妆性变更未做。
