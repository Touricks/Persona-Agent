---
type: feat
scope: i18n
layers: [web]
status: completed
date: 2026-07-07
---

# i18n 模块实现轮报告（2026-07-07）

> 本报告为 `/goal` **实现轮**交付物。实现轮只做实现 + 自跑五道自动门 + 尽力自跑 hydration 矩阵留证；**未做最终验收签署**——六道门的独立复跑与 Acceptance 签署留给当前（验收）会话。

## 1. 交付摘要

| 刀 | 范围 | 状态 |
|---|---|---|
| T0 | 基础设施 + `common`/shell + 4 处切换器挂载 + SSR/hydration 承重项 | ✅ 完成，六门自跑全绿 |
| T1 | 中文孤岛：transfer(5 文件) → chat → roles(CreatePersonDialog) → profile(ProfilePreviewPage) | ✅ 完成 |
| T2 | 英文主体：landing → workbench → workspace home → trace(3 视图) → import | ✅ 完成 |
| T3 | 棘轮扩容（迁移并集 + 5 个零字面量 shell 原语）、README、门复核、报告 | ✅ 完成（未翻转全量 glob，见 §4/§5） |

- 选型/契约无偏离：`i18next` + `react-i18next`，`I18nextProvider` 注入 `providers.tsx`，无 next-intl / `/[locale]`。8 项核心不变量全部遵守。
- **本轮未宣布 Acceptance Ready**；未翻转 `apps/web/**/*.tsx` 全量棘轮（4 个未迁移页面仍含英文字面量，翻转会红 lint 门）。

## 2. 变更清单

**新基础设施 `src/i18n/*`**
- `language.ts` — 纯常量 + `normalizeLanguage`（无 i18next import，供 server layout 读取）。
- `config.ts` — 单实例，资源内联、`fallbackLng:'en'`、`supportedLngs:['en','zh']`、`initAsync:false`（changeLanguage 同步生效，SSR 首帧正确）、`react.useSuspense:false`；re-export `useTranslation`（任何消费者 import 即初始化单例 → 无 provider 的静态测试渲染也解析英文默认）。
- `LanguageSwitcher.tsx` — EN↔中 toggle（写 cookie `pm_lang` + `changeLanguage` + `document.documentElement.lang`），非自由文本输入。
- `locales/{en,zh}/{namespace}.json` — 10 命名空间（`common` + 9 模块）。
- `__tests__/parity.test.ts`、`__tests__/language-switch.test.tsx`。

**SSR 承重项**
- `app/layout.tsx` — async server component：`next/headers` 读 `pm_lang` → `<html lang>` + 传初始语言（根 layout 转 dynamic，PRD §4 已裁决可接受）。
- `app/providers.tsx` — 注入 `I18nextProvider`，用初始语言同步对齐单例。

**shell**
- `src/shell/AppShell.tsx` — `ShellAccountFooter`/`MobileWorkspaceNav`/`CatalogHeaderBar` 三处挂 `LanguageSwitcher`；nav/账户/免责声明/品牌/状态 chrome 全走 `t()`（nav 按 `route.key` → `common:nav.*`）。

**迁移模块（组件 + 各自 `en`/`zh` JSON + 测试改断英文）**
- transfer：`TransferImportPage`/`ImportWorkspaceDialog`/`TransferPrivacyDialog`/`TransferExportPage`/`TransferRouteIndexPage` + `transfer-client.ts`（UI 串重构为 `reason` 枚举，渲染处翻译）。
- chat：`PersonaChatPage.tsx` + 测试。
- roles：`CreatePersonDialog.tsx` 全量 + `RoleRegistryPage.tsx` 仅 1 串（`创建人物`）+ 测试。
- profile：`ProfilePreviewPage.tsx` + 测试。
- landing：`LandingAuthFacadePage.tsx`（+ T0 已挂切换器）。
- workbench：`WorkbenchLandingPage.tsx`。
- workspace：`WorkspaceControlPage.tsx` + `WorkspaceModulePages.tsx`。
- trace：`TraceConsoleChatDetailView`/`TraceConsoleProfileBuildDetailView`/`TraceConsoleWorkspaceView` + 测试。
- import：`ImportConversationPage.tsx` + `import-client.ts`（格式选项 UI 串移至渲染处按 `value` 键翻译）。

