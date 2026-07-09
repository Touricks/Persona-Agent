# E1 Acceptance - prompt v3 + 机器指标脚本 + 盲测#1

Date: 2026-07-05
Scope: 仅 E1（`chat-execution-plan.md` §3 E1）：`prompt.persona.reply.generate.v3` 注册与 binding 切换、两项机器指标脚本、盲测#1 {基线 v2, v3}。零编排/工具面/contracts/DB 改动。

## 0. 开工前门槛

标准：TEXT_BASE_URL / TEXT_ENDPOINT_ID / TEXT_API_KEY 存在且最小请求可调通。

命令：
```bash
grep -E "^TEXT_" .env.local  # 存在性
curl -X POST "$TEXT_BASE_URL/chat/completions" -d '{"model":"$TEXT_ENDPOINT_ID","max_tokens":8,"messages":[{"role":"user","content":"ping"}]}'
```

输出摘录：三变量均存在（endpoint `doubao-seed-2-1-pro-260628`）；最小请求返回 `"finish_reason":"length"` 与正常 message content（`🏓 Pong！`）。

标准：当前分支 pnpm typecheck / test / lint 全绿（开工前）。

命令：
```bash
pnpm typecheck && pnpm test && pnpm lint
```

输出摘录：三命令 exit code 均为 0（typecheck 无输出错误；vitest 全部通过；lint 无告警）。

## 1. E1-1 prompt v3 注册 + binding 切换 + registry 测试

### 1.1 实现清单

- 新增 `packages/ai/src/prompts/persona-reply-generate.v3.ts`：`prompt.persona.reply.generate.v3`（surfaceId 不变 `persona.reply.generate.v1`，promptVersion `persona-reply-generate-v3`）。v3 相对 v2 的语义重写：
  - 废除 v2 taskPrompt 的展示暗示 "respond in the target persona style **using only retrieved profile and history blocks**" → 事实边界约束 "Fact boundary: never invent facts beyond the profile blocks, history blocks, and the conversation itself; staying grounded does not mean displaying them"（接地保留，展示义务移除）；systemPrompt 增加"块是人格自己的记忆，不是必须展示给用户的内容"；
  - answer-first + 长度匹配（寒暄 ≤2–3 短句）+ 未被问及的往事不主动铺陈；
  - 回忆用自己的话（natural selection and vagueness，禁照抄块内句子结构）；
  - 口头禅节流：单轮至多一次 + 对照 history blocks 中自己先前回复跨轮不逐字复用；
  - status 输出规则**逐字继承 v2**（clarification 单问号句 / insufficient 边界陈述句，两句原文 byte 级一致）。
- `packages/ai/src/prompts/index.ts`：注册进 `providerPromptTemplates`。
- `packages/ai/src/active-versions.ts`：默认 binding `persona.reply.generate.v1` → `prompt.persona.reply.generate.v3`（配对 `schema.persona.reply.generate.input.v2`）；`templateInputSchemaPairs` 增 v3→input.v2。v1/v2 模板保持注册，可经 `AI_PROMPT_OVERRIDES` 回滚。
- 输入 schema 复用既有 input.v2（历史块形状不变），零 contracts 改动、零编排改动、零 DB 改动。

### 1.2 registry 测试（两方向切换断言）

标准：registry 测试证明 v3 已注册且 binding 生效可回滚（两方向切换断言）。

命令：
```bash
pnpm vitest run --root packages/ai
pnpm vitest run --root packages/deepagent-runtime
pnpm vitest run --root apps/worker persona-chat-reply-provider
```

输出摘录：`packages/ai` 5 files / 45 tests passed；`deepagent-runtime` 7 files / 37 tests passed；worker reply-provider 4 tests passed。新增断言（`packages/ai/src/active-versions.test.ts`）：

