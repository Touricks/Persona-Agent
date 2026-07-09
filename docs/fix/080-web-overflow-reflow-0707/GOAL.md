# GOAL: 页面溢出 / 视口回流（Reflow）修复

> 本文件是 `/goal` 可直接消费的执行提示词。它自包含：无需上游会话上下文即可执行。执行者请**先读 §参考文档，再按 §执行切片顺序逐片实施，每片过完 §验收门再进下一片**。

---

## 目标（Objective）

修复 landing、workspace-home、trace-overview 三页在内容超出视口时**裁剪内容且不可触达**的缺陷（WCAG 1.4.10 Reflow failure），并把测试契约从"文档永不纵向滚"的单一否定式演进为 **per-viewport 契约**。方针：用 `PageScrollShell`（固定 header）+ `ScrollFillPane`（内层滚动 pane）把每页溢出导入内层，**文档与 `<main>` 都不滚**；主行动靠固定 header 常驻，而非靠禁止滚动。

**完成态**：三页在 1440×900 / 1280×800 / 320px 三档下内容单向可滚、交互组件全可达、无裁剪；`check-viewport-fit.ts` 能自动拦回归；两处核心文档硬化防复发。

## 运行上下文（Operating Context）

- Repo: `person-agent`（monorepo，pnpm）。前端在 `apps/web`。
- 关键策略（来自 CLAUDE.md，**必须遵守**）：
  - **No mock final-chain gate**：不得引入 mock/fake/占位实现；只允许 mock 真实系统边界。
  - **Browser Testing Policy**：UI 改动的 DoD 包含浏览器验证（Playwright/computer-use）。
  - **Module README Discipline**：改了模块代码就同步该模块 `README.md`。
  - **UI 文案双语纪律**：不得新增硬编码 UI 文本字面量；本任务为结构性重构（加壳 + `data-testid`），**不新增用户可见文案**——`screenLabel`/`data-testid` 非可见 UI copy，复用既有标题 JSX 即可。若 `pnpm lint` 的 `react/jsx-no-literals` 棘轮因编辑文件而告警既有字面量，按 `docs/core/architecture/modules/i18n/prd.md` 处理（走 `t()` + 补 `en`/`zh`），不要为过 lint 而删/改可见文案语义。
  - 交付前跑：`pnpm typecheck`、`pnpm test`、`pnpm lint`、`git diff --check`；`rg` 扫 TODO/FIXME/stub/placeholder/mock/fake/dummy。
- 本任务**无**新增自由文本输入、**无** API/契约/worker 变更 → 不触 Postman / 自由输入条款。

## 参考文档（先读）

- `docs/logs/tasks/overflow-reflow-0707/design.md` — 问题定义 / WCAG 背景。
- `docs/logs/tasks/overflow-reflow-0707/PRD.md` — 细化 PRD（决策收敛表 §0、代码锚点 §1、§2.2 纠正）。**权威真值**。
- `apps/web/src/trace/TraceConsoleChatDetailView.tsx:60-135` — **正确范式**：已有 `PageScrollShell`+`ScrollFillPane`+`BoundedScrollPane` 组合，照抄结构。
- 参考已正确页：`apps/web/src/roles/RoleRegistryPage.tsx`、`apps/web/src/profile/ProfilePreviewPage.tsx`、`apps/web/src/profile/ProfileBuildPage.tsx`。

## 复用的既有代码（不要新造组件）

- `apps/web/src/shell/PageScrollShell.tsx`（props: `header, children, maxWidth=1180, screenLabel, banner?, bodySx?`）
- `apps/web/src/shell/ScrollFillPane.tsx`（`fillMode: "flex"|"height"|"maxHeight"`, `sticky?`, `as: "box"|"stack"`）
- `apps/web/src/shell/BoundedScrollPane.tsx`（`maxHeight` cap）
- `apps/web/src/shell/AppShell.tsx:184-196`（`<main data-testid="app-shell-scroll-root">` 滚动根）

## 锁定决策（不得偏离，来自 grill）

1. **320px 宽视口**是唯一回流杠杆（与"400% 缩放"CSS 等价，不单独模拟缩放）。
2. **桌面 `documentScrollDeltaY<=1` 保留**（PageScrollShell 保证桌面文档不滚）；320px 处**新增**回流断言（无横滚 + 组件可达），非替换 —— 这是对 design.md §2.2 的纠正。
3. `PERSONA_CHECK_MAIN_SCROLL=1` 翻 CI 默认 + 全站审计 → **后续项**；本任务三页只需默认 harness 绿 + 手动跑一次 `MAIN_SCROLL=1` 作证据。
4. landing 不加自动化，仅手测截图（既有盲区，列后续项）。
5. 每片独立可发、独立验收；顺序 A→B→C→D→E，不得乱序（A 使 B/C 有断言可证；trace 是唯一真·不可达 bug 故先于窄屏裁剪类）。

