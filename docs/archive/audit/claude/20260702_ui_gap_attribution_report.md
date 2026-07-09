# UI 差异归因报告（前端 / 后端 / 契约）

日期：2026-07-02
分支：`0630_v10_s2`
方法：`pnpm typecheck` / `pnpm lint` / `pnpm test` 全量门禁 + 三路独立代码评审（前端↔契约比对、UI↔需求文档逐项核对、后端链路审查）+ 关键发现人工复核。

## 基线事实

- 门禁全绿：typecheck ✅、lint ✅、test ✅（46 个测试文件，273 个测试全部通过）。
- **结论性含义：下列所有差距都位于现有测试的盲区。** 273 个测试全绿与「UI 与要求有差距」并存，本身就是本次审查最重要的发现——现有测试层没有覆盖异步失败路径、路由级 smoke 和解析器边界（详见配套的《质量测试路线图》）。

## 总体归因判断

用户观察到的「UI 状态与要求的差距」**前端、后端两侧都有，但性质不同**：

| 差距类型 | 归因 | 典型症状 |
|---|---|---|
| 布局 / 路由 / 日期格式类 | **纯前端** | 根路由是占位页、提交按钮在文本区下方 |
| 「状态永远 pending / running」类 | **前后端叠加**（前端缺轮询是表层，后端失败状态不落库是根因） | 聊天回复永久 pending、构建失败后永久 running |
| 「数据本身是错的」类 | **纯后端** | 幻影 speaker、Trace 步骤耗时全部相同 |
| 文档与代码不一致 | **规格/证据包失真** | evidence pack 声称的路由与组件已过期 |

特别提示：**F1 与 B2 是叠加缺陷**。只修前端轮询，失败的回复会从「卡住不动」变成「永远轮询」；只修后端失败落库，前端仍需手动刷新才能看到。两层必须一起修。

---

## 前端归因（FRONTEND）

### F1｜Chat 发送后无轮询，persona 回复永不出现（高）
- **症状**：发送消息后回复状态芯片一直显示 "Persona reply pending"，必须刷新页面或重进会话才能看到回复。
- **证据**：`apps/web/src/chat/PersonaChatPage.tsx:259-270` —— `handleSubmit` 在 `sendPersonaChatMessage` 返回后只调用一次 `loadConversationBySession`，无任何轮询。对照 `apps/web/src/profile/ProfileBuildPage.tsx:100-137` 已有成熟的 `setTimeout` 递归轮询模式（`shouldPollProfileBuildRun`），聊天页没有等价物。后端端点 `GET .../messages/:userMessageId/response-status` 存在且可用（`persona-chat-client.ts:237-265`）。
- **修复方向**：镜像 ProfileBuildPage 轮询模式；status 为 `pending` 时每 ~2s 轮询，转 `completed/failed` 后刷新消息列表一次。

### F2｜根路由 `/` 是占位页，与文档和证据包声明不符（高）
- **症状**：访问 `/` 看到 "Routing state unresolved" 占位页，而非 Workbench 工作台目录。
- **证据**：`apps/web/app/page.tsx:9-40`（本人已直接复核）。`docs/core/architecture/frontend_v1.md §2` 路由表声明 `/` = Workbench Landing；`docs/audit/ui-migration-evidence-pack.md:44` 声称该路由 Pass——两者与当前代码均不符。
- **修复方向**：`/` redirect 到 `/workbench`，或恢复 `WorkbenchLandingPage` 为根路由；同步更新 frontend_v1.md 与证据包。

### F3｜Import 提交按钮位于长文本区下方（中）
- **症状**：违反 `product_scope_v1.md §1` 与 e2e smoke 清单 SM-2 「Upload and submit controls stay above long text areas」。上传拖拽区在文本区上方（合规），但 "Import source" 提交按钮在文本区之后（`ImportConversationPage.tsx:197-207`）。
- **修复方向**：提交行上移或改 sticky 布局。

### F4｜Trace Console 三个视图日期格式化缺 `timeZone`，存在 hydration mismatch 风险（中）
- **症状**：这正是 `prd_traceability_v1.md §2` 点名的已知风险。SSR 数据经 props 传入 client 组件后用 `Intl.DateTimeFormat("en-US", {...})`（无 timeZone）格式化，服务端与客户端时区不同时产生 hydration 不一致。
- **证据**：`TraceConsoleWorkspaceView.tsx:657-660`、`TraceConsoleChatDetailView.tsx:432-435`、`TraceConsoleProfileBuildDetailView.tsx:377-380`。全站其他页面均已用 `timeZone: "UTC"` 或确定性字符串切片（如 `PersonaChatPage` 的 `formatIsoDateTime`），仅 Trace 三视图漏网。
- **修复方向**：三处 `formatDate` 补 `timeZone: "UTC"`。

### F5｜Roles 页 `source.createdAt` 显示原始 ISO 字符串（低）
- `RoleRegistryPage.tsx:643, 703` 直接渲染 `"Imported 2026-07-01T12:34:56.789Z"`，与全站日期风格不一致。纯 client 加载无 hydration 风险，属一致性打磨。

---

## 后端归因（BACKEND）