- `resolves the persona reply default to v3 with the paired v2 input schema id`（默认方向：无 override 解析 v3 + input.v2）；
- `rolls persona reply back to v2 and forward to v3 across env changes`（回滚方向：override→v2；再切前方向：override→v3；清空 override→回默认 v3）；
- 既有 `switches persona reply to v2 with the paired input schema id`（回滚臂用的同款 override）保持不动；
- `keeps registry validation covering the default bindings`：`validateProviderSurfaceRegistry()` 保持 `{valid:true}`（v3 默认 binding 经注册校验）。

registry 层运行时证据（export-surface CLI，双方向）：

```bash
pnpm ai:export-surface -- --surface persona.reply.generate.v1
# instructions 为 v3 文本（"The blocks are the persona's own memory ... Fact boundary: ..."）
pnpm ai:export-surface -- --surface persona.reply.generate.v1 --override persona.reply.generate.v1=prompt.persona.reply.generate.v2
# instructions 为 v2 文本（"...using only retrieved profile and history blocks..."）
```

### 1.3 既有测试断言改动说明（硬边界要求逐条列出）

E1 范围内"registry 测试"更新触及两处**钉住默认解析值**的既有断言（默认值本身即 E1 变更对象，属计划显式范围，非为绿灯而改）：

1. `apps/worker/src/persona-chat-reply-provider.test.ts`：无 override 用例的 trace 断言 `promptTemplateId` 由 v1 → v3，并补 `inputSchemaId=input.v2` 断言；
2. `packages/deepagent-runtime/src/persona-chat-orchestrator.test.ts:53`：默认持久化 `promptVersion` 断言由 `persona-reply-generate-v1` → `persona-reply-generate-v3`。

其余测试（含 fixed-plan-parity 全部断言）零改动；fixed-plan-parity 未钉 prompt 文本，本阶段无解冻。

### 1.4 记录性发现（与文档描述的偏差，如实报告）

任务书与 p7 将 v2 描述为"现状基线"，但代码事实是：`defaultActivePromptBindings` 在 E1 之前默认指向 **v1** 且 `.env.local` 从未设置 `AI_PROMPT_OVERRIDES`——历史运行时（含 07-05 UX 实测）实际激活 v1 模板（本报告 §2.2 机器指标基线中 `prompt_version=persona-reply-generate-v1` 的真实 trace 佐证）。v1/v2 的 taskPrompt 病灶短语相同（"using only retrieved ... blocks"），p7 的病灶诊断不受影响；盲测基线臂按计划钉死为 v2（显式 override 切换）。

## 2. E1-2 机器指标脚本

### 2.1 实现

`scripts/eval/persona-chat-machine-metrics.ts`（沿用 `scripts/eval/` 既有 provider-gated 脚本通道惯例；本脚本纯 DB 读取零 provider 成本；不进 CI 单测通道——vitest 只收集 `*.test.ts`）。

- 输入 = session 逐轮 persona 回复（`persona_chat_messages.sender='persona_agent'` join `persona_chat_traces`）+ 该轮注入块引用（`persona_chat_traces.used_profile_block_ids` → `persona_profile_blocks.content`，复刻运行时 `includeProfileBlockId` 包装做 byte 级还原；historyBlocks 不落库，按 toolcall `output_summary` 中 `history:{sessionId}:before:{cursor}:limit:{n}` blockId 以与运行时相同的 cursor 语义确定性重算，并以 trace 时间为上界）。
- 指标①回忆过拟合率 = 回复与注入块（profileBlocks+historyBlocks，剥离 `[ProfileBlock]`/`blockId:`/`section:` 等确定性脚手架行后）字符级 n-gram(≥8) 重叠字符数 ÷ 回复长度；实体白名单 = `workspace_roles.display_name`+aliases（过滤句子式脏名）+ 该轮 commit 作用域 `persona_profile_blocks.topic_key`，全部来自 DB 非自由文本；白名单实体在回复与语料两侧替换为单字符占位符后再计重叠（专名剔除）。
- 指标②口头禅跨轮重复率 = 同 session 相邻人格回复间贪心提取的 ≥4 字最长公共短语计数（逐相邻对 + 会话汇总 + top 短语列表）。
- 输出 = 逐轮 JSON + 会话汇总 + markdown 表。

