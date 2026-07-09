# B2 验收报告 — Chat 消费判定收窄

Date: 2026-07-04
Phase: B2（p3-profile-extraction-roadmap.md §3）
Result: **通过**。目标语义（仅 role_profile 缺失/全空才拒答，其余域缺失降级回答）在单测、集成、真实 provider 运行时与浏览器四层均有证据；langchain 0 块回退机制在真实运行时被完整触发。已知瑕疵 1 项（reasonCode 默认分支的展示性误导）列于 §5。

---

## 1. 改动清单（实现由 b2-chat-failsoft 完成，细节见其内联报告）

- `packages/contracts/src/chat.ts`：`replyStatusDecisionSchema`/`assessPersonaReplyStatusInputSchema` 增可选 `emptySections`（reasonCode 8 枚举与 `personaReplyStatusSchema` 未动）。
- `packages/db/src/persona-chat-read-repository.ts`：新错误码 `PROFILE_SECTION_EMPTY`（role section 读与 topic search 的"空域"与真实读失败可靠区分；relationship 读保持不变）。
- `packages/deepagent-runtime/src/orchestrator.ts`：固定检索空 section → `emptySections`（工具行 succeeded，不再 failed/不计 missing）；`assessReplyStatusDecision` 收窄（核心域缺失或全空才 insufficient_profile，否则 answered + `shortBoundaryNote`）；langchain 检索 0 块且无歧义 → 回退 fixed（`fallbackReason="langchain_zero_blocks"`）；`detectAmbiguitySignals` 补中文歧义模式（仅 regex_fallback 路径）。
- `packages/ai/src/schemas/reply-status.ts`：JSON 镜像 schema 同步 `emptySections`。
- 测试：新增 `chat-consumption-narrowing.test.ts`（6 用例）+ db 集成 1 + worker 集成 1；既有断言修改仅 2 处（均为目标语义变化，理由见 §4）。
- Postman：`docs/logs/postman/version/202607041634-chat-failsoft-narrowing.json`（新增 "05 Chat Fail-Soft Narrowing" 文件夹）。
- README：contracts/db/deepagent-runtime 已同步。

## 2. 验收标准逐条（标准 → 命令 → 输出摘录）

### 2.1 单测（Schema/决策层）

- 命令：`vitest run`（分包）→ contracts `9 passed`；ai `38 passed`；deepagent-runtime `6 files / 26 passed`。
- 覆盖断言：仅 role_profile+topic 有内容 → answered + emptySections + boundaryNote；role_profile 空 → insufficient_profile；**反向：空 section 不进 missingProfileSignals**（missingProfileSignalCount:0 / emptySectionCount:2 / 无 failed 工具行）；非核心读失败 → 降级 answered；中文歧义 fixture → needs_clarification/ambiguous_topic；langchain 0 块 → 回退 fixed。

### 2.2 集成（真 Postgres / 真 Redis）

- db：`persona-chat-read-repository.test.ts` → `5 passed`（空 role section 与无命中 topic → `PROFILE_SECTION_EMPTY`；缺失 relationship → 仍 `PROFILE_BLOCK_NOT_FOUND`）。
- worker：`queue-runtime.test.ts` 全量 → `33 passed`（含新用例 "langchain runtime with zero retrieved blocks falls back to fixed retrieval and answers"：trace `strategy=fixed, fallbackReason=langchain_zero_blocks, replyStatus=answered`）。
- enforcement 不变式：`reply-status-enforcement.test.ts` 未改动、通过（status toolcall 先于最终生成）。

### 2.3 运行时 + 浏览器（真实 provider，Playwright，服务重启后）

前置：`local:test:restart` 完成（api=18920/web=18992/worker=19174，worker_redis=PONG）；清除两个非托管旧进程（8787 的 pid 10649、3000 的 pid 72259）与一个**旧代码 worker（pid 17154，多 worker 分抢队列坑）**；最终确认单 worker 父子对。测试账号 f36meng@gmail.com 登录，workspace `MyfirstWork`（workspace_3fa9b634…，即 p2 UX 截图 image2 的原始 workspace）。

数据搭建（dev 库、可重建读模型行，见 §6）：博士 commit `persona_commit_2573425a…` 删除 dialogue_style/decision_action blocks → 仅 role_profile+topic_memory（精确复刻 image2 的人设状态）；奈芙尔 commit `persona_commit_0e89158a…` 删除 role_profile。基线 `persona_profile_blocks` = **397**。

