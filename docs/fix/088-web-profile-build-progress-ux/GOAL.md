# GOAL: 画像构建 UI 四项已裁决 fix（088-web-profile-build-progress-ux）

- Status: 待执行
- Created: 2026-07-10
- Type: fix（web 展示层 + 前端选择逻辑 + 一处契约 view schema；不动 worker、不动 pipeline step 语义、不动 DB）
- 任务档案: `docs/draft/088-web-profile-build-progress-ux/issue.md`（根因与裁决），截图 `evidence/image1-3.png`
- 本文件是自包含执行指令：executor 只读本文件即可开工，引用的 file:line 均已于 2026-07-10 在本 worktree 逐条核验。

## 对 issue.md 的核验修正（先读）

issue.md 的根因定位与裁决全部成立，以下行号/事实按现状修正，实现时以本节为准：

1. `resolveInFlightRunId` 回调本体在 `apps/web/src/profile/ProfileBuildPage.tsx:119-126`；issue 写的 144-156 是调用它的挂载 useEffect（144-156 无误，两处都要改到）。
2. `PersistedBuildRun` 实际跨 `ProfileBuildPage.tsx:823-942`（issue 写 823-915，915 截在 warnings 块中间）；其渲染点在 `403-411`。它还有一批仅被它使用的卫星函数/样式（见 S4a 清单），需一并移除。
3. **issue 未提及**：侧栏另有独立组件 `ProfileBuildTraceLink`（`ProfileBuildPage.tsx:778-796`，渲染点 `429`），复用同两个 i18n key（`build.run.openTraceConsole` / `openBuildTrace`）。裁决原文只点名"两个按钮随模块移除"，但其理由（左侧导航"追踪"已是入口、警告标识亦指向 Trace）同样适用于它，且不移除则两个 i18n key 无法清理。**本计划裁定：`ProfileBuildTraceLink` 一并移除**（构建页只保留六模块的裁决也不含它）。若验收方否决，回退为保留该组件并保留两个 key。
4. `Intl.DateTimeFormat("en-US")` 硬编码共 5 处，不止 Trace 构建详情页一处：`TraceConsoleProfileBuildDetailView.tsx:586`、`TraceConsoleWorkspaceView.tsx:731`、`TraceConsoleChatDetailView.tsx:557`、`WorkspaceControlPage.tsx:497`、`WorkbenchLandingPage.tsx:1163`。本次只改裁决点名的前 1 处 + 主构建页；其余 4 处列为后续项（见文末），不在本任务扩散。
5. 主构建页原样渲染 ISO 的不止时间线 `startedAt`（`ProfileBuildPage.tsx:1410`）：同一行级还有 `finishedAt`（`:1412`）；"构建范围"卡的来源导入时间也是裸 ISO（`:698`，`build.scope.sourceImported`，image1 右栏可见"导入于 2026-07-10T08:24:19.594Z"）。三处同根因，S1 一并修。
6. badge 数据源核验结论：概览 `TraceProfileBuildSummary`（`packages/contracts/src/trace-console.ts:50-60`）**没有** issues/warnings 计数；概览响应顶层虽有 `issues` 数组，但它与各列表共用同一个 `limit`（`packages/db/src/trace-console-repository.ts:495-514`，workspace 级按 created_at DESC 截断），无法可靠回答"最新一次构建 run 是否有 issues"；`run.warnings` 只存在于详情响应的 run 行上。因此 badge 采用"1 次概览(limit:1) 取最新 runId + 1 次详情取 issues/warnings"的挂载期一次性读取，两个都是既有接口，无轮询（见 S4b）。
7. stepViews 全部消费方清单（S2 需同步适配，已核全）：
   - 生产方：`apps/web/src/profile/profile-build-explainability.ts:66-95`（`buildProfileBuildStepViews`）；
   - Web 代理路由：`apps/web/app/api/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]/route.ts:22`（transform 调用，本身无 shape 假设，schema 变更后无需改代码，但其测试要更新）；
   - 渲染消费方 A：构建页 `ProfileBuildPage.tsx:402` → `ProfileBuildSteps`（1316-1350）→ `selectCurrentStepRow`（1352-1363）→ `ProfileBuildStepRow`（1366-1417）→ 空态 `buildUnavailableStepRows`（1630-1637）；
   - 渲染消费方 B：Trace 详情页 `apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx:118` → `renderStepTimeline`（159-199）；
   - schema 解析方：`apps/web/src/profile/profile-build-client.ts:137`、`apps/web/src/trace/trace-console-client.ts:107`（均 parse 同一 schema，schema 改了即自动跟随）；
   - 契约侧：`packages/contracts/src/trace-console.ts:115-125`（`traceConsoleProfileBuildStepViewSchema`）、fixture `packages/contracts/src/contracts.test.ts:592-622`；`packages/contracts/src/gate-metadata.ts:596/610` 只登记顶层字段名 `stepViews`（不变），**无需改**。