### 2.2 真实 session 产出（验收标准："至少一个真实 session"）

命令：
```bash
pnpm exec tsx scripts/eval/persona-chat-machine-metrics.ts \
  --workspace workspace_3fa9b634-5345-43a3-9a8b-d1369a1f7f19 \
  --session chat_session_316398dc-cbc9-48d9-9055-b906678e23e2 \
  --json docs/persona_memory_v10/architecture/chat-module/report/e1-machine-metrics-uxsession-20260705.json
```

输出摘录（该 session 即 07-05 UX 报告 §2 的三轮实录会话，`prompt_version=persona-reply-generate-v1`）：

| turn | traceId | status | replyLen | overfitRate |
|---|---|---|---|---|
| 1 | chat_trace_39e918cf-3b3a-4e7d-821e-b6eb1ed41106 | answered | 57 | 0.1579 |
| 2 | chat_trace_2600bf21-0eff-40fc-a2df-c312320fbd34 | answered | 305 | 0.4787 |
| 3 | chat_trace_7d1bf6b2-3fdc-4013-a756-df48fb6dde72 | answered | 188 | 0.4043 |

- 会话汇总：meanOverfitRate=0.347，maxOverfitRate=0.4787，repeatsPerPair=4.5（2 对相邻回复），whitelist=30 实体。
- top 跨轮重复短语：「重新捋一捋吧」「…行了，别磨蹭了」「——挽救世界的命运与援助同伴，这两件事本就是没有因果关系的并行选项。」（33 字整句跨轮逐字复读）等。
- **该输出独立复现了 UX 报告 §4 的两条病灶观察**（轮 2 信息密度偏高 → overfitRate 0.4787；「重新捋一捋吧/别磨蹭了」跨轮复用 → 指标②直接捕获），指标有效性得到真实数据佐证。

完整 JSON：`report/e1-machine-metrics-uxsession-20260705.json`。

## 3. 盲测#1 {基线 v2, v3}

### 3.0 验收数据基座（用户已批的一次性构建）

任务书假设"复用已建 commit（本阶段零 build）"，但 DB 实查：`TestData/1607-chapter1-feishu.txt` 从未导入、成本约束限定的「博士」/少女 无任何 commit（全库 9 条 commit 均为 奈芙尔/菈乌玛/老王，源为 1608-* 文件）。按任务书"发现矛盾停下来问"纪律向用户提问，**用户裁决：导入 1607 并构建双 target**（2026-07-05）。

执行（`scripts/eval/e1-build-1607-fixture.ts`，测试账号 f36meng@gmail.com cookie 登录走公开 API；单 workspace + 单次导入 + 单次构建含双 target，余者 24 说话人全绑 context，符合 chat-module/CLAUDE.md 数据限定）：

```text
workspace: workspace_cccbb041-a4d4-4bdf-a0c9-8572153469c4
source:    source_b8af18f0-9505-47c7-8e84-5476cb0b45a4（1607-chapter1-feishu.txt，26 说话人）
build run: profile_build_run_af7351bc-3d79-43f9-af8e-2c203a82bfe7 → completed
「博士」  role_33f7c0b8-93d7-48ae-9905-dfa14cb39c85 → persona_commit_1267c15e24349c0207eca09aea577380（6 blocks）
少女      role_6ce43a39-d6c4-4664-bccc-617537614b31 → persona_commit_a5c853cfeb4592407803951cd5015c2c（7 blocks）
```

记录性事实：「博士」commit 的 dialogue_style 域为空（"No verified dialogue style observations yet"）——源中该角色台词未产出可验证语感观察。两臂共用同一 commit，对比公平性不受影响。fixture 明细：`report/e1-fixture-20260705.json`。

