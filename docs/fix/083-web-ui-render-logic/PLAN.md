# 083-web-ui-render-logic — 工作台 UI 四问题修复计划

## Context

用户在中文界面使用工作台时发现四类问题：①侧栏工作区名每次切换模块都闪 "Loading workspace"；②落地页 hero 区（星群文案 + 圆形 logo）无价值；③"近期动态"卡把"下一步"提示与日志列表混在一张卡里、空态简陋；④中文界面下大量英文残留（模块卡标题/描述、waiting/ready 徽标、活动日志、Import 页）。目标：消除重复 Loading 闪烁、精简落地页、拆分动态区并补空态、让中文界面全量中文化。

任务工作区：`docs/draft/083-web-ui-render-logic/`。按编排纪律，apps/、packages/ 代码改动全部派 executor 实施，reviewer 复核。

## 根因（已探索确认）

1. **Loading 闪烁**：`apps/web/app/workspaces/[workspaceId]/` 无共享 layout，每个模块 page 各自渲染 `<AppShell>`；App Router 切页卸载重挂 AppShell，其 `useEffect+useState`（AppShell.tsx:105-161）每次重置 state 重新 fetch，read-model.ts:195 兜底出 "Loading workspace"。全 app 无任何数据缓存层。
2. **hero 区**：WorkspaceControlPage.tsx:219-238 的 Box 只含 `OrbitalWorkspaceMark`（454-518）与 `t("home.tagline")`，可整体删除。
3. **近期动态**：`WorkspaceHomeActivityPanel`（344-386）单卡混装 `NextActionActivityRow`（407-425）与 `ExpandableListSection` 日志；空态仅一行文字。
4. **英文残留**分三类（zh JSON 无缺失，parity 测试保证）：
   - A 硬编码：read-model.ts:73-136 模块 label/description（.ts 文件躲过 jsx-no-literals 棘轮）；ImportConversationPage.tsx:224 `Chip label="uploaded_conversation"`；canonical-conversion-prompt.ts:16-23 字段规则说明。
   - C 后端英文串：模块状态 waiting/ready 直渲染（WorkspaceControlPage.tsx:447，而 `common:status.*` 译表已存在、AppShell StatusChip 已在用）；活动/下一步文案由 packages/db/workspace-repository.ts:534-628 **读时计算**（非持久化，无需数据迁移）英文下发；Import 页 parse/lifecycle/quality 状态原样渲染。
   - D 豁免：工作区首字母、canonical 字段名、复制给外部 AI 的英文 prompt 正文（i18n PRD §6）。

## 实施方案（两个 executor 切片，顺序执行——两片都改 AppShell.tsx/AppShell.test.tsx，不可并行）

### 切片 A：侧栏身份缓存（stale-while-revalidate，渲染期播种）

不做共享 layout 重构（需改 ~13 个页面组件 + 新造 context，超范围）；不做 sessionStorage（破坏 hydration 一致性；硬刷新出现一次 Loading 属合理，本片解决的是 SPA 切页闪烁）。

1. 新建 `apps/web/src/workspaces/workspace-shell-cache.ts`：模块级 `Map<workspaceId, {displayName, activeProfile?}>`，导出 read / write / updateDisplayName(merge) / invalidate / clear(测试用)。displayName 与 activeProfile 作为同一 identity 对象整体缓存整体回退（分开回退会复活已删除的 activeProfile）。
2. `apps/web/src/shell/AppShell.tsx`：两个 loaded state 合并为 `loadedIdentity`；**渲染期**同步读缓存 `identity = loadedIdentity ?? readWorkspaceShellIdentity(workspaceId)`（effect 播种仍闪一帧）；effect 每次挂载仍后台 revalidate：ready→setState+写缓存，not-found→invalidate+失败标记，其他错误仅标记（缓存名优先于 unavailable 兜底，stale-while-error）。`workspaceDisplayName` 显式 prop（仅 WorkspaceControlPage 传）仍最优先。read-model.ts 不改。
3. `apps/web/src/workspaces/workspace-client.ts`：renameWorkspace 成功后 merge 更新缓存；deleteWorkspace / bulkDeleteWorkspaces 成功后 invalidate。`loadWorkspace` 本身不加缓存（其他页面依赖纯 fetch 语义）。
4. 测试：AppShell.test.tsx 加 `beforeEach(clearWorkspaceShellIdentityCache)`；新增用例——预热缓存后静态渲染含缓存名且**不含** "Loading workspace"（静态渲染不跑 effect，直接证明首帧无闪烁）；空缓存首访仍含 Loading。workspace-client.test.ts 验证 rename/delete 缓存联动。
5. 边界：深链首访两端皆空缓存 → 无 hydration mismatch；切换工作区 B 首访出一次 Loading 属预期；profile commit 变更靠下次导航后台 revalidate 自纠。

