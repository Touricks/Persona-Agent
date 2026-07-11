---
type: feat
scope: web
layers: [web]
status: completed
date: 2026-07-11
---

# 099 · Web 表现层布局：追踪落地页满宽 + 对话页顶层块整块折叠

- Status: Draft（技术方案，供 executor 直接实现）
- Last Updated: 2026-07-11
- 基线：`main` @ `18647088`
- 范围边界：只动 `apps/web` 表现层；不碰 API/契约/DB/worker/数据流；除 i18n 文案外不改业务逻辑。
- 关联 ADR：ADR-007（Trace Console read-only）——本方案纯表现层，不新增任何写操作，无冲突。
- 关联模块真值：`docs/core/architecture/modules/chat.md`（trace/web 无独立模块页）。

---

## 0. 决策摘要（每条一句话结论 + 理由）

| # | 决策点 | 结论 | 理由 |
|---|--------|------|------|
| 1 | PageScrollShell 满宽机制签名 | `maxWidth?: number \| "none"`，默认仍 `1180`；`"none"` 时根 Box `maxWidth: "100%"` | 向后兼容零改动（现有 7 个不传/传数值的调用方行为完全不变），语义直白 |
| 2 | 满宽范围 | **只放宽追踪落地页** `TraceConsoleWorkspaceView`（第 92 行 `1180`→`"none"`）；两个 detail 页维持 1180 | 用户只点名落地页；detail 页长文本（JSON 摘要、消息卡）在有界测量下更可读；最小爆炸半径 |
| 3 | 超宽屏（≥1600/1920）三栏比例 | **维持现状不设上限**（中列 `minmax(0,1fr)` 独吞余宽） | 常见目标显示器 1440–1920 下中列约 700–1000px 比例协调；加上限会重现用户抱怨的右侧空白 |
| 4 | 折叠交互模型 | 状态提升到 `PersonaChatContent`，**折叠同时回收横向 grid 空间**（父 grid `gridTemplateColumns` 随折叠态把侧栏改窄轨）；lg 折叠态呈全高细条 rail，xs 退化为普通纵向手风琴 | lg 是定高（640）横向三栏，纯纵向折叠既不加宽中列也留空洞，唯有改 grid 模板才有意义 |
| 5 | 折叠件实现 | 新建共享 `CollapsiblePanel`（`shell/CollapsiblePanel.tsx`），用 MUI `Collapse` + 可点击标题行（disclosure button），**CollapsiblePanel 独占玻璃外壳** | 记忆块内层已有嵌套 `Accordion`，外层再 Accordion 会双 chevron/样式打架；玻璃上移避免双层边框阴影 |
| 6 | a11y 语义 | 标题行整体是 `component="button" + aria-expanded + aria-controls`，可及名来自可见标题文本；chevron `aria-hidden`；**不加动作 aria-label** | 镜像仓内既有可及折叠件 `TraceConsoleProfileBuildDetailView.tsx:432-457`；额外 aria-label 会覆盖可见标题名、反而更差 |
| 7 | 持久化 | **localStorage 持久化**，默认展开，hydration-safe（首帧默认态 + `useEffect` 读 storage 修正），抽 `shell/collapsible-panel-storage.ts`，key 含 `workspaceId`+块标识 | 对齐原始诉求"按块持久化、刷新/切会话保留、默认展开"；useEffect 修正避免 SSR mismatch |
| 8 | testid | `chat-contacts-title` / `chat-memory-context-title` 迁移到 CollapsiblePanel 标题行、始终在 DOM；`trace-console-title` 不动 | viewport:check 骨架锚点断言这些 testid 首屏可见（默认展开保证可见） |
| 9 | i18n | 复用现有 `chat:contacts.title` / `chat:memoryContext.title` 作块标题；CollapsiblePanel 不绑定 namespace，标题字符串由 `PersonaChatContent` 用 `t()` 传入 | shell 组件保持通用；不需要新增 aria-label key（见决策 6） |
| 10 | commit type | 推荐拆两个 commit：`fix(trace,web)`（子项1 落地页满宽）+ `feat(chat,web)`（子项2 折叠）；若单 commit 用 `feat(web)` | 子项1 是布局修正，子项2 是新能力 |

---

## 1. 子项 1：追踪落地页满宽

