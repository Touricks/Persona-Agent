# UI Finetune — 视口平铺与面板内滚动规范

Status: planned
Date: 2026-07-02
Owner docs: `docs/reference/UI_design/`（设计原型与目标截图）、`docs/audit/claude/验收标准提示词指导/20260702_2227.md`（验收方法论）

## 1. 核心目标

浏览器缩放 100% 时，每个页面的 UI 组件平铺在一屏内：用户**不需要上下滚动窗口**就能看到该页所有组件。长内容（角色列表、聊天记录、tool call 列表等）改为**面板内部滚动**，而不是把页面撑高。

适用基线（不变量的判定视口）：

- 桌面 lg 断点，视口 `1440×900` 与 `1280×800`，缩放 100%。
- `xs`/`md` 窄视口不在"零窗口滚动"目标内（移动端纵向滚动是合理行为），但不得出现横向滚动。

## 2. 现状审计（问题证据）

### 2.1 全局框架：整个应用建立在"文档流 + 窗口滚动"上

- `apps/web/src/app/globals.css:16-24`：`html, body { min-height: 100% }`，无 `height`/`overflow` 约束。
- `apps/web/src/shell/AppShell.tsx:499-505`（`observatoryRootSx`）：`minHeight: "100vh"`、仅 `overflowX: hidden`；workspace 分支的 `<main>`（`AppShell.tsx:160-171`）无 `height`/`maxHeight`/`overflow`。
- 结论：任何页面内容超过视口就滚动整个窗口。设计原型的框架相反：根节点 `height:100vh; overflow:hidden`，主内容区 `flex:1; height:100%; overflow-y:auto`（`PersonaMemory Observatory.dc.html:21,277`）。

### 2.2 Roles / Binding 页（用户点名问题 1）

- `apps/web/src/roles/RoleRegistryPage.tsx:491-499`（`RoleClassPanel`）：Target/Context People 列表直接 `roles.map` 进页面流，无 maxHeight、无滚动容器 —— 人多时列表无限变长。
- `RoleRegistryPage.tsx:523-542`（`RoleListItem`）：每张卡渲染 displayName + class chip + note + createdAt + updatedAt + Edit 按钮，信息过载。
- `RoleRegistryPage.tsx:830-842`（`SpeakerBindingPanel`）：speaker 决策列表同样无界。
- 原型对应规则（`PersonaMemory Observatory.dc.html:512-620`）：
  - Target/Context People 面板 = 可折叠头部 + 列表体 `max-height:300px; overflow-y:auto`；
  - Speaker Binding 列表体 `max-height:420px; overflow-y:auto`。

### 2.3 Chat 页（用户点名问题 2）

- `apps/web/src/chat/PersonaChatPage.tsx:889`：消息列表已写 `overflowY:"auto"`，但只有 `minHeight:330` 没有上限；外层会话面板 `PersonaChatPage.tsx:860` 是 `minHeight:{lg:640}` 且无 `height`/`maxHeight`。父容器高度无约束 ⇒ flex 子项随内容增长 ⇒ `overflowY:auto` 永远不触发 ⇒ 对话框随内容向下拓展、整页滚动。
- 原型对应规则（`PersonaMemory Observatory.dc.html:824` 附近）：三栏外层容器 `height:640px; max-height:70vh`；消息区 `flex:1; min-height:0; overflow-y:auto`；联系人栏与记忆栏各自 `overflow-y:auto`；composer 固定在底部。

### 2.4 同类问题清单（全 UI 扫描结果）

| 页面 | 主要撑高源 | 现有缓解 |
|---|---|---|
| `profile/ProfilePreviewPage.tsx` | `FactList`/`PatternList` 点击 "View all" 后整表进页面流（`:875-939`）；`RelationshipList`/`TopicList` 无上限 `.map`（`:947-1001`）；左列 accordion 默认展开 | 折叠上限 10 条（`previewListDisplayLimit`）；右栏 sticky |
| `profile/ProfileBuildPage.tsx` | `PersistedBuildRun` 的 candidate/version/issue/warning 各 `.map` 无界（`:765,778,880,950,1019`）；`ScopeSection` 角色全量列出（`:560`） | Timeline 与 Processed sources 已走 `ExpandableListSection` |
| `trace/TraceConsoleChatDetailView.tsx` | `toolCalls.map` 无界（`:296`） | 右栏 sticky；单条 JSON 截断 1200 字符 |
| `trace/TraceConsoleProfileBuildDetailView.tsx` | steps/candidates/workflowToolCalls/versionCommits 等多个无界 `.map`（`:144,213,265,292,299,334,346`） | 右栏 sticky |
| `workspaces/WorkbenchLandingPage.tsx` | workspace 目录网格随工作区数量线性变高（`:437-444`），自带 `minHeight:100vh` 根（`:281`） | 无 |
| `workspaces/WorkspaceControlPage.tsx` | 基本有界（模块卡固定、activity 已走 `ExpandableListSection:343-357`） | 低风险，仅验证 |
| `trace/TraceConsoleWorkspaceView.tsx` | timeline 已折叠为 1 行 + DraggableDialog（`:229-289`） | 接近达标，仅验证 |
| `workspaces/LandingAuthFacadePage.tsx` | 静态营销内容，低风险 | 仅验证 |