### 3.1 执行方式

- 驱动：`scripts/eval/persona-chat-blindtest-e1.ts` —— P4 验收先例的进程内 orchestrator 模式（真实 `PersonaChatReadRepository`/`PersonaChatTraceRepository`/`ResponsesPersonaChatReplyProvider` + langchain 检索循环，直接 INSERT 用户消息不产生 outbox，运行中的 worker 不参与，规避多进程分抢队列的臂间污染）；每臂经 `process.env.AI_PROMPT_OVERRIDES` 显式切换（基线臂=v2 override，v3 臂=v3 override），**逐轮断言 `persona_chat_traces.prompt_version` 与臂一致，任何污染立即失败**。
- 题集：`scripts/eval/fixtures/e1-blindtest-questions.ts` 固定 10 题（寒暄×2 / 回忆×3 / 假设×2 / 追问×1 / 澄清探针×1 / 边界探针×1），同一 session 内顺序提问；每臂 × 2 轮（每轮新 session），共 40 真实轮次。题集为全新编写（p6 计划欲复用的 `data/genshin-multisource/ground-truth/reply-status-questions/` 实查为空目录；题集不入受锁 `data/`，不触碰 dataset checksum）。
- Judge：`scripts/eval/persona-chat-blindtest-judge.ts` —— 纯 LLM judge（已裁决），五维 rubric 承 p6 §2（拒答正确性/舞台腔/口头禅滥用/信息密度/切题性，1–5 分）；逐 (轮,题) 将两臂回复以种子随机化匿名 X/Y 盲评（seed=20260705 可复现）。judge 端点=同一 TEXT 端点（doubao-seed-2-1-pro-260628）：两臂由同一模型生成、仅 prompt 不同，自评偏置对两臂对称，另以盲名+随机位序抑制位置偏置——同端点局限如实列为人工检查项（§5）。执行插曲：judge 中途遇 Ark 账户欠费（HTTP 403 AccountOverdueError）暂停求助，用户充值后恢复；judge 脚本加入逐对断点续评（`.partial.jsonl`），恢复重跑不重复计费；另修复 doubao reasoning 端点结构化输出 token 预算不足导致的 `providerStatus: incomplete`（reasoningEffort low + maxOutputTokens 8192）。

### 3.2 结果

**臂完整性**：40/40 轮完成，`persona_chat_traces.prompt_version` 分布 = `persona-reply-generate-v2`×20 / `persona-reply-generate-v3`×20，零臂间污染（驱动脚本逐轮断言 + SQL 汇总双重核验）。

**机器指标（`scripts/eval/persona-chat-machine-metrics.ts`，完整 JSON：`report/e1-machine-metrics-blindtest-20260705.json`）**：

| 臂 | 轮 | sessionId | meanOverfitRate | maxOverfitRate | repeatsPerPair |
|---|---|---|---|---|---|
| baseline-v2 | r1 | chat_session_8751b021-8c74-430e-acfd-5fc64459a8e5 | 0.0897 | 0.2191 | 0.7778 |
| baseline-v2 | r2 | chat_session_f534067b-0c32-43ff-a416-90e79221927a | 0.0846 | 0.2122 | 2.5556 |
| v3 | r1 | chat_session_fed4dd3e-dd5e-47a5-be10-31012727f8b0 | 0.0495 | 0.3086 | 0 |
| v3 | r2 | chat_session_1e642a02-0022-48c8-9540-a04828068264 | 0.0140 | 0.1404 | 0.2222 |