### 1.1 PageScrollShell 签名与根 Box 分支（diff 级）

文件：`apps/web/src/shell/PageScrollShell.tsx`

props 接口（第 7-14 行）改：

```ts
interface PageScrollShellProps {
  banner?: ReactNode;
  bodySx?: SxProps<Theme>;
  children: ReactNode;
  header: ReactNode;
  maxWidth?: number | "none";   // was: number
  screenLabel: string;
}
```

函数签名默认值不变（第 17 行）：`maxWidth = 1180`。

根 Box（第 19-29 行）改两处：

```tsx
<Box
  data-screen-label={screenLabel}
  {...(maxWidth === "none" ? { "data-fluid": "true" } : {})}   // 新增：可断言的 seam（见 1.3）
  sx={{
    display: "flex",
    flexDirection: "column",
    height: { xs: "auto", lg: "100%" },
    maxWidth: maxWidth === "none" ? "100%" : maxWidth,          // 改：none → 100%
    minHeight: 0,
    overflow: { xs: "visible", lg: "hidden" }
  }}
>
```

`maxWidth: "100%"` 让 shell 填满 AppShell main 区（main 区已在 `AppShell.tsx:203-218` 提供 `px` 内边距与 `width: calc(100% - 260px)`），不会横向溢出。

**向后兼容论证**：默认值仍 `1180`；`"none"` 是新增可选取值。除被改的 `TraceConsoleWorkspaceView` 外，其余 6 个调用方——`TraceConsoleChatDetailView`、`TraceConsoleProfileBuildDetailView`、`RoleRegistryPage`、`ProfilePreviewPage`、`WorkspaceControlPage`、`ProfileBuildPage`（均不传 maxWidth 吃默认 1180）——渲染行为逐字节不变（`data-fluid` 仅在 `"none"` 时出现）。

### 1.2 只让落地页 opt-in 满宽

文件：`apps/web/src/trace/TraceConsoleWorkspaceView.tsx:92`

```tsx
maxWidth="none"   // was: maxWidth={1180}
```

其余不动。三栏 grid（`TraceConsoleWorkspaceView.tsx:138-148` 的 `gridTemplateColumns: { xs: "1fr", lg: "196px minmax(0, 1fr) 340px" }`）随 shell 变宽后中列自然吃满余宽——这是期望结果。

### 1.3 测试 seam：`data-fluid`

emotion 在 `renderToStaticMarkup` 下把 `sx.maxWidth` 编译成 hash className、不产出可断言的内联样式，因此新增 `data-fluid="true"`（仅 `maxWidth==="none"` 时出现）作为确定性断言点。该属性由 prop 派生、server/client 一致，无 hydration 风险，且语义上标示"满宽布局模式"，非纯测试脚手架。

### 1.4 超宽屏比例：维持现状（明确结论）

不给中列或容器加上限。测算：1920 视口下 AppShell main 内容宽 ≈ 1920−260(sidebar)−88(px) ≈ 1572，中列 ≈ 1572−196−340−32(gap) ≈ 1004px，比例良好。真正超宽（>2100px）为该工具罕见场景，判定为可接受、不引入复杂度。若产品后续要求收口，一行 mitigation 可用（`ReadyTraceConsole` 外层加 `maxWidth: 1800, mx: "auto"`），本方案不实施以兑现"占满宽度"。

### 1.5 detail 页不波及（明确结论 + 已读确认）

已读 `TraceConsoleChatDetailView.tsx:117-126` 与 `TraceConsoleProfileBuildDetailView.tsx:109-118`：两者均为 `gridTemplateColumns: { lg: "minmax(0, 1fr) 340px" }` 的两栏（主内容 + 340 侧栏），承载长 JSON 摘要 / 消息卡 / TraceFact 网格。裁定**维持 1180**：长文本在有界测量下可读性更好，且用户未点名。放宽只需将各自 `PageScrollShell` 补 `maxWidth="none"`（一行），列为显式 deferred 后续项，不在本任务实施。

---

## 2. 子项 2：对话页顶层块整块折叠

### 2.1 CollapsiblePanel 组件契约

新文件：`apps/web/src/shell/CollapsiblePanel.tsx`（`"use client"`）。**受控组件**（状态由父持有，因为父 grid 需要折叠态算列宽）。**不 `useTranslation`**——所有可见/可及文案由 props 传入（shell 组件保持 namespace 无关）。

