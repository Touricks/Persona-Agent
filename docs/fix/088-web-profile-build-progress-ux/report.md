---
type: fix
scope: web
layers: [web,contracts]
status: completed
date: 2026-07-10
---

# Task 088 报告：画像构建进行中 UI 的四个展示问题

Date: 2026-07-10
分支：`claude/nifty-faraday-da3902`（commit 134cfb13，已合并入 0710_dev）
任务档案：`docs/draft/088-web-profile-build-progress-ux/`（`issue.md` 根因与裁决、`GOAL.md` 执行计划、`verification.md` 验证记录、`evidence/image1-3.png`）

> 信息分级约定：本报告区分三类信息并逐处标注。
> - **[已验证]** reviewer 活栈亲证，或本报告作者亲自复核（如 diff 统计）。
> - **[自报]** executor / 验证记录所载、本报告作者未独立复跑。
> - **[遗留]** 未验证 / blocked / 后续项。

---

## 一、问题背景与四项裁决

用户反馈：画像构建启动后，`ProfileBuildPage`（画像构建页）展示内容过于复杂、且关键信息展示力度不足，具体四个展示问题。四者均为 web 展示层 + 一处前端选择逻辑 + 一处契约 view schema，**不动 worker、不动 pipeline step 语义、不动数据库**。裁决于 2026-07-10 与用户逐条锁定（见 `issue.md` 裁决记录）：

1. **开始时间显示为 UTC 原始 ISO 字符串**，未按浏览器时区渲染，且与 Trace Console 详情页的本地时区格式化不一致。
   裁决：抽共享的本地时区时间格式化工具（跟随 `Intl.DateTimeFormat` 浏览器默认时区 + 当前应用语言），主构建页与 Trace 构建详情页统一使用；后端服务器时间戳（Postgres `now()` -> ISO UTC）不动。

2. **时间线出现"下面 succeeded、上面还在 running"的视觉矛盾**：`extract_profile_patch`（五域抽取聚合步骤）与其 5 个 `extract_profile_patch:{section}` 子步骤被扁平竖排，父子关系只体现在命名坐标上，子项逐个完成时聚合父项仍 running，被用户感知为顺序错乱。
   裁决（方案 A 层级时间线）：5 个 section 子步骤缩进嵌套在聚合项之下（可折叠），聚合项行内显示 n/5 进度；契约 step 命名坐标不动。

3. **构建完成后刷新页面只剩"暂不可用"**：挂载时的选择逻辑只在最新运行为 queued/running 时才续跑，完成态刷新后从不重新取数，时间线走全"暂不可用"空态。数据并未丢失（完成运行已持久化、接口无 status 过滤），是前端刻意的"只续跑在途运行"策略所致。
   裁决（方案 A）：挂载时取最新一次运行**不限状态**；终态运行单次拉详情、只读渲染、不轮询；queued/running 照旧续跑轮询；终态展示下"开始构建"按钮必须可用（单飞判定在后端 409，前端不得误锁，见 feat/086）。

4. **"运行元数据"模块对用户噪声太大**：该模块（构建运行中途才出现的第七个模块）陈列状态/策略版本/提示词版本芯片、来源文档、目标角色、Provider 追踪计数、候选拒绝汇总、合并/版本/保留汇总、issues、脱敏 warnings，其中多数与右栏"构建范围"/顶部"本次构建包含的人物"/"五域抽取"卡重复，或为纯调试面（Trace Console 已有完整只读视图）。
   裁决：**整体移除**该模块，构建页只保留加载时既有的六模块（构建就绪状态、五域抽取、构建运行、构建范围、本次构建包含的人物、任务控制时间线）；issues/脱敏 warnings 明细归 Trace 模块；左侧栏语言切换按钮右侧加轻量警告 badge（最近一次构建运行存在 issues/warnings 即点亮，点击深链该 run 的 Trace 详情），badge 不得新增全局轮询；模块内"打开追踪控制台/打开画像构建追踪"两个按钮随模块移除、清理死 i18n key。

