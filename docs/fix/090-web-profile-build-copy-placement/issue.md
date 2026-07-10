---
type: fix
scope: web
layers: [web]
status: completed
date: 2026-07-10
---

# 090 — 画像构建页构建后状态：文案冗余 / 语病 / 定位模糊

- 来源：用户对画像构建页截图的反馈（构建成功、唯一来源被保留策略消耗后的状态）
- 状态：已实现，验收通过（2026-07-10，reviewer 六条标准全 pass，含真实浏览器 zh/en 双语验证于目标状态 workspace `07101623Test`）；已归档。与并行任务 089 同文件（ProfileBuildPage.tsx）的耦合已按 089 先提交、090 后提交的顺序解开
- 涉及层：web

## 状态本质

构建成功后，唯一来源 lifecycleStatus=discarded（保留策略消耗），可构建来源归零。此时构建运行块同屏堆叠：禁用按钮 + startBlocked 警告 + discardedNotice 说明 + "构建完成"结果横幅，与顶部"构建就绪状态（已阻塞）"重复，且互相矛盾（"完成了"却又"请先准备来源"）。

## 问题与裁决（2026-07-10，四项全部采纳）

### 1. 构建运行块信息冗余 → 收敛为"按钮 + 至多一条阻塞提示 + 结果横幅"

- 现状：`ProfileBuildActionCard`（ProfileBuildPage.tsx 约 741-780 行）在 `unavailableProcessedSourceCount > 0` 时渲染 `build.run.discardedNotice`（profile.json:158-159），与 `startBlocked`、顶部就绪状态卡重复。
- 改法：从构建运行块整体移除 discardedNotice 渲染；阻塞时只保留 `startBlocked` 一条。discardedNotice 的信息移到构建范围"处理后的来源"空态（见第 3 项）。

### 2. completedBody 语病 → 中英同改为直陈事实

- 现状：`build.outcome.completedBody` zh"当工作流产出被采纳的变更时，已保存一个 Persona 画像版本。"（en 同样病句："…was saved when the workflow produced accepted changes."）。条件式不必要：状态机已有独立 `completed_no_delta` 分支，走到 `completed` 必然已采纳变更、已存版本。
- 改法：zh「构建产出的变更已被采纳，新的 Persona 画像版本已保存。」en「The workflow produced accepted changes; a new Persona profile version was saved.」

### 3. 构建范围"处理后的来源"定位模糊 → 空态双分支 + 标题消歧

- 现状：`selectProcessedSources`（profile-build-client.ts:165-167）过滤掉 discarded/failed，被消耗的来源在构建范围里凭空消失；空态文案 `build.scope.processedSourcesEmpty`"请先在角色登记表中处理一个来源"在"已处理但被消耗"场景是误导（读起来像用户操作没生效）。
- 改法：
  - 空态分两种情形：从未处理过 → 维持现文案；`unavailableProcessedSources.length > 0` 且可构建为 0 → 新文案说明"暂无可用于新构建的来源：N 个已处理来源在构建后按保留策略丢弃了正文，仅保留元数据历史；如需再次构建请重新上传"（承接第 1 项移出的 discardedNotice 信息，中英同步，注意单复数 _one/_other）。
  - 栏目标题由"处理后的来源"改为"可用于构建的来源"（en 对应如 "Sources available for build"），消除"上次用了什么 vs 下次会用什么"的歧义。

### 4. 绑定就绪度谎报（顺带观察，采纳）

- 现状：`bindingReady = processedSourceCount > 0`（ProfileBuildPage.tsx:513），绑定就绪度实为可构建来源数的派生值。来源被消耗后显示"请先绑定说话人"，但说话人早已绑定并 commit。
- 改法：当可构建来源为 0 且 `unavailableProcessedSources.length > 0`（即存在 processed 历史）时，绑定就绪度不显示行动指令，改显示中性文案（如「绑定已随来源归档」/ en "Bindings archived with sources"），tone 用中性而非 warning；从未处理过时维持"请先绑定说话人"。`readyToQueue` 判定逻辑不变（仍不可开始构建）。

## 影响面

纯 web 层：`apps/web/src/profile/ProfileBuildPage.tsx` + zh/en `profile.json`（可能触及 `profile-build-client.ts` 的选择器复用，无契约/API 变更）。UI 文案遵守双语纪律与 `t()` 强制。