8. 仓库没有 Playwright E2E；端到端验证走活栈手工 + `apps/web/scripts/check-*.ts` 脚本（相关：`check-profile-build-single-flight.ts`、`check-ux-test-account.ts`、`check-hydration.ts`）。

## 背景与裁决摘要（2026-07-10 用户裁决，全部锁定）

画像构建启动后 `ProfileBuildPage` 有四个展示问题：

1. **时间显示**：统一按浏览器本地时区 + 当前应用语言格式化（`Intl.DateTimeFormat`，不传 timeZone），抽共享工具；后端服务器时间戳（Postgres `now()` → ISO UTC）不动。统一主构建页与 Trace 构建详情页。
2. **时间线层级化（方案 A）**：5 个 `extract_profile_patch:{section}` 子步骤嵌套在聚合项 `extract_profile_patch` 之下（缩进/可折叠），聚合项行内显示 n/5 进度。分组改在 `buildProfileBuildStepViews`，契约 step 命名坐标不动。
3. **刷新恢复（方案 A）**：挂载时取最新一次运行**不限状态**；终态 → 单次拉详情、只读渲染、不轮询；queued/running → 照旧续跑轮询。终态展示下"开始画像构建"按钮必须可用（单飞判定在后端 409，前端不得误锁，见 feat/086）。
4. **移除"运行元数据"模块**：构建页只保留加载时既有六模块（构建就绪状态、五域抽取、构建运行、构建范围、本次构建包含的人物、任务控制时间线）。issues/脱敏 warnings 明细归 Trace 模块；左侧栏语言切换按钮右侧加轻量警告 badge（最近一次构建运行存在 issues/warnings 即点亮，点击深链 `/workspaces/{id}/trace/profile-build/{runId}`），badge 不得新增全局轮询。"打开追踪控制台/打开画像构建追踪"按钮随模块移除，清理不再使用的 i18n key（zh+en）。

## 运行上下文

- 工作目录（git worktree，分支 `claude/nifty-faraday-da3902`）：`/Users/carrick/ResearchWorkspace/Project_PersonaAgent/person-agent/.claude/worktrees/nifty-faraday-da3902`
- pnpm monorepo；根门禁命令见文末 gates 段。测试为根级 vitest（`pnpm test [路径过滤]`），组件测试与源码同目录。
- i18n：单例 i18next 实例 `apps/web/src/i18n/config.ts`（default export 实例，named export `useTranslation`）；语言 `en`/`zh`（`apps/web/src/i18n/language.ts` 的 `normalizeLanguage`）；key 对称性由 `apps/web/src/i18n/__tests__/parity.test.ts` 强制。
- 数据流：构建页 2s 轮询 Web 代理路由（`ProfileBuildPage.tsx:158-196`）→ 代理 transform 加 stepViews/domainProgress → 客户端 parse `traceConsoleProfileBuildExplainabilityResponseSchema`。轮询循环已有"终态不再重排定时器"逻辑（`:180-184`），S3 直接复用。

## 参考文档（按需读）

- `docs/core/architecture/modules/personaBuild.md` — 单飞行 + run 生命周期监护现状真值（086）
- `docs/core/decisions/ADR-007-trace-console-read-only.md` — Trace Console 只读约束（badge 深链与嵌套渲染不得加写操作）
- `docs/feat/086-profile-build-run-lifecycle-guard/design.md` — 409 接管 / 健康门 / overdue 语义
- `docs/fix/052-*`（失败可见性原则）——S4 的"标识可见 + 明细一跳可达"依据

## 锁定决策（不得推翻，推翻需回到用户）

- D1 时间格式化跟随应用当前语言（`i18n.language`）+ 浏览器本地时区（Intl 不传 timeZone）；后端时间戳与 DTO 不动。
- D2 层级时间线选方案 A（树形投影），不做 DAG 图组件，不去掉聚合项；step 命名坐标 `extract_profile_patch:{section}` 不动。
- D3 挂载恢复不限状态；终态不轮询；409 冲突路径**保持** 086 语义（仅接管 queued/running，终止竞态回落错误）——只有挂载路径换选择器。
- D4 整体移除运行元数据模块；badge 位于左侧栏语言切换按钮右侧；badge 无新增轮询；深链到具体 run 的 Trace 详情。
- D5（本计划裁定，见核验修正 #3）：`ProfileBuildTraceLink` 一并移除。

