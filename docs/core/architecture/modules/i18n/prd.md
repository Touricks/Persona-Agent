# i18n（中英双语本地化）模块 PRD v1

Status: product truth candidate（设计提案，未实现；实现留后续新会话）
Owner: Frontend maintainers
Last Updated: 2026-07-07
Audience: product, design, engineering, implementation agents
Depends On: `docs/core/architecture/frontend_v1.md`、`docs/logs/issues/UI-finetune-0703/report.md`（历史"英文化"约定）
Blocks: i18n 模块实现；后续所有新增 UI 文案的落地规范

> 本文档由 `docs/logs/tasks/2026-07-07-ui-i18n-and-overflow-scroll-design.md` 的 i18n 半部重新打包为正式模块 PRD。溢出/回流问题独立成文，见 `docs/logs/tasks/` 下 overflow-reflow 目录。

## 0. 一句话定义

i18n 模块为 Web 前端引入一套横切的中英双语本地化层：默认英文、可切中文，语言选择在登陆页（landing）、Workbench、Workspace 各页通过统一切换器控制并持久化；所有用户可见文案自此走 `t()` 翻译层，SSR 首帧与客户端首帧语言一致（零 hydration mismatch）。

## 1. 背景与动因

- **无任何 i18n 基础设施**：`apps/web/package.json` 无 i18next/react-i18next/next-intl；UI 文案 100% 内联 JSX 字面量 + 少量模块级 const 数组，约 21 个渲染组件；无 `t()`/message-id 间接层。
- **"英文 UI"隐性约定已失控**：2026-07-03 的 UI-finetune 曾声明 UI 英文化并清空 CJK，但中文已渗回——`transfer/`（6 文件、最重）、`chat/PersonaChatPage`、`roles/CreatePersonDialog`、`profile/ProfilePreviewPage`，外加零散串。当前是**英文底 + 中文孤岛**的混合态。该约定从未进 core、也已失效。
- **动因**：i18n 不只是"加个切换器"，更是把这个已经失控的一致性问题正规化——用一套成体系的翻译层收敛混合态，并用成文标准防止同类漂移复发。

## 2. 用户故事

1. **切换语言**：用户在 landing / Workbench / Workspace 任一页的统一切换器上把界面在 English ↔ 中文之间切换，界面即时响应。
2. **偏好持久**：用户切换后，刷新、导航到其他页、下次登录，界面保持上次选择的语言。
3. **首帧即目标语言**：中文用户打开页面时，服务端渲染的首帧即中文，无英文闪烁、无 hydration 报错。

## 3. 决策表（全部已裁决，2026-07-07）

| # | 问题 | 决议 |
|---|---|---|
| 1 | 选型 | **`i18next` + `react-i18next`**，在 `apps/web/app/providers.tsx`（已是 `"use client"` 边界）注入 `I18nextProvider`。**不采用 next-intl / `/[locale]` 路由分段**：本应用 23 个 `app/*/page.tsx` 全是薄 server 包装、真实文案在 24 个客户端组件里，用不上 RSC 翻译与 locale 路由；引入 next-intl 反而要改造全部路由、中间件、proxy、深链，成本远超收益 |
| 2 | 默认语言 | English 默认；中文为第二 locale |
| 3 | 持久化 | **cookie `pm_lang=en\|zh`**（能被 server 组件读到），可同时镜像到 localStorage 供客户端读取；不单用 localStorage（server 读不到 → 无法保证首帧一致） |
| 4 | SSR/hydration | `layout.tsx`（server）用 `next/headers` 的 `cookies()` 读 `pm_lang`，据此设 `<html lang>` 并把初始语言传入 `AppProviders`；`providers.tsx` 以该初始语言**同步**初始化 i18next（资源内联、**不用** Suspense/异步 backend）→ server 与 client 首帧同语言，零 mismatch（详见 §4） |
| 5 | 切换器挂载 | 统一 `LanguageSwitcher` 组件（`"use client"`，写 cookie + `i18n.changeLanguage` + 更新 `document.documentElement.lang`），三处复用：AppShell 的 `ShellAccountFooter`（桌面 workbench/workspace 域，catalog 域可复用 `CatalogHeaderBar`）、`MobileWorkspaceNav`（移动端顶栏）、`LandingAuthFacadePage` 自有 header（landing 无 AppShell） |
| 6 | key 架构 | 按模块命名空间（`common`/`landing`/`workbench`/`workspace`/`transfer`/`chat`/`roles`/`profile`/`trace`）；语义化点分 key（`transfer.import.step.upload`），**不用英文原文做 key**（避免英文改动即 key 漂移）；资源就近 `apps/web/src/i18n/locales/{en,zh}/{namespace}.json`，构建期内联（不走网络懒加载，保证 SSR 同步） |
| 7 | 日期/数字本地化 | v1 **不切**——保持现有 `Intl.DateTimeFormat("en-US")`（workspace home、trace），只切文案。避免 locale 日期的 hydration 陷阱（`screen-to-contract-matrix.md` 已警示"no locale dates"）；日期本地化留后续 |

