---
type: fix
scope: web
layers: [web]
status: completed
date: 2026-07-10
---

# 087 — 角色模块"查看历史"点击无反馈（单来源时零变化）

- 来源：docs/draft/issuelist/tmp.md P2 条目
- 状态：已实现，验收通过（2026-07-10，reviewer 七条标准全 pass，含真实浏览器验证与移动端堆叠布局验证）
- 涉及层：web

## 现象

在"角色"模块（`/workspaces/<id>/roles`），已处理来源卡片上有"查看历史"按钮。当 workspace 只有一个来源时，点击该按钮 UI 没有任何变化——无弹窗、无滚动、无高亮变化。用户预期"查看"是一个会打开某物的动作，得到零反馈后误以为功能坏了或历史不存在。

## 复现

1. 建一个 workspace，导入并完成绑定一个来源（使其 bindingStatus = processed）。
2. 进入角色模块，右侧"已处理来源"卡片点击"查看历史"。
3. 观察：页面无任何视觉变化。

## 根因

三个事实叠加：

1. **默认选中即该来源。** `selectSourceDocumentId`（apps/web/src/roles/role-binding-client.ts:228）优先选 pending 来源，否则回退 `sources[0]`。只有一个来源时，页面加载即已选中它。
2. **历史早已展示在左侧。** 布局为左栏 `SpeakerBindingPanel`（lg=8）+ 右栏 `SourceLists`（lg=4）。选中的 processed 来源，左栏已在渲染"绑定已锁定"+ `BindingHistoryList`（RoleRegistryPage.tsx:1029-1049），按钮也已是 `contained` 选中态。
3. **点击同值 setState 被 React bail-out。** 按钮 onClick → `handleSelectSource`（RoleRegistryPage.tsx:171）→ `setRequestedSourceDocumentId(同一 id)`，值相同则 state 不变，加载 effect 不重跑——严格零变化。

即：按钮实际语义是"选中该来源"（状态切换），而文案"查看历史"承诺的是"打开历史"（动作）。已选中时动作退化为 no-op。

附加缺陷：xs/移动端布局面板纵向堆叠，`SpeakerBindingPanel` 在上、来源列表在下；即使多来源场景点击后确实切换了内容，视口停在下方来源列表，用户同样看不到变化——需要手动上滚。

## 方案选项

### 方案 A：改为 Dialog 展示历史
点击"查看历史"打开独立对话框渲染 `BindingHistoryList`（shell 已有 `DraggableDialog` 可复用）。
- 优点：动词与行为一致，任何场景点击都有明确反馈；不依赖左栏选中态。
- 缺点：多一层 UI；与现有"选中来源 + URL ?sourceDocumentId 可分享"机制并存，需要理顺两条路径的关系（选中态还有什么用）。

### 方案 B：保留选中语义，补足反馈（推荐）
1. 点击后无论是否已选中，都对左侧 `SpeakerBindingPanel` 执行 `scrollIntoView` + 短暂高亮（如边框闪烁一次），让"内容在哪"可见。
2. 已选中时按钮改文案为"正在查看"（或降为 disabled/文本态），消除"还有东西没打开"的暗示。
- 优点：改动小，不动数据流与 URL 逻辑；同时修掉移动端堆叠布局下多来源切换看不见的问题。
- 缺点：仍是"面板在别处"的间接反馈，首次用户可能仍需一次学习。

### 方案 C：单来源时特判
只有一个 processed 来源时隐藏按钮或替换为"历史已在左侧显示"标签。
- 优点：最小改动消除误解触发点。
- 缺点：治标；多来源 + 移动端的可见性问题原样保留。不建议单独采用，可作为 B 的文案补充。

## 裁决

**采用方案 B**（2026-07-10）：

1. `handleSelectSource` 无论选中值是否变化，都对左侧 `SpeakerBindingPanel` 执行 `scrollIntoView`（smooth）并触发一次短暂高亮（边框/背景闪烁一次即恢复），作为点击的确定性反馈。
2. `ProcessedSourcePanel` 的按钮在 `selected` 时文案由"查看历史"改为"正在查看"（en: "Viewing"），保持可点击——重复点击仍触发滚动+高亮（对移动端堆叠布局尤其有用）。
3. 中英 i18n 同步新增 `sourceQueue.viewing`。

方案 A 记为备选：若后续历史内容膨胀需要独立承载，再升级为 Dialog。

## 实现与验收记录（2026-07-10）

改动文件：`apps/web/src/roles/RoleRegistryPage.tsx`（ref + 高亮 nonce + WAAPI boxShadow 脉冲 + "正在查看"文案）、`RoleRegistryPage.test.tsx`（新增两条测试）、zh/en `roles.json`（`sourceQueue.viewing`）、`apps/web/README.md`。

验收：reviewer 独立复核七条标准全 pass——真实浏览器验证同值点击每次都触发 scrollIntoView + 1100ms 脉冲；移动端 375×812 堆叠布局点击后面板滚入视口（附加缺陷同修）；动画一次性无残留、初次挂载不触发、SSR 有守卫；typecheck / eslint / web 全量 235 条测试通过；无水合风险。

低危观察（不阻塞，留作后续）：真正切换来源时面板 remount + StrictMode 会叠加出第二个脉冲（视觉仍为一次闪烁）；smooth 滚动与脉冲未处理 `prefers-reduced-motion`（项目既有 smooth 滚动同样未处理）。