- **场景 A（image2 复现，核心验收）**：对博士发送「你好，好久不见」→ **人设口吻正常回复**（「你来的时机倒是不差。我向来具备诚意，就再给你一次机会吧——要不要与我合作，迈向更完美的可能性？…」），UI Reply status 徽章 `answered`；**同一线程上方即 2026-07-04 03:49 的历史拒答**（相同人设状态下的旧行为），对照直观。trace `chat_trace_ca40670b-53f9-4a11-89a7-fa922e367a15`：`reply_status=answered, strategy=langchain, fallback_reason=NULL`；工具序列：`get_role_profile_block(role_profile)` succeeded（1 block）→ `get_role_profile_block(dialogue_style)` rejected（类型化空错，ToolMessage 回喂）→ `emit_persona_reply_signals`（missingProfileSignals:["dialogue_style block not found"]）→ `assess_persona_reply_status`（**status=answered** + shortBoundaryNote）→ `generate_persona_reply` succeeded。截图：`report/assets/b2-scenario-a-answered.png`。
- **场景 B（拒答保留 + 回退机制实证）**：对奈芙尔（role_profile 空）发送「你好，最近怎么样」→ 拒答文案 + UI 徽章 `insufficient profile`；trace `reply_status=insufficient_profile, strategy=fixed, fallback_reason=langchain_zero_blocks`——**langchain 0 块 → 回退 fixed → fixed 确认核心域空 → 拒答**，新回退链路在真实运行时完整触发。截图：`report/assets/b2-scenario-b-insufficient.png`。
- **负空间**：浏览器全程前后 `SELECT count(*) FROM persona_profile_blocks` = 397 → 397（普通聊天零长期记忆写入不回归）。

### 2.4 回归尾栏（B1+B2 联合）

- `npx -y pnpm@9.15.4 typecheck` → exit 0（含 B1 spike 文件与 B2 生产变更）。
- `npx -y pnpm@9.15.4 test`（根全量）→ **Test Files 63 passed / Tests 453 passed**。
- `npx -y pnpm@9.15.4 lint` → exit 0（b2 agent 执行）。
- `git diff --check` → clean。
- 生产文件 placeholder 扫描（4 个改动文件）→ no matches。
- README（contracts/db/deepagent-runtime）已更新；Screen-to-Contract Matrix 见 §5。

## 3. Postman

`docs/logs/postman/version/202607041634-chat-failsoft-narrowing.json`：发送→轮询→trace 读取（断言 answered、emptySections 可见、无 failed 的 get_role_profile_block 行）+ role_profile 空的 insufficient envelope 用例。变量通用零密钥。

## 4. 既有断言修改清单（逐条，语义变化）

1. `persona-chat-orchestrator.test.ts`「locks insufficient_profile when required profile sections are missing」：missingSections 从 `["decision_action"]`（新语义下应降级 answered）改为 `["role_profile"]`，保留"核心域缺失→insufficient"原始覆盖意图；decision_action 缺失→answered 的新行为在新测试文件中另有正向用例。
2. `queue-runtime.test.ts`「records zod tool argument rejection …」：原场景（0 块无歧义）在新语义下回退 fixed 恢复真实块 → answered；断言改为 `strategy=fixed / fallbackReason=langchain_zero_blocks / answered`，保留"被拒工具行入 trace"的审计断言。
`fixed-plan-parity.test.ts`（characterization）与 `reply-status-enforcement.test.ts` 未改动。

## 5. 已知瑕疵与未满足项

1. **reasonCode 默认分支展示性误导**（新发现，非阻塞）：场景 A 的 answered 决策 reasonCode 为 `missing_role_profile`，但实际缺失的是 dialogue_style——`missingProfileReasonCode` 的字符串映射（policy/relationship/topic 关键词都不含时落默认 `missing_role_profile`）在降级 answered 场景下语义错位。行为不受影响（status 才是闸门），建议 B6b trace 展示层修复或映射补 `missing_dialogue_style`/`missing_decision_action` 观测码（枚举扩展需评审）。
2. **Memory used 面板标签**：场景 A 显示 "Role & Identity / Dialogue Style"，其中 Dialogue Style 实为空域（面板把 boundary 涉及的 section 也计入展示）。UI 归 B6b 收口范围，此处仅记录。
3. Screen-to-Contract Matrix 为 0 字节空占位、`personaChatTraceSchema` 本体无新增字段，无既有内容需同步；未凭空新建矩阵（超 B2 范围，B6b 一并处理）。

## 6. 测试数据变更记录（dev 库）

为复现 image2 场景，删除了以下可重建读模型行（persona_profile_blocks；文档快照 persona_documents 未动，重放 save 可重建）：
- `persona_commit_2573425aad2ab995b439bae240b04fce`（博士）：dialogue_style、decision_action 各 1 行；
- `persona_commit_0e89158a3f06e33e09bb332a11ab169f`（奈芙尔）：role_profile 1 行；
- 另有本 session 早期在非测试账号 workspace 的等价删除（`persona_commit_b9aa6dc7…` 2 行、`persona_commit_bbb2271a…` 1 行）。
如需还原：对相应 commit 重放 `insertPersonaProfileBlocks`，或用对应 workspace 重跑一次 build。

## 7. 运维记录（复现 p3 已知坑）

`local:test:restart` 两次因非托管进程失败（8787 被 pid 10649、3000 被 pid 72259 占用），且重启后残留一个旧代码 worker（pid 17154）与新 worker 分抢队列——若未清除会用旧逻辑回复聊天消息污染验证。处理：逐个 kill 后重跑 restart，并以 `ps -o pid,ppid` 确认最终仅单 worker 父子进程对。该序列建议纳入后续阶段运行时验证的前置检查脚本。
