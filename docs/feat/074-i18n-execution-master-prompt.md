---
type: feat
scope: i18n
layers: [web]
status: completed
date: 2026-07-07
---

# i18n 模块实现执行提示词（goal master prompt）

Status: 可执行（2026-07-07 定稿）。本文件整体作为**新对话（`/goal` 实现轮）**的任务提示词使用。
用法：新对话中让 agent 通读本文件后按 Part 3 顺序执行；所有设计与验收策略已裁决完毕（PRD 决策表 §3 + 六道验收门 + 四步 slice），执行中**不重开设计讨论**，遇文档间矛盾以 Part 2 权威序裁决并在报告中记录。

> **会话分工（重要）**：本 `/goal` 会话只做**实现**并**自跑五道自动门 + 尽力自跑 hydration 矩阵**留证；**最终验收由另一（当前）会话独立复跑六道门签署**。实现轮不得自行宣布"验收通过 / Acceptance Ready"，只交付实现 + 证据。

---

## Part 1 — High-level Goal

为 `apps/web` 引入一套横切**中英双语本地化层**：默认英文、可切中文，语言选择在 landing / Workbench / Workspace 各页通过统一 `LanguageSwitcher` 控制并持久化；所有用户可见 UI chrome 文案走 `t()`，SSR 首帧与客户端首帧语言一致（零 hydration mismatch）。终态是**完全的中英文分离**——所有 UI 文案进 `en`/`zh` 资源文件，代码内零硬编码 UI 字面量。

设计与验收策略已全部裁决，本任务是**纯实现轮**。核心不变量（8 项，来自 PRD 决策表 §3 + grill 裁决）：

1. **选型定死**：`i18next` + `react-i18next`，在 `app/providers.tsx`（已是 `"use client"`）注入 `I18nextProvider`。**不引入 next-intl / `/[locale]` 路由分段**。
2. **完全分离为验收边界**：所有 UI chrome 文案进 `en`/`zh` 资源、零硬编码；**按模块增量交付**，最后一个模块转换完才达成验收。
3. **豁免边界**：聊天/persona 正文（产品数据）+ 纯逻辑串（`sanitizeFilename`、正则、object key、`Intl` 格式串）**不算违规**，保持硬编码。
4. **SSR/hydration 承重项**：cookie `pm_lang` → `layout.tsx`（server）读 cookie 设 `<html lang>` + 传初始语言 → `providers.tsx` **同步**初始化单个 i18next 实例（资源内联、`react:{useSuspense:false}`、无异步 backend）。天真做法（server 恒渲 en、client 读 localStorage 重渲）**必错**。
5. **运行时 `fallbackLng:'en'`**（安全网，宁可兜英文不可糊裸 key）；交付完整性由 key parity 门保证，两者不矛盾。
6. **测试断言默认英文**：组件测试断渲染出的英文；双语机制由**一个集中的** provider/`LanguageSwitcher` 测试翻 `zh` 验证，不逐组件双断言。
7. **英文侧防复发 = 棘轮 `jsx-no-literals`**（ESLint override glob 仅含已迁移模块，是**强制门**）；中文侧 = 全局 `rg` CJK 扫描排除 `locales/`。
8. **key 架构**：按模块 namespace；语义化点分 key（不用英文原文做 key）；共享高频名词（Workspace/Persona/Import/Source/Snapshot/Trace）**只在 `common` 定义一次**、各模块引用；资源就近 `apps/web/src/i18n/locales/{en,zh}/{namespace}.json`，构建期内联。

完成定义（本实现轮 DoD）：Part 3 四刀落地 + Part 4 五道自动门自跑全绿 + hydration 矩阵尽力自跑并留证 + Part 5 报告交付。

## Part 2 — Reference Docs（按权威序，执行前通读 1–4）

| 序 | 文档 | 读什么 |
|---|---|---|
| 1 | `docs/core/architecture/modules/i18n/prd.md` | **本模块单一真值**：§3 决策表、§4 SSR/Hydration 契约（含脚本改造）、§5 四步 slice 顺序、§6 non-goals、§7 六道验收门、§8 开放问题（棘轮门/决策入 core） |
| 2 | `docs/core/decisions/README.md`（§3 Post-Migration 末条 i18n bullet） | 决策入 core 的权威表述；文档矛盾时的最终裁决真值 |
| 3 | `docs/core/architecture/frontend_v1.md` | 前端架构真值、Provider/AppShell/shell 边界、现有挂载点现状 |
| 4 | `docs/core/contracts/screen-to-contract-matrix.md`（"no locale dates" 警示）+ `apps/web/scripts/check-hydration.ts` | hydration 契约与现有脚本形态（只测 `/workbench`、等英文标题、断言 no-mismatch + Emotion in head） |
| 5 | `docs/logs/issues/UI-finetune-0703/report.md` | 失效的"英文化"约定，理解"英文底+中文岛"混合态成因 |
| 6 | `docs/logs/tasks/2026-07-07-ui-i18n-and-overflow-scroll-design.md` | 本 PRD 的来源设计文档 |
| 7 | 现状代码锚点 | `app/layout.tsx`（写死 `lang="en"`）、`app/providers.tsx`（MUI Provider 链）、`src/shell/AppShell.tsx`（`ShellAccountFooter:503`/`MobileWorkspaceNav:365`/`CatalogHeaderBar:407` 三挂载点）、`src/workspaces/LandingAuthFacadePage.tsx`（landing 自有 header，无 AppShell）、`eslint.config.mjs`（flat config，未装 `eslint-plugin-react`） |

