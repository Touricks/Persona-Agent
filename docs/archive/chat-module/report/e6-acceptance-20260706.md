# E6 验收报告 — 对话者身份 + roleplay 语义（收缩后范围）（2026-07-06）

Phase: E6（master prompt §8；范围经 E5 扩展相应收缩——identity_kind 用户人格闭环与 synthetic 排除已在 E5 落地并验收）
Status: 完成
前置：E5 验收报告存在✓；TEXT_* 可调通（真实链路全程真 provider）✓；开工时三件套全绿✓。

---

## 1. 实现总览

### E6-1 会话身份接线（ADR-003 A1，零自由文本）
- contracts：`startPersonaChatSessionRequestSchema` += interlocutorMode('self'|'roleplay') / counterpartRoleId（均 optional，registry 角色 id）；`personaChatSessionDetailResponseSchema` += counterpartRole {id, displayName}（backend 解析）。
- API service：请求形状校验先于资源状态校验——roleplay 缺 counterpart → 400 `ROLEPLAY_COUNTERPART_REQUIRED`。
- repo insert：0009 预埋列正式接线——self 会话未指定 counterpart 时自动绑 workspace 的 **user_self 角色**（E5 身份锚点联动）；counterpart 必须存在于本 workspace（`COUNTERPART_ROLE_NOT_FOUND`）；session detail JOIN 解析 counterpart displayName。

### E6-2 沉淀双重拒绝（ADR-003 A2）
- **数据层**（第二层，权威）：`importAgentChatTranscript` 段1 读 session.interlocutor_mode，roleplay → `ROLEPLAY_SESSION_IMPORT_FORBIDDEN`（API 403，不可重试，零写入）。
- **UX 层**（第一层）：roleplay 会话的 Import accordion 整体不可见，替换为「角色扮演会话不会写入记忆库」说明行。

### E6-3 C2 对话者真值（PRD §4 C2）
- `composePersonaIdentity` 世界观卡新增对话者行：self+counterpart →「对话者：你正在与「{名}」文字交谈。」；roleplay →「对话者：对方正在扮演「{名}」与你交谈（角色扮演场景，对方并非本人）。」；无 counterpart 保底「一位用户」。

### E6-4 roleplay relationship 定向供给（读增强、零写入）
- roleplay 且 counterpart 确定 → 循环前确定性直取该 counterpart 的 relationship 块（含 currentSummary+最新 entries+对方眼中的TA 行），trace 行 `directed_relationship_supply`；**计入检索供给**（块 id 进 status 决策输入与 usedProfileBlockIds——与 identity 卡隔离规则相对照，单测断言）；空 section 软降级、读失败不致命。

### E6-5 会话身份 UI（e6-web 交付）
- Conversation 头部「新会话」→ 身份选择 dialog（RadioGroup self/roleplay + counterpart Select，零自由文本；self 显示「将以「枫」身份」hint）；会话身份徽章（「本人」/「扮演：{名}」）；preferredSessionId 钉住新会话避免回退旧会话。

## 2. 验收标准 → 操作 → 输出摘录

| 标准 | 操作 | 摘录 |
|---|---|---|
| roleplay 定向供给真实 trace | roleplay 会话（博士↔扮演玩家）「你现在怎么看我这个人？」 | trace `chat_trace_6ee5662b`：`directed_relationship_supply:succeeded`（identity 后、loop 前）→ 回复直接调取关系记忆「勇敢又鲁莽…有趣」→ answered，模型零额外检索 |
| 供给块含双向视角行（ADR-019 B1，有数据时） | roleplay 会话（少女↔扮演派蒙，该 counterpart 块含 PCV） | trace `chat_trace_f7d6c81b`：directed_relationship_supply:succeeded；SQL 证实供给块 `content LIKE '%对方眼中的TA%'` = **t** |
| roleplay 成对拒绝证据 | UI + curl | UX：截图 `evidence/e6-roleplay-import-hidden.png`（「扮演：玩家」徽章 + 说明行 + Import 面板不可见）；数据层：curl POST 导入 → **HTTP 403 `ROLEPLAY_SESSION_IMPORT_FORBIDDEN`**（零写入，db 单测同证） |
| 身份选择组件（零自由文本） | UI + 截图 | `evidence/e6-identity-dialog.png`：self/roleplay 单选 + 「将以「枫」身份」hint（user_self 联动）+ roleplay 角色 Select；web 单测：roleplay 未选角色 confirm disabled |
| self 全路径（故事 7 前半） | E5 验收已完整走通同一条链（创建「枫」→self 会话→沉淀成功确认页→摘要），本期证据引用 e5-acceptance §3 + 本期新增 self 默认绑定断言 | newman「self default + counterpart bound to user_self role」通过；E5 沉淀链证据不重复计费 |
| C2 真值断言 | orchestrator 单测 | personaIdentity 含「对话者：你正在与「枫」文字交谈。」（self）与「对方正在扮演「李雷」…对方并非本人」（roleplay）；42/42 |
| 定向供给计入检索（与 identity 隔离对照） | orchestrator 单测 | 供给块 id ∈ status 决策输入 profileBlockIds 且 ∈ usedProfileBlockIds；identity 卡 id 仍被隔离在 status 输入外 |
| Postman 全 case | newman `202607060100-chat-e6-session-identity-roleplay.json` | **10/10**（400 缺 counterpart / 201 身份持久化 / detail counterpartRole / 403 数据层拒绝 / self 默认绑定） |
| 回归尾栏 | 真退出码 | typecheck 0 / test 0（**597 tests**）/ lint 0 / diff-check 0 |

## 3. 佐证材料
- 截图：`evidence/e6-roleplay-import-hidden.png`、`evidence/e6-identity-dialog.png`
- Postman：`docs/logs/postman/version/202607060100-chat-e6-session-identity-roleplay.json`
- 关键 trace：定向供给 `chat_trace_6ee5662b`（博士↔玩家）；含 PCV 供给 `chat_trace_f7d6c81b`（少女↔派蒙）
- 新增测试：orchestrator E6 两用例（C2 真值双模式 + 定向供给计入检索）；db roleplay 拒绝零写入；api 成对 typed error 用例；web 6 用例（dialog/徽章/入口不可见/confirm disabled）+ client 2 用例

## 4. 观察与遗留
1. 定向供给使 roleplay 首轮零额外检索即可入声回答（供给已足）——检索循环成为补充而非必经，符合"读增强"定位。
2. 少女↔派蒙轮中模型仍额外自选了一次 search_relationship_memory（参数 zod 拒绝后经 roles 澄清）——供给块已在输入中，模型行为冗余但无害；E7 盲测可观察此模式频率。
3. E7（收口阶段）前置条件已全部就绪：E1-E6 done，qdrant 健康检查纳入 worker readiness 与终局盲测待 E7。