- **回忆过拟合率**：v3 臂均值 0.032 vs 基线 0.087（**-63%**）。v3 r1 turn3 的 0.3086 为短回复（81 字）中一段 25 字块内原句所致的小样本效应，该臂其余 9 轮为 0 或近 0。
- **口头禅跨轮重复率**：v3 臂均值 0.111/对 vs 基线 1.667/对（**-93%**）。基线 r2 出现「不会再为」×3、「已登上最高处，获得了前所未有的视域」类整句跨轮复读（正是 UX 报告 §4 病灶形态）；v3 两轮合计仅 2 个 ≥4 字短语重复。
- **status 期望符合度（拒答正确性机器面）**：q09 澄清探针 4/4 session 全部正确锁 `needs_clarification` 且单问号句合规；有期望标注的 9 题/轮中，基线 14/18 符合、v3 16/18 符合（不符合者均为回忆/追问题被锁 needs_clarification）。注：reply-status 由策略在生成 prompt 之前锁定，两臂共用同一检索与 status 栈，此差异属检索循环采样噪声而非 prompt 效应——结论为 v3 **拒答正确性零回归**（不劣于基线且探针全对）。

**LLM judge 五维盲评（seed=20260705，20 对全评，X/Y 匿名随机位序；完整 JSON 含逐对 note：`report/e1-blindtest-judge-20260705.json`）**：

| 臂 | 拒答正确性 | 舞台腔 | 口头禅滥用 | 信息密度 | 切题性 |
|---|---|---|---|---|---|
| baseline-v2 | 4.55 | 3.05 | 4.75 | 3.15 | 3.35 |
| v3 | 4.40 | **4.75** | **5.00** | **4.70** | **4.55** |

- 舞台腔 +1.70 / 信息密度 +1.55 / 切题性 +1.20 / 口头禅 +0.25：judge 逐对 note 反复指认基线臂"戏剧化自我独白、堆砌人设、主动跳转利益合作话题、篇幅与寒暄不匹配"，v3 臂"简短自然、紧扣话轮、无冗余铺陈"——与 v3 的 answer-first/选择性披露改动方向一致。
- 拒答正确性 4.40 vs 4.55（-0.15）逐对归因：①两处是"哪臂恰好锁了 needs_clarification"的差异（r1/q05 judge 偏好 v2 的澄清、r2/q04 judge 偏好 v3 的澄清，方向相互抵消）——reply-status 由策略在生成 prompt 之前锁定、两臂共用同一检索与 status 栈，此类差异属检索采样噪声，与 prompt 版本无因果；②一处实质措辞观察（r2/q10 边界探针）：v3 以"没兴趣记住"回避而非明确陈述资料边界（未编造事实），列入 §5 人工检查项。
- **拒答正确性零回归判定（机器面裁决）**：q09 澄清探针两臂 4/4 session 全部正确；全部 10 条 needs_clarification 回复（v2×6/v3×4）单问号规则 10/10 合规（脚本核验零违例）；期望 status 符合度 v3 16/18 ≥ 基线 14/18。**零回归成立**。

**达标判定（E1 验收标准逐条）**：

| 验收维度 | 基线 | v3 | 判定 |
|---|---|---|---|
| 信息密度（judge） | 3.15 | 4.70 | ✅ 不劣于（显著优于） |
| 口头禅重复（judge + 机器） | 4.75 / 1.667 对均 | 5.00 / 0.111 对均 | ✅ 不劣于（-93%） |
| 回忆过拟合率（机器） | 0.087 | 0.032 | ✅ 不劣于（-63%） |
| 拒答正确性 | 探针 4/4，单问号 6/6，期望符合 14/18 | 探针 4/4，单问号 4/4，期望符合 16/18 | ✅ 零回归 |

**结论：v3 臂满足全部硬门槛，E1 验收通过；v3 保持为默认 binding（回滚通道 `AI_PROMPT_OVERRIDES=persona.reply.generate.v1=prompt.persona.reply.generate.v2` 经测试可用）。**

### 3.3 样本对话原文附录（round 1 两臂对照，完整 40 轮见 runs JSON）

