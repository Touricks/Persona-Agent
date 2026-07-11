---
type: fix
scope: chat
layers: [web]
status: completed
date: 2026-07-11
---

# 097 — Chat 模块业务逻辑修复：user_self 前端唯一性守卫 + Trace 消息级下钻入口

- 类型: fix（纯 web 前端，两个子项 + 一项 095 遗留验收补做）
- 来源: 用户复报两问题——①「将聊天导入记忆」区块在已设"我本人"画像后仍允许继续创建;
  ②Chat 的 trace 模块"没有实现 091/095 所定义的问题"，要求查证是否纯前端问题。
- 分支: `claude/chat-module-logic-fixes-02b6eb`（worktree），单批合入 main。

## 问题 1 — user_self 画像唯一性缺前端预防层

### 现状核查

后端唯一性**早已强制**：DB 局部唯一索引 `workspace_roles_user_self_unique_idx`
（`workspace_roles(workspace_id) WHERE identity_kind='user_self'`，migration 0000/0009），
role-repository 把约束冲突映射为 `USER_SELF_ROLE_ALREADY_EXISTS`，CreatePersonDialog
已有该错误码的 i18n 映射。"仍允许继续创建"的实况是**前端缺预防层**：已持有
user_self 时，创建人物弹窗照常提供可勾选的「这是我本人」复选框、Chat 导入区块照常
渲染「新建我的人物」入口，用户要点到提交才撞后端 409。

### 方案（前端守卫，后端零改动）

- `CreatePersonDialog` 新增 `selfPersonExists?: boolean` prop：为 true 时复选框
  disabled 且强制不勾选（覆盖 `defaultIsSelf`，含 open-reset effect 路径），说明文案
  切换为新键 `createPerson.selfExistsHint`（zh/en）：本工作区已登记"我本人"人物、
  最多持有一个、无法再次创建。
- `RoleRegistryPage` / `PersonaChatPage` 分别按已加载角色集
  `roles.some(identityKind === "user_self")` 计算并传入。
- Chat「将聊天导入记忆」区块：selfPersonExists 时不再渲染「新建我的人物」次要按钮
  （`chat-create-owner-person`）；`eligibleOwnerRoles.length === 0` 分支（user_self 恰为
  当前会话 target 而被排除的边缘场景）的主按钮**有意保留**——用户仍可能需要新建
  普通人物承接记忆，弹窗内守卫已阻止重复建 self。
- 分层设计：角色加载中/失败窗口内守卫求值 false，由后端 409 映射兜底（保留不动）。

## 问题 2 — Trace「Provider 调用」查证结论：非缺陷，是重启时序 + 可发现性缺口

### 取证（补做 095 遗留的验收/取证项）

对运行中系统端到端实测（2026-07-11 下午）：

- worker 采集：用户 12:48 消息的 2 次 provider 调用（retrieval_loop + final_reply）均已
  落 `persona_chat_model_call_refs` 并带 MinIO payload（artifact_uri 非空）;
- API 读路径 `GET .../model-calls`、`.../model-calls/:modelCallId` 与 Next 代理路由实测 200;
- 前端 `ProviderModelCallsSection` 在消息级详情页正常渲染，payload 懒加载展开后
  instructions 原文/input 消息/响应输出/usage/providerStatus/providerResponseId 全部可见。

**"没实现"的真因是时间线**：用户 12:48–12:49 测试，而 095 代码 12:50:55 才 commit、
api/web 服务 12:59 才重启——测试跑在旧进程上。095 定义的功能代码完整且现已验证工作。

### 顺带修复的真实缺口：消息级页面从追踪导航不可达

「Provider 调用」区块按 091/095 规格只挂**消息级**详情页
（`TraceConsoleChatDetailView`，条件 `context.userMessageId !== undefined`）；此前消息级
页面唯一入口是 Chat 页「打开 Trace」按钮，「追踪」侧边栏 → `TraceConsoleWorkspaceView`
只链到会话级页，无任何下钻链接。

方案：会话级详情页新增「消息追踪入口」面板（仅 session 级渲染），`data.messages` 中
每条用户消息（`sender === "user"` 且防御性排除 trace channel）一行：序号 + shortId +
本地化时间 + `Button LinkComponent={Link}` 跳
`/workspaces/{workspaceId}/trace/chat/{sessionId}/{messageId}`；无用户消息渲染空态。
i18n 新键 `chatDetail.messageIndex.{heading,description,empty,viewDetail}`（zh/en）。

## 改动清单（12 文件，均 apps/web）

- `src/roles/CreatePersonDialog.tsx` + `.test.tsx` — selfPersonExists 守卫 + 2 用例
- `src/roles/RoleRegistryPage.tsx` — 计算并传入
- `src/chat/PersonaChatPage.tsx` + `.test.tsx` — 计算/穿透/次要按钮门控 + 用例拆分
- `src/i18n/locales/{zh,en}/roles.json` — `createPerson.selfExistsHint`
- `src/trace/TraceConsoleChatDetailView.tsx` + `.test.tsx` — 消息追踪入口面板 + 3 用例
- `src/i18n/locales/{zh,en}/trace.json` — `chatDetail.messageIndex.*`
- `README.md` — 模块条目同步

## 验收与证据

- 门禁（worktree 全量）：`pnpm typecheck`、`pnpm lint`（--max-warnings=0）、相关 vitest
  （CreatePersonDialog 31 条、TraceConsoleChatDetailView 6 条）全绿；executor 实施、
  reviewer 独立复核放行（守卫项 7/7 pass；下钻项见 reviewer 报告）。
- 浏览器实机（worktree web@3001 + 共享 api@8787，工作区 0711TraceFix，已含
  user_self「枫（我自己）」）：
  - 创建人物弹窗复选框 `disabled=true, checked=false`，提示文案正确;
  - Chat 导入区块仅存「记忆归属人：枫（我自己）」chip + 导入按钮，「新建我的人物」不再渲染;
  - 会话级 trace 页出现入口面板、2 条用户消息各一条链接，点击落消息级页，
    Provider 区块渲染且入口面板不再出现。

## 未做/边界

- 后端与 contracts 零改动（唯一性约束已存在）。
- 面向产品用户的 trace 摘要层（093/094 合并结论遗留）仍未做，不在本任务范围。
- goal-trace-a.md 为 append-only 真值，不回改；其 W4 规格（区块只挂消息级页）保持，
  本任务只是补导航入口。
