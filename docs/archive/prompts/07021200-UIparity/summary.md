# 0. 当前状态判断

当前 UI 已经完成了三件重要事情：

1. **整体风格迁移成功**：深色星空背景、玻璃卡片、左侧 workspace shell、模块导航、彩色状态 chip 都已经出现。
2. **旧 UI 主体基本被替换**：大多数页面不再是原来的 light / operational UI。
3. **功能链路保持正常**：Import、Roles、Profile Build、Preview、Chat、Trace 都还能正常工作。

但现在仍未达到“设计稿还原”的层级。主要差距不是“缺功能”，而是：

```text
目标图：设计师定义的静态视觉节奏、版式、卡片比例、信息层级。
当前图：功能正确，但布局更工程化、更紧、更重，部分页面信息组织偏离目标设计。
```

所以后续不应再做“迁移 sprint”，而应做 **UI Polish / Pixel-Parity Sprint**。

---

# 1. 打磨目标

本阶段目标不是 100% 复制 prototype 行为，而是让真实产品 UI 在视觉上接近 `desired/` 截图：

| 目标     | 说明                                                        |
| ------ | --------------------------------------------------------- |
| 版式接近   | 主内容区位置、卡片网格、右侧面板、标题区、底部区域接近目标图                            |
| 组件接近   | 卡片、按钮、chip、输入框、timeline、accordion、panel 的尺寸和样式接近          |
| 视觉密度接近 | 当前很多页面信息太密或太散，要按设计稿重新控制密度                                 |
| 层级接近   | primary content / secondary panel / helper copy 的优先级要像目标图 |
| 行为不变   | 只打磨 UI，不改产品语义、不改后端 truth、不造假数据                            |

---

# 2. 总体问题归纳

## A. Layout 与坐标不稳定

当前很多页面“有目标组件”，但位置不对。典型表现：

* 主内容区整体偏移与目标图不同。
* 页面顶部 title / breadcrumb / metadata 的间距不稳定。
* 主卡片区域与右侧辅助区域的比例不一致。
* 有些页面目标图是“大左主区 + 小右侧信息栏”，当前实现变成了“多个横向数据块”。
* 卡片网格在 current 中常常更紧、更小、更工程 dashboard 化。

## B. 卡片尺寸和视觉密度不一致

目标图里的卡片通常更大、更呼吸感、更少文字，当前页面则常见：

* 卡片内部字段过多。
* records / attention / status 之类数据显示得太重。
* 行高、label、chip、按钮过密。
* 很多页面像“监控台”，不像“产品工作台”。

## C. 右侧面板风格不统一

目标图里的右侧面板通常是辅助说明、结果、timeline、memory context 或 detail drawer。当前 UI 里右侧区域经常：

* 尺寸不稳定；
* 信息过多；
* 与主区域视觉权重相同；
* 没有形成统一的 `SidePanel` 组件语言。

## D. 部分页面信息架构偏离目标

从截图看，偏差最大的页面是：

1. Roles / Binding
2. Profile Preview
3. Chat landing
4. Profile Build
5. Workspace Home

Import 和 Trace 相对接近，但也需要尺寸和间距打磨。

---

# 3. 建议采用的工作方式

不要让 Codex 一次性“微调所有页面”。建议采用 **Validation → Patch → Re-validate** 的方式。

每个页面都先做一张对照表：

```text
页面 | desired 截图 | current 截图 | 主要差异 | 是否影响体验 | 优先级
```

每轮只改一个页面或一组强相关组件。

建议建立一个轻量 validation agent：

```text
输入：
- desired screenshot
- current screenshot
- Claude Design source HTML/CSS

输出：
- layout delta
- token delta
- component delta
- recommended patch list
```

然后 implementation agent 只按 patch list 改，不再重新解释设计稿。

---

# 4. 分阶段打磨计划

## Phase P0 — 视觉基线与 token 锁定

**目标**：先把全局视觉参数固定下来，避免每个页面各改各的。

### 任务

建立或修正以下共享 token：