**D5（延伸裁定，用户已确认）**：构建页内还有第三处追踪入口独立组件 `ProfileBuildTraceLink`，其移除理由（左侧导航"追踪"已是入口、警告标识亦指向 Trace）与两个按钮一致，且不移除则两个 i18n key 无法清理，故一并移除。用户已确认。

---

## 二、实现内容（按四个问题对应交付）

执行按 GOAL.md 切片顺序：主线串行 **S1 -> S3 -> S2 -> S4a**，并行切片 **S4b**（文件域不相交）。以下 file:line 为 GOAL.md 规划坐标，实际实现细节以工作区改动为准。

### 问题 1 -> S1 共享本地时区时间格式化
- 新建 `apps/web/src/i18n/datetime.ts`（`formatLocalDateTime(value, locale?)`：`Intl.DateTimeFormat` 不传 timeZone -> 浏览器本地时区，`dateStyle: medium` + `timeStyle: medium` 带秒；locale 缺省读共享 i18n 实例当前语言；无效输入原样返回不渲染 "Invalid Date"）+ 同名 `.test.ts`。
- `apps/web/src/profile/ProfileBuildPage.tsx`：时间线 `startedAt`/`finishedAt`、"构建范围"卡来源导入时间三处裸 ISO 改用共享工具。
- `apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx`：删本地 `formatDate`，调用点统一换共享工具（时间从 `short` 变为带秒的 `medium`，有意变更）。
- **范围界定**：只改裁决点名的 Trace 构建详情页 1 处 + 主构建页；其余 4 处 `Intl.DateTimeFormat("en-US")` 硬编码列为后续项（见第五节）。

### 问题 2 -> S2 层级时间线（本任务唯一契约变更）
- `packages/contracts/src/trace-console.ts`：`traceConsoleProfileBuildStepViewSchema` 拆为 base + 一层非递归嵌套（`children?: base[]`）；命名坐标与字段语义不动。`contracts.test.ts` fixture 同步断言嵌套形状。
- `apps/web/src/profile/profile-build-explainability.ts`：`buildProfileBuildStepViews` 输出顶层 7 项，`extract_profile_patch` 携带 5 个 section children；新增 `summarizeSectionStepProgress`（succeeded 计数 -> n/5）。
- `apps/web/src/profile/ProfileBuildPage.tsx`：`ProfileBuildSteps` 父行加 n/5 进度 chip、子行缩进嵌套、可折叠（默认展开，纯视图态无写操作）；`selectCurrentStepRow` 改在扁平化序列上执行；空态 `buildUnavailableStepRows` 同构。
- `apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx`：`renderStepTimeline` 子步骤嵌套 + 同款 n/5 chip（审计视图默认全展开）。
- i18n：`{zh,en}/profile.json` 新增 `build.timeline.sectionProgress`。
- 代理路由 `.../profile-build/[profileBuildRunId]/route.ts` 无代码改动（transform 随函数变化），其测试 `profile-build-trace-proxy.test.ts` 更新 stepViews shape 断言。

### 问题 3 -> S3 刷新恢复：挂载取最新运行不限状态、终态只读
- `apps/web/src/profile/profile-build-explainability.ts`：新增 `selectLatestProfileBuildRunId`（取 `profileBuilds[0]`，概览已按 createdAt DESC），**保留** `selectResumableProfileBuildRunId` 原语义不动 —— 409 冲突接管路径继续用它（086 语义：仅接管 queued/running）。
- `apps/web/src/profile/ProfileBuildPage.tsx`：挂载 useEffect 改调新选择器（概览 `limit:1` + 取最新），保持 `current ?? latest` 非覆写语义（本会话刚拿到的新 runId 不被旧 run 抢占）；轮询循环复用既有"终态不再排定时器"逻辑，天然是"单次拉详情 + 停止轮询"；按钮禁用只取决于 `canStart`，终态恢复后 `inFlight === false`、不出现 `inFlightBlocked` 提示。