## 4. SSR / Hydration 契约（承重项，实现必须做对）

严格的 `apps/web/scripts/check-hydration.ts` 要求 server 与 client 首帧渲染同一语言，否则 React 报 hydration mismatch 直接 fail。**现状缺口**：该脚本只跑默认英文的 `/workbench`，无 locale 维度、不覆盖 landing——"中文用户首帧即中文"这一承重项在自动化里其实从未被证明。验收必须补上 locale 维度（见 §7 hydration 矩阵门）。

**脚本改造**：`check-hydration.ts` 参数化 `PERSONA_CHECK_LANG=en|zh` + `PERSONA_CHECK_ROUTE=workbench|landing`，`goto` 前用 `context.addCookies([{ name: 'pm_lang', value: LANG, ... }])` 注入；`zh` 组合额外硬断言 `<html lang> === "zh"`，作为"server 读到 cookie、首帧即中文"的直接反证（区别于客户端切换过去）。

**反面（天真做法，必错）**：server 恒渲染 `en`、client 读 localStorage 后重渲染成中文 → 中文用户首帧 mismatch。

**正确配方**：
1. 语言存 cookie（`pm_lang`）。
2. `layout.tsx`（server 组件）`cookies()` 读 `pm_lang` → 设 `<html lang>` + 传初始语言给 `AppProviders`。
3. `providers.tsx` 用初始语言**同步**初始化单个 i18next 实例：资源内联打包、`react: { useSuspense: false }`、不挂异步 backend → server 与 client 首帧同语言。
4. 切换器：写 cookie + `i18n.changeLanguage()` + 更新 `document.documentElement.lang`；下次导航/刷新 server 已一致。

**已知代价（诚实记录）**：`layout.tsx` 调 `cookies()` 会让根 layout 转 **dynamic rendering**（放弃根级静态化）。对本应用可接受——它本就是登录态、per-workspace 的动态壳，`proxy.ts` 已按 cookie 做重定向，无真正静态可缓存的公开页面。若要保留静态化，退路是 `suppressHydrationWarning` + 首帧英文 + 客户端切换，但有一帧英文闪烁，不推荐。

## 5. 迁移范围与顺序（增量、每步一个真实垂直切片、每步独立过门）

每一步合并即"可演示的真实增量"——不先攒空转的死开关（与项目"no happy-path shortcut"纪律一致）。

1. **基础设施 + `common`/shell（第一个垂直切片）**：装依赖、`i18n/config.ts`（`fallbackLng:'en'`、`react:{useSuspense:false}`、资源内联）、`I18nextProvider` 注入 `providers.tsx`、`layout.tsx` 用 `cookies()` 读 `pm_lang` 设 `<html lang>` 并传初始语言、`LanguageSwitcher` 三处挂载（`ShellAccountFooter`/`MobileWorkspaceNav`/`LandingAuthFacadePage` header）。**同步**把 `common`/shell chrome 文案（切换器标签、账户页脚、导航项、共享术语）抽成双语 → 切换器合并即真的能让外壳文案 EN↔中 变，hydration 矩阵与集中切换测试在此步即对真实翻译表面跑绿，不留死开关。
2. **中文孤岛（收敛混合态，英文净新撰写）**：`transfer/`（4 文件 78 行 CJK，最重；**transfer 出生即中文（ADR-020 单次提交），英文为净新撰写**，非从 git 历史恢复）→ `chat/PersonaChatPage` → `roles/CreatePersonDialog` → `profile/ProfilePreviewPage` 的中文串抽成 `t()` 双语 key。此步直接消除"英文底+中文岛"不一致。
3. **英文主体（净新撰写中文）**：landing → workbench → workspace home → trace → import 等抽 key + 补中文翻译值。
4. **收尾**：棘轮 `jsx-no-literals` glob 覆盖全部模块即验收达成；纯逻辑串（如 `sanitizeFilename`）不动；日期/数字本地化范围单独评估。

key 增量式定义（边迁边定），仅 `common` 先行；共享高频名词（Workspace / Persona / Import / Source / Snapshot / Trace）只在 `common` 定义一次、各模块引用，避免同概念分叉译法。

每步只动一个模块的文案 + 对应 `.test.tsx` 断言：现有测试直接断言中文串（如 `创建人物`/`段序`）迁移时改为**断言渲染出的默认英文**；双语机制由集中的 provider/`LanguageSwitcher` 测试统一验证（翻 `zh` 断言代表性中文渲染），不逐组件双断言。

## 6. Non-goals（v1 显式不做）

1. `/[locale]` 路由分段与 RSC 服务端翻译（选型即排除）。
2. 日期/数字/货币的 locale 格式化（保持 en-US）。
3. 英文/中文以外的第三语言（架构支持扩展，v1 只落两语）。
4. RTL/双向文本。
5. 翻译内容的运行时远程加载 / 翻译管理平台接入（资源随构建内联）。
6. 对话内容（用户与 persona 的聊天正文）的翻译——那是产品数据，不是 UI chrome。

