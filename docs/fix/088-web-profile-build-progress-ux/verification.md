# 088 验证记录

- Date: 2026-07-10
- 对象: worktree `claude/nifty-faraday-da3902` 工作区改动（未提交），执行计划 GOAL.md
- 流程: 双 executor 实现（主线 S1→S3→S2→S4a + 并行 S4b）→ 集成 gates → 三视角评审 ×3 怀疑者对抗核实 + reviewer 活栈验收 → 修复轮 → gates 复跑

## Gates（修复轮后终态）

| 项 | 结果 |
|---|---|
| `pnpm lint`（--max-warnings=0） | ✅ |
| `pnpm typecheck` | ✅ |
| `pnpm test apps/web/src` | ✅ 33 文件 254/254（含 i18n parity） |
| `pnpm contracts:check` + `pnpm test packages/contracts` | ✅ 9/9 |
| `pnpm test` 全量 | ✅ 706/708；唯一失败为 packages/object-store 1 例 S3 环境依赖用例（缺 `S3_*` env，既有环境问题，与本改动无关） |
| `pnpm web:check`（next build） | ✅ |
| `pnpm web:hydration-check`（en/zh × workbench/landing 四组，reviewer 活栈跑） | ✅ hydrationMessages/pageErrors 全空，zh 服务端首帧 lang 正确 |

## 评审（8 条原始发现 → 5 条对抗核实存活，全部 minor，已全部修复）

1. **badge 双挂载双取数**（correctness）：桌面/移动导航均无条件挂载各自取数 → 每次导航 4 请求。修复：取数提升为 AppShell 顶层单次 `useProfileBuildWarningRunId` hook，两处 footer 经 `LanguageSwitcherWithBuildWarning` 共用同一 runId，恢复"挂载恰好 2 请求"。
2. **S2 折叠交互零测试**（conformance）：补静态断言锁定 toggle 存在、`aria-expanded="true"` 默认展开、toggleSections aria-label、子行初始可见。
3. **AppShell→badge 接线无正向测试**（conformance）：随 1 的重构导出 footer 展示组件，新增 3 条注入 runId 的正向/边界用例。
4. **apps/web/README.md 陈旧行为条目**（regression）：改写为点名 Trace Console 详情视图。
5. **apps/web/README.md 缺 badge 文件条目**（regression）：补 ProfileBuildWarningBadge.tsx/.test.tsx 条目并更新 AppShell 两条目。

被驳回的 3 条（多数怀疑者判非本改动缺陷）：时区 hydration 错配（既有行为、当前部署形态不可达）；跨 workspace 状态泄漏（App Router 按动态段重挂载，触发路径不存在）；409 同 runId 接管后轮询卡 loading（086 既有边缘缺陷，本改动未触及未加剧——可另开 fix）。

## Reviewer 活栈验收（worktree 代码首次真实活栈验证）

Pass（浏览器证据）：组合态（终态只读时间线 + 就绪已阻塞 + startBlocked 而非 inFlightBlocked）、层级时间线（父行 5/5 chip + 子行嵌套 + 折叠 aria-expanded 往返）、Trace 详情页嵌套 + 本地时区时间（UTC 08:25 → 本地 16:25）、i18n en/zh 全跟随、移动端 375×812 不破版、六模块恰好各一且"运行元数据/两追踪按钮"零出现、终态刷新只读渲染且 >90s 无周期请求、badge 点亮/深链/干净不亮。

Blocked（机器级网络故障：ark provider 域名解析 fake-IP → TLS 失败 → worker 启动预检即崩，与本改动无关）：真实构建 running 态 n/5 递增观察、086 双触发 409 接管现场复现、`check-profile-build-single-flight.ts` 与 `check-ux-test-account.ts` 全流程。均有单测兜底；WORKER_UNAVAILABLE 503 门已活栈验证（POST 不落 run 行）。

**合并前补验项**（网络恢复后）：至少补跑 single-flight 脚本一次 + 观察一次真实构建的层级时间线 running 态。

**证据勘误**：`apps/web/output/playwright/profile-build-single-flight/evidence.json` 为 2026-07-09 旧代码产物（截图含已移除的"运行元数据"模块），不得作为 088 验收证据引用。

## 待用户确认

- **D5**：`ProfileBuildTraceLink`（构建页内第三处追踪入口）随两个按钮一并移除——超出裁决字面的延伸解释；否决则恢复该组件并保留 `openTraceConsole`/`openBuildTrace` 两 key。
- worker 当前因 provider 网络不可达无法启动（与本改动无关），网络恢复后需在主 checkout 重跑 `pnpm local:test:restart`。