| Token      | 需要统一                                                 |
| ---------- | ---------------------------------------------------- |
| 背景         | 星空密度、radial glow 位置、紫蓝渐变强度、左侧暗区过渡                    |
| Sidebar    | 宽度、padding、brand 区、workspace card、nav item 高度、footer |
| Typography | H1/H2/H3、body、caption、label、button 的字号和字重            |
| Card       | radius、border、background alpha、blur、box-shadow、hover |
| Chip       | 高度、padding、圆角、颜色、dot、字体                              |
| Button     | 高度、padding、gradient、disabled、icon spacing            |
| Form       | input 高度、textarea 高度、label、placeholder、focus ring    |
| Panel      | 主 panel 与 side panel 的宽度、padding、gap                 |
| Timeline   | step dot、line、status badge、row spacing               |

### 验收

* 所有页面使用同一套 `GlassPanel / SectionCard / StatusChip / GradientButton / SidePanel / PageHeader`。
* 不允许某个页面单独写一套看似接近但不一致的卡片样式。
* 打磨前后截图能看出整体风格更一致。

---

## Phase P1 — Shell 与主内容区坐标打磨

**目标**：先解决所有页面共同的“位置不对”。

### 当前问题

从截图看，当前页面普遍存在：

* sidebar 与主内容区比例和目标图有差异；
* 主内容区起点不稳定；
* 页面 title 离顶部、离左侧的距离不统一；
* 有些页面过度居中，有些页面过度靠左；
* bottom user block / representation copy 的位置和目标图略松散。

### 任务

统一 shell layout：

```text
AppShell
├── Sidebar fixed width
├── Main content left offset
├── PageHeader region
├── Content grid region
└── Background layer
```

具体调整：

| 区域               | 调整方向                                |
| ---------------- | ----------------------------------- |
| Sidebar width    | 与目标图一致，避免太窄或太宽                      |
| Main gutter      | 所有页面统一左侧间距                          |
| Page header      | breadcrumb、title、description 统一垂直节奏 |
| Background       | 避免星空点与内容冲突，右下紫蓝 glow 与目标一致          |
| Footer user card | 固定底部，尺寸、头像、logout button 与目标一致      |

### 验收

* 任意页面切换时，title 起点和 sidebar 不跳。
* 左侧 nav 的 active 状态、icon、subtitle、chip 统一。
* 右侧主内容区最大宽度一致。

---

# 5. 页面级打磨计划

## 5.1 Workspace Home

### desired 特征

目标图中 Workspace Home 是一个“constellation hub”：

* 顶部：breadcrumb + workspace title + metadata。
* 中央：orb / constellation identity。
* 下方：模块卡片 3 列或 4+2 结构。
* 底部：Recent Activity 宽面板。
* 页面整体非常有呼吸感。

### current 问题

当前实现功能完整，但更像 dashboard：

* 模块卡片信息过多，records/attention 等字段过重。
* Next action panel 比目标图更突出。
* 模块 grid 的位置与目标图不一致。
* 卡片尺寸和间距与目标图不同。
* title 太长时破坏美观，例如 timestamp 型 workspace 名。

### 打磨任务

| 项               | 修改建议                                          |
| --------------- | --------------------------------------------- |
| Workspace title | 对超长名称做 max-width + ellipsis，保留完整 tooltip      |
| Metadata row    | 统一为 compact inline metadata，不抢主视觉             |
| Orb 区域          | 调整到目标图位置，减少与 CTA 的竞争                          |
| Next action     | 降级为 compact strip 或 activity panel 首项，不要压过模块卡 |
| Module cards    | 改成目标图的大卡片，减少 records/attention 字段展示           |
| Activity panel  | 固定在模块 grid 下方，宽度与目标图一致                        |
| Empty activity  | 使用设计稿式 empty row，而不是工程文字块                     |

### 优先级

**最高。** Workspace Home 是用户进入 workspace 后的第一印象。

---

## 5.2 Import Conversation

### desired 特征

目标 Import 页面结构很明确：

```text
左侧主表单大面板
右侧 import result / retention note 小面板
主表单内：
  source format tabs
  filename input
  upload/dropzone
  raw transcript textarea
  bottom-right import button
```

