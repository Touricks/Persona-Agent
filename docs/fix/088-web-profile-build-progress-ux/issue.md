# fix: 画像构建进行中 UI 的四个展示问题

- Status: 已实现并通过评审与活栈验收（见 GOAL.md 执行计划、verification.md 验证记录）；待用户确认 D5 与合并前补验两项
- Created: 2026-07-10
- Type 预判: fix（web / profile-build 展示层，不动 pipeline 语义）
- 关联: docs/fix/083-web-ui-render-logic、docs/feat/086-profile-build-run-lifecycle-guard、docs/fix/052-web-failure-visibility-ui-refinements
- 截图证据: `evidence/image1.png`（构建运行中全页）、`evidence/image2.png`（运行元数据模块）、`evidence/image3.png`（完成后刷新的"暂不可用"态）

## 背景

用户反馈：画像构建启动后，`ProfileBuildPage` 展示内容过于复杂、且关键信息展示力度不足。具体四个问题，均已完成代码定位。

整体架构（与问题相关的部分）：

- 状态真相在 Postgres（`profile_build_runs` / `profile_build_steps`），前端每 2s 轮询 Web 代理路由拿详情（`ProfileBuildPage.tsx:158-196`），无 SSE。
- 时间线条目来自契约中的固定阶段清单 `profileBuildExplainabilityStepNames`（`packages/contracts/src/profile-build.ts:37-46`），前端把持久化 step 行合并进该清单（`profile-build-explainability.ts:66-95`）。

## 问题 1：开始时间显示为 UTC 原始字符串，未按浏览器时区渲染

**现状**：时间戳本身由服务器产生（Postgres `now()`，`profile-build-repository.ts:3456`），序列化为 ISO 8601 UTC。主构建页时间线里**原样渲染 ISO 字符串**（`ProfileBuildPage.tsx:1410`），既没转本地时区也没美化。而 Trace Console 详情页用 `Intl.DateTimeFormat`（无 timeZone 参数 → 浏览器本地时区）格式化（`TraceConsoleProfileBuildDetailView.tsx:585-590`）。两处不一致。

**根因**：纯渲染层缺格式化，真相层（服务器时间戳）没有问题，也不应改。

**方案**（无争议）：抽一个共享的本地时区时间格式化工具（跟随 `Intl.DateTimeFormat` 浏览器默认时区 + 当前 locale），主构建页与 Trace Console 统一使用。不改后端。

## 问题 2：时间线出现"下面 succeeded、上面还在 running"的视觉矛盾

**现状**：`extract_profile_patch`（抽取五域画像候选）是聚合 rollup 步骤，其下 5 个子步骤 `extract_profile_patch:{section}`（role_profile / dialogue_style / decision_action / relationship_memory / topic_memory）在契约清单中紧跟其后展开（`profile-build.ts:29-46`）。时间线**扁平竖排渲染**（`ProfileBuildPage.tsx:1316-1366`），父子关系只体现在命名坐标上，无视觉层级。于是子项逐个 succeeded 时，上方的聚合项仍 running——用户感知为"顺序错乱"。

**根因**：数据模型里已有父子关系（命名坐标 `extract_profile_patch:{section}`），但渲染层把 rollup 和子项当平级顺序条目。

**方案选项**：

- **A（推荐）层级时间线**：把 5 个子步骤嵌套在聚合项之下（缩进/可折叠），聚合项行内显示进度（如 3/5），子项完成不再"越过"父项。改动集中在 `ProfileBuildSteps` 渲染 + `buildProfileBuildStepViews` 输出结构（增加 children 分组），契约的 step 命名坐标不动。
- **B 真 DAG 图组件**：节点+边的图渲染。表达力最强，但当前 pipeline 本质是"线性 + 一处扇出"，图组件（布局、响应式、i18n）成本远超收益。
- **C 去掉聚合项**：只展示 5 个子项，加一个分组标题。最简单，但丢失聚合阶段自身的 started/finished 语义，且未来若增加其他扇出阶段仍要回到 A。

> 用户原话是"抽象为 DAG"——A 与 B 都满足"父子依赖不出现顺序矛盾"这一核心需求；A 是 DAG 语义的树形投影，成本低一个量级。

## 问题 3：构建完成后刷新页面，只剩"暂不可用"

**现状**：挂载时 `resolveInFlightRunId()`（`ProfileBuildPage.tsx:144-156`）经 `selectResumableProfileBuildRunId`（`profile-build-explainability.ts:125-132`）**只在最新运行为 queued/running 时**返回 runId。已完成的运行返回 `undefined` → 轮询不启动 → 时间线走 `buildUnavailableStepRows()` 全部"暂不可用"，运行元数据模块整体不渲染。

**根因**：不是数据丢了——完成的运行已持久化且概览/详情接口均无 status 过滤（`trace-console-repository.ts:371-390`）；是前端刻意的"只续跑在途运行"策略，完成态刷新后从不重新 fetch。

**方案选项**：