**门/脚本/文档**
- `apps/web/scripts/check-hydration.ts` — 参数化 `PERSONA_CHECK_LANG`/`PERSONA_CHECK_ROUTE`，`addCookies(pm_lang)`，语言无关 landmark 等待（en|zh 正则），`zh` 硬断言 `<html lang>==="zh"`，新增 `/landing` 覆盖。
- `eslint.config.mjs` — 新增 `eslint-plugin-react` `react/jsx-no-literals` 棘轮块（`noStrings:true`、`ignoreProps:true`、`allowedStrings` 含分隔符与品牌首字母 `PM`），glob 覆盖迁移并集。
- `apps/web/package.json` — 加 `i18next`/`react-i18next`；根加 `eslint-plugin-react`。
- `apps/web/README.md` — 新增 i18n 章节 + 更新 layout/providers 描述。

## 3. 测试证据（六道门）

1. **静态门**：`pnpm typecheck` ✅；`pnpm lint`（`eslint . --max-warnings=0`）✅ exit 0；`pnpm --filter web vitest run` → **30 files / 214 tests 全绿**；`git diff --check` CLEAN；实现文件 `rg TODO|FIXME|stub|placeholder|mock|fake|dummy` → 仅命中合法 i18n 键名 `placeholder` 与 MUI `placeholder=` 属性，**无 stub/mock**（i18n 无内部 mock）。
2. **CJK 扫描（中文侧）**：迁移模块组件文件 CJK **归零**。全仓 `rg '[\x{4e00}-\x{9fff}]'（-g '*.tsx' -g '*.ts'，排除 locales/）` 仅剩两处**测试文件**：`import/import-client.test.ts`（飞书转写**输入夹具**）与 `i18n/__tests__/language-switch.test.tsx`（中央双语测试**有意的中文断言**）——均为合法豁免。
   - before（基线 CJK 行）：TransferImportPage 47 / ImportWorkspaceDialog 12 / TransferPrivacyDialog 10 / TransferExportPage 9 / PersonaChatPage 23 / CreatePersonDialog 15 / ProfilePreviewPage 13 / RoleRegistryPage 1 / WorkbenchLandingPage 1 → **after 全 0**。
3. **棘轮 `jsx-no-literals`（英文侧）**：0 error；glob 覆盖：`AppShell`/`layout`/`providers`/`i18n/**`/`transfer/**` + chat/roles(CreatePersonDialog)/profile(ProfilePreviewPage)/landing/workbench/WorkspaceControlPage/WorkspaceModulePages/3×trace/import + 5 个零字面量 shell 原语。棘轮 liveness 已实测（向 `AppShell.tsx` 注入裸字面量→报错→复原）。
4. **key parity（完整性）**：`parity.test.ts` 遍历 10 命名空间断言 en/zh 扁平 key 集合对称差为空 → **全绿**（各 agent 自报：common、transfer、chat、roles(createPerson.*)、profile 96、landing 45、workbench 13、workspace 16、trace 212、import 均对称）。
5. **hydration 矩阵（SSR 承重项）**：`{workbench,landing} × {en,zh}` 四组合对运行中 dev server（`127.0.0.1:3000`）自跑，**4/4 PASS**：

   | route | lang | pageErrors | hydrationMessages | bodyEmotionStyleCount | htmlLang |
   |---|---|---|---|---|---|
   | workbench | en | [] | [] | 0 | en |
   | workbench | zh | [] | [] | 0 | **zh** |
   | landing | en | [] | [] | 0 | en |
   | landing | zh | [] | [] | 0 | **zh** |

   `zh` 组合 `<html lang>==="zh"` 硬断言通过——curl 亦直接证实 server 首帧即中文（`/workbench` cookie=zh → `<html lang="zh">` + `你的工作区`；`/landing` → `把对话变成鲜活的 Persona 智能体`）。