#### props 表

| prop | 类型 | 必填 | 说明 |
|------|------|------|------|
| `expanded` | `boolean` | 是 | 受控展开态 |
| `onToggle` | `() => void` | 是 | 点击标题行触发；父负责翻转 + 持久化 |
| `title` | `string` | 是 | 已由调用方 `t()` 翻译的块标题（可见 + 提供 button 可及名） |
| `titleTestId` | `string` | 是 | 挂到标题文本元素的 `data-testid`（迁移 `chat-contacts-title` 等） |
| `contentId` | `string` | 是 | 折叠体 `id`，供 button `aria-controls` 指向 |
| `fillHeight` | `boolean` | 否（默认 `false`） | `true`：lg 定高填充 + 内部滚动 + 折叠态呈全高细条 rail；`false`：普通纵向手风琴（自然高度） |
| `shellSx` | `SxProps<Theme>` | 否 | 合并进玻璃外壳（如 `{ borderColor: "rgba(34,197,94,0.28)" }` 强调色） |
| `bodySx` | `SxProps<Theme>` | 否 | 合并进折叠体内容 Box（如 `{ overflowY: { lg: "auto" }, pr: 0.5 }`） |
| `children` | `ReactNode` | 是 | 折叠体内容（**已剥离自身玻璃盒**，见 2.3） |

> 说明：不引入 `defaultExpanded`/`storageKey` 到组件内——持久化与默认态住在父（见 2.5），组件纯受控。这样同一 grid 折叠态能一处驱动三处（左列宽、中列、右列宽）。

#### DOM 结构图（避免双层玻璃）

```
<Box sx={shellSx'}>                         ← grid item；独占玻璃(glassPanelSx)+height/flex；单层 border/shadow
  ├─ <Typography component="h2" sx={{ m:0 }}>   ← 语义 heading 包裹 button（镜像 MUI Accordion a11y）
  │    └─ <Box component="button" type="button"  ← disclosure；整行大点击区
  │         aria-expanded={expanded}
  │         aria-controls={contentId}
  │         onClick={onToggle}
  │         sx={headerSx}>                        ← flexShrink:0；方向随 fillHeight+expanded 切横/纵
  │         ├─ <Box component="span" data-testid={titleTestId} sx={titleSx}>{title}</Box>  ← writingMode 随态切
  │         └─ {expanded ? <ExpandLessIcon/> : <ExpandMoreIcon/>}   ← MUI 图标默认 aria-hidden
  │
  └─ <Collapse in={expanded} sx={collapseSx} timeout="auto"
              id 不放这（id 放内层 body 以匹配 aria-controls）>
       └─ <Box id={contentId} sx={bodySx'}>{children}</Box>   ← 内滚区（fillHeight 时 height:100%+overflow）
</Box>
```

玻璃归属：**CollapsiblePanel 独占 `glassPanelSx`**（外壳）。调用方（renderReadyContactsPanel / renderMemoryContextPanel）的内容 Box **剥离 `glassPanelSx`**，只保留内部布局（搜索框、联系人滚动列表 / 手风琴 Stack）。强调色边框通过 `shellSx={{ borderColor: ... }}` 传入。杜绝双层 border/shadow。

#### 关键 sx（load-bearing）

```ts
// 外壳：fillHeight 时定高填充列并 flex 纵向布局；非 fillHeight 为自然高玻璃盒
const shellBase = fillHeight
  ? { ...glassPanelSx, display: "flex", flexDirection: "column",
      height: { lg: "100%" }, minHeight: 0, overflow: { lg: "hidden" } }
  : { ...glassPanelSx };

// 标题行：fillHeight+lg+折叠 → 竖排 rail 头；其余横排
const headerSx = {
  alignItems: "center", background: "transparent", border: 0, color: "inherit",
  cursor: "pointer", display: "flex", gap: 0.75, flexShrink: 0, p: 0, textAlign: "left",
  width: "100%",
  flexDirection: fillHeight ? { xs: "row", lg: expanded ? "row" : "column" } : "row",
  justifyContent: fillHeight ? { xs: "space-between", lg: expanded ? "space-between" : "flex-start" } : "space-between"
};

// 标题文本：rail 态竖排
const titleSx = {
  ...panelEyebrowSx,   // 复用调用方原 eyebrow 视觉；shell 内可定义等价常量
  writingMode: fillHeight ? { xs: "horizontal-tb", lg: expanded ? "horizontal-tb" : "vertical-rl" } : "horizontal-tb"
};

// Collapse：fillHeight+展开 时 flex 填充剩余高并让内层 100% 以承载内滚
const collapseSx = fillHeight
  ? { minHeight: 0, ...(expanded ? { flex: { lg: 1 } } : {}),
      "& .MuiCollapse-wrapper": { height: { lg: "100%" } },
      "& .MuiCollapse-wrapperInner": { height: { lg: "100%" } } }
  : undefined;
```

