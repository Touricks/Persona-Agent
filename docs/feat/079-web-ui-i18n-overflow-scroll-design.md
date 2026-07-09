---
type: feat
scope: web
layers: [web, product]
status: planned
date: 2026-07-07
---

# UI 微调设计方案：双语切换器 + 页面溢出可滚动

Status: 设计提案（未实现）
Date: 2026-07-07
Owner: frontend maintainers
Scope: 两项 UI 变更 —— (A) 登陆/Workbench/Workspace 页的中英双语切换器（i18next 迁移）；(B) 三个页面内容超出视口时可触达（landing、workspace home、trace overview）
方法说明：结论经代码逐点核对 + 设计面板对抗验证（两项承重技术断言各由独立 agent 试图证伪）。验证纠正的两处误判已并入下文（trace 无根级 cap；PageScrollShell 优于裸 cap 移除）。

---

## 0. 摘要与"是否进 core/architecture"结论（用户明确问的先答）

| 任务 | 本质 | 是否进 core/architecture | 落点 |
|---|---|---|---|
| **A. i18n 双语** | 引入横切的本地化层（新依赖 + SSR/hydration 契约 + "所有文案走 `t()`"规则），并正规化已经失控的"英文 UI"隐性约定 | **是（决策层进 core）** | 决策进 `decisions/README §3` 一条 + 新增 techstack 标准 `architecture/techstack/15-i18n-localization.md`（或并入 `frontend_v1.md §2.x`）；逐文件迁移计划进本目录（`docs/logs/tasks/`） |
| **B. 溢出可滚动** | **既有"固定视口容器"契约内的 bug 修复**，用现成三原语（PageScrollShell/ScrollFillPane/BoundedScrollPane），非新架构 | **基本否** | 实现计划进本目录；只需给 `frontend_v1.md` 补一段把"容器不变量"显式化 + `decisions/README §3` 补一条 landing 例外与容器规则（防复发） |

一句话：**A 的"决策"该进 core，A 的"实现"进 logs；B 整体是实现任务，只顺手把一个一直只活在测试脚本里的隐性不变量写进 core 文档。**

理由细节见 §4。

---

## 背景事实（经核对，作为方案地基）

- 无任何 i18n 基础设施：`apps/web/package.json` 无 i18next/react-i18next/next-intl。文案 100% 内联 JSX 字面量 + 少量模块级 const 数组，约 21 个渲染组件。无 `t()`/message-id 间接层。
- **"英文 UI"约定已失控**：2026-07-03 的 UI-finetune（`docs/logs/issues/UI-finetune-0703/report.md`）曾声明 UI 英文化并清空 CJK，但中文已渗回：`transfer/`（6 文件、最重，TransferImportPage ~47 行）、`chat/PersonaChatPage`（~23）、`roles/CreatePersonDialog`（~15）、`profile/ProfilePreviewPage`（~13），外加 `WorkbenchLandingPage`/`RoleRegistryPage` 各一处零散串。当前是**英文底 + 中文孤岛**的混合态——这正是需要一个成体系 i18n 方案的直接动因。
- `providers.tsx` 已是 `"use client"` provider 边界；`layout.tsx` 是同步 server 组件，渲染 `<html lang="en" suppressHydrationWarning>`，不读 cookie。
- 应用极度客户端组件化：23 个 `app/*/page.tsx` 全是薄 server 包装（只 await params 挂 client 组件，近零文案），真正文案在 24 个 `"use client"` 组件里。
- 容器契约：`globals.css` 锁 `html,body { overflow:hidden }`——**文档层永不滚动**；`AppShell` 的 `<main data-testid="app-shell-scroll-root">` 是 `overflowY:auto` 的滚动根；三原语（PageScrollShell/ScrollFillPane/BoundedScrollPane）已在 Roles/ProfileBuild/ProfilePreview/Trace-detail 正常工作。
- 强制契约脚本 `check-viewport-fit.ts`：`documentScrollDeltaX<=1`（全视口，硬）；`documentScrollDeltaY<=1`（仅桌面）；`mainScrollDeltaY<=1` 仅当 `PERSONA_CHECK_MAIN_SCROLL=1`（默认关）；per-route skeleton anchor 必须在桌面视口内。**`workspace-home` 与 `trace` 在路由表里但无 skeleton anchor 条目**（`skeletonAnchorSelectors[label] ?? []` → 空 → 该断言对这两页真空为真）；**`/landing` 完全不在路由表、也无 `<main>`，两个 harness（viewport-fit 与 hydration）都不覆盖它**。