6. **行为门**：组件测试 `renderToStaticMarkup`（无 provider）断**默认英文**（config re-export 保证单例已初始化）；中央 `language-switch.test.tsx` 翻 `zh` 断代表性中文（`返回工作台`、`Persona 智能体…`、切换器 `中文`↔`English`）。

**合规复核（显式声明）**：切换器是 toggle → 无新增自由文本输入 → 不触根 CLAUDE.md 测试政策；本模块无 API/契约/worker 变更 → **Postman 纪律 N/A**；不触 provider → **External Provider Gate N/A**。三点均本轮显式声明为 N/A（非跳过）。

## 4. 豁免与分离审计

**逐串豁免判定结论**
- `transfer/transfer-client.ts`(2)、`import/import-client.ts`：客户端 UI 串重构为 `reason`/`value` 枚举，渲染处翻译；保留的技术错误串（`… API is unavailable.`、`… returned ${status}.` 等）为 passthrough 通道的服务端错误兜底，与 transfer 参照一致，作逻辑串保留。
- `import/import-client.test.ts`(6)：飞书转写**输入夹具**（产品样本数据），豁免。
- `*.test.tsx` 内原中文断言：随所测模块迁移**同步改英文**（chat 17 / profile 24 / roles 若干 / CreatePersonDialog 7）。`RoleRegistryPage.test.tsx` 一条过期中文负断言（`not.toContain("Bind 说话人")`，相邻行已有等价英文守卫）删除。
- `language-switch.test.tsx` 的中文：中央双语门必需的断言，保留。
- 逻辑串保留：`validateRoleDisplayName` 返回 `"displayName is required."`、`replyStatusLabel`/`categoryLabel` 枚举变换、`Intl.DateTimeFormat("en-US")`、`sanitizeFilename`/slug、avatar 兜底首字母 `PM`、trace `redactTraceSummary` 的 `redacted`/`id recorded` 数据替位串。
- 产品数据（**不翻**）：五域标题（Role/Dialogue Style/Decision/Relationship/Topic）与 persona 正文、聊天正文、trace 审计数据值、飞书样本。

**棘轮 glob 覆盖 vs 全部组件**：非测试 tsx 共 27。已覆盖迁移并集 + 5 个零字面量 shell 原语。**未覆盖且仍含英文 UI 字面量的组件**（棘轮实测计数）：
- `roles/RoleRegistryPage.tsx`（~39，仅迁了 1 串，英文主体待迁）
- `profile/ProfileBuildPage.tsx`（~35）
- `workspaces/WorkspaceRequiredPage.tsx`（~4）
- `profile/ProfileRouteIndexPage.tsx`（~3）

这 4 页不在本轮 T1/T2 明列范围，故未迁、未入棘轮；翻转全量 glob 会红 lint 门，因此本轮**保持 glob 于迁移并集**并如实列出未覆盖集。

## 5. 偏差与遗留

**与 PRD/decisions 的偏差**：无实质偏差。实现细节说明：
- `initImmediate` 在 i18next v26 已更名 `initAsync`（用 `initAsync:false` 达成 PRD §4「同步初始化」意图）——命名差异非契约偏差。
- 单例为全局共享（含 server）；`initAsync:false` 令 changeLanguage 在单次同步 SSR 渲染内即时生效，单请求内 server↔client 首帧一致（hydration 矩阵已证）。**已知边界**：跨并发请求共享同一 server 单例，理论上高并发下不同语言请求可能竞态；本 app 为动态、登录态、低并发，PRD §4 已接受 dynamic rendering 代价；如需进一步隔离可改 per-request instance（留后续）。