> `flex: { lg: 1 }` 仅在 `expanded` 时施加，使 `in={false}` 折叠态高度归 0（rail 只剩竖排头）；`flex:1`（= `1 1 0%`）的 flex-basis `0%` 覆盖 MUI 进入后写入的内联 `height:auto`，从而填满 flex 列，内层 `height:100% + overflowY:auto` 得到有界内滚。xs 不施加 `flex`，走文档流自然高度。

`panelEyebrowSx` 在 chat 与 trace 两处各有定义（`PersonaChatPage.tsx:2232` color `#4ade80`；trace 用 `#fbbf24`）。CollapsiblePanel 不应硬编码某一色——标题视觉由调用方通过 `shellSx`/`bodySx` 或一个可选 `titleSx` prop 传入；**追加可选 prop `titleSx?: SxProps<Theme>`**（默认一个中性 eyebrow），chat 调用方传绿色 eyebrow。

### 2.2 横向 vs 纵向折叠——选定交互模型（关键裁定）

lg 是定高（`PersonaChatPage.tsx:717-726`：`gridTemplateColumns: { lg: "270px minmax(0,1fr) 320px" }, height: { lg: 640 }, maxHeight: { lg: "70vh" }`）横向三栏。纯纵向 `Collapse` 在定高行里收起一栏高度只会留下空洞、且不加宽中列——无价值。故裁定：**折叠同时回收横向空间**。

- **状态提升**：折叠布尔 `contactsExpanded` / `memoryExpanded` 住在 `PersonaChatContent`（因为父 grid 的 `gridTemplateColumns` 必须读到它们）。CollapsiblePanel 受控。
- **父 grid 四组合列定义**（左=联系人，中=对话不可折，右=记忆）：

  ```ts
  const CONTACTS_COL = "270px";
  const MEMORY_COL = "320px";
  const COLLAPSED_COL = "52px";   // 折叠 rail 宽

  gridTemplateColumns: {
    xs: "1fr",
    lg: `${contactsExpanded ? CONTACTS_COL : COLLAPSED_COL} minmax(0, 1fr) ${memoryExpanded ? MEMORY_COL : COLLAPSED_COL}`
  }
  ```

  | 组合 | lg 列定义 |
  |------|-----------|
  | 两块都展开（默认） | `270px minmax(0, 1fr) 320px`（与现状一致） |
  | 联系人折叠 | `52px minmax(0, 1fr) 320px` |
  | 记忆折叠 | `270px minmax(0, 1fr) 52px` |
  | 两块都折叠 | `52px minmax(0, 1fr) 52px` |

- **折叠态外观**：因外壳 `height: { lg: "100%" }`（填满 640 行），折叠列自然成为 52px 宽、全高的细条 rail（竖排标题 + chevron），无空洞——rail 观感是定高行的自然产物，无需额外 `alignSelf`。
- **xs 退化**：`gridTemplateColumns` 恒 `"1fr"`（单列堆叠），折叠只做纵向 `Collapse`（收起 body、保留横排标题头），真实节省纵向滚动——对手机友好。CollapsiblePanel 由 `fillHeight + expanded` 自行在 lg 折叠时切竖排、xs 恒横排。

被否决备选：(a) 纯纵向不回收横向——lg 无价值；(b) 折叠列用 `max-content` 顶部 pill + `alignSelf:start`——留下空洞、观感碎。选 rail 因定高行下最干净。

### 2.3 PersonaChatContent 接入

文件：`apps/web/src/chat/PersonaChatPage.tsx`

