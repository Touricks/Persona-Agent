---
type: fix
scope: web
layers: [web]
status: planned
date: 2026-07-07
---

# 页面溢出 / 视口回流（Reflow）修复 — 可实施 PRD

Status: 待实施（由 `design.md` 细化而来，经代码逐点核对 + grill 决策收敛）
Date: 2026-07-07
Owner: frontend maintainers
Source: `docs/logs/tasks/overflow-reflow-0707/design.md`（问题定义/行业背景见原文，不在此重复）
Scope: landing、workspace-home、trace-overview 三页的溢出裁剪/内容不可达修复 + `check-viewport-fit.ts` 测试契约演进 + 两处核心文档硬化

> 本 PRD 只承接“怎么做、按什么切片做、每片怎么验收”。问题的行业定性（WCAG 1.4.10 Reflow / 1.4.4 Resize Text、fold 反模式、100vh trap）见 `design.md §0`，此处视为已成立前提。

---

## 0. 决策收敛（本轮 grill 结论，覆盖 design.md 中的模糊点）

| # | 决策项 | 结论 | 对 design.md 的动作 |
|---|---|---|---|
| D1 | 交付物 | 可实施 PRD（本文件）+ 执行 slice + 每 slice 验收 | 新增本文件 |
| D2 | 回流合规度量机制 | **320px 宽视口**为唯一回流杠杆；断言 `documentScrollDeltaX<=1` + per-route 关键组件可达（允许纵向滚动）。**不单独模拟“400% 缩放”**——它与窄视口在 CSS 层等价 | 纠正 §2.2/§2.1.2：320px 与 400% 是同一杠杆，非两条独立测试 |
| D3 | `PERSONA_CHECK_MAIN_SCROLL=1` 设 CI 默认 + 全站核查 | **不纳入本任务**；三页仅需默认 harness 绿 + 手动跑一次 `MAIN_SCROLL=1` 作证据。全站审计与翻默认列为 PRD 后续项 | §2.2 第 3 点降级为后续项 |
| D4 | workspace-home 布局与 anchor | header=标题行（固定）；**桌面收缩装饰 hero**；模块网格 + 活动入 `ScrollFillPane`；anchor=标题 + 模块网格首行 | 细化 §3.2②，消解与 §2.1.1 的矛盾 |
| D5 | trace 详情列内滚机制 | `ScrollFillPane fillMode="height"`（**非 sticky**）+ 网格容器填高；删除裸 `sticky/top:24`；anchor=“Trace Console”标题 | 定型 §3.2③（二选一 → 选非 sticky） |
| D6 | landing 测试 | **不加自动化**，仅手测截图（1440/1280/320）。landing 双 harness 盲区**保留**，列为后续项 | 收窄 §2.2 第 4 点 |
| D7 | 桌面 `documentScrollDeltaY<=1` 断言 | **保留**（PageScrollShell 保证桌面文档不滚，此断言仍真且为有用护栏）；320px **另加**不同断言 | **纠正 §2.2 第 1 点**：不是“替换”，是“桌面保留 + 320px 新增”，测试变 per-viewport |
| D8 | slice 拆分与顺序 | A 测试机制 → B trace → C ws-home → D landing → E 文档 | 见 §3 |

### 0.1 对 design.md 的关键纠正（承重）

**§2.2 第 1 点“移除桌面 `documentScrollDeltaY<=1` 禁令、替换为回流断言”是错的**，因为它premised on “裸让 `<main>` 滚”的最小方案。本 PRD 选定 **PageScrollShell**：它 cap 住 `<main>`、由内层 pane 滚动，**桌面文档依旧不滚**，故 `documentScrollDeltaY<=1` 在桌面**仍然成立且应保留**为护栏。回流断言不是替换，而是在**另一个视口（320px）**上的**新增**——在 320px 处 PageScrollShell 回退到 `height:auto/overflow:visible`（文档流），文档**理应纵向滚动**，那里只断言无横滚 + 组件可达。

结论：`check-viewport-fit.ts` 从“单一断言集”演进为 **per-viewport 断言集**。

---