## 切片执行顺序与并行性

串行主线：**S1 → S3 → S2 → S4a**；**S4b 与主线任意切片可并行**（文件域完全不相交：AppShell/新组件/common.json vs profile 页/契约/profile.json）。

- 顺序理由：S1 小而独立先落；S3 打通终态数据通路（S4a 移除模块后，终态刷新页面的验收依赖 S3）；S2 改动面最大（契约+双消费方+空态+当前步选择）放主线最后前；S4a 是大删除，放最后避免与 S1/S2/S3 在 `ProfileBuildPage.tsx` 上互相冲突。
- S1 与 S3 文件域仅在 `ProfileBuildPage.tsx` 相交但区域不同（S1 改 1366-1417 行区与 698；S3 改 119-156），如需并行须由同一 executor 或接受合并成本；默认串行。
- S4a 必须与 S4b 同任务完成后才可 finalize：S4a 先落会出现"明细已移除、badge 未上线"的失败可见性空窗。

---

## S1 — 共享本地时区时间格式化

**目标**：裸 ISO 与硬编码 en-US 消失；主构建页时间线与 Trace 构建详情页时间显示统一为"浏览器本地时区 + 当前应用语言"。

**涉及文件**
- 新建 `apps/web/src/i18n/datetime.ts` + `apps/web/src/i18n/datetime.test.ts`
- `apps/web/src/profile/ProfileBuildPage.tsx`（1410、1412、698 三处渲染）
- `apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx`（585-590 `formatDate` 及其 4 个调用点：148、182、183、487、524）
- `apps/web/src/trace/TraceConsoleProfileBuildDetailView.test.tsx`（如断言了日期串则更新）

**实现要点**
1. `datetime.ts` 提供纯函数：`formatLocalDateTime(value: string, locale?: string): string`。
   - `new Intl.DateTimeFormat(resolvedLocale, { dateStyle: "medium", timeStyle: "medium" }).format(new Date(value))`——不传 timeZone（浏览器本地时区）；`timeStyle: "medium"` 带秒，构建步骤常在一分钟内完成，秒是有效信息。
   - `locale` 缺省时读共享实例：`import i18n from "./config"` + `normalizeLanguage(i18n.language)`。保留显式 `locale` 参数供单测注入，测试不依赖全局实例状态。
   - 防御：`Number.isNaN(Date.parse(value))` 时原样返回 `value`（不 throw，不渲染 "Invalid Date"）。
2. `ProfileBuildPage.tsx`：`ProfileBuildStepRow`（1366 起）内 `step.startedAt` / `step.finishedAt` 的 `BuildRunField value` 改为 `formatLocalDateTime(...)`；`SourceScopeItem`（689 起）的 `t("build.scope.sourceImported", { date: source.createdAt })` 改传格式化后的值。组件已在客户端渲染且数据经 useEffect 拉取，SSR 不会输出这些时间串（无 hydration 风险，仍跑 hydration 门禁确认）。
3. `TraceConsoleProfileBuildDetailView.tsx`：删除本地 `formatDate`（585-590），调用点换 `formatLocalDateTime`。注意 `RunningStepElapsed`/`formatElapsedSeconds`（`ProfileBuildPage.tsx:1600-1627`）是时长不是时刻，**不动**。
4. 不改其余 4 处 en-US 硬编码文件（后续项）。

**验收标准**
- 单测：`datetime.test.ts` 覆盖 en/zh 两 locale 输出差异、无效输入原样返回、UTC 输入在给定 TZ 下的转换（vitest 可用 `TZ=Asia/Shanghai pnpm test apps/web/src/i18n/datetime.test.ts` 固定时区断言，或断言 `Intl` 输出与期望 formatter 一致而非硬编码字符串）。
- 组件测：构建页时间线渲染 startedAt 后不出现 `T..Z` 原始 ISO 子串；Trace 详情页同。
- 语言切换（`data-testid="language-switcher"`）后时间串随 locale 变化（i18n 触发重渲、util 每次渲染读取当前语言即可满足，写一条组件级断言）。
- `rg -n '"en-US"' apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx apps/web/src/profile/` 无命中。

**回归风险**：Trace 构建详情页时间从 `timeStyle: "short"` 变为带秒的 `medium`（有意变更）；同 Console 的 chat 视图仍是 short（本次不动，后续项统一）。

---

## S3 — 刷新恢复：挂载取最新运行不限状态，终态只读

