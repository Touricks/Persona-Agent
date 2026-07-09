# 页面溢出 / 视口回流（Reflow）设计方案

Status: 设计提案（未实现）
Date: 2026-07-07
Owner: frontend maintainers
Scope: 三个页面内容超出视口时不可触达的修复（landing、workspace home、trace overview），及其行业问题定义、验收标准、修复方式与测试契约演进
方法说明：修复方案经代码逐点核对 + 设计面板对抗验证（两个独立 agent 试图证伪"溢出修复不破坏 viewport 契约"的承重断言）。验证纠正了两处误判（trace 无根级 cap；PageScrollShell 优于裸 `<main>` 滚动），已并入下文。

---

## 0. 问题定义（工业界怎么定义这个问题）

**这不是一个需要新发明的问题，它在无障碍（a11y）领域有成熟定义：内容回流失败（reflow failure）。**

- **正式标准**：**WCAG 2.1 成功准则 1.4.10 Reflow（AA 级）**。要求内容在**等效 320 CSS 像素宽**下能无损、无需二维滚动地呈现（回流成单列、只沿一个方向滚动）。配套的还有 **1.4.4 Resize Text（AA）**：文本放大到 200% 不得丢失内容或功能。
- **关键换算**：**320 CSS px ≈ 1280px 屏幕放大到 400%**。也就是说——用户 `Ctrl/⌘ +` 放大到 400%、或把窗口拖窄，在 CSS 层面就是把视口缩到 ~320px。**浏览器缩放和小窗口不是边缘情况，它们正是这条标准的标准测试条件。**
- **我们当前契约的定性**："不许滚动 + `overflow:hidden` 钉死一屏"这套做法，用行业话说就是一个 **reflow failure**；其症状名为**缩放/改尺寸时的内容裁剪（clipping）/ 内容与功能丢失（loss of content and functionality on zoom-resize）**。一个钉死一屏、`overflow:hidden` 的布局在 400% 缩放下裁掉内容、组件不可达，即教科书式 1.4.10 不合规。

**同源反模式的行业术语（便于检索）**：
- **"the fold" / "above the fold"（首屏/折叠线）**——"所有东西必须在首屏、不用滚"这套设计哲学的名字，源自报纸对折线。交互设计里早被 NN/g、Luke Wroblewski 等判为**已证伪的隐喻**：视口内在可变（缩放、窗口、设备、浏览器 chrome、系统字号），用户会滚动，折叠线不是硬边界。
- **"100vh trap / viewport-height trap（视口高度陷阱）"**——把布局钉死到 `100vh` 类视口单位再叠 `overflow:hidden` 的反模式统称。

### 0.1 概念根因：把"意图"和"实现"焊在了一起

团队最初的决策——"用户主交互流程不该让用户滚动才能看到"——**意图正确**，它的行业名字是**信息层级 / 渐进式披露（progressive disclosure）**与**主行动优先（primary action prioritization）**。

错在**实现**：把该意图落成了 `overflow:hidden` 的硬性视口锁，等于把两件不该耦合的事焊在一起——
1. "首屏优先展示主行动"（好，该做）；
2. "禁止视口在任何情况下需要滚动"（坏，一缩放就违反 reflow）。

**滚动是溢出的自然泄压阀；禁掉它是在跟介质的内在可变性对抗。** 主行动的可达性才是要保证的目标——用 sticky 常驻保证它，而不是用禁止滚动。禁止滚动本身就是被 1.4.10 判为失败的那个反模式。

---

## 1. 现状根因（同一契约的三种违反方式）

根因是 `globals.css` 把文档层滚动焊死（`html,body { overflow:hidden }`）——任何超出视口的内容**必须**由某内层容器 `overflowY:auto` 接住，否则被裁且不可触达。`AppShell` 的 `<main data-testid="app-shell-scroll-root">` 本是 `overflowY:auto` 的滚动根；三页各自没把溢出正确导入内层滚动容器：

| 页面 | 是否在 AppShell | 机制 |
|---|---|---|
| **landing** | 否（无 AppShell） | 根 `Box` `minHeight:"100vh", overflowX:"hidden"`；在 `body{overflow:hidden}` 下超首屏内容被裁、无滚动条、无 `<main>` 接管 |
| **workspace home** | 是 | ready-state 外层 `Box`（约 L185）`{height:"100%", minHeight:0, overflow:"hidden"}`——在**所有断点**裁掉 `flexShrink:0` 子块（模块网格 + 活动面板），无内层滚动 |
| **trace overview** | 是 | 根 `Box` 仅 `maxWidth:1180`，**无** `height:100%`/`overflow:hidden` cap；真因是右列 `TraceEventDetailPanel`（L335）是**裸 `position:{lg:"sticky"}, top:24`** 高列——详情比视口高时 sticky 钉住顶部、底部不可达（sticky 元素自身溢出无法滚入视野），且三列网格无内部 bounded 滚动 |

