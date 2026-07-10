---
type: fix
scope: web
layers: [web, contracts, db]
status: completed
date: 2026-07-09
---

# 083-web-ui-render-logic — UI 渲染逻辑问题

- **建档日期**: 2026-07-09
- **分支**: 0707_v12_s1
- **状态**: 已完成（切片 A+B 实施 + reviewer PASS + 主会话裁决通过；详见 PLAN.md 与下方执行记录）

## 问题描述（用户报告，共 4 项）

1. 侧栏工作区名每次切换模块闪 "Loading workspace"，应仅首次拉取时出现。
2. 落地页 hero 区（"你的星群中心 - 选择一个模块继续" + 圆形 logo）无用户价值，移除。
3. "近期动态"与其下日志栏分离为两块，并补无日志时的默认展示。
4. 中文界面下 Import 相关界面大量英文残留，定位根因并修复。

## 根因结论

1. `apps/web/app/workspaces/[workspaceId]/` 无共享 layout，每个模块 page 各自挂载 `<AppShell>`，切页即重挂载重 fetch（AppShell.tsx:105-161 useEffect 重置 state），read-model.ts:195 兜底 "Loading workspace"；全 app 无缓存层。
2. WorkspaceControlPage.tsx:219-238 hero Box 仅含 `OrbitalWorkspaceMark`（454-518）与 `t("home.tagline")`。
3. `WorkspaceHomeActivityPanel`（344-386）单卡混装下一步行与日志列表，空态仅一行文字。
4. 英文残留三类：A 硬编码（read-model.ts:73-136 模块 label/description 躲过 .tsx 棘轮；Import 页 chip 与字段规则说明）；C 后端英文串（waiting/ready 直渲染未复用 `common:status.*`；活动/下一步文案由 packages/db/workspace-repository.ts 读时计算英文下发；Import 页各状态原样渲染）；B（zh JSON 缺失）为零——parity 测试保证。D 豁免：AI prompt 正文、字段名、首字母。

## 实施方案

见同目录 `PLAN.md`（已获用户批准）：切片 A = 侧栏身份内存缓存（stale-while-revalidate，渲染期播种）；切片 B = hero 移除 + 动态区拆卡补空态 + 后端契约改发机器码 + 全量 i18n key 落 en/zh。两片均改 AppShell.tsx，顺序执行。

## 执行记录

- 2026-07-09：计划批准，派 executor 实施切片 A。
- 2026-07-09：切片 A 完成（workspace-shell-cache.ts + AppShell 渲染期播种 SWR + workspace-client 缓存联动）。门槛全过：typecheck/lint/`git diff --check` 干净，test 72 files/635 passed，hydration:check en+zh 无 mismatch。无偏差。
- 2026-07-09：切片 B 完成（契约改机器码 {key,code}/{key,occurredAt,count?,detailText?,detailStatus?}、hero 删除、动态区拆两卡+空态、模块卡/徽标/活动行/侧栏身份/Import 页全量 t()、en/zh key 同批、3 README 同步）。门槛全过：test 73 files/636 passed，contracts 9/9、db repo 4/4，viewport:accept failures:0，zh 走查全绿。偏差三条均裁决接受：①按 Browser Testing Policy 重启过 dev 服务（api 39364/web 39406/worker 39454）；②空态为防御分支（producer 恒发 workspace created，live 不可达）；③顺带删除 read-model 无消费方 dead 字段（roleItems/profileDomains/chatState/routeSummary）。
- 2026-07-09：reviewer 独立复核 **PASS**（9 条标准全过，亲自重跑全部 gate + Playwright zh/en 走查 + live API 端到端确认新契约形状；核心回归 MutationObserver 证明四跳导航无 "Loading workspace" 闪烁，硬刷新恰一次属预期）。截图在 reviewer scratchpad。
- 2026-07-09：主会话裁决通过。按 Postman 策略补版本化集合 `docs/core/testing/postman/version/202607091400-workspace-home-summary-machine-codes.json`（home-summary 新形状断言：nextActions {key,code}、activity 无 label/detail、module status 机器枚举），并以测试账号对 live API 建/删临时工作区逐条验证断言成立。
- 未 commit（用户未要求）。注意工作树含本任务无关的先行改动：`.claude/skills/docs-finalize/SKILL.md` 删除与 README.md 修改（会话开始前已存在，属并行 docs 任务），提交时须与本任务拆分。

## reviewer 遗留观察（低危，已裁决）

1. ActivityEmptyState live 链路不可达（producer 恒发 workspace created）——接受为防御性 UI；若未来希望真实可达需产品侧裁决。
2. Postman 版本化集合已补（见执行记录）。root.json 基线的 Create Workspace 示例名 "Postman Main Flow {{$timestamp}}" 超出 displayName 15 字符上限，属基线既有问题，未在本任务修改 root.json（策略禁止直接编辑）。
3. zh 界面日期仍为 en-US 格式——i18n PRD §6 明示非目标，不处理。
4. locales 含 producer 暂不发的 `home.activityLog.transferExport` key——为枚举完备性保留，无害。