---

## Part A — 双语切换器（i18next 迁移）

### A.1 选型：react-i18next（不是 next-intl）

**结论：`i18next` + `react-i18next`，在 `providers.tsx` 客户端注入 `I18nextProvider`。**

理由：本应用几乎所有文案都在 `"use client"` 组件里，server `page.tsx` 只是薄包装。next-intl 的核心价值是 RSC（服务端组件）里的翻译与按 locale 的路由分段（`/[locale]/...`），本仓库两者都用不上——引入它反而要么改造 23 个 page 包装成 locale 段路由，要么绕开它的 server 能力。react-i18next 在纯客户端场景更轻、迁移面更小、和现有 `providers.tsx` 边界天然契合。

不采用 `next-intl` / `/[locale]` 路由分段：会把所有路由改成 `/[locale]/workspaces/...`，牵动中间件、proxy、深链、`AppShell` 的 href 构造，成本远超收益，且与"仅三个界面要切换器"的诉求不成比例。

### A.2 SSR / hydration 契约（承重项——必须做对）

严格的 `check-hydration.ts` 要求 server 与 client 首帧渲染同一语言，否则 React 报 hydration mismatch 直接 fail。**天真做法（server 恒 `en`，client 读 localStorage 后重渲染成中文）在中文用户首帧必然 mismatch。**

正确配方：
1. **语言持久化用 cookie**（`pm_lang=en|zh`），不用（不只用）localStorage——cookie 能被 server 组件读到。
2. `layout.tsx`（server 组件）用 `next/headers` 的 `cookies()` 读 `pm_lang`，据此设 `<html lang>` 并把初始语言传给 `AppProviders`。
3. `providers.tsx` 用该初始语言**同步**初始化一个 i18next 实例（资源内联打包、**不用** Suspense/异步 backend），保证 server 与 client 首帧同语言 → 零 mismatch。
4. 切换器写 cookie + `i18n.changeLanguage()` + 更新 `document.documentElement.lang`；下次导航/刷新时 server 已一致。

**已知代价（诚实记录）**：`layout.tsx` 里调 `cookies()` 会让根 layout 转为 dynamic rendering（放弃根级静态化）。对本应用可接受——它本就是登录态、per-workspace 的动态壳，`proxy.ts` 已按 cookie 做重定向；没有真正静态可缓存的公开页面（landing 也走 auth facade）。若要保留静态化，可退而用 `suppressHydrationWarning` + 首帧英文 + 客户端切换（放弃"首帧即目标语言"），但会有一帧英文闪烁，不推荐。

> 注：i18n 的 hydration 配方（cookie→server→initialLanguage、无 Suspense、资源内联）属于本轮**未完成对抗验证**的项（设计面板该 agent 因 schema 重试未产出）。上面是逐文件核对后的自证方案；实现时须以 `check-hydration.ts` 实跑为准，并把 landing 纳入 hydration 覆盖（见 A.5 测试缺口）。

### A.3 切换器挂载点（用户要求的三处 + 全局一致）

- **Workbench / Workspace（有 AppShell）**：切换器组件挂在 `AppShell` 的 `ShellAccountFooter`（桌面侧栏底部账户区，紧邻头像/邮箱/登出）。这覆盖 workbench catalog 域与 workspace 域两种 AppShell scope（catalog 域也可复用 `CatalogHeaderBar` 登出按钮旁）。移动端放 `MobileWorkspaceNav` 顶栏。
- **Landing（无 AppShell）**：挂在 `LandingAuthFacadePage` 自有 header 的 `Stack`（Sign In/Sign Up 按钮旁，约 L173-197）。
- 组件本身是一个共享的 `LanguageSwitcher`（EN/中 两态 toggle 或下拉），`"use client"`，读写 cookie + `i18n.changeLanguage`。全站同一个组件，三处复用。

### A.4 key 架构与迁移顺序