**目标**：构建完成后刷新页面不再"暂不可用"；终态 run 单次拉详情、只读渲染、不轮询；开始按钮不被终态误锁。

**涉及文件**
- `apps/web/src/profile/profile-build-explainability.ts`（125-132 附近新增选择器）
- `apps/web/src/profile/profile-build-explainability.test.ts`（99-116 相邻新增用例）
- `apps/web/src/profile/ProfileBuildPage.tsx`（119-156）
- `apps/web/src/profile/ProfileBuildPage.test.tsx`

**实现要点**
1. `profile-build-explainability.ts` 新增：
   ```ts
   // Selects the newest run for this workspace regardless of status (mount restore), or undefined.
   export function selectLatestProfileBuildRunId(profileBuilds: readonly TraceProfileBuildSummary[]): string | undefined
   ```
   即 `profileBuilds[0]?.profileBuildRunId`（概览已按 createdAt DESC）。**保留** `selectResumableProfileBuildRunId` 原语义不动——409 冲突路径（`ProfileBuildPage.tsx:227`）继续用它（086 裁决：终止竞态回落错误横幅）。
2. `ProfileBuildPage.tsx`：`resolveInFlightRunId`（119-126）拆成两个用途：
   - 挂载 useEffect（144-156）改调新函数（如 `resolveLatestRunId`，内部 `getTraceConsoleOverview(workspaceId, { limit: 1 })` + `selectLatestProfileBuildRunId`），保持 `setActiveRunId((current) => current ?? latest)` 非覆写语义；
   - 409 路径继续走原 `resolveInFlightRunId`（`selectResumableProfileBuildRunId`）。
3. 轮询 effect（158-196）无需结构改动：`pollRunDetail` 拉到终态后 `shouldPollProfileBuildRun` 为 false 不再排定时器，天然是"单次拉详情 + 停止轮询"。核对一遍即可，不要新增终态分支。
4. 按钮语义核对（应已正确，写测试锁死）：`hasInFlightProfileBuildRun`（100-102）只认 queued/running → 终态恢复后 `inFlight === false` → 按钮不因 runDetail 禁用、`inFlightBlocked` 提示不出现（`:758`、`:767`）。

**验收标准**
- 单测：`selectLatestProfileBuildRunId` 三例——终态返回 runId（与 `selectResumableProfileBuildRunId` 对照断言后者仍返回 undefined）、in-flight 返回 runId、空列表 undefined。
- 组件/集成测（mock `getTraceConsoleOverview` + `loadProfileBuildRunDetail`）：
  - 挂载 + 最新 run 为 `completed` → 详情只 fetch 一次（mock 调用计数为 1，fake timers 推进 >2s 不再有第二次），时间线/五域卡渲染持久化数据而非"暂不可用"，构建运行卡显示 completed 结果横幅；
  - 挂载 + 最新 run 为 `running` → 照旧续跑轮询（推进计时器出现第二次 fetch）；
  - 终态恢复态下开始按钮 `disabled` 仅取决于 `canStart`（已有用例 `ProfileBuildPage.test.tsx:155` 是 content 层的，补一条覆盖挂载恢复路径）。
- 手工（活栈）：跑完一次构建后刷新页面 → 六模块齐全、时间线为已完成 run 的只读数据、Network 面板无 2s 轮询。

**回归风险**：挂载恢复从"只认在途"变为"总是采纳最新 run"——本浏览器会话刚 `handleStartBuild` 拿到新 runId 时，非覆写语义保证不被旧 run 抢占（`current ?? latest`），保留该行为并在测试中锁定。

---

## S2 — 层级时间线：section 子步骤嵌套 + 聚合项 n/5

**目标**：`extract_profile_patch:{section}` 五个子步骤缩进嵌套在 `extract_profile_patch` 之下，聚合项行内显示 n/5 进度，消除"下面 succeeded、上面还 running"的视觉矛盾。构建页与 Trace 详情页同步。

**涉及文件**
- `packages/contracts/src/trace-console.ts`（115-125）、`packages/contracts/src/contracts.test.ts`（592-622 fixture）
- `apps/web/src/profile/profile-build-explainability.ts`（66-95）+ `.test.ts`（16-43 及新增）
- `apps/web/src/profile/ProfileBuildPage.tsx`（`ProfileBuildSteps` 1316-1350、`selectCurrentStepRow` 1352-1363、`ProfileBuildStepRow` 1366-1417、`buildUnavailableStepRows` 1630-1637、`TimelineStepRow` 类型 84-88）
- `apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx`（`renderStepTimeline` 159-199）+ `.test.tsx`
- `apps/web/src/profile/profile-build-trace-proxy.test.ts`（stepViews shape 断言）
- i18n：`apps/web/src/i18n/locales/{zh,en}/profile.json` 新增 `build.timeline.sectionProgress`
- 代理路由 `apps/web/app/api/.../profile-build/[profileBuildRunId]/route.ts` **无代码改动**（transform 输出随函数变化），但归入回归面。