### current 问题

当前已经接近，但：

* 主表单宽度和位置与目标图不一致；
* 右侧 result panel 位置略偏；
* textarea 高度 / dropzone 高度不够贴近；
* source format / filename 的 grid 比例不完全一致；
* button 与 textarea 底部的视觉关系需要修。

### 打磨任务

| 项                  | 修改建议                               |
| ------------------ | ---------------------------------- |
| Form panel width   | 按目标图固定主面板宽度或使用相同比例                 |
| Right panels       | 固定宽度，顶部对齐主表单                       |
| Dropzone           | 增加 glow border、icon spacing、上传按钮对齐 |
| Textarea           | 还原目标高度、背景、placeholder、内边距          |
| Import button      | 固定右下，与目标一致                         |
| Source format tabs | 使用 segmented control 样式，避免 MUI 默认感 |

### 优先级

高。Import 是核心流程入口，但当前已经比较接近，适合快速 polish。

---

## 5.3 Role Registry / Binding

### desired 特征

目标 Role 页面非常信息丰富：

* 上方：Target People 大 panel + Context People 大 panel。
* 中部/下方：Source Speaker Binding 主 panel。
* 右侧：Pending / Processed 列表。
* Speaker binding 每个 speaker 是一行/卡片，带 decision chips。
* target/context/other 的解释清晰。

### current 问题

当前与目标差距较大：

* 角色区域变成了小卡片，目标图中的大 panel 感不足。
* Source Speaker Binding 主体不明显。
* Pending / Processed 侧栏结构不够接近目标。
* Binding decision chips 没有形成目标图中的流程感。
* 页面上半部分空白和下半部分内容分布与目标图不一致。

### 打磨任务

| 项                           | 修改建议                                           |
| --------------------------- | ---------------------------------------------- |
| Target / Context panels     | 恢复目标图中大 panel，内部用 role row，不用过小卡片              |
| Role row                    | avatar + name + note + updatedAt + edit button |
| Binding panel               | 作为页面主区域，标题、source name、progress chip 清楚        |
| Decision chips              | 统一为目标设计的 segmented decision row                |
| Pending/Processed side rail | 固定右侧窄列，上下两个 section                            |
| Scroll behavior             | Target People panel 内部可滚动，不要整页失控               |
| Copy                        | 保留 target/context/other 解释，但视觉上做成 info strip   |

### 优先级

**最高之一。** 这个页面和目标图差距明显，且是核心 workflow。

---

## 5.4 Profile Build

### desired 特征

目标图中 Profile Build 是“mission control”：

* 顶部：target role chips。
* 左侧大区域：Mission Control Timeline。
* 右侧：Build Run + Build Scope。
* 底部：Five-domain extraction cards。
* 信息简洁，状态可读。

### current 问题

当前更像“后台 workflow dashboard”：

* readiness bar 太重，占据过多顶部空间；
* target scope chip 太多且视觉杂；
* timeline 文案过长；
* 右侧栏高度、卡片密度与目标图不一致；
* five-domain cards 的位置不够接近目标。

### 打磨任务

| 项                 | 修改建议                                                          |
| ----------------- | ------------------------------------------------------------- |
| Target chips      | 放在标题下方，样式接近目标图                                                |
| Readiness         | 压缩成 compact readiness summary，不要压过 timeline                   |
| Timeline          | 每步只显示 step name + short status，详细说明折叠或 tooltip                |
| Build Run panel   | 固定右侧顶部，主按钮视觉增强                                                |
| Build Scope panel | 固定右侧下方，source list compact                                    |
| Five-domain cards | 放回左侧下方，统一 3+2 grid                                            |
| Status badge      | 统一 `not started / blocked / running / completed_no_delta` 的视觉 |

### 优先级

高。Profile Build 是产品信任感核心页面。

---

## 5.5 Profile Preview

### desired 特征

目标图中 Preview 更像“Persona memory dashboard”：