1. `PersonaChatContent`（第 683-768）内新增状态与持久化（见 2.5），及 `toggleContacts` / `toggleMemory`。
2. grid（第 717-727）的 `gridTemplateColumns` 换成 2.2 的四组合表达式；其余（gap/height/maxHeight/minHeight/mt）不动。中列 `renderConversationPanel` 不变。
3. **联系人**：只包 ready 分支。把 `contactsExpanded` / `onToggleContacts` 及标题/testid 透传到 `renderContactsPanel`（第 772）→ `renderReadyContactsPanel`（第 815）。在 `renderReadyContactsPanel` 的 return（第 859-895）：
   - 外层 `<Box sx={{...glassPanelSx, borderColor..., display:flex, flexDirection:column, height:100%, overflow:hidden}}>` 换成 `<CollapsiblePanel fillHeight expanded={contactsExpanded} onToggle={onToggleContacts} title={t("contacts.title")} titleTestId="chat-contacts-title" contentId="chat-contacts-content" shellSx={{ borderColor: "rgba(34,197,94,0.28)" }} titleSx={panelEyebrowSx} bodySx={{ display:"flex", flexDirection:"column", minHeight:0, height:{lg:"100%"} }}>`。
   - 移除内部原第 862-864 的标题 `<Typography data-testid="chat-contacts-title">`（迁移到 CollapsiblePanel 头）。body 内保留 `TextField` 搜索 + `chat-contact-scroll` 滚动列表（`flex:1, minHeight:0, overflowY:auto` 结构不变）。
   - loading（第 789-798）/ error（第 799-801 `renderProfileErrorState`）分支**不动**（非折叠玻璃盒；此时 `contactsExpanded` 恒默认 true → 列 270px）。
4. **记忆**：`renderMemoryContextPanel`（第 1378）总是折叠。外层 `<Box sx={{...glassPanelSx, borderColor..., height:100%, overflowY:auto}}>`（第 1412）换成 `<CollapsiblePanel fillHeight expanded={memoryExpanded} onToggle={onToggleMemory} title={t("memoryContext.title")} titleTestId="chat-memory-context-title" contentId="chat-memory-context-content" shellSx={{ borderColor: "rgba(34,197,94,0.28)" }} titleSx={panelEyebrowSx} bodySx={{ overflowY:{lg:"auto"}, pr:0.5 }}>`。
   - 移除第 1414-1416 的标题 `<Typography data-testid="chat-memory-context-title">`（迁移到头）。body 保留 `<Stack spacing={1.2}>` 里的告警 + 4 个 `MemoryContextAccordion`（内层嵌套 Accordion 保持不变——外层 Collapse 不与之冲突）。
5. `renderContactsPanel` / `renderMemoryContextPanel` 的参数对象各加 `expanded` / `onToggle`（透传自 `PersonaChatContent`）。

> 内滚保持：展开态下 CollapsiblePanel `fillHeight` 分支复现今日的"定高 640 + 内部 `overflowY:auto`"，滚动行为不回归。

### 2.4 a11y

- 标题行 = `component="button" type="button"`，`aria-expanded={expanded}`，`aria-controls={contentId}`；折叠体 Box 挂 `id={contentId}`。
- 可及名来自 button 内可见标题文本（`{title}`）；折叠状态由 `aria-expanded` 播报——**不加动作 aria-label**（会覆盖可见名、与既有 `TraceConsoleProfileBuildDetailView.tsx:432-451`、`MemoryContextAccordion` a11y 一致）。
- chevron 用 MUI `ExpandLessIcon`/`ExpandMoreIcon`（无 `titleAccess` 时默认 `aria-hidden`）。
- 键盘可达：原生 `<button>` 天然 Tab 可达 + Enter/Space 触发；无需手写 keydown。
- heading 语义：`<Typography component="h2">` 包裹 button（MUI Accordion 同款），保留标题层级导航。

### 2.5 持久化（hydration-safe）

新文件：`apps/web/src/shell/collapsible-panel-storage.ts`

```ts
// 会话间保留折叠态；SSR / 无 window 守卫；存储损坏时静默回退默认。
const PREFIX = "pm:collapsible-panel";

export function collapsiblePanelStorageKey(scope: string, workspaceId: string, panelId: string): string {
  return `${PREFIX}:${scope}:${workspaceId}:${panelId}`;
}

// 返回已存的 expanded 布尔；无值 / 无 window / 解析失败 → undefined（调用方用默认态）。
export function readCollapsiblePanelExpanded(key: string): boolean | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? undefined : raw === "true";
  } catch {
    return undefined;
  }
}

// 写 expanded 布尔；无 window / 配额异常静默忽略。
export function writeCollapsiblePanelExpanded(key: string, expanded: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(key, expanded ? "true" : "false");
  } catch {
    /* ignore */
  }
}
```