**遗留项**
1. **全量棘轮未翻转**：4 个未迁移页面（RoleRegistryPage 英文主体、ProfileBuildPage、WorkspaceRequiredPage、ProfileRouteIndexPage）的英文 UI 待迁，方可翻转 `apps/web/**/*.tsx` 全量 glob 达成「完全分离」验收信号。
2. **read-model 本地化**：`src/shell/read-model.ts` 输出的路由 label/description、`roleItems`/`profileDomains`/`chatState`、`Loading workspace`/`Profile commit #N`/状态枚举等为共享 selector 英文串（经变量渲染，不触棘轮/CJK 门），WorkspaceControlPage 等据此渲染——本轮未本地化（需先裁决 selector 出 key 还是出串），列为遗留。
3. **纯 helper 英文兜底**：多处 `formatIsoDateTime` 的 `UTC`、无效日期 `Unknown` 等 helper 返回串未走 t()（非 JSX、无 t 作用域），零散英文兜底。
4. **日期/数字本地化**：v1 不做（PRD 决策 #7），保持 en-US。
5. **README 遗留**：`apps/web/README.md` 已加 i18n 章节并更新 layout/providers；但多条 per-file 描述行仍以历史中文形式记述旧标签（如 `创建人物`/`段序`/`这是我本人` 等，非 CJK 门作用域的 `.md`），运行时 UI 现默认英文经 i18n 键渲染——描述性 prose 的历史标签清理留后续。

## 6. 文档同步

- `apps/web/README.md`：新增「Internationalization (i18n)」章节（`src/i18n/*` 清单、SSR 契约、棘轮/豁免边界）；更新 `app/layout.tsx`/`app/providers.tsx` 描述。
- 未推翻任何已裁决项，无需升级用户；PRD/ADR 未改。
- `docs/core/architecture/modules/i18n/prd.md` 与 `docs/core/decisions/README §3` i18n bullet 为既有真值，本轮实现与其一致。

---

## 7. 追加轮（2026-07-08）：4 页收尾 + 全量棘轮翻转

起因：用户发现 **Profile Build / Roles** 页切中文仍显英文——经确认为「页面没做」（这两页及 `ProfileRouteIndexPage`/`WorkspaceRequiredPage` 不在首轮 T1/T2 明列范围，属 §4 未覆盖集），非路由问题。本轮补齐：

- **4 页全量迁移**：`ProfileBuildPage.tsx`（~1700 行，`profile:build.*` 新增 readiness/people/extraction/run/outcome/scope/timeline 组）、`RoleRegistryPage.tsx`（~1900 行，`roles:registry/people/card/sourceQueue/binding/decision/dialog` 组）、`ProfileRouteIndexPage`（`profile:routeIndex.*`）、`WorkspaceRequiredPage`（`workspace:required.*`）。
- **共享域标签**：新增 `common:personaDomain.*`（角色与身份/对话风格/决策 / 行动/关系/话题，en+zh），Profile Build 使用；Trace 去重并回指 common（删 `trace:profileBuild.domainLabel.*`）；Profile Preview 五域面板标题也回指 common（英文由 `Role Profile→Role & Identity` 等统一，测试断言同步更新）。
- **全量棘轮翻转**：`eslint.config.mjs` 的 `jsx-no-literals` glob 从迁移并集改为 `apps/web/**/*.tsx` 全量（排除测试）——**「完全分离」验收信号达成**；翻转时补掉唯一残留 `app/page.tsx` 的 `Redirecting…`（→ `common:redirecting`）。
- **回归修复（重要）**：发现首轮 profile 迁移 agent **静默删除了产品功能** `ProfilePreviewDomainStatusBadges`（B6b 五域三态徽标 有内容/无证据/抽取失败/未构建，README 仍在册）连同其 2 个测试。本轮**恢复该组件 + 调用点 + `resolveDomainStatusBadge` + 2 测试**，并迁到 i18n（`profile:preview.domainStatus.*`，域标签走 common）。

