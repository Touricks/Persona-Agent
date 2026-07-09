# Slice D — Profile Preview + Profile Build 长列表收纳

> 使用方式：把下面代码块整体作为提示词发给实现 agent。前置：Slice A 已合入。

```text
阅读 docs/persona_memory_v10/architecture/ui-finetune/spec.md（§2.4 审计与 §3 D2 决策）。
本次只实现 Slice D（Profile Preview 与 Profile Build 两页的长列表收纳）。
Slice E 一律不做；发现文档间矛盾时停下来问我，不要自行裁决。

前置决策（已定，不得重新讨论）：
- D2 收纳策略三选一。本 slice 具体分配：
  ProfilePreviewPage：
  - FactList/PatternList 的 "View all" 展开态改为在 maxHeight 360px +
    overflowY:auto 的容器内展示（保留 10 条折叠上限与 View all 交互本身）；
  - RelationshipList / TopicList 外层各加 maxHeight 420px + overflowY:auto；
  - 右栏 sticky 与 ExpandableListSection 版本时间线保持不动。
  ProfileBuildPage：
  - PersistedBuildRun 里 candidate summaries、saved versions、issues、
    warnings 四组无界 .map 改走 ExpandableListSection（latest 内联 +
    全量进 DraggableDialog），复用既有组件，不新造收纳组件；
  - ScopeSection 角色列表加 maxHeight 240px + overflowY:auto；
  - 已有的 Timeline / Processed sources ExpandableListSection 不动。
- Preview 不含原始文档的既有边界不动（只动布局，不动数据选择器）。

开工前门槛（任一不满足即暂停求助）：
1. Slice A 已在当前分支且 pnpm test 通过；
2. 本地存在一个已完成 Profile Build run 的 workspace，其 preview 数据满足：
   某 target 的 fact/pattern 总数 > 10、relationship ≥ 2、topic ≥ 2，
   build run 有 ≥ 2 个 saved version 与非空 candidate summary；
   不足则通过真实 Import → Roles → Build 流程造数，禁止 mock read model。

范围锁定（只许改这些文件，超出即停）：
- apps/web/src/profile/ProfilePreviewPage.tsx 及其 test
- apps/web/src/profile/ProfileBuildPage.tsx 及其 test
- apps/web/scripts/check-viewport-fit.ts（加入 preview 与 build 两条路由）
- apps/web/README.md

硬边界（违反任一条即失败）：
- profile-preview-client.ts / profile-build-client.ts /
  profile-build-explainability.ts、contracts、API 零 diff；
- previewListDisplayLimit=10 的折叠语义、"View all N" 文案与切换逻辑保持，
  只改展开后的容器；
- ExpandableListSection 与 DraggableDialog 组件本身不改；
- 不新增自由文本输入；SSR 日期/ID 稳定性保持；
- 不得为使测试通过而修改既有测试断言；因收纳结构变化导致的变更逐条说明理由。

验收标准（逐条给证据：标准 → 命令 → 输出摘录/截图路径）：

[单测层]
D1. Preview 结构断言：View all 展开后列表容器带 data-testid 且 sx 含
    overflowY:auto；全部条目仍在 DOM 中（收纳不丢数据）。
    命令 pnpm --filter @persona-memory/web test -- ProfilePreviewPage → 通过。
D2. Build 结构断言：candidate/version/issue/warning 四组渲染
    ExpandableListSection（count 徽标 = 数组长度，内联仅 latest）。
    命令 pnpm --filter @persona-memory/web test -- ProfileBuildPage → 通过。

[浏览器层]（Playwright，1440×900 与 1280×800，真实后端数据）
D3. 反向不变量——preview 页 View all 展开 + 首个 accordion 展开时，
    窗口与 main 均不滚动：viewport:check 对
    /workspaces/$ID/profile/preview 断言达标（检查脚本需在断言前触发
    View all 点击；如脚本不支持交互前置，改用等价的 Playwright 断言并注明）。
D4. 结构断言——preview 列表内滚：展开后的 FactList 容器
    scrollHeight > clientHeight 且 clientHeight <= 380（evaluate 数值 + 截图）。
D5. 反向不变量——build 页含完整 PersistedBuildRun 时窗口与 main 均不滚动：
    viewport:check 对 /workspaces/$ID/profile/build 断言达标。
D6. Build 收纳完整性：点开 saved versions 的 Expand → DraggableDialog 内
    可滚动看到全部 version（截图），Esc/关闭后页面高度不变。

[负空间]
D7. 数据层零 diff：git diff --stat -- apps/web/src/profile/profile-preview-client.ts
    apps/web/src/profile/profile-build-client.ts packages/contracts apps/api → 空。
D8. Preview 不含原始文档：改动文件中 rg -n "rawText|sourceText" → 无新增命中，
    报告显式声明。

全局回归固定尾栏：pnpm typecheck && pnpm test && pnpm lint；git diff --check；
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" 触碰的实现文件；
hydration:check 与 viewport:check 通过；apps/web/README.md 已同步。

报告写入 docs/persona_memory_v10/architecture/ui-finetune/report/slice-d.md；
未满足项显式列出。
```