另遵守仓库根 `CLAUDE.md` 全部政策：**UI 文案双语纪律**（新增即入棘轮 glob）、no-mock 最终链路、自由文本仅限 chatting、模块 README 纪律、Browser Testing Policy（UI 工作浏览器验证是 DoD）。i18n 不触 provider/API/worker → External Provider Gate 与 Postman 纪律**本模块 N/A**（在报告中显式声明，不是跳过）。

## Part 3 — Specific Task（按 slice 顺序执行，每刀独立过门；每刀是一个真实垂直切片，不先攒死开关）

### T0 — Slice 0：基础设施 + `common`/shell（切换器合并即真的会动）

- **依赖**：装 `i18next`、`react-i18next`（运行时）+ `eslint-plugin-react`（棘轮门）。
- **新建**：
  - `apps/web/src/i18n/config.ts`：单实例，`fallbackLng:'en'`、`supportedLngs:['en','zh']`、`react:{useSuspense:false}`、资源内联 import（不走网络懒加载）、接受初始语言参数同步 init。
  - `apps/web/src/i18n/locales/{en,zh}/common.json`：shell chrome + 共享术语（切换器标签、账户页脚、导航项、Workspace/Persona/Import/Source/Snapshot/Trace 等共享名词）。
  - `apps/web/src/i18n/LanguageSwitcher.tsx`（`"use client"`）：toggle EN↔中，写 cookie `pm_lang` + `i18n.changeLanguage()` + 更新 `document.documentElement.lang`。**是 toggle，非自由文本输入**。
  - `apps/web/src/i18n/__tests__/parity.test.ts`：遍历所有 namespace，断言 `en/{ns}.json` 与 `zh/{ns}.json` 扁平化 key 集合对称差为空。
  - 集中双语机制测试（provider/`LanguageSwitcher`）：默认渲染断英文，翻 `zh` 断代表性中文。
- **改**：
  - `app/layout.tsx`：`next/headers` 的 `cookies()` 读 `pm_lang` → 设 `<html lang={lang}>`（去掉写死 `lang="en"`，保留 `suppressHydrationWarning`）+ 把初始语言传入 `AppProviders`。**已知代价**：根 layout 转 dynamic rendering（PRD §4 已裁决可接受）。
  - `app/providers.tsx`：注入 `I18nextProvider`，用传入初始语言同步初始化。
  - `src/shell/AppShell.tsx`：`ShellAccountFooter`/`MobileWorkspaceNav`/`CatalogHeaderBar` 三处挂 `LanguageSwitcher` + 把 shell chrome 文案抽成 `common` key。
  - `src/workspaces/LandingAuthFacadePage.tsx`：自有 header 挂第四处切换器 + landing chrome 抽 key。
  - `apps/web/scripts/check-hydration.ts`：参数化 `PERSONA_CHECK_LANG=en|zh` + `PERSONA_CHECK_ROUTE=workbench|landing`；`goto` 前 `context.addCookies([{name:'pm_lang',value:LANG,domain,path:'/'}])`；按 locale 等对应标题；`zh` 组合额外硬断言 `<html lang>==="zh"`。覆盖到 `/landing`（landing 当前不在任何 harness）。
  - `eslint.config.mjs`：加 `overrides` block（引入 `eslint-plugin-react` 的 `jsx-no-literals`），glob 初始含 `src/i18n/**`、`src/shell/AppShell.tsx`、`app/layout.tsx`、`app/providers.tsx`。规则细节（`allowedStrings`/`ignoreProps` 等误报边界）可在本刀实测后微调，但门本身**必须启用**。

### T1 — Slice 1：中文孤岛（收敛混合态，英文净新撰写）

按序：`transfer/` → `chat/PersonaChatPage` → `roles/CreatePersonDialog` → `profile/ProfilePreviewPage`。当前 CJK 分布（实现前基线）：

| 模块 | 文件 | CJK 行 | 备注 |
|---|---|---|---|
| transfer | `TransferImportPage.tsx` | 47 | 最重 |
| transfer | `ImportWorkspaceDialog.tsx` | 12 | |
| transfer | `TransferPrivacyDialog.tsx` | 10 | |
| transfer | `TransferExportPage.tsx` | 9 | |
| chat | `PersonaChatPage.tsx` | 23 | |
| roles | `CreatePersonDialog.tsx` | 15 | |
| profile | `ProfilePreviewPage.tsx` | 13 | |