* 顶部 target selector chips。
* 主体：当前 target 的头像 + 名称 + active profile 状态。
* 左侧：五域 accordion，大而清楚。
* 右侧：Version Timeline、Recent Build Run、Profile Drift。
* 五域中首个 Role & Identity 展开，其余折叠。

### current 问题

当前差距非常明显：

* 使用了多列信息卡，导致内容密度很高。
* 中文长文本在窄列中显得拥挤。
* 五域不是目标图中的 accordion 主叙事。
* 右侧 version timeline 有，但视觉过重，且和主内容竞争。
* target selector 和 active target header 的层级不够像设计稿。

### 打磨任务

| 项                    | 修改建议                                                  |
| -------------------- | ----------------------------------------------------- |
| Target selector      | 还原顶部 pill row，不要太大                                    |
| Active target header | avatar + displayName + commit metadata，作为主视觉          |
| 五域 accordion         | Role & Identity 默认展开，其余折叠                             |
| 中文内容排版               | 增加 line-height、max-width、paragraph spacing            |
| Right rail           | Version Timeline / Recent Build / Drift 统一 side cards |
| Version buttons      | 降低视觉权重，避免每条版本像操作面板                                    |
| Empty domain         | 统一目标风格的 empty row                                     |

### 优先级

**最高之一。** 当前 Preview 功能完整，但体验和目标设计相差较大。

---

## 5.6 Chat

### desired 特征

目标 Chat 页面是三栏结构：

```text
Persona Contacts | Chat Thread | Memory Context
```

特点：

* contacts 是左侧窄栏；
* thread 是主区域；
* memory context 是右侧窄栏；
* thread 空态很安静；
* quick prompts 和 composer 在底部；
* import memory 的说明在右侧 context 中。

### current 问题

当前 Chat landing 和 session page 与目标存在分裂：

* Chat landing 变成 contacts + sessions 两栏，右侧 session history 太重。
* Session page 比较接近三栏，但卡片尺寸和布局仍偏工程化。
* Memory context 的视觉层级还不够像目标图。
* “session history” 列表抢了 Persona Contacts 的权重。
* 当前页面对真实数据展示太多，目标图更强调当前 conversation。

### 打磨任务

| 项               | 修改建议                                               |
| --------------- | -------------------------------------------------- |
| Chat landing    | 优先还原目标三栏，sessions 可作为 contact 内次级信息                |
| Contact card    | avatar + name + status + active version，减少字段       |
| Thread          | 中央大面板，空态居中，底部 quick prompts + composer             |
| Memory context  | 右侧固定宽度，reply status / memory used / active version |
| Session history | 作为 drawer 或 secondary list，不要压过主 chat              |
| Composer        | 高度、radius、send button 与目标一致                        |
| Import memory   | 保持右侧说明 + disabled/active button 目标风格               |

### 优先级

高。Chat 是最终产品方向，但可分两步：先 session page，再 landing。

---

## 5.7 Trace Console

### desired 特征

目标 Trace 是 read-only timeline：

* 顶部 metric bar。
* 左侧 filter column。
* 中间 event timeline cards。
* 右侧 read-only detail drawer。
* timeline card 比较宽、密度适中。
* 颜色以黄色 trace accent 为主。

### current 问题

当前已经较接近，但：

* timeline 区域偏窄；
* event card 高度/内容密度与目标不同；
* filter column 的宽度和位置需修；
* right detail drawer 与目标图差距；
* 顶部 metric bar 的节奏需要统一。

### 打磨任务

| 项             | 修改建议                                   |
| ------------- | -------------------------------------- |
| Metric bar    | 固定高度和间距，icon/count/label 对齐            |
| Filter column | 宽度、row height、active state 对齐目标        |
| Timeline card | 统一标题、subtitle、status badge、action link |
| Detail drawer | 固定右侧宽度，empty state 文案和面板样式一致           |
| Scrollbar     | 保留但减弱，不要像系统默认滚动条                       |
| Trace accent  | 黄色/琥珀色统一                               |

### 优先级

中高。当前相对接近，适合后期 polish。

---

# 6. 组件级打磨清单

建议把页面问题沉淀成可复用组件，而不是每页单独修。

## 6.1 GlassPanel