`PersonaChatContent` 内：

```tsx
const contactsKey = collapsiblePanelStorageKey("chat", workspaceId, "contacts");
const memoryKey = collapsiblePanelStorageKey("chat", workspaceId, "memory");

const [contactsExpanded, setContactsExpanded] = useState(true);   // 首帧默认展开（SSR + 首次 client 一致）
const [memoryExpanded, setMemoryExpanded] = useState(true);

useEffect(() => {
  const c = readCollapsiblePanelExpanded(contactsKey);
  if (c !== undefined) setContactsExpanded(c);
  const m = readCollapsiblePanelExpanded(memoryKey);
  if (m !== undefined) setMemoryExpanded(m);
}, [contactsKey, memoryKey]);

const toggleContacts = () =>
  setContactsExpanded((v) => { const n = !v; writeCollapsiblePanelExpanded(contactsKey, n); return n; });
const toggleMemory = () =>
  setMemoryExpanded((v) => { const n = !v; writeCollapsiblePanelExpanded(memoryKey, n); return n; });
```

**hydration 安全**：首帧（server + 首次 client render）恒用默认 `true`，无 mismatch；`useEffect` 在 hydration 之后读 storage 修正（若曾折叠会有一次 post-hydration 视觉切换，符合任务认可的模式）。这是 web 首次引入 localStorage——helper 抽小函数集中守卫，值得（未来其他面板可复用）。

**与 viewport:check 关系**：check 用全新 `browser.newContext()`（localStorage 空）且从不 toggle，故两块恒默认展开 → 骨架锚点 `chat-contacts-title` / `chat-memory-context-title` 首屏可见。安全。

**hydration:check 关系**：该脚本只覆盖 `workbench`/`landing` 路由（`check-hydration.ts:22-25`），不含 chat/trace，故不直接门禁本改动；方案仍保持 hydration-safe 作为通用纪律。

### 2.6 i18n key 清单

块标题**复用现有 key**，无需新增：

| key | zh | en | 现状 |
|-----|----|----|------|
| `chat:contacts.title` | Persona 联系人 | Persona contacts | 已存在 |
| `chat:memoryContext.title` | 记忆上下文 | Memory context | 已存在 |

**新增文案**：无（按决策 6 不加动作 aria-label；标题走复用 key）。CollapsiblePanel 内任何可见文本/aria 都经 props 传入（调用方 `t()`），组件内零字面量，满足 `react/jsx-no-literals`（`eslint.config.mjs:49`，`noStrings:true, ignoreProps:true`）。

> 若 review 坚持要显式动作标签：可加 `chat:panel.collapse`/`chat:panel.expand`（zh 收起/展开、en Collapse/Expand）并作为 `aria-label` 传入——但本方案**不推荐**（覆盖可见名、a11y 更差）。

---

## 3. 切片执行计划（有序 + 并行标注）

文件域互不冲突的切片可并行派单。A / B / C 三片文件域完全disjoint、可同时派 3 个 executor；D 依赖 B（组件）+ C（i18n）完成后再派。

### Slice A — 追踪落地页满宽（可并行，独立）
文件域：`apps/web/src/shell/PageScrollShell.tsx`、`apps/web/src/trace/TraceConsoleWorkspaceView.tsx`、`apps/web/src/trace/TraceConsoleWorkspaceView.test.tsx`、新 `apps/web/src/shell/PageScrollShell.test.tsx`

步骤：
1. PageScrollShell：props `maxWidth?: number | "none"`；根 Box `maxWidth: maxWidth === "none" ? "100%" : maxWidth`；`maxWidth === "none"` 时加 `data-fluid="true"`。
2. TraceConsoleWorkspaceView.tsx:92 `maxWidth={1180}` → `maxWidth="none"`。
3. 新增 `PageScrollShell.test.tsx`（`renderToStaticMarkup`）：默认（不传/传数值）html **不含** `data-fluid`；传 `maxWidth="none"` html **含** `data-fluid`。
4. TraceConsoleWorkspaceView.test.tsx：追加 `expect(html).toContain('data-fluid')`（现有文本断言保持）。

