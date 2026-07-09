# Slice E — Trace 详情页 + Workbench 目录 + 低风险页验证收口

> 使用方式：把下面代码块整体作为提示词发给实现 agent。前置：Slice A–D 已合入。

```text
阅读 docs/persona_memory_v10/architecture/ui-finetune/spec.md（§2.4 审计与 §3 D2 决策）。
本次只实现 Slice E（Trace 两个详情页、Workbench 目录页的收纳，
以及三个低风险页的达标验证）。这是本计划最后一个 slice；
发现文档间矛盾时停下来问我，不要自行裁决。

前置决策（已定，不得重新讨论）：
- TraceConsoleChatDetailView：toolCalls.map 改走 ExpandableListSection
  （latest 内联 + 全量进 DraggableDialog）；或——若单条 trace 的 toolCalls
  按 userMessageId 分组展示更贴近现有 UI——外层加 maxHeight 480px +
  overflowY:auto。两者选其一并在报告说明理由；不得两种都做。
- TraceConsoleProfileBuildDetailView：steps、candidate summaries、
  workflowToolCalls、versionCommits 四组中，条目数可随数据增长的
  （candidates、workflowToolCalls、versionCommits）改走 ExpandableListSection；
  steps 固定阶段数、domainProgress 固定 5 域，保持内联。
- WorkbenchLandingPage：目录网格外层加 maxHeight:
  calc(100dvh - 顶部区块高度) + overflowY:auto（自身已是 catalog scope 根，
  Slice A 后其 minHeight:100vh 根需与 shell 框架协调为 height:100%）；
  不做分页。
- WorkspaceControlPage、TraceConsoleWorkspaceView、LandingAuthFacadePage
  预期已达标：只加入 viewport:check 清单验证，不改代码；若验证失败，
  停下来报告，不要擅自扩大改动范围。

开工前门槛（任一不满足即暂停求助）：
1. Slice A–D 已在当前分支且 pnpm test 通过；
2. 本地存在：≥ 6 个 workspace（验证目录滚动）、一条 toolCalls ≥ 8 的
   chat trace、一个 workflowToolCalls ≥ 8 的 build run trace；
   不足则通过真实流程造数（多轮真实对话、真实 build），禁止手写 trace 行。

范围锁定（只许改这些文件，超出即停）：
- apps/web/src/trace/TraceConsoleChatDetailView.tsx 及其 test
- apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx 及其 test
- apps/web/src/workspaces/WorkbenchLandingPage.tsx 及其 test
- apps/web/scripts/check-viewport-fit.ts（补齐全部剩余路由，
  形成 8 条路由的完整清单）
- apps/web/README.md

硬边界（违反任一条即失败）：
- Trace 只读不变量：两个 trace 视图零新增交互写路径——收纳组件只做展示，
  DraggableDialog 内不得出现任何按钮以外的可写控件；
  trace-console-client、contracts、API 零 diff；
- ExpandableListSection / DraggableDialog 组件本身不改；
- 不新增自由文本输入；SSR 稳定性保持；
- 低风险三页零代码 diff（只进检查清单）；
- 不得为使测试通过而修改既有测试断言；结构变化导致的变更逐条说明理由。

验收标准（逐条给证据：标准 → 命令 → 输出摘录/截图路径）：

[单测层]
E1. chat trace 收纳结构断言：toolCalls ≥ 2 时内联仅 latest（或分组容器
    含 overflowY:auto），count 徽标 = toolCalls 长度。
    命令 pnpm --filter @persona-memory/web test -- TraceConsoleChatDetailView → 通过。
E2. build trace 收纳结构断言：candidates/workflowToolCalls/versionCommits
    走 ExpandableListSection；steps 与 domainProgress 仍内联完整渲染。
    命令 pnpm --filter @persona-memory/web test -- TraceConsoleProfileBuildDetailView → 通过。
E3. Workbench 结构断言：目录网格容器 sx 含 overflowY:auto。
    命令 pnpm --filter @persona-memory/web test -- WorkbenchLandingPage → 通过。

[浏览器层]（Playwright，1440×900 与 1280×800，真实后端数据）
E4. 反向不变量——全路由清单零窗口滚动：viewport:check 覆盖
    /workbench、workspace 首页、roles、chat、profile/build、profile/preview、
    trace 总览、trace chat 详情、trace build 详情，全部 pass。
    命令 pnpm --filter @persona-memory/web viewport:check → 输出 9/9 pass。
E5. 结构断言——目录内滚：6+ workspace 时目录容器
    scrollHeight > clientHeight 且顶部 hero 与底部无窗口滚动（数值 + 截图）。
E6. trace 详情收纳完整性：toolCalls ≥ 8 的 chat trace 页，Expand 打开
    DraggableDialog 内滚可见全部 tool call 且顺序与 trace 持久化顺序一致
    （报告附 trace id 与首末两条 toolName 摘录）。
E7. 只读不变量的反向测试：在两个 trace 详情页执行
    page.locator('button, [role="button"]') 枚举，输出列表到报告，
    人工核对不存在 rerun/repair/replay/import 类操作入口。

[负空间]
E8. 低风险三页零 diff：git diff --stat --
    apps/web/src/workspaces/WorkspaceControlPage.tsx
    apps/web/src/trace/TraceConsoleWorkspaceView.tsx
    apps/web/src/workspaces/LandingAuthFacadePage.tsx → 空输出。
E9. trace 客户端/契约零 diff：git diff --stat --
    apps/web/src/trace/trace-console-client.ts packages/contracts apps/api → 空。

收口（本 slice 额外要求）：
- 汇总一份 docs/persona_memory_v10/architecture/ui-finetune/report/final.md：
  9 条路由 × 2 视口的 viewport:check 矩阵、各页收纳策略落点（D2 三选一的
  最终分布表）、全部未满足项与遗留风险；
- 核对 docs/persona_memory_v10/ui/screen_to_contract_matrix.md：
  本计划全程未新增 UI-owned product state，写入核对结论。

全局回归固定尾栏：pnpm typecheck && pnpm test && pnpm lint；git diff --check；
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" 触碰的实现文件；
hydration:check 与 viewport:check 通过；apps/web/README.md 已同步。

报告写入 docs/persona_memory_v10/architecture/ui-finetune/report/slice-e.md；
未满足项显式列出。
```