**实现要点**
1. 契约：把 `traceConsoleProfileBuildStepViewSchema` 拆为 base + 一层嵌套（不做递归 lazy）：
   ```ts
   const traceConsoleProfileBuildStepViewBaseSchema = strictContractObject({ /* 现 115-125 的字段原样 */ });
   export const traceConsoleProfileBuildStepViewSchema = traceConsoleProfileBuildStepViewBaseSchema.extend({
     children: z.array(traceConsoleProfileBuildStepViewBaseSchema).optional()
   });
   ```
   命名坐标、字段语义全部不动。`gate-metadata.ts` 不改（stepViews 仍是顶层字段、ownership 仍 orchestrator）。更新 `contracts.test.ts:592` fixture 断言嵌套形状。
2. `buildProfileBuildStepViews`：输出顶层 7 项（prepare_build、extract_profile_patch、verify_candidate_signals、merge_profile_patch、save_persona_version、retention_cleanup、write_trace），其中 `extract_profile_patch` 携带 `children`（按 `profileBuildSectionStepNames` 顺序 5 项）。每个节点的构造逻辑与现有逐名映射完全一致，只是归位不同。顺带导出小工具：
   ```ts
   // n/5 progress over section children: completed = succeeded count.
   export function summarizeSectionStepProgress(children: readonly TraceConsoleProfileBuildStepView[]): { completed: number; total: number }
   ```
3. 构建页 `ProfileBuildSteps`：
   - 渲染时对每个顶层行：父行照旧 `ProfileBuildStepRow`；有 `children` 时父行状态 chip 旁加进度 chip `t("build.timeline.sectionProgress", { completed, total })`（新 key，zh `"{{completed}}/{{total}} 个子步骤完成"` / en `"{{completed}}/{{total}} sections complete"`），子行缩进渲染（在现有 `borderLeft` 时间线样式内再嵌一层 `pl`，视觉上从父行竖线分出）；
   - 父行子步骤可折叠：复用 Trace 详情页 `SectionToolCallGroup`（`TraceConsoleProfileBuildDetailView.tsx:389-421`）的 `Collapse` + `aria-expanded` button 模式，默认展开；折叠是纯视图态，不新增写操作；
   - `ExpandableListSection count` 保持扁平总步数 12（`共 12 条`文案语义不变）：count 用 `rows.reduce((n, r) => n + 1 + (r.children?.length ?? 0), 0)`；
   - `selectCurrentStepRow` 改为在**扁平化序列**（父行后紧跟其子行，契约顺序）上执行现有规则（running 优先 → 最后 finished → 首行），使折叠视图的"当前步"可以是某个 section 子步骤；
   - `buildUnavailableStepRows` 空态同构（7 顶层 + extract 下 5 子行，全部 `not_available`）；`TimelineStepRow` 类型加 `children?: TimelineStepRow[]`。
4. Trace 详情页 `renderStepTimeline`：子步骤缩进渲染于父条目之下（审计视图默认全展开，可不做折叠），父行加同款 n/5 chip。渲染字段不变。
5. 排查遗漏消费点：`rg -n "stepViews|profileBuildExplainabilityStepNames" apps/ packages/ --glob '!*.json'`，确认除上列外无第三处对扁平形状的假设（当前已核验仅上列）。

**验收标准**
- `pnpm contracts:check` 过；`contracts.test.ts` 断言 explainability 响应中 `extract_profile_patch` 项含 5 个 children 且顶层不再平铺 section 步骤。
- 单测（explainability）：只有 prepare 持久化时 → 顶层 7 项、children 5 项全 `not_started`（改造现有 16 行用例）；3 个 section succeeded 时 `summarizeSectionStepProgress` 返回 `{completed:3,total:5}`。
- 组件测（构建页）：running 的 section 子行渲染在父行之后且带缩进标识（可用 data-testid 如 `build-step-child-row`）；父行显示 `3/5`；折叠交互切换子行可见性；空态仍渲染 12 行结构。
- 组件测（Trace 详情页）：嵌套渲染 + n/5；proxy 测试断言新 shape。
- 视觉核对（活栈或截图）：不再出现"子项 succeeded 排在 running 聚合项下方且视觉平级"的矛盾（对照 evidence/image1.png）。