## 1. 现状代码锚点（实施者据此改，不要凭记忆）

| 位置 | 事实 |
|---|---|
| `apps/web/app/globals.css:18-21` | `html,body { height:100%; min-height:100%; overflow:hidden }` —— 文档层滚动被焊死，溢出必须由内层容器接 |
| `apps/web/src/shell/AppShell.tsx:184-196` | `<main data-testid="app-shell-scroll-root">`：`height:100%; minHeight:0; overflowX:hidden; overflowY:auto; flex:1` —— AppShell 内页的滚动根 |
| `apps/web/src/shell/PageScrollShell.tsx` | `height:{xs:auto,lg:"100%"}`、`overflow:{xs:"visible",lg:"hidden"}`、header `flexShrink:0`、body `flex:{lg:1} minHeight:0 overflow:{xs:visible,lg:hidden}`，`maxWidth` 默认 1180 |
| `apps/web/src/shell/ScrollFillPane.tsx` | `fillMode: "flex"\|"height"\|"maxHeight"`；`overflowY:{lg:"auto"}`；`sticky` 可选（`position:{lg:sticky} top:0 alignSelf:start`）|
| `apps/web/src/shell/BoundedScrollPane.tsx` | `maxHeight` cap + 自带 `overflowY:auto`；`gateAtLg` 限定到 lg |
| `apps/web/scripts/check-viewport-fit.ts:55-59` | 桌面视口 `1440×900 / 1280×800`；唯一 sub-desktop 视口 `mobileHorizontalViewport={width:390}`（**非 320**）|
| 同上 `:25-49` | `skeletonAnchorSelectors` 有 workbench/roles/profile-build/profile-preview/chat，**缺 workspace-home、trace** → 这两页 anchor 断言真空为真 |
| 同上 `:165,:206-209` | 硬等 `main[data-testid='app-shell-scroll-root']`；桌面 `requireDocumentVerticalFit=true`、mobile=false；`PERSONA_CHECK_MAIN_SCROLL=1` 才开 `fitsMainY` |
| 同上 `:118-152` | 路由表含 workspace-home、trace，**无 landing**（landing 无 `<main>`、不在表） |
| `apps/web/src/workspaces/LandingAuthFacadePage.tsx:160-169` | 根 `Box`：`minHeight:"100vh"; overflowX:"hidden"; position:"relative"` —— **无 `overflowY`**，在 `body{overflow:hidden}` 下超首屏被裁 |
| 同上 `:340` / `:290-309` | `LandingBackdrop` 为 `position:fixed; inset:0`（钉住背景，OK）；feature 卡在页尾（被裁的就是它们）|
| `apps/web/src/workspaces/WorkspaceControlPage.tsx:182-185` | ready-state 外层 `Box`：`height:"100%"; minHeight:0; overflow:"hidden"; maxWidth:1180` —— 在所有断点裁 `flexShrink:0` 子块 |
| 同上 `:187-231` | 装饰 hero 块（`OrbitalWorkspaceMark`，`minHeight:{md:198}` + 轨道图 + 说明）夹在标题与模块网格之间 |
| 同上 `:233-242` / `:244` | 模块网格（`flexShrink:0`）/ `WorkspaceHomeActivityPanel` |
| `apps/web/src/trace/TraceConsoleWorkspaceView.tsx:81` | 根 `Box` 仅 `maxWidth:1180`（**无** `height`/`overflow` cap）—— 故“移除 cap”对 trace 是 no-op |
| 同上 `:122` / `:125` / `:335` | 三列网格 `196px minmax(0,1fr) 340px`；右列 `TraceEventDetailPanel` 为**裸 `position:{lg:"sticky"} top:24`**（sticky 陷阱根因）|
| 参考：`apps/web/src/trace/TraceConsoleChatDetailView.tsx:60-135` | 已有 `PageScrollShell` + `ScrollFillPane`(sticky/`fillMode="maxHeight"`) + `BoundedScrollPane` 的正确范式，可比对 |

---

## 2. 验收总纲（per-viewport，供所有 slice 复用）

对每个受影响 app 路由（workspace-home、trace）：

