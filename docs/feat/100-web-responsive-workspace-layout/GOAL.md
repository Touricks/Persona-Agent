# 100 — Workspace 页面响应式宽度与非 Chat 板块折叠：执行计划

## 目标与运行上下文

- 工作目录：`/Users/carrick/.codex/worktrees/648e/person-agent`；本计划基线为 detached `HEAD=e5a380b8`。
- 产品真值：`PRD.md`、`docs/feat/099-web-chat-trace-ui-layout/design.md`、`docs/core/architecture/frontend.md`、`docs/core/architecture/modules/chat.md`。
- 只改 `apps/web` 和必要的 frontend 架构/模块 README 说明；不改 API、契约、worker、provider、DB 或数据流。
- 本批的“缩放”是响应式档位和离散展开/折叠；不实施拖拽 splitter 或连续 resize。

## 锁定决策

1. `AppShell` 继续只拥有导航、main 可用区、padding 与 scroll root；不全局移除/修改它的宽度逻辑。
2. `PageScrollShell` 拥有显式页面画布：`workspace` 为 `width:100%`、`maxWidth:1800`、超宽居中；`bounded` 维持 `1180` 可读宽。现有 `maxWidth` 调用可保留兼容，禁止把 detail 页无差别放宽。
3. Workspace Home、Import、Roles、Profile Build、Profile Preview、Chat 使用 workspace canvas；Trace overview 保持 workspace，Trace detail 保持 bounded。
4. Import/Chat 接入 PageScrollShell，但 Chat 的固定高度和内滚模型不在第一小提交重构范围内。
5. 多栏布局以实际页面内容容器为准：Chat 只有中心栏可保留至少 480px 时才允许三栏（canvas >= 1102px）；不足时，已有会话的 conversation/composer 必须单列第一，联系人和 memory 后置，且 memory 只要求可达而非首屏；移动端不显示 52px rail。
6. `CollapsiblePanel` 继续是受控 disclosure；扩充其非嵌套 action/摘要槽位并保持单层玻璃。首批只接 Roles 人物总览和 Profile Build readiness + 输入范围摘要组。
7. 折叠状态以 `workspaceId + panelId` 持久化；首次默认展开；loading/error/blocked/running 不允许历史折叠隐藏关键信息或主动作。

## 实施切片

### A. 页面画布 primitive（先行）

文件域：

- `apps/web/src/shell/PageScrollShell.tsx`
- `apps/web/src/shell/PageScrollShell.test.tsx`

工作：引入语义化 `widthMode`（或等价兼容 API），输出稳定 data attribute；workspace 画布为满主区、`maxWidth:1800`、`mx:auto`，bounded 为 1180。保留固定 viewport 与 body 内滚约束。

门禁：PageScrollShell server-render tests 覆盖 workspace/bounded/legacy；`pnpm typecheck`。

### B. 主链路宽度迁移（依赖 A）

文件域：

- `apps/web/src/workspaces/WorkspaceControlPage.tsx`
- `apps/web/src/import/ImportConversationPage.tsx`
- `apps/web/src/roles/RoleRegistryPage.tsx`
- `apps/web/src/profile/ProfileBuildPage.tsx`
- `apps/web/src/profile/ProfilePreviewPage.tsx`
- `apps/web/src/chat/PersonaChatPage.tsx`
- 对应现有页面测试

工作：目标页面 opt in workspace canvas；Import 与 Chat 迁入共享 shell。保留各页叶节点的阅读宽度。Chat 的真实容器宽度不足时强制单列或主区优先，绝不产生横向滚动或小于 480px 的中心对话栏。

门禁：各页 server-render 回归、Chat 逻辑/现有 testid 保持；typecheck/lint。

### C. 非 Chat 折叠（依赖 A，B 可并行但同文件写入时必须串行）

文件域：

- `apps/web/src/shell/CollapsiblePanel.tsx`
- `apps/web/src/shell/CollapsiblePanel.test.tsx`
- `apps/web/src/shell/collapsible-panel-storage.ts`
- `apps/web/src/roles/RoleRegistryPage.tsx`
- `apps/web/src/profile/ProfileBuildPage.tsx`
- 对应测试

工作：为 disclosure header 加可访问的摘要和非嵌套业务 action 槽位；Roles 人物总览、Build readiness/输入范围摘要各使用一个顶层纵向折叠。保留标题、人数/状态摘要与主动作；现有 Accordion/ExpandableList 不再包入同义层。状态持久化按 `roles`/`profile-build` scope 分隔。

门禁：happy-dom 交互、storage round trip、默认展开、刷新后恢复、blocked/error/running 强制完整展示，以及现有 critical testid 继续存在。

### D. 可重复的视口门禁与文档（依赖 B/C）

文件域：

- `apps/web/scripts/check-viewport-fit.ts`
- `apps/web/README.md`
- `docs/core/architecture/frontend.md`

工作：纳入 Import；新增 1920 desktop（建议同步 2560）；为 workspace canvas 加入占宽/居中断言，保留 320/390 无横溢、既有 skeleton anchors、fixed-viewport/inner scroll assertions。README 记录 widthMode 与非 Chat reuse；frontend.md 记录页面画布契约。

门禁：目标 vitest、`pnpm typecheck`、`pnpm lint`、`pnpm test`、`git diff --check`；正确 worktree 上的浏览器或 Playwright 浏览器验证。

## 验收口径

- 1920 桌面侧栏展开时 workspace 页面画布约占 1572px AppShell 内容区；大于 1800px 时对称居中收口。
- 1280/1440/1920 与 390/320 均无横向溢出；首屏锚点服从当前任务优先级。窄 canvas 的 Chat 必须优先 composer；Build/Preview 的单列或强制展开状态不以历史 timeline/read-model 作为首屏硬锚点；条件性 PersonaDocument 数据段仅在 fixture 具备数据时校验。
- Chat 三栏态中心对话列 >=480px；否则降级，移动端无竖排 rail。
- Roles/Build 折叠在首次加载展开，标题/摘要/动作常驻，刷新同工作区保持偏好，不同工作区隔离，异常/运行状态不被隐藏。
- Trace detail 未被本任务放宽；API/数据契约无变化。

## 风险与后续

- Container-query/MUI sx 的实机兼容必须用当前 worktree 的浏览器验证；如不可用，使用等价 CSS grid 条件但不得退回单纯 viewport `lg` 判断。
- 当前 `:3000/:8787` 若属于其他活跃 worktree，禁止停止；另起本 worktree 服务端口或报告浏览器 gate 阻塞。
- 连续 resize 需单独产品卡，包含 `role=separator`、键盘、最小/最大宽度、持久化和移动端退化。
