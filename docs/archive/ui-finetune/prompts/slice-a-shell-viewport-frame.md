# Slice A — 全局视口框架 + viewport-fit 检查脚本

> 使用方式：把下面代码块整体作为提示词发给实现 agent。一次只做本 slice。

```text
阅读 docs/persona_memory_v10/architecture/ui-finetune/spec.md 与
docs/reference/UI_design/project/PersonaMemory Observatory.dc.html 的外层框架部分
（原型 line 21 根节点与 line 277 主内容区）。
本次只实现 Slice A（全局视口框架 + viewport-fit 检查脚本）。
Slice B–E 的页面级改动一律不做；发现文档与代码矛盾时停下来问我，不要自行裁决。

前置决策（已定，不得重新讨论）：
- D1：html/body 增加 height:100%；AppShell 根 height:100dvh + overflow:hidden；
  <main> height:100% + overflowY:auto + overflowX:hidden。窗口不再滚动，
  滚动职责移交 <main>（作为兜底）与各页面内部面板（后续 slice）。
- D5：新增 apps/web/scripts/check-viewport-fit.ts，复用 check-hydration.ts 的
  Playwright 模式；新增 npm script "viewport:check"。
- 本 slice 检查清单先只覆盖 /workbench 与 workspace 首页两条路由；
  页面级达标由后续 slice 各自加入清单。

开工前门槛（任一不满足即暂停求助，禁止绕过）：
1. 当前分支 pnpm typecheck && pnpm test 通过；
2. 本地 web dev server 可启动（apps/web），/workbench 可打开；
3. 存在至少一个含数据的本地 workspace（用于 workspace 首页路由检查），
   把其 id 通过环境变量 PERSONA_CHECK_WORKSPACE_ID 传给检查脚本。

范围锁定（只许改这些文件，超出即停）：
- apps/web/src/app/globals.css
- apps/web/src/shell/AppShell.tsx
- apps/web/scripts/check-viewport-fit.ts（新增）
- apps/web/package.json（仅新增 viewport:check script）
- apps/web/README.md（模块清单同步）
- 相关既有测试文件（AppShell.test.tsx 等，仅因框架结构变化需要的最小调整）

硬边界（违反任一条即失败，不接受"稍后修复"）：
- 不改任何页面组件（roles/chat/profile/trace/workspaces 目录零 diff）；
- 不改 packages/contracts、apps/api、apps/worker；
- catalog 与 workspace 两种 shell 分支都必须约束高度；
  移动端固定顶栏（AppShell.tsx:327-364）的 py 补偿逻辑保持可用；
- MUI Drawer permanent 侧栏在新框架下必须整高可见（自身内部滚动，
  不得随 main 滚动消失）；
- 不引入 100vh 在 iOS 上的已知问题：统一用 100dvh 并保留 100vh 作为
  不支持 dvh 时的回退声明顺序；
- 每个改动文件头部与新增函数保持项目注释规范（docs/reference/comment_example.py）。

验收标准（逐条给证据：标准 → 命令 → 输出摘录/截图路径）：

[静态层]
A1. globals.css 含 html,body height:100%：
    命令 rg -n "height: 100%" apps/web/src/app/globals.css → 命中。
A2. AppShell 根不再允许窗口增长：
    命令 rg -n "100dvh|overflow" apps/web/src/shell/AppShell.tsx
    → 根 sx 出现 height:100dvh + overflow:hidden，<main> 出现 overflowY:auto。

[单测层]
A3. AppShell 既有测试通过且新增结构断言（main 元素存在滚动容器角色/样式标记）：
    命令 pnpm --filter @persona-memory/web test -- AppShell → 通过。

[浏览器层]
A4. 反向不变量——窗口永不滚动：viewport:check 在 1440×900 与 1280×800 下
    对 /workbench 与 /workspaces/$PERSONA_CHECK_WORKSPACE_ID 断言
    document.scrollingElement.scrollHeight <= innerHeight+1 且
    scrollWidth <= innerWidth+1。
    命令 pnpm --filter @persona-memory/web viewport:check → JSON 输出全部 pass。
    （注意：本 slice 后，内容超长页面的表现从"窗口滚动"变为"main 内滚动"，
    这两条路由当前内容量必须一屏放下；若发现放不下，如实报告为未满足项，
    不得偷偷调小 padding 掩盖。）
A5. 无回归——hydration 检查仍通过：
    命令 pnpm --filter @persona-memory/web hydration:check → 通过。
A6. 侧栏完整性：1280×800 截图，侧栏底部用户信息块可见；
    截图存 docs/persona_memory_v10/architecture/ui-finetune/report/assets/。

[负空间]
A7. 页面组件零改动：命令 git diff --stat -- apps/web/src/roles apps/web/src/chat
    apps/web/src/profile apps/web/src/trace apps/web/src/workspaces → 空输出。

全局回归固定尾栏：pnpm typecheck && pnpm test && pnpm lint；git diff --check；
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" 触碰的实现文件；
apps/web/README.md 已同步。

报告写入 docs/persona_memory_v10/architecture/ui-finetune/report/slice-a.md，
逐条"标准 → 命令 → 输出摘录/截图路径"；未满足项显式列出。
```