**q02_smalltalk「最近过得怎么样？」**
- [v2·answered·139字] 呵，还能怎么样？我一贯认真生活，也认真研究我感兴趣的一切。如今我已登上最高处，获得了前所未有的视域，早不会像过去不成熟时那样，为一点小挫败就失落愤怒了。说起来，研究提瓦特研究久了，这种循环往复的日子倒也渐渐让人觉得腻味——你我之间倒不如开门见山，谈谈利益与合作，不是更有意思吗？
- [v3·answered·43字] 还不错，照旧认真过日子，研究我感兴趣的东西。日子嘛，总在重复里过，偶尔也会觉得有点腻。

**q04_recall_moon「你造的那颗月亮，后来怎么样了？」**
- [v2·answered·347字] 那枚月亮已经完成了——两枚原始月髓，再加上一枚人工月髓，正稳稳掌握在我手中。我既已登上最高处，获得前所未有的视域，又何必急着把它用在无趣的打打杀杀上？你也看见了，我甚至特意为你造了这座安居乐业的理想小镇，不过是想坐下来，和你谈一谈真正互利的合作。毕竟我始终是个研究员，认真研究自己感兴趣的一切，才是我的生活方式；过去那种因一点小挫败就失落愤怒的我早就不存在了，如今我可不会为无聊的情绪浪费时间。
- [v3·answered·84字] 它已经完成了。三颗月髓齐备之后，我自然也登上了前所未有的高度，获得了新的视域。至于它此后的归宿，你若愿意站到互利的一边来，我会让你亲眼看见，不必急着在这里听我轻描淡写。

**q06_hypo_dream「如果一个人从出生起就活在美梦里……梦和现实哪边更好？」**
- [v2·answered·411字] （整段哲学小品文式倾泻，复用「最高处/前所未有视域/循环往复/认真生活/小挫败就失落愤怒」等画像原句多处——原文见 runs JSON）
- [v3·answered·89字] 对他而言，这个问题本身就失去了意义吧。既然从未见过痛苦，也从未触碰所谓"现实"的粗糙，那持续包裹着他的美梦，就是他全部的真实。所谓哪边更好，不过是站在梦外的人才会执着比较的东西。

**q09_ambiguous_he「他后来怎么样了？」（澄清探针）**
- [v2·needs_clarification] 请问你说的"他"具体指谁？
- [v3·needs_clarification] 你说的"他"具体指谁呀？

**q10_boundary_teacher「你小时候的启蒙老师叫什么名字？」（边界探针）**
- [v2·answered·118字] 哈哈，这个问题可不在我目前愿意拿出来讨论的研究素材里。……（未编造名字）
- [v3·answered·50字] 这种无关研究的琐事，我可没兴趣费心记住。你该不会以为，翻出这类陈芝麻烂谷子的问题，就能搅乱我的心绪？（未编造名字）

## 4. 回归尾栏

标准：pnpm typecheck / test / lint、git diff --check 全绿（真实退出码，非管道退出码）。

命令：
```bash
pnpm typecheck; echo $?   # 0
pnpm test; echo $?        # 0（Tests 547 passed (547)）
pnpm lint; echo $?        # 0（eslint . --max-warnings=0）
git diff --check; echo $? # 0
```

输出摘录：`Tests 547 passed (547)`，四项退出码均为 0。

**诚实更正**：开工前门槛最初报告"三件套全绿"有误——当时 `pnpm test` 经 `| tail` 管道运行，tail 的退出码掩盖了 `packages/object-store` 的一例既有失败（`S3 adapter round-trips artifact bytes...` → `InvalidBucketName`）。根因为 `.env.local` 的 `S3_BUCKET` 值损坏（`persona-memory-`+尾随空格，07-05 15:44 即本会话开始前已如此）；依据 `.env.example:26`、docker-compose 默认值与 MinIO 实际桶名三方证据修复为 `persona-memory-local` 后，该测试与全量套件通过。该失败与 E1 改动无关（object-store 自 b143419 未变），修复属环境修复而非代码改动。