- **A（推荐）挂载时取最新运行（不限状态）**：终态运行渲染持久化的时间线+结果，只读、不轮询；queued/running 照旧续跑轮询。改动集中在 `resolveInFlightRunId` 的选择逻辑与一处"终态不轮询"分支。
- **B 保持只续跑策略，改空态**：空态文案改为引导 + "查看上次构建"链接跳 Trace Console。改动最小，但没解决"刷新即失忆"的体验问题。

## 问题 4："运行元数据"模块对用户噪声太大

**现状**：`PersistedBuildRun`（`ProfileBuildPage.tsx:823-915`）在构建页展示：状态/策略版本/提示词版本/更新时间芯片、来源文档列表、目标角色列表、Provider 追踪计数、候选与拒绝汇总、合并/版本/保留汇总、issues、脱敏 warnings。

**展示必要性评估**：

| 内容 | 面向 | 评估 |
|---|---|---|
| 状态、来源文档、目标角色 | 用户 | 保留——回答"这次构建在用什么跑" |
| issues、脱敏 warnings | 用户 | 保留——失败可见性是既有原则（fix/052） |
| policyVersion / promptVersion | 调试 | 噪声——用户不可操作 |
| Provider 追踪 / 候选拒绝 / 合并版本保留 三汇总 | 调试 | 噪声——Trace Console 已有完整只读视图，构建页重复陈列 |

**用户裁决（2026-07-10）**：构建页只保留 UI 加载时即存在的六个模块——构建就绪状态、五域抽取、构建运行、构建范围、本次构建包含的人物、任务控制时间线。即**整体移除"运行元数据"模块**（它是运行中途才出现的第七个模块）。

**截图佐证移除的合理性**（evidence/image2.png 对照 image1.png）：

- 来源文档、目标角色 → 与右栏"构建范围"（处理后的来源 + 目标人物）、顶部"本次构建包含的人物"**完全重复**；
- 候选与拒绝汇总 → 与"五域抽取"卡的候选/已采纳/已拒绝计数**重复**；
- 状态芯片 → "构建运行"卡的运行横幅与时间线已表达；
- 策略/提示词版本、Provider 追踪、合并/版本/保留汇总 → 纯调试面，Trace Console 已有。

**移除后两项非重复内容的安置（用户裁决，2026-07-10）**：

1. **问题（issues）与脱敏警告（warnings）**：构建页不展示明细——修 bug 是开发者的任务，警告明细对用户是噪声。改为**左侧栏语言切换按钮右侧放一个轻量警告标识**（badge），具体内容统一在 **Trace 模块**（左侧导航"追踪"）查看。失败可见性原则（fix/052）由"标识可见 + 明细一跳可达"满足，而非明细直陈。
2. **"打开追踪控制台 / 打开画像构建追踪"两个按钮**：随模块一并移除——左侧导航"追踪"已是入口，警告标识亦指向 Trace。

实现提示：警告标识建议为 workspace 级聚合（最近一次构建运行存在 issues/warnings 即点亮），点击深链到该 run 的 Trace Console 详情，避免用户进 Trace 后还要自己找 run。

## 波及面 / 风险

- 四个问题全部是 web 展示层 + 一处前端选择逻辑，不动 worker、不动契约 step 语义、不动 DB。
- 问题 2 若选 A，`buildProfileBuildStepViews` 输出结构变化会影响 Web 代理路由的 `stepViews` 消费方（构建页 + Trace Console 详情页），需同步适配。
- 问题 3 选 A 后，"完成态只读渲染"与 086 的 lifecycle guard（单飞/续跑）交互需回归：刷新看到终态页面时，"开始构建"按钮应可用（单飞判定在后端，前端不应因展示终态而误锁）。
- 问题 4 的警告标识落在左侧栏（全局布局组件），超出构建页范围：需要一个轻量数据源（最近一次构建运行是否有 issues/warnings），注意别为一个 badge 引入新的全局轮询——可复用构建页已有的详情数据或概览接口按需取。

## 裁决记录（2026-07-10）

1. 问题 1：无争议——统一浏览器本地时区格式化，抽共享工具。
2. 问题 2：**A 层级时间线**——5 个 section 子步骤嵌套在聚合项下，聚合项行内显示 n/5 进度。
3. 问题 3：**A 挂载时取最新运行（不限状态）**——终态只读渲染、不轮询；在途照旧续跑。
4. 问题 4：**移除"运行元数据"模块**，构建页只保留加载时既有的六模块；issues/warnings 明细归 Trace 模块，左侧栏语言切换按钮右侧加警告标识（点击深链到对应 run 的 Trace 详情）；两个追踪按钮随模块移除。

## 补充观察（来自 image3，与问题 3 相关）

完成后刷新，除时间线"暂不可用"外，构建就绪状态变"已阻塞"（来源已被画像构建保留策略丢弃，`0 个可构建/1 个总计`）。这是保留策略的预期行为，不在本 fix 范围；但问题 3 修复后，终态页面会同时呈现"上次构建的只读结果 + 就绪状态已阻塞"，两者并存是合理的（前者答"刚才发生了什么"，后者答"现在能做什么"）。验收时需覆盖该组合态。