### B1｜Profile build 失败后 run status 永远停在 "running"（严重）
- **症状**：provider 报错耗尽 BullMQ 重试后，Profile Build 页与 Trace Console 中该 run 永久显示 running，用户无法得知失败、无法决定重试。
- **证据**：`packages/db/src/profile-build-repository.ts` 的 `updateProfileBuildRunFinalStatus` 签名只接受 `"completed" | "completed_no_delta"`，全库不存在 `markProfileBuildRunFailed`；`apps/worker/src/worker-runtime.ts` 的 `createQueueWorker` 无 `worker.on("failed", ...)` 监听（本人已 grep 复核）。失败只写入 `worker_runs` 审计表，产品级 `profile_build_runs.status` 不更新。
- **修复方向**：加 BullMQ `failed` 监听，`attemptsMade >= attempts` 时写 `profile_build_runs.status = 'failed'`；或加超时清扫任务兜底。

### B2｜Chat 回复 job 耗尽重试后 response-status 永远 "pending"（严重）
- **症状**：与 F1 叠加。即使前端补了轮询，失败的回复也会无限轮询。
- **证据**：`packages/db/src/persona-chat-trace-repository.ts:949-977` —— 只有 `outboxStatus === "failed_final"` 才返回 failed，而 `failed_final` 只在「入队失败」时写入；job 一旦成功入队 outbox 即永久 `'sent'`，worker 重试耗尽后无任何代码把它翻转。与 B1 同根因：BullMQ job-exhaustion 事件无人处理。
- **修复方向**：与 B1 共用同一个 `failed` 监听，按 payload 中的 outboxId 写 `failed_final` + 脱敏错误快照。

### B3｜Feishu 解析器把含时间结尾的内容行误判为 speaker 头（重要，静默数据损坏）
- **症状**：导入成功且无报错，但 speaker 列表多出「幻影 speaker」（如内容行 "我们明天上午9:30见面" 被拆成 speaker=`我们明天上午` + timecode=`9:30`），后续绑定与画像提取全部被污染。
- **证据**：`packages/persona-core/src/source-import.ts:131` 的 `TURN_HEADER_RE = /^(?<speaker>.+?)\s+(?<timecode>\d{1,2}:\d{2}(?::\d{2})?)$/u` 对任意「以时间样式结尾的行」都判为头部，无长度约束、无 speaker 白名单、无结构守卫。
- **修复方向**：优先方案是 speaker 白名单两遍解析（先收集候选 speaker 交用户确认，或用已知 role 名单约束）；最低成本方案是限制 speaker 段最大长度。**注意：这直接威胁产品「多源画像」核心场景的数据质量，建议列为最高优先修复之一。**

### B4｜多 target build 重投递时只恢复第一个 target（重要，当前潜伏）
- `apps/worker/src/profile-merge-service.ts:71-72` 幂等恢复路径硬编码 `run.targetRoleIds[0]`，且 step ID 不含 targetRoleId，重投递时第二个及以后的 target 被静默跳过。当前 UI 只支持单 target，故为潜伏缺陷；多 target 上线即触发。
- **修复方向**：step ID 加入 targetRoleId 维度。

### B5｜所有构建步骤 `startedAt` 都等于 run 创建时间（中）
- `profile-build-repository.ts` 的 `upsertProfileBuildStep` 在插入骨架步骤（queued）时无条件写 `started_at = now()`，后续 `COALESCE` 保护形同虚设。Trace Console 步骤耗时显示全部相同，无法诊断哪一步慢。
- **修复方向**：骨架插入传 NULL，步骤转 running 时才写真实时间。

### B6｜orchestrator 中途失败不落任何 trace（中）
- `packages/deepagent-runtime/src/index.ts` 的 `generateReply` 只在 provider 成功返回后一次性持久化；中途抛错则 toolcall 记录（含 `assess_persona_reply_status` 决策）全部丢失，Trace Console 无法区分「worker 没跑」和「跑了但 provider 挂了」。
- **修复方向**：catch 路径增加 `recordChatReplyAttemptFailure`，落已积累的 toolcall + 失败标记。

---

## 契约归因（CONTRACT，潜伏）

### C1｜`workspaceSchema` 与 `workspaceRecordSchema` 对 `lastActivityAt` 要求不一致
- `packages/contracts/src/source-role.ts:51-57` 要求必填 vs `:64-70` optional；`workspace-client.ts:95-103` 用严格 schema 做了第二次 parse。**当前后端总是返回该字段**（DB 列非空，`api.test.ts:478` 有断言），故为潜伏漂移而非现行 bug——但任何一侧后端改动都可能让「创建成功却报 CLIENT_RESPONSE_PARSE_ERROR」上线。
- **修复方向**：删除第二次 parse，或统一两个 schema。

## 文档失真（GAP-SPEC）

1. `ui-migration-evidence-pack.md:44` 声称 `/` → WorkbenchLandingPage Pass，与代码不符（见 F2）。
2. `ui-migration-evidence-pack.md:51` 引用已删除的 `PersonaChatSessionPage`；实际路由由 `PersonaChatPage` + `initialSessionId` 承担（功能等价，纯文档过期）。

## 需求符合项（评审确认为 MET，供报告引用）

e2e smoke 清单中 SM-1/3/4/5/6/7 均符合；六条硬边界（Trace 只读、Preview 只读、普通聊天不写长期记忆、chat import 显式确认、选择器全部数据驱动、原始文本不进长期界面）全部达标；模块就绪状态取自 API 且缺数据时默认 `unknown` 而非 `ready`。

## 修复优先级建议

1. **B1 + B2 + F1**（一组修）：异步失败可见性——demo 现场最可能翻车点。
2. **B3**：feishu 解析器污染核心数据链路。
3. **F2 + 文档同步**：根路由与证据包一致性（评审者第一眼就会撞上）。
4. **F3 / F4**：smoke 清单违规与已知 hydration 风险。
5. **B5 / B6 / C1 / F5 / B4**：可延后到 P1。