## 7. 验收标准（六道门，五道全自动）

"完全分离"（决策：所有 UI chrome 文案进 `en`/`zh` 资源、零硬编码）不能只靠 `rg` CJK——CJK 扫描只证明中文岛清干净，证明不了英文主体已抽入资源（英文 JSX 字面量是拉丁字符，扫不到）。故验收拆成正交的六道门：

| 门 | 抓什么 | 形态 | 达成判据 |
|---|---|---|---|
| 静态门 | 类型 / 单测 / 风格 | 已有 | `pnpm typecheck` / `pnpm test` / `pnpm lint` / `git diff --check` 全绿 |
| CJK 扫描（中文侧） | 中文残留 | CI `rg`，排除 `apps/web/src/i18n/locales/` | 已迁移模块 tsx/ts 内零 CJK 命中 |
| 棘轮 `jsx-no-literals`（英文侧） | 硬编码英文 UI 字面量 | ESLint `overrides` glob，仅含已迁移模块 | glob 覆盖全模块且 0 error（**强制门**，非评审纪律） |
| key parity（完整性） | 两侧翻译对齐、防静默回落英文 | vitest 纯数据测试 | 所有 namespace `en`/`zh` 扁平 key 集合对称差为空 |
| hydration 矩阵（SSR 承重项） | 首帧同语言、中文首帧 | playwright，`check-hydration.ts` 参数化 | `{workbench, landing} × {en, zh}` 四组合：`pageErrors=0`、`hydrationMessages=0`、`bodyEmotionStyleCount=0`；**`zh` 组合额外断言 `<html lang> === "zh"`** |
| 行为 | 用户可见输出 | vitest | 组件测试断**默认英文**；集中 provider/`LanguageSwitcher` 测试翻 `zh` 断言代表性中文渲染 |

- **切换器**：landing / workbench / workspace 三处均有切换器；EN↔中 切换即时生效；cookie `pm_lang` 持久化跨刷新、跨导航、跨登录。
- **运行时 fallback**：`fallbackLng: 'en'` 作运行时安全网（宁可兜英文，不可糊裸 key）；交付质量由上面 key parity 门保证，两者不矛盾。
- **一致性**：迁移完成的模块内无残留硬编码 UI 文案，由棘轮门（英文侧）+ CJK 扫描（中文侧）双向合围机械证明；每模块 `.test.tsx` 断言同步更新为默认英文。
- 无新增自由文本输入（切换器是 toggle）→ 不触测试政策；无 API/契约/worker 变更 → 无 Postman。

## 8. 开放问题 / 遗留

- **测试覆盖缺口**：landing 既不在 `check-viewport-fit` 也不在 `check-hydration`（两者只测 `/workbench`）。加 cookie-SSR i18n 后**必须新增 landing 的 hydration 检查**，否则 landing 语言切换无回归网。
- **防复发规则（棘轮门取代评审纪律，强制）**：英文侧硬编码复发由 `react/jsx-no-literals` 拦截，但**不全局启用**（全局命中大量非文案字面量、噪声大），而是放进 ESLint `overrides` 的作用域 glob，**glob 只含已迁移模块**——未迁移代码不入 glob、零噪声，消解噪声顾虑；每个迁移 PR 把本模块加入 glob，glob 即进度条。这是 §7 的强制门，非可选强化。项目根 `CLAUDE.md` 同步新增"UI 文案双语纪律"（新增/修改 UI 文案必须走 `t()` 且补齐 en+zh；共享名词归 `common`；落地即入棘轮 glob；豁免聊天正文与纯逻辑串），策略+机制互补。需补依赖 `eslint-plugin-react`（当前 `eslint.config.mjs` 未装）。
- **架构归属（已入 core）**：i18n 决策层已回写 `docs/core/decisions/README §3`（Post-Migration Decisions 追加 bullet：react-i18next + EN 默认 + 不引入 next-intl/`/[locale]` + cookie `pm_lang` 持久化 + server 读 cookie 设 `<html lang>` 保 hydration + 所有 UI 文案走 `t()` + 六道门守护 + 日期保持 en-US），本 PRD 即该决策的模块承载文档；逐文件迁移计划留 `docs/logs/tasks/`。

## 9. Related Sources

- `docs/logs/tasks/2026-07-07-ui-i18n-and-overflow-scroll-design.md`（本 PRD 的来源设计文档）
- `docs/logs/issues/UI-finetune-0703/report.md`（历史"英文化"约定与其失效）
- `docs/core/architecture/frontend_v1.md`（前端架构真值）
- `apps/web/app/{layout,providers}.tsx`、`apps/web/src/shell/AppShell.tsx`、`apps/web/src/workspaces/LandingAuthFacadePage.tsx`（挂载点现状）