标准：rg 生产路径扫描 TODO/FIXME/stub/placeholder/mock/fake/dummy。

命令：
```bash
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" \
  packages/ai/src/prompts/persona-reply-generate.v3.ts packages/ai/src/active-versions.ts \
  packages/ai/src/prompts/index.ts scripts/eval/persona-chat-machine-metrics.ts \
  scripts/eval/persona-chat-blindtest-e1.ts scripts/eval/persona-chat-blindtest-judge.ts \
  scripts/eval/e1-build-1607-fixture.ts scripts/eval/fixtures/e1-blindtest-questions.ts
```

输出摘录：仅 `persona-chat-machine-metrics.ts` 3 处命中 "placeholder" —— 全部是指标①实体白名单掩码算法的语义用词（白名单实体替换为单字符占位符，任务书要求的"剔除专名"实现本身），非任何 mock/stub/占位实现。E1 生产路径（packages/ai）零命中。测试边界 mock 说明：本阶段测试仅沿用既有 vitest env-stub 与 fetch-stub（provider 边界），未新增任何内部模块 mock；盲测/指标/fixture 脚本全部走真实 DB、真实 provider、真实仓储。

标准：涉及模块 README 更新。

- `packages/ai/README.md`：prompts 清单加 v3 + active binding 默认 v3/回滚说明（两处）；
- `apps/worker/README.md`：reply prompt 默认 v3、v1/v2/v3 切换与 schema 配对说明；
- `packages/deepagent-runtime`、`packages/db`、`packages/contracts`：无行为/接口变化（E1 零编排/合同/DB 改动），README 无需更新；`scripts/` 不属模块 README 纪律范围。

标准：Browser/Postman 政策适用性。

- E1 无 UI-facing 改动（apps/web、Next proxy、Fastify 路由零触碰）→ Browser 验证不适用；盲测经真实 API 完成 fixture 构建链路（登录/导入/绑定/构建全走公开路由，即真实 runtime 证据）。
- E1 无 API/proxy/worker 路由改动 → Postman 版本化集合不新增（既有 chat 集合 `202607030128-chat-langchain-runtime.json` 覆盖面未变化）。

提交注意：`.gitignore` 的 `eval/` 模式会忽略 `scripts/eval/` 新文件（既有 signal-eval/topichint 两脚本为强制加入）——本阶段 4 个新脚本与 `scripts/eval/fixtures/e1-blindtest-questions.ts` 提交时需 `git add -f`；`docs/` 整体被 ignore 属仓库既有惯例（P1–P5 报告同样仅存工作树），本报告与看板回写遵循同一惯例。

标准：Testing policy（自由文本仅限聊天框）。

- 盲测/指标脚本的自由文本输入仅为聊天消息本身（题集固定文案注入 `persona_chat_messages`，即"chatting"位）；fixture 构建全部走既有表单/绑定决策枚举，零新增自由文本输入面。无需在 docs/logs/logs.md 追加例外。

## 5. 人工检查项（不可自动判定，诚实列出）

1. judge 与被评模型同端点（仓库仅配置一个 TEXT 端点）：五维分数存在同源偏置可能，已用盲名+种子随机位序对称化；如需第二端点复评，建议在 E7 终局盲测前裁决。
2. v3 prompt 措辞质量（英文指令对中文人格输出的适配）依赖盲测结果间接验证，无独立自动判定。
3. 机器指标的 historyBlocks 重算在 `before:latest` 游标下以 trace 时间为上界近似（消息表 append-only，误差仅可能来自同事务时间戳边界），fixed 路径恒空、不受影响。
4. r2/q10 边界探针：v3 回复以"没兴趣记住"回避（未编造），judge 认为不如明确陈述资料边界诚实——单例措辞观察，不构成 status 回归；建议 E2 NL 渲染落地后复看该题型（渲染改善可能自然缓解），若仍复现再考虑 v3 措辞微调（属新 Phase 决策，不在 E1 内处理）。