### 切片 B：落地页改版 + i18n 中文化（问题 2/3/4）

内部顺序：契约/DB → hub 页 → read-model/AppShell → Import 页 → locales/测试/README。

**B1 后端契约改造（推荐裁决：后端发机器码，前端持有全部文案）**。理由：活动文案读时计算零迁移；消费方全在 monorepo 单体部署；前端字符串→key 映射表会被后端改文案静默打破，且服务端插值的 "3 source documents" 无法翻译。strictContractObject 要求 schema 与 producer **同一 commit 落地，不可拆分部署**。
- `packages/contracts/src/source-role.ts`：新增 `workspaceHomeNextActionCodeSchema = z.enum(["import_source","bind_source_speakers","build_profile_version","start_chat_session","review_trace"])`；nextAction 改为 `{key, code}`（去 label/reason）；activity 改为 `{key, occurredAt, count?, detailText?, detailStatus?}`（去 label/detail；workspace 条目 detailText=displayName 用户数据原样渲染，profileBuild 条目 detailStatus）。
- `packages/db/src/workspace-repository.ts:534-628`：按上述发码；"No profile build status" 兜底串消失（null 时省略 detailStatus）。
- 同步更新 contracts.test.ts、workspace-repository.test.ts fixture。

**B2 hub 页（WorkspaceControlPage.tsx）**：
- 问题 2：删 hero Box（219-238）、`OrbitalWorkspaceMark`/`OrbitDot`/`workspaceInitials`（454-518）；删两 locale 的 `home.tagline`；删 ImportConversationPage.test.tsx:149 的 tagline 断言；grid 上方视觉间距由 executor 在 1440/1280/320 宽度目检补 `pt`。
- 问题 3：`WorkspaceHomeActivityPanel` 拆成两张玻璃卡（沿用 `glassPanelSx`，保留外层 `data-testid="workspace-home-activity"`，Playwright 脚本锚定它）：`NextActionCard`（新 testid `workspace-home-next-action`，仅 nextAction 存在时渲染，标题 `home.nextStep.title`，正文 `t(\`home.nextAction.${code}.label|reason\`)` + 打开按钮）与 `ActivityLogCard`（原 header + ExpandableListSection 或新空态）。空态按 TraceConsoleProfileBuildDetailView.tsx:653-660 的 emptyPanel 风格：居中图标 + `home.activity.emptyTitle`/`emptyHint`。
- 问题 4A：read-model.ts 删除 label/description 字段（routes 变纯结构 `{key, href, status?}`，read-model 从此无 UI 文案——本身就是防回归护栏）；模块卡标题复用 `t(\`common:nav.${route.key}\`)`（左侧导航已有全套中文），描述用新 key `workspace:home.moduleDescription.${key}`；"打开 {{label}}" 插值同改。
- 问题 4C：`ModuleStatusPill` 改 `t(\`common:status.${status}\`)`（照抄 AppShell StatusChip 模式，无新 key）。活动行 label 用 `t(\`home.activityLog.${key}\`)`，detail 依次取 detailText 原样 / count 走手工单复数 key（**不用** i18next `_one/_other` 后缀——parity 测试要求 en/zh key 集对称而 zh 无 one 类别）/ detailStatus 走 `home.activityLog.buildStatus.*`（`defaultValue` 兜底未知码）。
- 侧栏身份串：read-model `workspaceName` 改 optional、`activeProfileLabel` 改 `activeProfileCommitNumber?: number`；WorkspaceIdentityCard 渲染 `t("common:shell.workspaceLoading" | "shell.profileNone" | "shell.profileCommit")`。