**A. 桌面（1440×900 / 1280×800）——“主行动首屏 + 文档不滚”**
1. `documentScrollDeltaY <= 1`（保留，D7）。
2. `documentScrollDeltaX <= 1`。
3. `PERSONA_CHECK_MAIN_SCROLL=1` 下 `mainScrollDeltaY <= 1`（内层 pane 滚，`<main>` 不滚）。
4. per-route skeleton anchor 全部在视口内（新增 workspace-home / trace 条目）。

**B. 320px 宽 —— “回流合规”（新增，D2/D7）**
1. `documentScrollDeltaX <= 1`（无横滚、无二维滚动）。
2. per-route `criticalComponentSelectors` 全部**存在于 DOM 且可滚入视口**（`scrollIntoView` 后 `getBoundingClientRect` 落在视口内）。
3. 纵向文档滚动**允许**（此处不断言 `documentScrollDeltaY`）。

landing 例外：不进 `check-viewport-fit.ts`，仅手测（见 Slice D）。

---

## 3. 执行切片（A→B→C→D→E）

> 每片独立可发、独立验收、独立浏览器证据。顺序理由：A 先行使 B/C 有断言可证；trace（唯一真·不可达 bug：sticky 陷阱）先于 workspace-home / landing（窄屏裁剪）。

### Slice A — 测试机制升级（`check-viewport-fit.ts` per-viewport 化）

**改动**
1. 新增 320px 宽视口常量（保留或替换现 390px mobile 行——建议**新增 `reflowViewport={width:320,height:900}`**，与现 390 行并存，避免动到既有横滚覆盖）。
2. `checkRouteViewport` 增加 `viewportKind: "desktop" | "reflow"` 分支：
   - desktop：现逻辑 + skeleton anchors（保留 §2.A）。
   - reflow(320px)：跳过 `documentScrollDeltaY` 断言；执行 `documentScrollDeltaX<=1` + 组件可达检查。
3. 新增 per-route `criticalComponentSelectors: Record<string,string[]>`（结构同 `skeletonAnchorSelectors`），并新增页内 `evaluate` 逻辑：对每个 selector `el.scrollIntoView()` 后判定 rect 是否入视口，收集 `criticalComponentFailures`。
4. `ViewportFitResult` 增 `criticalComponentFailures: string[]` 与对应 `fitsCriticalComponents`；`failures` 过滤纳入。
5. 本片**只交付机制 + 空/就绪的 selector 槽**（workspace-home / trace 条目留到 B/C 填），初值可为已正确的路由（roles/profile/chat/workbench）以自证机制。

**验收**
- 既有桌面断言对全路由仍绿（无回归）。
- 320px 行对已正确路由（roles/profile-build/profile-preview/chat/workbench）绿。
- `pnpm typecheck` 绿；脚本 JSON 输出含新字段。
- 证据：脚本一次完整运行的 JSON（贴 `failures:0`）。

### Slice B — Trace overview 修复（真·不可达 bug）

**前置**：先用浏览器复现 sticky 陷阱——`/workspaces/{id}/trace` 选中“长详情”事件，确认右列底部不可达（design.md §6 要求先复现再改）。

**改动**（`TraceConsoleWorkspaceView.tsx`）
1. 根 `Box`(:81) → `PageScrollShell`，`header` = “Trace Console”标题（`screenLabel="Trace Console"`，`maxWidth={1180}`）。
2. 标题元素加 `data-testid="trace-console-title"`。
3. 三列网格(:122)放入 shell body；网格容器加 `height:{lg:"100%"}; minHeight:0`，`alignItems:"stretch"`（grid 默认 stretch，确认列高被 bound）。
4. `TraceEventDetailPanel`(:335)：**删除** `position:{lg:"sticky"}, top:24`；改为其外层用 `ScrollFillPane fillMode="height"`（非 sticky）包裹 → `height:{lg:"100%"} minHeight:0 overflowY:{lg:"auto"}`，过高详情在列内滚。
5. 中间 timeline 列同样用 `ScrollFillPane fillMode="height"`（已折叠为单条 + Expand 对话框，只需列内滚兜底）。左侧 196px mini-rail 视高度决定是否需要。
6. `check-viewport-fit.ts`：`skeletonAnchorSelectors.trace = ["[data-testid='trace-console-title']"]`；`criticalComponentSelectors.trace = [详情列根 testid, timeline 列根 testid]`（给这两列容器加 testid）。