### 问题 4 -> S4a 移除运行元数据模块 + S4b 侧栏警告 badge
- **S4a**（`apps/web/src/profile/ProfileBuildPage.tsx`）：删除 `PersistedBuildRun`、`ProfileBuildTraceLink`（D5）及一批仅被其使用的卫星函数（issues/warnings 渲染、Provider 追踪汇总、候选拒绝汇总、合并/版本/保留汇总、状态芯片样式等）；`{zh,en}/profile.json` 同步删死 key（parity 测试强制对称）；保留时间线与构建运行卡仍在用的 key、`build.outcome.*`、`build.errors.*`。
- **S4b**（并行，文件域独立）：新建 `apps/web/src/shell/ProfileBuildWarningBadge.tsx` + `.test.tsx`。数据源为**挂载期一次性两读**：概览 `getTraceConsoleOverview(limit:1)` 取最新 runId -> 详情 `getTraceConsoleProfileBuildDetail` 取 `hasFindings = issues.length>0 || run.warnings.length>0`；无 run / 任何 fetch 或 parse 失败 -> 渲染 null（best-effort，绝不拖垮 shell）；**无 interval、无轮询**。点亮时为 amber 警告控件，`LinkComponent` 深链 `/workspaces/{id}/trace/profile-build/{runId}`（只读跳转，符合 ADR-007）。挂载于 `apps/web/src/shell/AppShell.tsx` 桌面侧栏与移动端顶栏语言切换按钮之后，仅 workspace scope 渲染。

### 改动统计 **[已验证]**（本报告作者 `git diff --stat` 复核）
- 已跟踪：**17 文件，+686 / -792**。
- 新增未跟踪 4 文件：`apps/web/src/i18n/datetime.ts` / `.test.ts`、`apps/web/src/shell/ProfileBuildWarningBadge.tsx` / `.test.tsx`。
- 触及文件含 `apps/web/README.md`、`packages/contracts/README.md`（文档条目更新）、四个 i18n locale 文件、契约 `trace-console.ts` + `contracts.test.ts`，其余为 profile/shell/trace 三处源码及其同目录测试。

---

## 三、质量证据

### Gates 终态 **[自报]**（`verification.md` 所载，修复轮后复跑；本报告作者未独立复跑）

| 项 | 结果 |
|---|---|
| `pnpm lint`（--max-warnings=0） | 通过 |
| `pnpm typecheck` | 通过 |
| `pnpm test apps/web/src` | 通过，33 文件 254/254（含 i18n parity） |
| `pnpm contracts:check` + `pnpm test packages/contracts` | 通过，9/9 |
| `pnpm test` 全量 | 706/708；唯一失败为 `packages/object-store` 1 例依赖 `S3_*` env 的用例（既有环境问题，与本改动无关） |
| `pnpm web:check`（next build） | 通过 |
| `pnpm web:hydration-check`（en/zh x workbench/landing 四组，reviewer 活栈跑） | 通过，hydrationMessages / pageErrors 全空，zh 服务端首帧 lang 正确 |

### 评审发现与修复 **[自报]**（三视角评审 + 怀疑者对抗核实，`verification.md` 所载）

原始 8 条 -> 对抗核实后 5 条存活，**全部 minor，已全部修复**：

1. **badge 双挂载双取数**（correctness）：桌面/移动导航各自无条件取数 -> 每次导航 4 请求。修复：取数提升为 AppShell 顶层单次 `useProfileBuildWarningRunId` hook，两处 footer 经 `LanguageSwitcherWithBuildWarning` 共用同一 runId，恢复"挂载恰好 2 请求"。
2. **S2 折叠交互零测试**（conformance）：补静态断言锁定 toggle 存在、默认 `aria-expanded="true"` 展开、toggle aria-label、子行初始可见。
3. **AppShell -> badge 接线无正向测试**（conformance）：随第 1 条重构导出 footer 展示组件，新增 3 条注入 runId 的正向/边界用例。
4. **`apps/web/README.md` 陈旧行为条目**（regression）：改写为点名 Trace Console 详情视图。
5. **`apps/web/README.md` 缺 badge 文件条目**（regression）：补 `ProfileBuildWarningBadge.tsx/.test.tsx` 条目并更新 AppShell 两条目。

**被驳回 3 条**（怀疑者判非本改动缺陷）：时区 hydration 错配（既有行为、当前部署形态不可达）；跨 workspace 状态泄漏（App Router 按动态段重挂载，触发路径不存在）；**409 同 runId 接管后轮询卡 loading**（086 既有边缘缺陷，本改动未触及未加剧 —— 值得另开 fix，见第五节）。

