---
type: fix
scope: web
layers: [web]
status: completed
date: 2026-07-11
---

# 093 — 画像构建"追踪问题"噪声降级：移除侧栏警告徽章与追踪问题面板

- 创建: 2026-07-10
- 分支: claude/profile-ui-density-dc5276
- 编号: 原 worktree 领号 092，与主检出并行会话的 draft/092-profile-build-merge-incomplete-budget 撞号，2026-07-11 按本地状态重领 093（目录、文内自引用、代码注释/测试名同步改）
- 前置事实修正: 用户口述的"089 降低视觉密度"实为 **088**（commit 134cfb13，移除运行元数据模块并新增侧栏构建警告 badge）；本仓库 089 是轮询死锁修复，与本任务无关。

## 核实结论：quote_mismatch 是校验系统的正常修正行为

链路（已读码逐段确认）：

1. `packages/db/src/profile-build-verification.ts` `verifyCandidateObservation`（约 L225 起）是确定性校验层：依次做 target role 解析 → 指针修复 → 合成语音排除（ADR-003 A2/E5）→ **`matchQuote(message.text, pointer.quote)` 引文与来源原文比对** → 说话人绑定/角色校验。模型提出的候选观察若引文在来源消息中找不到（exact/normalized 都不中），`rejectionReason = "quote_mismatch"`（L273），候选被拒。
2. `packages/db/src/profile-build-repository.ts` L2088-2125：被拒候选仍落库为 observation record（`validationStatus: "rejected"` + `rejectionReason` + `rejectedPointerMeta`），并额外写一条 trace issue `PROFILE_CANDIDATE_REJECTED`（severity 固定 `"warning"`）。**run 本身照常 succeeded**，accepted 候选不受影响。
3. 结论：quote_mismatch 拒绝 = 护栏拦下模型幻觉引文，是设计内的常态输出，不是异常。正常运行几乎必然产生若干条。

由此推出的两个 UI 缺陷：

- 侧栏徽章条件 `detail.data.issues.length > 0 || detail.data.run.warnings.length > 0`（`apps/web/src/shell/ProfileBuildWarningBadge.tsx:40`）在常态 run 上恒真——警示信号无区分度，等价于常亮。
- 追踪详情页的琥珀色"追踪问题"Alert 把常态修正逐条以告警样式陈列，视觉严重度与语义严重度错配。

**移除后信息不丢失**：每域 `rejectedCount` chip 仍在详情页展示（`TraceConsoleProfileBuildDetailView.tsx:284`、`:342` 候选汇总），完整拒绝原因/指针元数据留存 DB 可查（`source_span`/observation 记录），后端审计记录不动。

## 变更方案（纯前端，后端/契约零改动）

### A. 移除语言切换器右侧警告徽章

| 文件 | 改动 |
|---|---|
| `apps/web/src/shell/AppShell.tsx` | 删 import（L44）、`useProfileBuildWarningRunId` 调用(L183)、`buildWarningRunId` 在 `MobileWorkspaceNav`/`DesktopWorkspaceSidebar` 的 prop 穿透（L206-207、L300/305、L398/402）；L384/L423 的 `LanguageSwitcherWithBuildWarning` 还原为裸 `LanguageSwitcher`；删除 `LanguageSwitcherWithBuildWarning` 组件（L452-469） |
| `apps/web/src/shell/ProfileBuildWarningBadge.tsx` | 整文件删除（含 `loadProfileBuildWarningRunId`/`useProfileBuildWarningRunId`/`ProfileBuildWarningBadgeView`，无其他消费方） |
| `apps/web/src/shell/ProfileBuildWarningBadge.test.tsx` | 整文件删除 |
| `apps/web/src/shell/AppShell.test.tsx` | 删除 4 处 badge 断言，改为断言语言切换器旁不再渲染 `build-warning-badge` testid |
| `apps/web/src/i18n/locales/{en,zh}/common.json` | 删 `shell.buildWarningBadge` |

### B. 移除追踪详情页"追踪问题"子模块

| 文件 | 改动 |
|---|---|
| `apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx` | `renderIssuesAndWarnings`（L564-597）：删 issues Alert 分支（`detail.issues` 相关全部）；**保留** `run.warnings` 的"已脱敏警告"Alert（脱敏事件是另一类稀有信号，非本次裁决对象），函数改名 `renderRedactedWarnings`、空判只看 warnings；L128 调用点同步 |
| `apps/web/src/i18n/locales/{en,zh}/trace.json` | 删 `profileBuild.issues.heading`；保留 `warningsHeading` |
| `apps/web/src/trace/TraceConsoleProfileBuildDetailView.test.tsx` | 增用例：fixture 注入非空 `issues` 时页面不渲染"追踪问题"标题/issue 文案；warnings 非空时"已脱敏警告"仍渲染 |

### C. 明确不动的面（约束）

1. 后端照写 `PROFILE_CANDIDATE_REJECTED` trace issue 与 rejected observation——追踪审计真值不因 UI 降噪而删（ADR-007 只读审计语义）。
2. `packages/contracts/src/trace-console.ts` 的 `issues` 字段保留——chat 详情页与 workspace 总览仍消费，避免契约扰动。
3. Chat 详情页的追踪问题面板（`TraceConsoleChatDetailView.tsx:463`）不动——091 刚裁决过 chat 侧口径，不混改。
4. Workspace 总览的"问题"类别过滤器与"警告"metric 不动（如需连带降噪，另立任务）。

### 可选项（默认不做，留用户裁决）

- 每域 `rejectedCount > 0` 的 chip 目前用 `warningChipSx`（琥珀）。若要把"拒绝=常态"贯彻到底，可改 `neutralChipSx`。倾向保留琥珀：chip 是紧凑计数不是告警面板，且异常高的拒绝数仍值得一眼可辨。

## 测试与 gates 口径

- 仓库纪律禁 mock 内部模块；沿用 `vi.stubGlobal("fetch", ...)` 与 happy-dom renderHook 先例（089 引入的基建）。
- Gates：typecheck、`vitest run apps/web/src`、`eslint . --ignore-pattern '.claude/**'`（若 stale worktree 污染仍在）、`git diff --check`。

## 状态

- [x] 机制核实（主会话读码：verification L200-300、repository L2080-2125、badge、detail view、AppShell 全部亲核）
- [ ] executor 实现
- [ ] reviewer 验收
- [ ] docs-finalize 归类（预期 type: fix 或 chore，scope: web）