**验收**
- 浏览器：选中长详情事件，右列可滚到底（sticky 陷阱消除）；截图前后对比。
- 桌面：`documentScrollDeltaY<=1` + `trace-console-title` 首屏可见；`MAIN_SCROLL=1` 下 `mainScrollDeltaY<=1`。
- 320px：无横滚 + 详情/timeline 列可滚入视口。
- 默认 harness 绿 + 手动 `MAIN_SCROLL=1` 跑一次绿（贴 JSON）。

### Slice C — Workspace-home 修复

**改动**（`WorkspaceControlPage.tsx` ready-state）
1. 外层 `Box`(:182-185) → `PageScrollShell`，`header` = 标题行（`state.summary.workspace.displayName` 的 h1 + 元信息条），`screenLabel="Workspace Home"`。
2. 标题 h1 加 `data-testid="workspace-home-title"`。
3. **桌面收缩装饰 hero**(:217-231)：`OrbitalWorkspaceMark` 区块在 `md+` 降高/改行内小图（目标：模块网格首行在 1280×800 首屏可见）；`xs` 保持原样。具体收缩量以“1280×800 模块首行入视口”为准，实施时截图校准。
4. 模块网格(:233-242) + `WorkspaceHomeActivityPanel`(:244) 放入 `ScrollFillPane fillMode="flex"`（`lg` 填满 body 内滚；`xs` 回文档流）。模块网格容器加 `data-testid="workspace-home-module-grid"`。
5. `check-viewport-fit.ts`：`skeletonAnchorSelectors["workspace-home"] = ["[data-testid='workspace-home-title']", "[data-testid='workspace-home-module-grid']"]`（anchor=标题 + 模块网格首行，D4）；`criticalComponentSelectors["workspace-home"] = [模块网格 testid, 活动面板 testid]`。

**验收**
- 桌面 1280×800：标题 + 模块网格首行首屏可见（`fitsSkeletonAnchors` 绿），满足 §2.1.1“主行动首屏可见”。
- 桌面：`documentScrollDeltaY<=1`；`MAIN_SCROLL=1` 下 `mainScrollDeltaY<=1`。
- 320px：无横滚 + 模块网格与活动面板可滚入视口（多模块 + 长活动全可达）。
- 默认 harness 绿 + 手动 `MAIN_SCROLL=1` 绿。

### Slice D — Landing 修复

**改动**（`LandingAuthFacadePage.tsx` 根 `Box` :160-169）
1. `minHeight:"100vh"` → `height:"100vh"` + `"@supports (height:100dvh)":{ height:"100dvh" }`。
2. 新增 `overflowY:"auto"`（根元素自成滚动容器）；保留 `overflowX:"hidden"`。
3. `LandingBackdrop`(:340) 的 `position:fixed` 保持不动（背景钉住不随内容滚）。

**验收（仅手测截图，无自动化，D6）**
- 1440×900 / 1280×800 / 320px 三档：页面可纵向滚到底，尾部 feature 卡片(:290-309)完全可达；无横向滚动条；星空背景钉住。
- 三档截图入档 `docs/logs/tasks/overflow-reflow-0707/`。
- **在最终报告显式声明**：landing 无自动化覆盖（既有盲区），证据为手测截图（呼应 CLAUDE.md 浏览器测试政策的“跳过须说明理由 + 兜底证据”）。

### Slice E — 核心文档硬化（防复发，非新决策）