验收门：`pnpm typecheck` + `pnpm lint` + `pnpm test`（相关 vitest 绿）。

### Slice B — CollapsiblePanel 组件 + storage helper（可并行，独立）
文件域：新 `apps/web/src/shell/CollapsiblePanel.tsx`、新 `apps/web/src/shell/collapsible-panel-storage.ts`、新 `apps/web/src/shell/CollapsiblePanel.test.tsx`

步骤：
1. `collapsible-panel-storage.ts`：按 2.5 三个导出（key 生成 + read + write），全带 window 守卫 + try/catch。
2. `CollapsiblePanel.tsx`：按 2.1 契约 + DOM 结构 + sx。受控；不 `useTranslation`；零可见字面量。图标 `ExpandLessIcon`/`ExpandMoreIcon`。
3. `CollapsiblePanel.test.tsx`（`// @vitest-environment happy-dom` + `@testing-library/react`）：
   - `expanded=true`：标题 testid 在 DOM、button `aria-expanded="true"`、`aria-controls` 指向存在的 `contentId`、body children 可见。
   - `expanded=false`：button `aria-expanded="false"`。
   - 点击标题 button → `onToggle` 被调一次（受控，`expanded` 不自变）。
   - storage helper 单测：round-trip（write 后 read 得 true/false）；未写时 read 返回 `undefined`。

验收门：`pnpm typecheck` + `pnpm lint` + `pnpm test`（新测试绿）。

### Slice C — chat i18n（可并行，独立）
文件域：`apps/web/src/i18n/locales/zh/chat.json`、`apps/web/src/i18n/locales/en/chat.json`

步骤：本方案不新增 key（复用 `contacts.title` / `memoryContext.title`）。**此片实际为空**——除非 review 采纳 §2.6 备选动作标签，则加 `chat:panel.collapse`/`chat:panel.expand`。默认跳过 Slice C。

### Slice D — PersonaChatContent 接入（依赖 B + C）
文件域：`apps/web/src/chat/PersonaChatPage.tsx`、`apps/web/src/chat/PersonaChatPage.test.tsx`

步骤：
1. import `CollapsiblePanel` + storage helper。
2. `PersonaChatContent` 内加两个折叠布尔 state + `useEffect` 读 storage + 两个 toggle（§2.5）。
3. grid `gridTemplateColumns` 换四组合表达式（§2.2）；其余样式不动。
4. 联系人 ready 分支包 `CollapsiblePanel`（`fillHeight`），迁 `chat-contacts-title` 到头，剥离内层 glass，透传 `expanded`/`onToggle`（§2.3.3）。loading/error 分支不动。
5. 记忆分支包 `CollapsiblePanel`（`fillHeight`），迁 `chat-memory-context-title` 到头，剥离内层 glass，保留内层 `MemoryContextAccordion`（§2.3.4）。
6. PersonaChatPage.test.tsx：
   - 追加断言：ready 态 html 含 `data-testid="chat-contacts-title"` 与 `data-testid="chat-memory-context-title"`（迁移锁）；含 `aria-expanded`；默认展开下现有 body 文本断言（"Persona contacts"/"Reply status"/"Memory used"/"Import chat into memory" 等）全部保持绿。
   - 新增 happy-dom 交互测试（可选但推荐）：`render` `PersonaChatContent` ready 态，`fireEvent.click` 联系人标题 button，`waitFor` 断言 `writeCollapsiblePanelExpanded` 已写 `false`（或 DOM `aria-expanded` 变 false）；及 localStorage 预置 collapsed → mount 后 effect 使其折叠。

验收门：`pnpm typecheck` + `pnpm lint` + `pnpm test`（PersonaChatPage 全绿）。

---

## 4. 门禁清单