> **验证纠正**：trace **不是**"根级 cap 裁剪"（早前误判），根 `Box` 只有 `maxWidth`；trace 桌面 `documentScrollDeltaY` 本已过。其真实缺陷是裸 sticky 详情列 + 列无内部滚动。三页同一契约、三种触发。

---

## 2. 验收标准

**把断言从"否定式禁令"改成"肯定式意图 + 回流合规"——这是本方案的核心，也是行业做法。**

### 2.1 功能验收（用户可达性）

1. **主行动首屏可见**：在目标桌面断点（1440×900、1280×800）下，各页的**主行动 / 关键 skeleton anchor 在首屏可见**，无需滚动即可看到（编码"别让用户找主行动"的原始意图）。
2. **回流合规（承重）**：在**回流阈值**下——视口宽 **320 CSS px**、以及 **400% 浏览器缩放**——三页内容**无裁剪、只需单向（纵向）滚动、所有交互组件可达**（编码 WCAG 1.4.10）。
3. **缩放/改尺寸不丢组件**：文本放大到 200%（1.4.4）、窗口任意拖拽缩放过程中，无 UI 组件进入不可达状态。
4. **具体页面**：
   - landing：全高内容可纵向滚动到底（页脚/末尾 feature 卡可达）。
   - workspace home：模块网格 + Recent activity 在小视口下可滚动可达。
   - trace：选中"长详情"事件时，右侧详情列可滚动到底（sticky 陷阱消除）。

### 2.2 测试契约演进（`check-viewport-fit.ts` 改造）

- **移除否定式禁令**：现有桌面 `documentScrollDeltaY<=1` 的"文档永不纵向滚"禁令，替换为**回流断言**："在 320px 宽 / 400% 缩放下，内容无裁剪、只单向可滚、per-route 关键组件可达"。
- **保留 + 强化肯定式断言**：per-route skeleton anchor 在目标断点首屏可见（现有机制方向正确，保留）。为 `workspace-home`/`trace` 补上它们缺失的 skeleton anchor 条目（当前 `skeletonAnchorSelectors` 无这两页 → anchor 断言对它们真空为真）。
- **`PERSONA_CHECK_MAIN_SCROLL=1` 设为 CI 默认**：强制"`<main>` 也不滚"。这使"裸让 `<main>` 整页滚"这类**仅默认配置绿**的写法不再蒙混——只有"固定 header + 内层 pane 滚动"（PageScrollShell 模式）能过（见 §3）。
- **纳入 landing**：landing 当前既不在 `check-viewport-fit`（无 `<main>`、不在路由表）也不在 `check-hydration`（只测 `/workbench`），是既有测试盲区。需给它加独立的滚动/回流浏览器检查。
- **自动化 a11y**：可加 axe / Lighthouse 的 1.4.10/1.4.4 检查作为回流合规的自动化网。

---

## 3. 修复方式

### 3.1 统一原则（也是要写进 core 的容器规则）

**每个长页用 `PageScrollShell`（固定 header）+ `ScrollFillPane`/`BoundedScrollPane`（内部滚动区）把自己的溢出导入内层 pane——文档不滚、`<main>` 也不滚（内层 pane 滚）。** 这正是"reflow + 滚动泄压 + 主行动靠固定 header 常驻"的具体实现：固定 header = sticky 主行动区，内层 pane = 单向回流滚动。

- **禁止**页面用 `height:100%;overflow:hidden` 自裁却不给内层滚动。
- **禁止**裸 `position:sticky` 高列（比视口高时底部不可达）。

**为何选 PageScrollShell 而非"裸 cap 移除让 `<main>` 滚"**（对抗验证的关键升级）：裸让 `<main>` 滚只在**默认 harness** 下过（`PERSONA_CHECK_MAIN_SCROLL` 未设时 `fitsMainY` 恒真）；一旦设 `PERSONA_CHECK_MAIN_SCROLL=1`，`mainScrollDeltaY>1` 直接 fail。PageScrollShell 模式（固定 header 撑满 main + 内层 ScrollFillPane 滚动、`<main>` 自身不滚）**两种配置都过**，且与 Roles/Profile/Trace-detail 现有正常页一致。裸 cap 移除仅作"最小改动"退路。

> **锚点安全注意**："裸让 `<main>`/文档滚"只对**无 skeleton anchor 的页**（workspace-home、trace）在默认 harness 下安全；对有 anchor 的页（roles/profile-build/profile-preview/chat/workbench）会把 section 标题挤出首屏、fail `fitsSkeletonAnchors`——它们**故意**用 PageScrollShell 保标题在首屏、只滚内层 pane。因此统一规范 = 所有长页 PageScrollShell + 内层 pane。

### 3.2 逐页精确修复

**① Landing（`LandingAuthFacadePage.tsx`，无 AppShell）**
- 关键坑：只把 `minHeight:"100vh"` 改别的没用——`body{overflow:hidden}` 下根元素**必须自成滚动容器**。
- 精确修复：根 `Box` → `height:"100vh"`（加 `"@supports (height:100dvh)": { height:"100dvh" }`）**且** `overflowY:"auto"`，保留 `overflowX:"hidden"`。`position:fixed` 星空背景保持钉住。
- 契约：landing 不在任何 harness → 无回归网；`overflowX:hidden` 已在，`documentScrollDeltaX` 无风险；**须补 landing 专门的滚动/回流浏览器检查**。