1. `docs/core/architecture/frontend_v1.md` 增一段“固定视口容器不变量”：
   - 文档永不滚动；每个长页用 `PageScrollShell` + 内层 pane 把溢出导入内部（reflow-safe）。
   - 禁止 `height:100%;overflow:hidden` 自裁却不给内层滚动；禁止裸 `position:sticky` 高列。
   - 主行动靠固定 header 常驻，**不靠禁止滚动**。
   - landing 是唯一无 shell 的例外，须自成滚动容器（`height:100dvh + overflowY:auto`）。
   - 验收从“文档永不滚”的否定式，改述为“桌面文档不滚 + 主 anchor 首屏可见 **且** 320px 回流合规（无横滚 + 组件可达）”的 per-viewport 肯定式契约。
2. `docs/core/decisions/README §3` 增一条：landing 例外 + “PageScrollShell 优先于整页 `<main>` 滚” + 建议 `PERSONA_CHECK_MAIN_SCROLL=1` 设为 CI 默认（列为后续项，见 §5）。

**验收**：两文档改动入库；与本 PRD 术语一致（per-viewport、reflow、PageScrollShell）。

---

## 4. 全局校验（每 slice 收尾，呼应 CLAUDE.md “No mock final-chain gate”）

- `rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy"` 扫本片实现文件，解释任何 test-only 边界 mock。
- `pnpm typecheck`、`pnpm test`、`pnpm lint`、`git diff --check`。
- UI 片（B/C/D）：浏览器验证是 DoD 的一部分（Playwright 脚本 for B/C；手测截图 for D）。
- 涉及模块 README（`apps/web/src/shell`、`apps/web/scripts` 若清单变化）按 CLAUDE.md “Module README Discipline” 同步。
- 无新增自由文本输入、无 API/契约/worker 变更 → 不触 Postman / 测试政策自由输入条款。

---

## 5. 后续项（明确不在本任务 slice 内，D3/D6）

1. **`PERSONA_CHECK_MAIN_SCROLL=1` 翻为 CI 默认 + 全站核查**：已知 workbench / chat 自带内部 height-cap 滚动（`workbench-catalog-scroll` / `chat-contact-scroll`，`overflowY:auto`），大概率已过；但翻默认前须对全部路由跑一遍 `MAIN_SCROLL=1` 确认无“仅默认配置绿”的页面暴露。单开任务。
2. **Landing 自动化覆盖**：现为盲区。后续补 `check-landing-scroll.ts`（320/桌面：无横滚 + 尾卡可达 + 根为滚动容器），或折入 hydration 检查。
3. **a11y / 视觉回归硬化**：axe / Lighthouse 的 1.4.10/1.4.4 自动检查；Playwright 截图 / Percy / Chromatic 固化 320px 回流，避免退回“禁止滚动图省事”。

---

## 6. 风险

- **trace 网格填高的 grid stretch 行为**：CSS grid 列默认 `align-items:stretch`，但若某列内容超行高需确认 `minHeight:0` 已在链路上打通（PageScrollShell body → 网格容器 → ScrollFillPane），否则列不会 bound、内滚失效。实施时逐层核对。
- **workspace-home hero 收缩量**：靠截图校准“模块首行 @1280×800 首屏可见”，非纯代码可断言；收缩过度伤视觉、不足则 anchor fail。以 anchor 断言为硬约束。
- **Landing 盲区**：D6 选择不加自动化，回归风险由手测承担，已在 §5.2 列后续补齐。
- **320px 组件可达检查的假绿**：`scrollIntoView` 后仍需真正判 rect 入视口；若元素被 `overflow:hidden` 祖先裁剪而非滚动接管，rect 可能“看似入视口实则不可见”——实施时对 trace 详情列做一次真人交叉验证。

## 7. Related Sources
- `docs/logs/tasks/overflow-reflow-0707/design.md`（本 PRD 的上游设计）
- `docs/core/architecture/frontend_v1.md`（Slice E 待硬化处）
- `docs/core/decisions/README`（Slice E §3 待增条）
- `apps/web/scripts/check-viewport-fit.ts`（Slice A 改造目标）
- `apps/web/src/shell/{AppShell,PageScrollShell,ScrollFillPane,BoundedScrollPane}.tsx`
- `apps/web/app/globals.css`
- WCAG 2.1 SC 1.4.10 Reflow、SC 1.4.4 Resize Text