### 活栈验收 **[已验证]**（reviewer 在活栈用浏览器亲证，worktree 代码首次真实活栈验证）

**Pass（浏览器证据）**：
- 组合态：终态只读时间线 + 就绪已阻塞 + `startBlocked` 而非 `inFlightBlocked` 同屏并存。
- 层级时间线：父行 5/5 chip + 子行嵌套 + 折叠 `aria-expanded` 往返。
- Trace 详情页：嵌套渲染 + 本地时区时间（UTC 08:25 -> 本地 16:25）。
- i18n：en/zh 全跟随。
- 移动端 375x812 不破版。
- 六模块恰好各一，"运行元数据 / 两追踪按钮"零出现。
- 终态刷新只读渲染，且 >90s 无周期请求。
- badge 点亮 / 深链 / 干净构建不亮。

**Blocked（机器级网络故障，与本改动无关）**：ark provider 域名解析 fake-IP -> TLS 失败 -> worker 启动预检即崩，导致以下三项无法活栈复现，**均有单测兜底**：
- 真实构建 running 态 n/5 递增观察；
- 086 双触发 409 接管现场复现；
- `check-profile-build-single-flight.ts` 与 `check-ux-test-account.ts` 全流程脚本。
- 注：`WORKER_UNAVAILABLE` 503 门已活栈验证（POST 不落 run 行）。

**证据勘误 [遗留]**：`apps/web/output/playwright/profile-build-single-flight/evidence.json` 为 2026-07-09 旧代码产物（截图含已移除的"运行元数据"模块），**不得作为 088 验收证据引用**。

---

## 四、合并前补验项 **[遗留]**（provider 网络恢复后必做）

网络恢复后需在主 checkout 重跑 `pnpm local:test:restart` 起栈，并至少补齐：

1. 补跑一次 `check-profile-build-single-flight.ts`（086 单飞回归，当前 blocked）。
2. 观察一次真实构建的层级时间线 **running 态**：五个 section 子步骤逐个 succeeded 时父项 n/5 递增、无"越过"矛盾（当前仅 5/5 终态经浏览器亲证，递增过程尚未活栈观察）。

---

## 五、后续项 **[遗留]**（不阻塞本任务合并）

来自 GOAL.md 文末三条 + 评审驳回但值得独立立项的一条：

1. **其余 4 处 `Intl.DateTimeFormat("en-US")` 硬编码迁移**（`TraceConsoleWorkspaceView.tsx`、`TraceConsoleChatDetailView.tsx`、`WorkspaceControlPage.tsx`、`WorkbenchLandingPage.tsx`）到共享 `formatLocalDateTime` —— 机械替换，另起 chore。
2. **badge 概览计数优化**：若"每页挂载 2 请求"被认为重，给 `traceProfileBuildSummarySchema` 加 `issueCount`/`warningCount`（契约 + repository + API 三层）换成 1 次概览取数。
3. **badge 实时性**：当前 badge 是挂载时快照，构建页轮询到新 issues 不实时点亮（导航/刷新后点亮），符合"标识可见 + 一跳可达"裁决底线；若有产品诉求，可让构建页把 detail 结果写入轻量共享 store 供 badge 订阅。
4. **086 既有边缘缺陷（评审驳回但建议另开 fix）**：409 同 runId 接管后轮询无重试，可能卡在 loading —— 本改动未触及未加剧，属 feat/086 的既有缺陷，建议独立立项修复。

---

## 附：真值文档更新建议（供主会话另行派单）

本报告作者不修改真值文档。以下建议由主会话在合并后另行评估：
- S2 引入的契约 `traceConsoleProfileBuildStepViewSchema` 一层嵌套（`children`）已改变 stepViews 形状，若 `docs/core/` 下有描述该 view schema 扁平结构的真值文档，需同步更新。
- 归类（搬移 draft 目录、补正式 frontmatter 编号、追加 `docs/fix/INDEX.md`）由 `/docs-finalize` 在合并后统一处理，本报告未执行。