已有可复用的收纳组件：`shell/ExpandableListSection.tsx`（内联只渲染 latest，一整列表进 `DraggableDialog`，其 paper `maxHeight:85vh` 内部滚动，`DraggableDialog.tsx:99-141`）。

## 3. 目标布局规则（设计决策，已定）

- **D1 视口框架**：`globals.css` 增加 `html, body { height: 100% }`；`AppShell` workspace/catalog 根改为 `height: 100dvh; overflow: hidden`，`<main>` 改为 `height: 100%; overflowY: auto; overflowX: hidden`。窗口本身不再滚动；`<main>` 的滚动只作为兜底安全网，各页面在基线视口 + 标准数据量下不应触发它。
- **D2 长列表统一收纳策略（三选一，不新增第四种）**：
  1. 面板体 `maxHeight + overflowY:auto`（角色列表 300px、speaker binding 420px，对齐原型值）；
  2. 复用 `ExpandableListSection`（latest 内联 + 全量进 DraggableDialog）；
  3. 右侧信息栏保持 `position: sticky`。
  不引入分页、虚拟滚动、无限加载（P0 non-goal）。
- **D3 Roles 卡片降噪**：`RoleListItem` 只显示 头像缩写 + displayName + note；createdAt/updatedAt/class chip 从卡片移除；Edit 入口收进卡片右上角三点菜单（`IconButton aria-label="Role actions"` + MUI `Menu`，菜单项 "Edit"）。Edit dialog 行为与 API 调用不变。Target/Context People 两个面板合计高度 ≤ 主内容区高度的 1/2。
- **D4 Chat 固定高度会话框**：三栏 grid 外层在 lg 断点 `height: 640px; maxHeight: 70vh`（对齐原型）；消息列表 `flex:1; minHeight:0; overflowY:auto`（移除 `minHeight:330`）；联系人栏、记忆栏各自 `overflowY:auto`；composer 永远可见。新消息追加或会话切换时消息列表滚动到底部（`scrollTop = scrollHeight`，不使用平滑动画以保持确定性）。
- **D5 验收工具**：新增 `apps/web/scripts/check-viewport-fit.ts`（复用 `check-hydration.ts` 的 Playwright 模式），对指定路由断言 ①`document.scrollingElement.scrollHeight <= window.innerHeight + 1`（无窗口纵向滚动）②`document.scrollingElement.scrollWidth <= window.innerWidth + 1`（无横向滚动）。npm script：`viewport:check`。每个 slice 把自己的路由加入检查清单。
- **D6 SSR 稳定性**：所有改动是纯 CSS/结构调整，不引入 `Date.now`/随机 ID；`ExpandableListSection` 的 `expandListsForServerRender`/`disablePortalForServerRender` 语义保持。

## 4. Slice 拆分（一次一个，顺序执行）

| Slice | 范围 | 提示词 |
|---|---|---|
| A | 全局视口框架 + viewport-fit 检查脚本 | `prompts/slice-a-shell-viewport-frame.md` |
| B | Roles / Binding：people 面板收纳 + 卡片降噪 + binding 列表滚动 | `prompts/slice-b-roles-page.md` |
| C | Chat：固定高度会话框 + 三栏内部滚动 + 滚动到底部 | `prompts/slice-c-chat-page.md` |
| D | Profile Preview + Profile Build 长列表收纳 | `prompts/slice-d-profile-pages.md` |
| E | Trace 两个详情页 + Workbench 目录 + 低风险页验证 | `prompts/slice-e-trace-workbench.md` |

依赖：B–E 都以 A 合入为前置。B 与 C 之间无依赖，但按用户点名顺序先 B 后 C。

## 5. 全局不变量（每个 slice 都必须重申验证）

1. **零窗口滚动**（基线视口 + 该页标准数据量）：`viewport:check` 对该 slice 路由输出 `scrollDelta: 0`。
2. **零横向滚动**（含 xs 视口）。
3. **无契约漂移**：`git diff --stat` 不触碰 `packages/contracts`、`apps/api`、`apps/worker`；`docs/persona_memory_v10/ui/screen_to_contract_matrix.md` 无需新增 UI-owned product state（每份报告显式声明"已核对，无变更"或列出变更）。
4. **无新自由文本输入**：改动只删或收纳组件，不新增任何 TextField/自由输入（Testing policy）。
5. **Trace 只读、普通聊天零 DB 写**：布局改动不得触碰任何数据读写路径（`rg` 证明改动文件里无 fetch/client 调用变化）。
6. **既有测试断言不得为通过而放宽**：因需求本身导致的断言变更（如 Roles 卡片不再显示 createdAt）必须在报告中逐条列出理由。

## 6. 报告与证据

每个 slice 完成后在 `docs/persona_memory_v10/architecture/ui-finetune/report/slice-<X>.md` 提交证据清单，格式为逐条 **标准 → 命令 → 输出摘录/截图路径**；截图存 `report/assets/`。有未满足项必须写"未满足 + 原因"，禁止综述式"全部通过"。

全局回归固定尾栏（每个 slice 收口一次）：

```
pnpm typecheck && pnpm test && pnpm lint
git diff --check
pnpm --filter @persona-memory/web hydration:check
pnpm --filter @persona-memory/web viewport:check
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" <本 slice 触碰的实现文件>
```

外加：`apps/web/README.md` 模块清单核对（行为/组件清单变化时同步更新）。