---

## 执行切片（按序，逐片过验收门）

### Slice A — 测试机制升级（`apps/web/scripts/check-viewport-fit.ts` per-viewport 化）

纯脚本改动，不动页面。
1. 新增 `reflowViewport = { width: 320, height: 900 }`，与现有 `mobileHorizontalViewport(390)` 并存。
2. `checkRouteViewport` 增 `viewportKind: "desktop" | "reflow"` 分支：desktop 保持现逻辑（`documentScrollDeltaY<=1` + `mainScrollDeltaY` gate + skeleton anchors）；reflow(320px) **跳过** `documentScrollDeltaY`，执行 `documentScrollDeltaX<=1` + 组件可达检查。
3. 新增 `criticalComponentSelectors: Record<string,string[]>`（结构同现有 `skeletonAnchorSelectors:25-49`）。页内 `evaluate` 对每 selector `el.scrollIntoView()` 后判 `getBoundingClientRect` 是否入视口，收集 `criticalComponentFailures`。
4. `ViewportFitResult` 增 `criticalComponentFailures` + `fitsCriticalComponents`；`failures` 过滤（`:92-94`）纳入。
5. 本片只交付机制 + 就绪 selector 槽（workspace-home/trace 条目留 B/C 填），先用已正确路由自证 320px 分支不误伤。

**验收门 A**：既有桌面断言全路由仍绿（无回归）；320px 行对 roles/profile-build/profile-preview/chat/workbench 绿；`pnpm typecheck` 绿；`pnpm --filter web viewport:check` JSON 含新字段且 `failures:0`。

### Slice B — Trace overview 修复（真·不可达 bug）

**前置**：先浏览器复现 —— `/workspaces/{id}/trace` 选中"长详情"事件，确认右列底部不可达，截图存档。
1. `apps/web/src/trace/TraceConsoleWorkspaceView.tsx` 加 import `PageScrollShell`、`ScrollFillPane`。
2. 根 `Box:81` → `PageScrollShell`，`header`=当前"Trace Console"标题块，`screenLabel="Trace Console"`，`maxWidth={1180}`；标题加 `data-testid="trace-console-title"`。
3. 三列网格 `:122`（`196px minmax(0,1fr) 340px`）入 shell body；网格容器加 `height:{lg:"100%"}; minHeight:0`。
4. `TraceEventDetailPanel:335`：**删除** `position:{lg:sticky}, top:24`；外层改 `ScrollFillPane fillMode="height"`（非 sticky），加 `data-testid="trace-detail-pane"`。
5. 中间 timeline 列同 `ScrollFillPane fillMode="height"`，加 `data-testid="trace-timeline-pane"`。
6. `check-viewport-fit.ts` 填槽：`skeletonAnchorSelectors.trace = ["[data-testid='trace-console-title']"]`；`criticalComponentSelectors.trace = ["[data-testid='trace-detail-pane']","[data-testid='trace-timeline-pane']"]`。

**验收门 B**：浏览器选长详情事件右列可滚到底（前后截图）；桌面 `documentScrollDeltaY<=1` + `trace-console-title` 首屏可见；320px 无横滚 + 两列可滚入视口；`TraceConsoleWorkspaceView.test.tsx` 仍绿（纯文本断言）；默认 harness 绿 + 手动 `PERSONA_CHECK_MAIN_SCROLL=1 viewport:check` 绿。

### Slice C — Workspace-home 修复

`apps/web/src/workspaces/WorkspaceControlPage.tsx`（`WorkspaceHomeReadyState`）：
1. 加 import `PageScrollShell`、`ScrollFillPane`。
2. 外层 `Box:182-185` → `PageScrollShell`，`header`=标题行（h1 `:206` + 元信息条 `:209`），`screenLabel="Workspace Home"`；h1 加 `data-testid="workspace-home-title"`。
3. **桌面收缩装饰 hero** `:217-231`（`OrbitalWorkspaceMark` 块）：`md+` 降高/改行内小图，目标"1280×800 模块网格首行入首屏"；`xs` 不变。收缩量以 anchor 断言为硬约束，截图校准。
4. 模块网格 `:233-242` + `WorkspaceHomeActivityPanel:244` 入 `ScrollFillPane fillMode="flex"`；模块网格容器加 `data-testid="workspace-home-module-grid"`，活动面板加 `data-testid="workspace-home-activity"`。
5. `check-viewport-fit.ts` 填槽：`skeletonAnchorSelectors["workspace-home"] = ["[data-testid='workspace-home-title']","[data-testid='workspace-home-module-grid']"]`；`criticalComponentSelectors["workspace-home"] = ["[data-testid='workspace-home-module-grid']","[data-testid='workspace-home-activity']"]`。