- **transfer 出生即中文（ADR-020 单次提交 `874c152`），无英文版可恢复——英文为净新撰写**，不要去 git 历史找。
- 每模块：中文串抽双语 key（英文净新写、中文即现有值搬进 `zh/`）；对应 `.test.tsx` 断言由中文（`创建人物`/`段序` 等）改为**断渲染出的默认英文**；模块加入棘轮 glob；该模块 CJK 扫描归零；共享名词引用 `common`。
- **逐串豁免判定**（是 UI 文案则抽 key，是逻辑串/测试夹具则按豁免边界在报告记录跳过）：`transfer/transfer-client.ts`(2)、`workspaces/WorkbenchLandingPage.tsx`(1)、`roles/RoleRegistryPage.tsx`(1)、`profile/ProfilePreviewPage.test.tsx`(24 为测试断言)、`chat/PersonaChatPage.test.tsx`(17)、`import/import-client.test.ts`(6)。测试文件里的 CJK 断言随所测模块迁移同步改英文。

### T2 — Slice 2：英文主体（净新撰写中文）

按序：`landing`(`LandingAuthFacadePage`) → `workbench`(`WorkbenchLandingPage`) → `workspace home`(`WorkspaceControlPage`/`WorkspaceModulePages`) → `trace`(`TraceConsoleChatDetailView`/`TraceConsoleProfileBuildDetailView`/`TraceConsoleWorkspaceView`) → `import`(`ImportConversationPage`)。

- 每模块：英文串抽 key + **补中文翻译值**；模块加入棘轮 glob；`.test.tsx` 更新/保持英文断言。
- 日期/数字保持 `Intl.DateTimeFormat("en-US")`（workspace home、trace）——v1 **不切**（PRD 决策 #7 + screen-to-contract-matrix "no locale dates" 警示）。

### T3 — Slice 3：收尾

- 棘轮 glob 扩到 `apps/web/**/*.tsx` 全量（白名单退场、全局启用）= 验收达成信号。
- 纯逻辑串不动；日期/数字本地化范围单独评估（不在本轮）。
- 受改模块 README 更新（`apps/web` 及任何新增 `src/i18n` 若需 README）。

## Part 4 — Test Plan（六道门；本轮自跑五道自动门 + 尽力自跑 hydration，最终验收由当前会话复跑）

1. **静态门**：`pnpm typecheck` / `pnpm test` / `pnpm lint`（根 `eslint . --max-warnings=0`）/ `git diff --check`；实现文件 `rg 'TODO|FIXME|stub|placeholder|mock|fake|dummy'` 并解释任何允许的测试边界 mock（i18n 本轮应无内部 mock）。
2. **CJK 扫描（中文侧）**：`rg '[\x{4e00}-\x{9fff}]' apps/web/src apps/web/app -g '*.tsx' -g '*.ts'`，**排除 `apps/web/src/i18n/locales/`**；已迁移模块内零命中（未迁移模块的残留在其 slice 完成前允许，报告标注进度）。
3. **棘轮 `jsx-no-literals`（英文侧）**：lint 0 error；glob 覆盖已迁移模块，T3 后覆盖全量。
4. **key parity（完整性）**：`parity.test.ts` 绿——所有 namespace `en`/`zh` 扁平 key 集合对称差为空（防静默回落英文）。
5. **hydration 矩阵（SSR 承重项）**：`{workbench,landing} × {en,zh}` 四组合：`pageErrors=0`、`hydrationMessages=0`、`bodyEmotionStyleCount=0`；**`zh` 组合断言 `<html lang>==="zh"`**。需本地 dev server（`PERSONA_WEB_BASE_URL`），实现轮尽力自跑留证；跑不通则如实记录阻塞点交当前会话验收。
6. **行为测试**：组件测试断默认英文；集中 provider/`LanguageSwitcher` 测试翻 `zh` 断中文渲染。

**合规复核**：切换器是 toggle → 不新增自由文本输入 → 不触根 CLAUDE.md 测试政策；无 API/契约/worker 变更 → 无 Postman；不触 provider → External Provider Gate N/A。三点在报告显式声明。

## Part 5 — Report Structure（最终报告按此组织）

1. **交付摘要**：T0–T3 各刀完成状态；未完成项及原因；**明确本轮未做最终验收签署（留当前会话）**。
2. **变更清单**：新增/修改文件分层列出（`src/i18n/*` 新基础设施 / `app/{layout,providers}` / `shell` / 各迁移模块 / `scripts/check-hydration.ts` / `eslint.config.mjs` / locales JSON / 测试），关键文件附一句话说明。
3. **测试证据**：Part 4 六项逐项结果——命令输出摘要、CJK 扫描 before/after 计数、棘轮 glob 当前覆盖清单、parity 测试用例、hydration 四组合结果（含 `<html lang>` 值）、集中切换测试。任何失败/跳过如实标注原因与影响面。
4. **豁免与分离审计**：逐串豁免判定结论（哪些 CJK 归逻辑串/测试夹具、哪些抽 key）；棘轮 glob 是否已覆盖全部 51 组件（未覆盖列清单）。
5. **偏差与遗留**：与 PRD/decisions 的任何偏差逐条列出并给理由；遗留项（如日期本地化、`jsx-no-literals` 误报边界调参、翻译质量抽检待办）。
6. **文档同步**：受改模块 README 更新确认；**若实现中需推翻任何已裁决项 → 停止并升级给用户，不得自行改 PRD/ADR**。