- **按模块命名空间**：`common`（按钮/通用词）、`landing`、`workbench`、`workspace`、`transfer`、`chat`、`roles`、`profile`、`trace`。key 用语义化点分（`transfer.import.step.upload`），不用英文原文做 key（便于中英都是"翻译值"，避免英文改动即 key 漂移）。
- **资源就近打包**：`apps/web/src/i18n/locales/{en,zh}/{namespace}.json`，构建期内联（不走网络懒加载，保证 SSR 同步）。
- **迁移顺序（增量、每步可独立通过静态门）**：
  1. **地基**：装依赖、`i18n/config.ts`、`I18nextProvider` 注入、`layout.tsx` cookie 读取、`LanguageSwitcher` 组件、三处挂载。此时全站仍是硬编码文案，切换器可切但无内容响应——先让基础设施落地。
  2. **中文孤岛优先**（把已经失控的混合态收敛成体系）：`transfer/`（6 文件，最大且天然双语——它已有中文源，英文版可从 git 历史/0703 报告恢复）→ `chat` → `roles` → `profile` 的中文串抽成 `t()` 双语 key。这一步直接消除"英文底+中文岛"的不一致。
  3. **英文主体**：landing、workbench、workspace home、trace、import 等英文界面抽 key，补中文翻译值。
  4. **收尾**：`sanitizeFilename` 等纯逻辑串不动；日期/数字本地化范围（见 A.5）单独评估。
- 每步只动一个模块的文案 + 对应 `.test.tsx` 断言（现有测试直接断言中文串，如 `创建人物`/`段序`——迁移该模块时同步改为断言 `t()` 输出或 key）。

### A.5 i18n 开放问题 / 缺口（实现前需定）

- **日期/数字本地化范围**：现用 `Intl.DateTimeFormat("en-US")`（workspace home、trace）。是否随语言切 `zh-CN` 格式？建议 v1 **不切**（保持 en-US，避免 hydration 里的 locale 日期陷阱——`screen-to-contract-matrix.md` 已警示"no locale dates"），只切文案；日期本地化留作后续。
- **测试覆盖缺口**：landing 既不在 `check-viewport-fit` 也不在 `check-hydration`（两者都只测 `/workbench`）。加了 cookie-SSR i18n 后，**必须新增 landing 的 hydration 检查**（否则 landing 的语言切换 hydration 无回归网）。
- **防复发（见 §4 与 Part B 共用）**：可选加 `apps/web/**/*.tsx` 的 ESLint 作用域规则（`react/jsx-no-literals` 或自定义）挡新硬编码 UI 字面量。当前 `eslint.config.mjs` 是 flat config，加一个 scoped override 可行；但该规则噪声大（会命中大量非文案字面量），建议**先以 CI 里一个 `rg` CJK 扫描 + 评审纪律**兜底，`jsx-no-literals` 作为后续可选强化。

---

## Part B — 页面溢出可滚动（三页）

### B.1 根因与统一原则

根因是同一个契约的三种违反方式：`globals.css` 把文档层滚动焊死（`html,body{overflow:hidden}`），任何超出视口的内容**必须**由某个内层容器 `overflowY:auto` 接住，否则被裁且不可触达。三页各自没把溢出正确导入内层滚动容器。

**统一修复原则（也是要写进 core 的规则）**：每个页面用 `PageScrollShell`（固定 header）+ `ScrollFillPane`/`BoundedScrollPane`（内部滚动区）把自己的溢出导入**内部 pane**——文档不滚、理想情况下 `<main>` 也不滚（内部 pane 滚）。**禁止**页面用 `height:100%;overflow:hidden` 自裁却不给内层滚动；**禁止**裸 `position:sticky` 高列（sticky 元素比视口高时底部不可达）。

**为何选 PageScrollShell 而非"裸 cap 移除让 `<main>` 滚"**（对抗验证的关键纠正）：裸让 `<main>` 滚只在**默认 harness**下过（`PERSONA_CHECK_MAIN_SCROLL` 未设时 `fitsMainY` 恒真）；一旦有 gate 设 `PERSONA_CHECK_MAIN_SCROLL=1`，`mainScrollDeltaY>1` 直接 fail。PageScrollShell 模式（固定 header 撑满 main + 内层 ScrollFillPane 滚动，`<main>` 自身不滚）在**两种配置都过**，且与 Roles/Profile/Trace-detail 现有正常页一致。因此推荐 PageScrollShell，裸 cap 移除仅作"最小改动"退路。