**验收门 C**：桌面 1280×800 标题+模块网格首行首屏可见（`fitsSkeletonAnchors` 绿）；桌面 `documentScrollDeltaY<=1`；320px 无横滚 + 模块网格与活动面板可滚入视口；默认 harness 绿 + 手动 `MAIN_SCROLL=1` 绿。

### Slice D — Landing 修复（仅手测截图）

`apps/web/src/workspaces/LandingAuthFacadePage.tsx` 根 `Box:160-169`：
1. `minHeight:"100vh"` → `height:"100vh"` + `"@supports (height:100dvh)":{ height:"100dvh" }`。
2. 新增 `overflowY:"auto"`；保留 `overflowX:"hidden"`。
3. `LandingBackdrop:340` 的 `position:fixed` 不动。

**验收门 D**：1440/1280/320 三档可纵向滚到底、尾部 feature 卡片 `:290-309` 完全可达、无横滚、星空钉住，三档截图存本目录；`LandingAuthFacadePage.test.tsx` 仍绿；最终报告显式声明 landing 无自动化覆盖（证据=手测截图）。

### Slice E — 核心文档硬化

1. `docs/core/architecture/frontend_v1.md`：`## 2. Current Reality` 下新增 `### 2.3 Fixed-Viewport Container Invariant (2026-07-07)`（文档永不滚；长页 PageScrollShell + 内层 pane 导入溢出；禁 `height:100%;overflow:hidden` 自裁不给滚动；禁裸 `position:sticky` 高列；主行动靠固定 header；landing 唯一无 shell 例外须 `100dvh + overflowY:auto`）；`## 6. Acceptance Tests` 改述为 per-viewport 契约。
2. `docs/core/decisions/README.md` `## 3. Post-Migration Decisions` 追加 bullet：landing 例外 + "PageScrollShell 优先于整页 `<main>` 滚" + 建议 `PERSONA_CHECK_MAIN_SCROLL=1` 设 CI 默认（列后续项）。

**验收门 E**：两文档改动入库，术语与 PRD 一致。

---

## 每片收尾全局校验

`rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy"` 扫本片实现文件并解释任何 test-only 边界；`pnpm typecheck` / `pnpm test` / `pnpm lint` / `git diff --check`；改了 `apps/web/src/shell`、`apps/web/scripts` 则同步其 `README.md`。

## 端到端 Verification

1. 起服务 `pnpm --filter web dev`（或既有 `test:restart`），取真实 `workspaceId`。
2. `PERSONA_CHECK_WORKSPACE_ID=<id> pnpm --filter web viewport:check` → 三页绿；再 `PERSONA_CHECK_MAIN_SCROLL=1 PERSONA_CHECK_WORKSPACE_ID=<id> pnpm --filter web viewport:check` → 仍绿。
3. 浏览器：trace 选长详情滚到底；workspace-home 桌面模块首屏可见 + 320px 全可达；landing 三档滚到底无横滚；截图存本目录。
4. `pnpm --filter web test`（两个既有单测仍绿）。

## 明确不在范围（后续项）

1. `PERSONA_CHECK_MAIN_SCROLL=1` 翻 CI 默认 + 全站审计（已知 workbench/chat 自带内滚，风险低，仍须全路由核查后翻）。
2. Landing 自动化覆盖（补 `check-landing-scroll.ts` 或折入 hydration 检查）。
3. a11y/视觉回归硬化（axe/Lighthouse 1.4.10/1.4.4 + Playwright 截图/Percy/Chromatic 固化 320px）。

## 风险提示

- trace 网格填高依赖 grid `align-items:stretch` + 逐层 `minHeight:0`（PageScrollShell body → 网格容器 → ScrollFillPane），任一层断则内滚失效，逐层核对。
- workspace-home hero 收缩量靠截图校准，anchor 断言为硬约束。
- 320px 组件可达须真判 rect 入视口，防 `scrollIntoView` 假绿（trace 详情列做真人交叉验证）。