**② Workspace Home（`WorkspaceControlPage.tsx`，在 AppShell 内）**
- 推荐（gate-robust）：改用 `PageScrollShell`——标题/面包屑作固定 header，模块网格 + Recent activity 放进 `ScrollFillPane`（`lg` 填满 main 内部滚，`xs` 回文档流）。
- 最小退路（仅默认 harness 绿）：外层 `Box`（约 L185）去掉 `height:"100%"`、`minHeight:0`、`overflow:"hidden"`，保留 `display/flexDirection/maxWidth` → `<main>` 接管滚动。
- 契约：该路由需补 skeleton anchor；桌面 `documentScrollDeltaY~0`；推荐 PageScrollShell 以兼容 `PERSONA_CHECK_MAIN_SCROLL=1`。

**③ Trace Overview（`TraceConsoleWorkspaceView.tsx`，在 AppShell 内）**
- 真因是裸 sticky 详情列，非根级 cap（"移除 cap"对 trace 是 no-op）。
- 精确修复：改用 `PageScrollShell`（"Trace Console" 标题作固定 header）+ 三列网格放进 `ScrollFillPane`；右侧详情列用 `ScrollFillPane` 的 `sticky` 模式或 `BoundedScrollPane`（`maxHeight` 到视口），让**过高详情在列内滚动**而非被 sticky 裁掉。中间 timeline 已折叠为单条 + Expand 对话框。
- 实现前提：先浏览器复现确认触发态（选中长详情事件）再改，避免只按假设改。

---

## 4. 测试与证据（实现时）

- `check-viewport-fit.ts` 按 §2.2 改造后必过；**加跑 `PERSONA_CHECK_MAIN_SCROLL=1`** 证明 PageScrollShell 方案在严格模式也过。
- 三页在 1440×900、1280×800、**320px 宽、400% 缩放**下手测/截图证明"超长内容单向可滚、组件全可达、无裁剪"（尤其 trace 长详情、workspace home 多模块+长活动、landing 全高）。
- landing 补一条独立滚动/回流浏览器检查（既有盲区）。
- 无新增自由文本输入、无 API/契约/worker 变更 → 不触测试政策、无 Postman。

## 5. 架构归属（呼应设计文档结论）

**溢出修复基本不进 core——它是既有"固定视口容器"契约内的 bug 修复**（契约已存在于 `frontend_v1.md` 散文 + `check-viewport-fit.ts` + 三原语），实现计划留本目录。两处轻量入 core（防复发，非新决策）：

1. **`frontend_v1.md` 补一段把容器不变量显式化**：把它从"只活在测试脚本 + 散落 sx"提升为成文规则——"文档永不滚动；每个长页用 PageScrollShell + 内层 pane 把溢出导入内部（reflow-safe）；禁止 `height:100%;overflow:hidden` 自裁不给滚动；禁止裸 sticky 高列；主行动靠固定 header 常驻，不靠禁止滚动；landing 是唯一无 shell 的例外，须自成滚动容器"。同时把验收从"文档永不滚"的否定式禁令改述为"回流合规（WCAG 1.4.10）+ 主锚点首屏可见"的肯定式契约。
2. **`decisions/README §3` 加一条**：landing 例外 + "PageScrollShell 优先于整页 main 滚" + 建议 `PERSONA_CHECK_MAIN_SCROLL=1` 设为 CI 默认。

## 6. 遗留 / 风险

- trace 真实根因是 sticky 详情列——实现前应先浏览器复现确认触发态再改。
- landing 双 harness 均无覆盖，是既有测试盲区，本轮应补上。
- 把 `PERSONA_CHECK_MAIN_SCROLL=1` 设 CI 默认会让若干"仅默认配置绿"的既有页面（若有）暴露——需一并核查全站，而非只改三页。
- 回流阈值（320px/400%）的手测建议长期用视觉回归（Playwright 截图 / Percy / Chromatic）+ axe/Lighthouse a11y 审计固化，避免再退回"禁止滚动图省事"的老路。

## 7. Related Sources

- `docs/logs/tasks/2026-07-07-ui-i18n-and-overflow-scroll-design.md`（来源设计文档，溢出半部）
- `docs/core/architecture/frontend_v1.md`（容器不变量待硬化处）
- `apps/web/scripts/check-viewport-fit.ts`（待改造的测试契约）
- `apps/web/app/globals.css`（`html,body{overflow:hidden}` 根锁）
- `apps/web/src/shell/{AppShell,PageScrollShell,ScrollFillPane,BoundedScrollPane}.tsx`（滚动根与三原语）
- WCAG 2.1 SC 1.4.10 Reflow、SC 1.4.4 Resize Text