**B3 Import 页（ImportConversationPage.tsx）**：
- Chip → `t("form.uploadedConversationTag")`。
- 字段规则表（:314）改 `t(\`canonical.fields.${row.field}\`)`；**复制用的英文 prompt 正文不动**（PRD §6 豁免）；新增 drift 守卫测试 canonical-conversion-prompt.test.ts 断言 en 值与 `row.rule` 逐条一致。
- 后端状态（369-380）走小型闭集映射 `t(\`status.parse.${s}\`, {defaultValue: s})` / `status.lifecycle.*`；quality warning 诊断长文不译（PR 注明）。**此小步可单独砍掉，不影响其余**。

**B4 i18n key 变更**：删 `home.tagline`、`home.activity.empty`、`home.activity.next`；新增（en+zh 同 commit，Plan agent 已给全表 zh 值，executor 派单时附上）：workspace.json 的 `home.nextStep.title`、`home.activity.emptyTitle/emptyHint`、`home.moduleDescription.*`（9 键）、`home.nextAction.*.label/reason`（5×2）、`home.activityLog.*`（9 键 + detail 单复数对 + buildStatus 7 键）；common.json 的 `shell.workspaceLoading/profileNone/profileCommit`；import.json 的 `form.uploadedConversationTag`、`canonical.fields.*`（8 键）、`status.parse.*`（4）、`status.lifecycle.*`（5）。
**B5 README**：packages/contracts、packages/db、apps/web 三处 README 按契约变更同步。

## 关键文件

- 切片 A：`apps/web/src/shell/AppShell.tsx`、`apps/web/src/workspaces/workspace-shell-cache.ts`（新）、`apps/web/src/workspaces/workspace-client.ts`、`apps/web/src/shell/AppShell.test.tsx`
- 切片 B：`apps/web/src/workspaces/WorkspaceControlPage.tsx`、`apps/web/src/shell/read-model.ts`、`packages/contracts/src/source-role.ts`、`packages/db/src/workspace-repository.ts`、`apps/web/src/import/ImportConversationPage.tsx`、`apps/web/src/i18n/locales/{en,zh}/{workspace,common,import}.json`、各对应测试 + 3 个 README

## 风险

- strict 契约：B1 的 schema 与 producer 必须同 commit，禁止部分落地。
- parity 测试对 en/zh 不对称零容忍；避免 `_one/_other` 后缀。
- hero 删除可能影响首屏锚点：`reflow-acceptance` / `check-viewport-fit` 锚定的 testid 全部保留，跑 `viewport:accept` 确认。
- hub 路由不在默认 hydration 矩阵内，需显式跑 zh+en 两侧。

## 验证（reviewer 亲自重跑）

1. `pnpm typecheck && pnpm test && pnpm lint && git diff --check`；contracts/db 两包测试显式跑。
2. `pnpm --filter web hydration:check`（zh、en 双侧，`PERSONA_CHECK_LANG=zh` 时 `<html lang="zh">`）。
3. Playwright zh 走查（`pm_lang=zh` cookie）：hub 页无 orb/tagline；下一步与近期动态两张独立卡；模块卡中文标题+描述；状态徽标"就绪/等待中"；侧栏"画像提交 #N"/"暂无画像版本"；空工作区出"暂无动态"空态卡。Import 页：chip"上传的对话"、字段表中文、复制按钮产出仍为英文 prompt。
4. Playwright 点击 Roles→Chat→Import→Trace 断言身份卡首次加载后不再出现 "Loading workspace"；硬刷新恰好出现一次。
5. `viewport:accept` 首屏锚点回归。

## 收尾

执行结果与验收证据沉淀 `docs/draft/083-web-ui-render-logic/`，reviewer pass 后经 reporter 落 fix 类型目录并 `/docs-finalize`。