| 门禁 | 是否适用 | 说明 |
|------|---------|------|
| `pnpm typecheck` | 是 | 根 `tsc --noEmit`；每片必过 |
| `pnpm lint` | 是 | `eslint --max-warnings=0`；重点 `react/jsx-no-literals`（CollapsiblePanel 零可见字面量） |
| `pnpm test` | 是 | vitest；Slice A/B/D 各自新测 + 现有全绿 |
| `viewport:check` | 适用但需 running server | 断言 chat `chat-contacts-title`/`#persona-chat-message`/`chat-memory-context-title` 首屏可见（默认展开满足）、trace `trace-console-title` 可见、满宽不致横向溢出（`fitsDocumentX`）。executor 若无 dev 服务可跳过、由主会话验收 |
| `hydration:check` | 不直接适用 | 脚本只覆盖 workbench/landing；本改动仍保持 hydration-safe |

---

## 5. executor 特别当心的坑

1. **testid 必须迁移不丢**：`chat-contacts-title` 现挂 `PersonaChatPage.tsx:862`、`chat-memory-context-title` 现挂 `:1414`，都要跟到 CollapsiblePanel 标题文本元素、**默认展开时首屏可见**（否则 `viewport:check` 骨架锚点红）。`trace-console-title`（`TraceConsoleWorkspaceView.tsx:86`）不动。
2. **玻璃勿双层**：CollapsiblePanel 独占 `glassPanelSx`；调用方内容 Box 必须**剥离**自己的 `glassPanelSx`（否则 border/blur/shadow 叠两层）。强调色边框走 `shellSx`。
3. **`react/jsx-no-literals` 棘轮**（`apps/web/**/*.tsx` 全量）：CollapsiblePanel 内零可见文本字面量——`title`/testid/aria 全经 props；chevron 是图标不含文本。
4. **SSR / window 守卫**：storage helper 必须 `typeof window === "undefined"` 早返回 + try/catch；state 首帧默认 `true`，只在 `useEffect` 内改——严禁在 render 期读 localStorage（会 SSR 崩或 hydration mismatch）。
5. **内滚不回归**：`fillHeight` 展开态要复现今日"定高 640 + 内部 `overflowY:auto`"；`flex:{lg:1}` 只在 `expanded` 施加，`.MuiCollapse-wrapper/wrapperInner` 需 `height:{lg:"100%"}`。若 Collapse-flex 填充在实机表现异常（内容被裁不滚），允许 fallback：`fillHeight` 展开态改为直接渲染 body（不套 Collapse 动画）、折叠态条件卸载 body——结构与今日等价、零内滚回归，代价是失去展开动画。**先试 Collapse 方案**。
6. **受控状态别在组件内自持**：CollapsiblePanel 是受控件；折叠布尔与持久化只住 `PersonaChatContent`（父 grid 要读）。别在 CollapsiblePanel 里加 `defaultExpanded`/`storageKey`。
7. **既有测试约定勿破坏**：`disablePortalForServerRender`（chat 的 import/identity dialog SSR 测试用）与本改动无关，勿动；PersonaChatContent 的 `renderToStaticMarkup` 测试依赖默认展开渲染 body 文本——默认 `true` 保证不破。
8. **grid 只在 lg 改列**：`gridTemplateColumns.xs` 恒 `"1fr"`；折叠列宽表达式只进 `lg`。别误改 xs 让手机端出细条 rail。
9. **detail 页别顺手放宽**：本任务只改 `TraceConsoleWorkspaceView`；两个 detail 页维持默认 1180（决策 2）。

---

## 6. 风险与未决问题

- **R1（主要实现风险）**：MUI `Collapse` 作 flex 填充内滚容器较 finicky（进入后内联 `height:auto`）。已给 sx 方案 + 明确 fallback（坑 5）。executor 需实机（或 happy-dom + 浏览器 viewport:check）确认展开态内滚正常。
- **R2**：rail 竖排标题（`writing-mode: vertical-rl`）是纯视觉细节，可读方向/是否加 `transform` 由 executor 微调；契约（testid、aria、受控）为硬要求。
- **U1（未决/deferred）**：是否将满宽扩到两个 trace detail 页——本方案裁定不做；若产品要，一行 `maxWidth="none"` 即可，需同步 detail 页测试。
- **U2（未决/deferred）**：超宽屏（>2100px）中列过宽——本方案维持现状；若要收口，`ReadyTraceConsole` 外层加 `maxWidth:1800, mx:"auto"`。
- **U3**：CollapsiblePanel 首个复用者仅 chat；将来 trace/其他页若要折叠可复用同件——本方案已按通用（namespace 无关、受控）设计，无需改契约。