### B.2 逐页修复（含精确 sx）

**① Landing（`LandingAuthFacadePage.tsx`，无 AppShell）**
- 现状：根 `Box` `minHeight:"100vh", overflowX:"hidden"`；在 `body{overflow:hidden}` 下，超出首屏内容被裁、无滚动条。
- 关键坑（验证纠正）：**只把 `minHeight:"100vh"` 改成别的没用**——在 `body{overflow:hidden}` 下根元素自身必须成为滚动容器。
- 精确修复：根 `Box` → `height:"100vh"`（加 `"@supports (height:100dvh)": { height:"100dvh" }`）**且** `overflowY:"auto"`，保留 `overflowX:"hidden"`。`position:fixed` 的星空背景保持钉住。
- 契约影响：landing 不在任何 harness → 无回归网。`overflowX:hidden` 已在，`documentScrollDeltaX` 无风险。**须补一个 landing 专门的浏览器检查**（滚动可达 + hydration）。

**② Workspace Home（`WorkspaceControlPage.tsx`，在 AppShell 内）**
- 现状：ready-state 外层 `Box`（约 L185）`{ display:"flex", flexDirection:"column", height:"100%", maxWidth:1180, minHeight:0, overflow:"hidden" }`——`overflow:hidden` 在**所有断点**裁掉 `flexShrink:0` 的子块（模块网格 + 活动面板），无内层滚动。
- 推荐修复（gate-robust）：改用 `PageScrollShell`——标题/面包屑作固定 header，模块网格 + Recent activity 放进 `ScrollFillPane`（`lg` 填满 main 并内部滚，`xs` 回文档流）。
- 最小退路（默认 harness 下绿）：外层 `Box` 去掉 `height:"100%"`、`minHeight:0`、`overflow:"hidden"`，保留 `display/flexDirection/maxWidth` → 内容自然增高、`<main>` 接管滚动。
- 契约：该路由无 skeleton anchor → 不会触发 anchor 断言；桌面 `documentScrollDeltaY~0`（内容在 main 里滚）。推荐 PageScrollShell 以兼容 `PERSONA_CHECK_MAIN_SCROLL=1`。

**③ Trace Overview（`TraceConsoleWorkspaceView.tsx`，在 AppShell 内）**
- **验证纠正的误判**：此页**没有** `height:100%`/`overflow:hidden` 根级 cap（根 `Box` 仅 `maxWidth:1180`）。"移除 cap"对 trace 是 no-op。
- **真实根因**：右列 `TraceEventDetailPanel`（L335）是 `position:{ lg:"sticky" }, top:24, alignSelf:"start"` 的**裸 sticky 列**——当所选事件详情比视口高时，sticky 把顶部钉住、底部不可达（sticky 元素自身的溢出无法滚入视野）；且三列网格无内部 bounded 滚动。
- 精确修复：改用 `PageScrollShell`（"Trace Console" 标题作固定 header）+ 三列网格放进 `ScrollFillPane`；右侧详情列用 `ScrollFillPane` 的 `sticky` 模式或 `BoundedScrollPane`（`maxHeight` 到视口），让**过高的详情在列内滚动**而非被 sticky 裁掉。中间 timeline 列本已折叠为单条 + Expand 对话框，主要修的是详情列的 sticky 陷阱与列内滚动。
- 契约：trace 路由亦无 skeleton anchor；桌面 `documentScrollDeltaY` 本已过（内容在 main 流）；改造是**加内部滚动**（additive），非移除 cap。

### B.3 契约与规则（要写进 core 的部分）

- **canonical 规则**："让 `<main>`/文档滚"仅对**无 skeleton anchor 的页**（workspace-home、trace）在**默认 harness**下安全；对有 anchor 的页（roles/profile-build/profile-preview/chat/workbench）会把 section 标题挤出首屏、fail `fitsSkeletonAnchors`——它们**故意**用 PageScrollShell 保标题在首屏、只滚内层 pane。因此**统一规范 = 所有长页用 PageScrollShell + 内层 pane**，不靠文档/main 整页滚。
- **建议扩测**：把 `PERSONA_CHECK_MAIN_SCROLL=1` 作为 CI 默认（强制"main 也不滚"），使裸 cap-移除这类"仅默认配置绿"的写法不再蒙混过关；给 `check-viewport-fit` 增补 landing（需要它先有可测的滚动根）。

