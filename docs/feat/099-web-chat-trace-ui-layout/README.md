---
type: feat
scope: web
layers: [web]
status: completed
date: 2026-07-11
---

# 099 — Web 表现层布局：追踪落地页满宽 + 对话页顶层块整块折叠

- 类型: feat（纯 `apps/web` 表现层；两个独立子项合并一张卡片交付）
- 来源: 用户反馈两处 UI 布局问题——①工作区「追踪」落地页在宽屏未占满主区宽度（对齐迁移页）；②对话页左侧「联系人」栏与右侧「记忆上下文」栏希望能整块折叠收起、节省空间。
- 分支: `claude/exciting-lichterman-d16a7c`（worktree），基线 `main@18647088`，单批 rebase 到 `4708d8f7` 后 FF 合入 main（提交 `c5a91c15`）。
- 范围边界: 只动 `apps/web` 表现层（布局外壳 + 折叠 UI）；未碰 API/契约/DB/worker/数据流；除既有 i18n key 复用外未改业务逻辑。
- 设计与切片: 见同目录 [design.md](./design.md)。

## 交付内容

### 子项 1 · 追踪落地页满宽（opt-in，向后兼容）
- `apps/web/src/shell/PageScrollShell.tsx`：`maxWidth` 由 `number` 扩为 `number | "none"`；`"none"` 时根 Box `maxWidth: "100%"` 填满 `AppShell` main 区，并派生 `data-fluid="true"`（确定性断言 seam）。默认值仍 `1180`，其余 6 个吃默认值的调用方（`RoleRegistryPage`、`ProfilePreviewPage`、`WorkspaceControlPage`、两个 trace detail 页等）行为逐字节不变。
- `apps/web/src/trace/TraceConsoleWorkspaceView.tsx`：仅落地页 `maxWidth={1180}` → `maxWidth="none"`。三栏仪表盘（筛选 196 | 时间线 1fr | 详情 340）随外壳变宽后中列吃满余宽。
- **未波及** chat detail / profile-build detail 两个 trace 详情页（维持 1180，长文本有界更可读）——用户只点名落地页，最小爆炸半径；如需扩展仅一行改动，列为 deferred。

### 子项 2 · 对话页两顶层块整块折叠（横向回收 + 持久化）
- 新增共享受控件 `apps/web/src/shell/CollapsiblePanel.tsx`：MUI `Collapse` + 玻璃拟态标题行 disclosure（原生 `<button>` + `aria-expanded`/`aria-controls`，chevron `ExpandLess`/`ExpandMore`，`Typography component="h2"` 保 heading 语义）。namespace 无关（所有可见/可及文案由 props 传入，组件内零字面量），玻璃外壳独占单层（调用方剥离自身 `glassPanelSx`，杜绝双层边框/阴影）。
- 选用 `Collapse` 而非再套 `Accordion`：记忆块内层已有嵌套 `MemoryContextAccordion`，外层再用 Accordion 会双 chevron / 样式打架；`Collapse` 让标题样式完全可控且不与内层折叠冲突（形成「外块折叠 + 内小节折叠」两级）。
- **折叠语义 = 横向回收空间**：`lg` 是定高（640）横向三栏，纯纵向折叠只留空洞、不加宽对话栏。故折叠态提升到 `PersonaChatContent`，驱动 `gridTemplateColumns`——侧栏折叠时从 270/320px 收成 52px 全高竖排 rail，中列 `minmax(0,1fr)` 吃满；`xs` 恒单列、退化为纵向手风琴（收起 body、保留横排标题头，真实省纵向滚动）。
- **持久化**：新增 `apps/web/src/shell/collapsible-panel-storage.ts`（web 首次引入 localStorage）。key 含 `workspaceId` + 块标识，默认展开；hydration-safe——首帧（SSR + 首次 client）恒默认展开，`useEffect` 于 hydration 后读 storage 修正，无 mismatch；`typeof window` 守卫 + try/catch 兜底存储损坏。
- `apps/web/src/chat/PersonaChatPage.tsx`：联系人块（仅 ready 分支）与记忆上下文块各包一层 `CollapsiblePanel`；`chat-contacts-title`/`chat-memory-context-title` testid 迁至折叠标题、默认展开首屏可见（viewport:check 骨架锚点不受影响）。
- **边界加固（A7）**：联系人的 loading/error 分支是普通玻璃盒/Alert、不渲染 rail。抽纯函数 `chatContactsColumnExpanded(expanded, status) = expanded || status !== "ready"`，令 grid 联系人列仅在 ready 态才允许收成 52px，loading/error 强制保持 270px——避免"此前折叠 + 此刻加载/报错"时玻璃盒被挤进细条列。

### 无新增 i18n key
块标题复用现有 `chat:contacts.title` / `chat:memoryContext.title`；disclosure 可及名取自可见标题 + `aria-expanded`（不加动作 aria-label，避免覆盖可见名、a11y 更优），故本次不新增文案 key。

## 验收证据

- **门禁（主会话 + reviewer 双独立复跑）**：`pnpm typecheck` 干净；`pnpm lint`（`--max-warnings=0`，`react/jsx-no-literals` 无告警）；`apps/web` vitest **38 files / 291 tests** 全绿（含新增 `PageScrollShell.test.tsx`、`CollapsiblePanel.test.tsx`、`chatContactsColumnExpanded` 四态回归锁、testid 迁移锁、折叠交互与持久化测试）。
- **浏览器验证（reviewer 亲验，在本任务 worktree 自起的 `:3001` dev server，checkout-match 已核）**：
  - 满宽：1920 宽下 trace 落地页 `data-fluid` 元素 width 1572、三栏 grid `196px 1004px 340px`、无横向溢出；回归护栏 roles / profile-preview 仍 `maxWidth:1180`、无 `data-fluid`。
  - 折叠：`lg` 点击联系人/记忆标题 → 该栏收成 52×640 竖排 rail、中列变宽、单层玻璃、内层记忆小节展开不受影响；折叠态经 `navigate` 刷新后仍保持（localStorage 生效）。
  - 移动端 `xs`（375）：三块单列堆叠、折叠为纵向收起（非 rail）、无横向溢出；trace 落地页 xs 回退文档流。
  - console：chat / trace 两页 onlyErrors 无报错、无 hydration warning。
  - 主题：应用为固定 Observatory 暗色主题，CollapsiblePanel 复用全站暗色玻璃 token，视觉一致（无 light/dark 分叉）。
- **reviewer 裁决**：Accept（A7 originally follow-up，已在本轮闭环修复）。

## 落点与并发说明
- 全部产品改动仅落 `apps/web`（10 文件），未泄漏到主检出；提交前两边 `git status` 复核。
- 同期并发会话已将 `.agents/skills/*` 废弃删除与设计类 subagent `model: fable→opus` 提交入 main（`4708d8f7`）；本任务分支 rebase 到其上后 FF，两者文件域互不相交、无冲突。

## 遗留 / deferred
- U1：两个 trace detail 页是否同样放宽满宽——本次不做（各一行 `maxWidth="none"` 即可，需同步 detail 页测试）。
- U2：超宽屏（>2100px）中列过宽收口——维持现状（常见 1440–1920 比例良好）。
- `CollapsiblePanel` 已按通用（namespace 无关、受控）设计，未来 trace/其他页可直接复用。