**回归风险**：这是本任务唯一契约变更；`strictContractObject` 严格模式下旧客户端遇新字段会拒——web 前后端同仓同发不存在版本错配，但 S2 合入后 `profile-build-client`/`trace-console-client` 的 mock fixture 测试若手写平铺 stepViews 会挂，需同步更新（`profile-build-client.test.ts`、`trace-console-client.test.ts` 如涉及）。`selectCurrentStepRow` 扁平化顺序若写错会导致折叠视图"当前步"跳动，用测试锁契约顺序。

---

## S4a — 移除"运行元数据"模块与页内追踪按钮 + i18n 清理

**目标**：构建页回到加载时既有六模块；issues/warnings 明细不再在构建页直陈；两个（实为三处渲染点的）追踪入口按钮移除；死 key 清理。

**涉及文件**
- `apps/web/src/profile/ProfileBuildPage.tsx`
- `apps/web/src/i18n/locales/zh/profile.json`、`apps/web/src/i18n/locales/en/profile.json`
- `apps/web/src/profile/ProfileBuildPage.test.tsx`

**实现要点**
1. 删除渲染点 `403-411`（`PersistedBuildRun` 调用）与 `429`（`ProfileBuildTraceLink`，见锁定决策 D5）。
2. 删除组件与仅被其使用的卫星（删除后 `pnpm lint` 的 no-unused 会兜底，逐一核对）：`PersistedBuildRun`（823-942）、`ProfileBuildTraceLink`（778-796）、`renderBuildIssue`（993-1003）、`renderBuildWarning`（1006-1016）、`ProviderTraceSummary`（1019-1061）、`renderProviderTraceRow`（1064-1090）、`CandidateAndRejectionSummary`（1093-1127）、`renderCandidateSummaryCard`（1130-1175）、`MergeVersionRetentionSummary`（1178-1258）、`renderSavedVersionCard`（1261-1282）、`BuildRunSummaryList`（1285-1312）、`summarizeProviderTraces`（1539-1551）、`profileDomainProductName`（1554-1564）、`formatSummaryValue`（1580-1586）、`runStatusChipSx`（1708-1723，唯一调用在 848）。
3. **保留**：`ProfileBuildActionCard`（构建运行卡）、`renderRunDetailState` + `BuildRunOutcomeBanner`（终态/overdue/失败文案，086 语义）、`ProfileBuildDomainProgressCards`、`ProfileBuildSteps` 全家、`ProfileBuildScopeCard`、`TargetScopeStrip`、`BuildReadinessCard`、`BuildRunField`（时间线在用）、`profileDomainDisplayLabel`（五域卡在用）。
4. i18n 清理（zh+en 同步删，parity 测试强制对称）。预期删除 `build.run.*` 下：`metadataTitle,metaStatus,metaPolicy,metaPrompt,metaUpdated,sourceDocumentsTitle,sourceDocumentsEmpty,sourceRecorded,sourceLine,targetRolesTitle,targetRolesEmpty,roleRecorded,roleLine,issuesTitle,issuesDialogTitle,issueLine,warningsTitle,warningsDialogTitle,providerTracesTitle,providerTotal,providerParsed,providerRejected,providerFailed,extractionNotRun,candidateSummaryTitle,candidateSummaryEmpty,candidateUnassigned,candidateTargetRecorded,candidateCandidates,candidateAccepted,candidateRejected,candidateReason,mergeSummaryTitle,mergeChip,mergeEmpty,versionEmpty,savedVersionsDialogTitle,savedVersionNumber,savedVersionMeta,headMovements_one,headMovements_other,headMovementItem,retentionEmpty,retentionSourceRecorded,sourcesDiscarded_one,sourcesDiscarded_other,messagesRedacted,openTraceConsole,openBuildTrace`。**每个 key 删除前必须 `rg` 全仓确认零引用**（例如 `fieldStartedAt/fieldFinishedAt/fieldRedactedError/fieldRunningFor/title/start/starting/startBlocked/inFlightBlocked/noneStarted/loadingPersisted/conflictResumed/discardedNotice_*` 时间线与构建运行卡仍在用，必须保留；`build.outcome.*`、`build.errors.*` 全保留）。
5. 更新测试：`ProfileBuildPage.test.tsx:117`（renders persisted run explainability）、`:165`、`:243`（provider trace summary 两例）删除或改写为"运行中 runDetail ready 时页面不渲染运行元数据标题/追踪按钮"的负向断言；`:49` 若断言了追踪按钮存在则更新。