---

## 4. 架构归属：详论（用户核心问题）

判断标尺（本仓库既有惯例）：`decisions/README §3` 明确了轻量决策层——"先记于此、无独立 ADR，若被争议再升格"（先例：collapse-to-newest 模式、15 字工作区名上限）。据此：

**A. i18n —— 决策进 core，实现进 logs。**
- 引入本地化层是**横切、持久**的标准：此后所有新文案必须走 `t()`；有 canonical 的 key 结构、默认语言、持久化与 hydration 契约。它还**替换了一个从未入 core 的隐性约定**（"英文 UI"），而那个约定已经悄悄失效（中文渗回）。没有成文标准，同样的漂移会再发生。
- 具体：`decisions/README §3` 加一条（"UI 采用 react-i18next；EN 默认 + 中文；cookie 持久化 + server 组件读 cookie 设 `<html lang>` 保 hydration；所有 UI 文案走 `t()`"）；新增 `architecture/techstack/15-i18n-localization.md`（或并入 `frontend_v1.md`）记选型/契约/key 规范。逐文件迁移计划留本文件（logs）。
- 这是"会被反复引用、且一旦不成文就复发"的东西 → 该进 core。

**B. 溢出可滚动 —— 基本不进 core（是 bug 修复），但顺手硬化一个既有不变量。**
- "固定视口容器"契约**已经存在**（`frontend_v1.md` 散文 + `check-viewport-fit.ts` + 三原语）。三页只是没正确套用。修它是实现工作 → 本文件（logs）。**不需要新架构文档。**
- 两处轻量入 core（防复发，非新决策）：
  1. `frontend_v1.md` 补一段把不变量**显式化**："文档永不滚动；每个长页用 PageScrollShell + 内层 pane 把溢出导入内部；禁止 `height:100%;overflow:hidden` 自裁不给滚动；禁止裸 sticky 高列；landing 是唯一无 shell 的例外，须自成滚动容器。" 这是文档硬化，不是新裁决。
  2. `decisions/README §3` 加一条 landing 例外与"PageScrollShell 优先于整页 main 滚"的规则（顺带记 `PERSONA_CHECK_MAIN_SCROLL` 建议默认开）。

**一句话归属**：i18n 的决策层值得进 core（techstack 标准 + §3 一条）；溢出修复是实现任务，只把一个一直只活在测试脚本+散落 sx 里的容器不变量提升为 `frontend_v1.md` 的显式规则 + §3 一条 landing 例外。

---

## 5. 验证策略（实现时）

- 静态门：`pnpm typecheck` / `pnpm test`（迁移每模块同步改其 `.test.tsx` 断言）/ `pnpm lint` / `git diff --check`。
- i18n：`check-hydration.ts` 必过；**新增 landing 的 hydration 检查**；浏览器实测三处切换器 EN↔中 无 mismatch、`<html lang>` 同步、cookie 持久化跨刷新。
- 溢出：`check-viewport-fit.ts` 必过，并**加跑 `PERSONA_CHECK_MAIN_SCROLL=1`** 证明 PageScrollShell 方案在严格模式也过；三页在 1440×900 与窄视口手测"超长内容可滚动可达"（尤其 trace 选中长详情事件、workspace home 多模块+长活动、landing 全高）；**给 landing 补一条 viewport/滚动浏览器检查**。
- 无新增自由文本输入（切换器是 toggle、非文本框）→ 不触测试政策；无 API/契约/worker 变更 → 无 Postman。

## 6. 遗留 / 风险 / 开放问题

- i18n：`layout.tsx` `cookies()` → 根 dynamic rendering（已论证可接受）；日期/数字本地化 v1 暂不做（避 locale 日期 hydration 陷阱）；`jsx-no-literals` 防漂移规则噪声大，v1 用 CI `rg` CJK 扫描 + 评审兜底。
- 溢出：trace 真实根因是 sticky 详情列——实现前应先浏览器复现确认触发态（长详情事件）再改，避免只按假设改；landing 双 harness 均无覆盖，是既有测试盲区，本轮应补上。
- 两任务都建议把 `PERSONA_CHECK_MAIN_SCROLL=1` 设为 CI 默认，使"仅默认配置绿"的容器写法不再蒙混。