统一：

```text
background: rgba(...)
border: 1px solid rgba(...)
backdrop-filter: blur(...)
border-radius
box-shadow
hover border / glow
```

当前问题是各页面 panel 质感略不一致。

## 6.2 PageHeader

统一：

```text
breadcrumb
title
subtitle
metadata chips
optional target selector
```

Profile Build、Preview、Chat、Trace 都应该用同一套 PageHeader。

## 6.3 SideRail

用于：

* Import result
* Roles pending/processed
* Build run/scope
* Preview version timeline
* Chat memory context
* Trace detail drawer

目标是右侧 panel 不再每页一个样子。

## 6.4 StatusChip

统一状态：

```text
ready
waiting
blocked
completed
active
historical
warning
empty
```

要统一颜色、点、padding、字号。避免同样 `ready` 在不同页面大小不同。

## 6.5 ModuleCard

用于 Workspace Home。当前模块卡片功能正确，但需要更接近目标：

* icon size；
* title/subtitle；
* status chip；
* 卡片高度；
* hover；
* 是否显示 records/attention。

建议区分：

```text
ModuleCardCompact：目标图风格
ModuleCardMetric：有 records/attention 的工程信息，仅 Trace 或 QA 可用
```

Workspace Home 应优先使用 `ModuleCardCompact`。

## 6.6 TimelineItem

用于 Profile Build 和 Trace Console：

* dot；
* line；
* title；
* timestamp/status；
* action link；
* secondary description。

---

# 7. 建议执行顺序

## Sprint 1：全局 token + shell + Workspace Home

优先修：

1. sidebar 视觉；
2. main content gutter；
3. Workspace Home；
4. ModuleCard；
5. Recent Activity。

原因：这是所有页面共同框架，先修它能让后续页面都有统一基准。

---

## Sprint 2：Import + Roles

优先修：

1. Import form 宽度和右侧 panel；
2. Role Registry 大 panel；
3. Source Speaker Binding；
4. Pending/Processed side rail。

原因：这是用户第一条核心链路，且 Roles 当前与目标差距较大。

---

## Sprint 3：Profile Build + Profile Preview

优先修：

1. Profile Build mission timeline；
2. five-domain cards；
3. Preview 五域 accordion；
4. Preview right rail；
5. 中文长文本排版。

原因：这是“memory product”的核心信任面板。

---

## Sprint 4：Chat + Trace

优先修：

1. Chat 三栏布局；
2. Memory context panel；
3. Composer / quick prompts；
4. Trace metric/filter/timeline/detail drawer。

原因：Chat 与 Trace 是最终 demo 的“体验终点”和“可解释性终点”。

---

## Sprint 5：全站视觉 QA

做最后统一：

* 字号；
* 行高；
* 卡片高度；
* sidebar active state；
* chip；
* button；
* empty state；
* scrollbars；
* hover/focus；
* mobile。

---

# 11. 当前最高优先级问题清单

| 优先级 | 页面/组件           | 问题                                     | 建议                                        |
| --: | --------------- | -------------------------------------- | ----------------------------------------- |
|  P0 | Workspace Home  | 功能正确但 dashboard 感重，模块卡片与目标布局差异大        | 先修布局和 ModuleCard                          |
|  P0 | Roles           | 与目标结构差异最大，缺少大 panel + binding flow 感   | 重排为目标 IA                                  |
|  P0 | Profile Preview | 五域 memory dashboard 没有按目标 accordion 呈现 | 改为 target header + accordion + right rail |
|  P1 | Profile Build   | readiness / scope 信息太工程化               | 压缩 readiness，突出 mission timeline          |
|  P1 | Chat            | landing/session 结构和目标三栏不一致             | 优先修 session 三栏和 memory panel              |
|  P1 | Import          | 已接近，但 form/side panel 尺寸不准             | 细调宽度、高度、按钮位置                              |
|  P2 | Trace           | 相对接近，主要是 timeline/drawer 密度            | 最后 polish                                 |
|  P2 | Global          | chip/card/button/scrollbar 不一致         | 做 shared token pass                       |