**验收标准**
- 构建运行中（mock ready + running detail）页面恰好六个模块标题：`build-readiness-card`、`build-domains-title`、`build-run-title`、`build-scope-card-title`、`build-scope-strip-title`、`build-timeline-title`（全部已有 data-testid），且不出现"运行元数据/打开追踪控制台/打开画像构建追踪"文案（负向断言用 testid/结构而非中文串，遵循 i18n 测试惯例的话用 key 渲染结果均可）。
- `rg -n "metadataTitle|openTraceConsole|openBuildTrace" apps/web/src --glob '!*.json'` 零命中；parity 测试过。
- `pnpm lint`（no-unused-vars max-warnings=0）过——卫星函数清干净的硬门。

**回归风险**：误删仍被时间线/构建运行卡引用的 key（上面已列保留清单，且 parity + 组件测试兜底）；issues/warnings 在构建页的可见性由 S4b badge 接替，S4a 不得先于 S4b 单独 finalize。

---

## S4b — 左侧栏构建警告 badge（可与主线并行）

**目标**：最近一次构建运行存在 issues 或脱敏 warnings 时，左侧栏语言切换按钮右侧点亮轻量警告标识，点击深链该 run 的 Trace 详情；无新增轮询。

**涉及文件**
- 新建 `apps/web/src/shell/ProfileBuildWarningBadge.tsx` + `ProfileBuildWarningBadge.test.tsx`
- `apps/web/src/shell/AppShell.tsx`（377-379 桌面侧栏、408-411 移动端顶栏）
- `apps/web/src/i18n/locales/{zh,en}/common.json`（新 key）
- `apps/web/src/shell/AppShell.test.tsx`

**实现要点**
1. 数据源（核验修正 #6 的结论，锁定）：组件挂载时一次性
   `getTraceConsoleOverview(workspaceId, { limit: 1 })`（`apps/web/src/trace/trace-console-client.ts:47`）→ `profileBuilds[0]`；不存在则渲染 null。存在则 `getTraceConsoleProfileBuildDetail(workspaceId, runId)`（同文件 :94）→ `hasFindings = data.issues.length > 0 || data.run.warnings.length > 0`。两个都是既有接口、每次 AppShell 挂载各一次，无 interval、无轮询。任何 fetch 失败/parse 失败 → 渲染 null（badge 是 best-effort，绝不能拖垮 shell）。
   - 被否决的替代：给概览 summary 加 issueCount/warningCount（契约+db+api 三层改动，为一个 badge 不值）；只用概览顶层 `issues` 数组（与列表共用 limit 且不含 run.warnings，不可靠）。
2. 组件渲染：`hasFindings` 为 true 时渲染一个小的警告色控件（amber 调，参照 `warningChipSx` 色值 `rgba(251,191,36,.14)/#fcd34d`；用 `IconButton`+`WarningAmberOutlinedIcon` 或小 `Chip` 均可），`LinkComponent={Link}` href `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(runId)}`；`aria-label`/`title` 用新 key `common:shell.buildWarningBadge`（zh：`最近一次画像构建存在需要关注的问题，点击查看追踪详情`；en：`The latest profile build recorded issues. Open its trace detail.`）；加 `data-testid="build-warning-badge"`。只读跳转，不违反 ADR-007。
3. 挂载点：`DesktopWorkspaceSidebar` 的 `<Box sx={{ display:"flex", ... }}><LanguageSwitcher /></Box>`（AppShell.tsx:377-379）内 LanguageSwitcher 之后；`MobileWorkspaceNav`（:409）`<LanguageSwitcher compact />` 之后同样放置（失败可见性不应桌面独享）。仅 workspace scope（`workspaceId !== undefined`）传入渲染；catalog scope 不渲染。
4. props 形态：`{ workspaceId: string }` 自取数，不从 AppShell 现有 effect 搭车（AppShell 不该长出 trace 依赖的状态管理）；测试注入 fetcher 走 `TraceConsoleClientOptions.fetcher`？——两个 client 函数均支持 options 注入，组件可接受可选 `clientOptions` prop 便于测试，默认不传。

**验收标准**
- 组件测：detail 含 issues → badge 渲染且 href 指向该 run 详情；issues/warnings 均空 → 不渲染；overview 无 run → 不渲染；overview fetch reject → 不渲染且不抛错。
- AppShell 测：workspace scope 下 badge 元素出现在 language-switcher 同容器内；catalog scope（无 workspaceId，`AppShell.test.tsx:40` 场景）不出现；现有 8 条 AppShell 用例不回归（badge 的 fetch 在测试环境失败即静默 null，天然兼容——确认现有用例无未 mock fetch 的 act 警告，必要时在用例里 mock）。
- 手工（活栈）：跑一次带 `PROFILE_CANDIDATE_REJECTED` issue 的构建（evidence/image2.png 的数据形态）→ 任意页面侧栏 badge 点亮 → 点击落到该 run 的 Trace 详情页 issues 区块；干净构建 → 不点亮。
- Network 面板：停留任意页面 60s，badge 相关请求恰好挂载时 2 个，无周期性请求。
- parity 测试过（common.json 新 key zh/en 对称）。