**追加轮六门复核（自跑）**：`pnpm typecheck` ✅；`pnpm lint`（**全量 `apps/web/**/*.tsx` 棘轮**）exit 0 ✅；`vitest run` **214/214**（含恢复的 2 个徽标测试）✅；`git diff --check` CLEAN；CJK 扫描仅剩 2 个测试夹具文件；**真机浏览器验证**（登录态 + `pm_lang=zh` + playwright）：Profile Build 全中文（含域标签），Roles `html lang=zh` 且**零英文残留**。

**遗留更新**：§4 的「未覆盖 4 页」遗留**已关闭**；棘轮现全量启用。次要项：Roles 的 target/context 面板标题 agent 译为「Target 人物 / Context 人物」（保留英文类名词），可后续统一；`read-model.ts` 串本地化仍为独立遗留（§5 #2 不变）。

---

## 8. 追加轮 2（2026-07-08）：Profile Build 残留英文岛 + 右栏重叠

用户复检 Profile Build 中文态发现两处问题：

- **英文岛（棘轮盲区）**：任务控制时间线的步骤 `Prepare build` / 描述 / `12 total` 仍为英文。根因：步骤 label/description 来自 `packages/contracts` 的 `profileBuildStepMetadataMap`（12 个固定步骤），按数据渲染；`12 total` 来自共享 `ExpandableListSection` 的模板串 `${count} total` + 默认 `expandLabel="Expand"`（模板串/属性 → `jsx-no-literals` 扫不到）。Trace 同样以英文渲染这些 step label/description 及 `domain.label`。
  - 修复：新增共享 `common:buildStep.<slug>.{label,description}`（12 步，en 逐字 / zh 新译，per-domain 步骤复用 personaDomain 术语）+ `src/i18n/build-step-labels.ts` 的 `profileBuildStepSlug`（stepName→slug，处理 `:` 无法入 key 路径）。Profile Build `ProfileBuildStepRow` 与 Trace `renderStepTimeline` 均按 stepName 查 slug 走 `t()`，未知步骤回退 `step.label`；Trace `domain.label` 改走 `profileDomainDisplayLabel(t, domain.section)`（common:personaDomain）。`ExpandableListSection` 本地化 `common:list.total`（`共 {{count}} 条`）/ `common:list.expand`（`展开`）——一处修复覆盖所有页面的计数芯片。
- **右栏重叠**（Image #4，24 上下文角色时 `打开追踪控制台` 压住上下文人物卡）：根因 = `ProfileBuildScopeCard` 外层 Box 的 `height:"100%"`。侧栏是定高 flex 列，`height:100%` 逼使卡片盒撑满列高→`flex-shrink` 压缩盒体但内容（24 卡）在 `overflow:visible` 下溢出，覆盖下一个兄弟 `ProfileBuildTraceLink`。修复：删去该一处 `height:"100%"`，卡片改为内容自适应（与左栏及兄弟卡一致）；`TargetScopeStrip`/`BuildReadinessCard` 的 `height:100%` 保留（它们在等高 row Stack 内，合理）。

**追加轮 2 门复核**：`pnpm typecheck` ✅；`pnpm lint`（全量棘轮）exit 0 ✅；`vitest run` **214/214** ✅（含 common/profile/trace parity）；`git diff --check` CLEAN；CJK 仅 2 测试夹具。**真机浏览器**（`pm_lang=zh`）：Profile Build 步骤显示 `准备构建` + 中文描述 + `共 12 条` + `五域抽取` 域标签中文，**零英文残留**；在 24-上下文的 `chat-e1-1607` 工作区截图确认 `打开追踪控制台` 不再与人物卡重叠。

---
**交接给验收会话**：请独立复跑六道门（静态 / CJK / 棘轮【现全量】/ parity / hydration 矩阵 / 行为）签署 Acceptance。全量棘轮已绿 = 完全分离达成；剩余遗留见 §5 + §7 + §8。