**回归风险**：每次页面导航多 2 个只读请求（AppShell 每页挂载）——量级可接受，已在裁决"按需取"范围内；若未来嫌重，后续项改为概览 summary 加计数字段。badge 状态是挂载时快照，构建页轮询到新 issues 不会实时点亮（导航/刷新后点亮）——符合"标识可见 + 一跳可达"的裁决底线，不追求实时。

---

## Gates（每切片完成跑对应项，全部切片完成跑全量）

```bash
# 根门禁（全量）
pnpm lint                 # eslint --max-warnings=0（S4a 死代码硬门）
pnpm typecheck            # tsc --noEmit
pnpm test                 # 根级 vitest 全量（可先按路径过滤：pnpm test apps/web/src/profile 等）
pnpm contracts:check      # S2 契约变更专项（= vitest run src/contracts.test.ts）
pnpm web:check            # next build
pnpm web:hydration-check  # S1 时间渲染不进 SSR 的确认
```

活栈端到端（`pnpm local:test:restart` 起栈，注意 memory 里 worker 多进程/8787 卡死 gotcha）：

```bash
pnpm --filter @persona-memory/web exec tsx scripts/check-profile-build-single-flight.ts   # 086 单飞回归
pnpm --filter @persona-memory/web exec tsx scripts/check-ux-test-account.ts               # 既有 UX 冒烟
```

## 整体回归清单（合并前逐条过）

1. **组合态（issue 补充观察，必测）**：跑完一次触发保留策略丢弃来源的构建 → 刷新 → 同屏出现：终态只读时间线与结果横幅（S3）+ 构建就绪状态"已阻塞 0 个可构建/1 个总计"（预期行为）+ 开始按钮 disabled 仅因 `canStart=false` 且显示的是 `startBlocked` 而非 `inFlightBlocked`；再导入新来源使就绪转绿 → 按钮立即可用（终态展示不锁按钮）。
2. **086 单飞交互**：in-flight 时按钮禁用 + `inFlightBlocked` 提示；另开 tab 双触发 → 409 → 自动接管既有 run（`conflictResumed` 横幅）——确认 S3 未动 409 路径的 `selectResumableProfileBuildRunId`；queued >60s amber overdue；WORKER_UNAVAILABLE 503 / RUN_LEASE_EXPIRED 文案不回归。
3. **时间线层级**：构建运行中观察五个子步骤逐个 succeeded 时父项 n/5 递增、无"越过"矛盾；终态刷新后（S3 路径）层级时间线同样正确渲染。
4. **Trace Console**：构建详情页嵌套时间线 + 本地时区时间；chat 详情页/workspace 概览页完全不受影响（未触碰）。
5. **i18n**：en/zh 切换下六模块、时间格式、badge 文案全部跟随；parity 测试过。
6. **移动端**：顶栏 badge 渲染不破版（viewport 相关可跑 `pnpm --filter @persona-memory/web exec tsx scripts/check-viewport-fit.ts` 如适用）。

## 风险与后续项（不阻塞本任务）

- 后续项 1：其余 4 处 `Intl.DateTimeFormat("en-US")`（TraceConsoleWorkspaceView.tsx:731、TraceConsoleChatDetailView.tsx:557、WorkspaceControlPage.tsx:497、WorkbenchLandingPage.tsx:1163）迁移到共享 `formatLocalDateTime`——机械替换，另起 chore。
- 后续项 2：若 badge 的"每页挂载 2 请求"被认为重，给 `traceProfileBuildSummarySchema` 加 `issueCount`/`warningCount`（契约+repository+API 三层）换成 1 次概览。
- 后续项 3：badge 实时性（构建页轮询期间即时点亮）如有产品诉求，可让构建页把 detail 结果写入一个轻量共享 store 供 badge 订阅——当前裁决不要求。
- 风险跟踪：D5（移除 `ProfileBuildTraceLink`）是对裁决的延伸解释，验收时向用户确认一句；否决则恢复该组件并保留 `openTraceConsole`/`openBuildTrace` 两 key（S4a 其余不受影响）。
