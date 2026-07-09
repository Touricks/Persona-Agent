# 验收测试组件 — overflow-reflow-0707

本目录是**验收会话**用的组件包，独立复核 `GOAL.md` 五切片（A 测试机制 → B trace → C ws-home → D landing → E 文档）的实施结果。

- `apps/web/scripts/reflow-acceptance.ts` — **独立**自动化验收器（自带测量逻辑，**不**复用实施者会改的 `check-viewport-fit.ts`；main-scroll 无条件强制、trace 详情列滚到底直测）。**放在 `apps/web/scripts/` 而非本目录**：Playwright 只在 `apps/web/node_modules` 可解析（Node 按文件位置向上找 `node_modules`），与 `check-*.ts` 兄弟脚本同址；本目录只放验收规格。
- 本 README — 验收矩阵 + 手测清单 + 运行指南（本目录即"验收测试组件"规格来源）。

> 为何独立：Slice A 让实施者自己改 `check-viewport-fit.ts`。只跑那个脚本 = 被验方出考卷。故用自带测量的验收器对抗性复核同一批 per-viewport 不变量，再与实施者脚本**交叉印证**。
>
> 所有断言基于 **selector/结构**，不引用行号（`check-viewport-fit.ts` 已被改动、行号漂移）。

---

## 验收矩阵

| ID | 切片 | 类型 | 目标 | 过程 | 通过判据 | 证据 |
|---|---|---|---|---|---|---|
| **AC-A1** | A | auto | 测试机制不误伤 | 跑实施者 `viewport:check`（默认）| 既有桌面断言全路由绿；320px 对 roles/profile-build/profile-preview/chat/workbench 绿；`failures:0` | `viewport-check-default.json` |
| **AC-B1** | B | auto | trace 桌面不滚 + 主锚点首屏 | `reflow-acceptance.ts` trace@1440/1280 | `documentScrollDeltaY<=1`、`documentScrollDeltaX<=1`、`mainScrollDeltaY<=1`、`trace-console-title` 首屏可见 | `reflow-acceptance.json` |
| **AC-B2** | B | auto | trace 320 回流合规 | `reflow-acceptance.ts` trace@320 | 无横滚；`trace-detail-pane`/`trace-timeline-pane` scrollIntoView 后可见 | `reflow-acceptance.json` |
| **AC-B3** | B | auto+manual | **sticky 陷阱消除**（承重） | 脚本遍历 timeline 事件取最高详情 + 人工选长详情事件 | 详情列溢出时 `scrollTop` 可达底（`reachedBottom=true`）；人工滚到底可见末行 | `evidence/trace-detail-before.png`、`evidence/trace-detail-after.png` |
| **AC-C1** | C | auto | ws-home 桌面主行动首屏 | `reflow-acceptance.ts` workspace-home@1280 | `documentScrollDeltaY<=1`、`mainScrollDeltaY<=1`、`workspace-home-title`+`workspace-home-module-grid` 首屏可见 | `reflow-acceptance.json` |
| **AC-C2** | C | auto | ws-home 320 回流合规 | `reflow-acceptance.ts` workspace-home@320 | 无横滚；`workspace-home-module-grid`+`workspace-home-activity` 可滚入视口 | `reflow-acceptance.json` |
| **AC-D1** | D | manual | landing 自成滚动容器 | 三档手测 | 可纵向滚到底、尾部 feature 卡可达、无横滚、星空背景钉住 | `evidence/landing-{1440,1280,320}.png` |
| **AC-E1** | E | doc | 核心文档硬化 | 读文件核对 | `frontend_v1.md` 有 `### 2.3` 容器不变量 + §6 per-viewport 改述；`decisions/README.md` §3 有 landing 例外/PageScrollShell 优先/MAIN_SCROLL 建议 bullet | git diff |
| **AC-STRICT** | B/C | auto | 严格模式 | `PERSONA_CHECK_MAIN_SCROLL=1 viewport:check` | 三页在 `MAIN_SCROLL=1` 下仍绿（证明 PageScrollShell 而非裸 main 滚）| `viewport-check-mainscroll.json` |
| **AC-GLOBAL** | 全 | gate | 无回归/无 mock | `pnpm typecheck/test/lint`、`git diff --check`、`rg` 扫 | 全绿；`rg -n "TODO\|FIXME\|stub\|placeholder\|mock\|fake\|dummy"` 无非 test-only 命中；`TraceConsoleWorkspaceView.test.tsx`+`LandingAuthFacadePage.test.tsx` 绿 | 终端输出 |

`AC-B1/AC-B3` 在脚本里合并为 `trace@desktop` 一行；`AC-B2`=`trace@320`；`AC-C1`=`workspace-home@desktop`；`AC-C2`=`workspace-home@320`。

---

## 手测清单（自动化覆盖不到的项）

### AC-B3 — trace 长详情滚到底
1. 起服务，登录测试用户，进 `/workspaces/{id}/trace`。
2. 展开 timeline（Expand），选一个 `detailRows` 最多的事件，使右侧详情列高于视口。
3. 截图 `evidence/trace-detail-before.png`（选中态、未滚）。
4. 在详情列内向下滚：应能滚到最后一行/按钮（**sticky 陷阱下滚不动**）。截图 `evidence/trace-detail-after.png`（已滚到底）。
5. 判据：详情列自身可滚且底部可达；文档/`<main>` 不滚。

### AC-D1 — landing 三档回流
1. 未登录进 `/`（landing）。
2. 依次设 1440×900 / 1280×800 / 320 宽，每档：向下滚到底，确认尾部 "What PersonaHub does" 5 张 feature 卡完全可见；确认无横向滚动条；确认星空背景钉住不随内容滚。
3. 各档截图 `evidence/landing-1440.png`/`landing-1280.png`/`landing-320.png`。

### AC-E1 — 文档核对
- `docs/core/architecture/frontend_v1.md`：`## 2. Current Reality` 下有 `### 2.3 Fixed-Viewport Container Invariant`；`## 6. Acceptance Tests` 已从"文档永不滚"改为 per-viewport 契约表述。
- `docs/core/decisions/README.md`：`## 3. Post-Migration Decisions` 有新 bullet（landing 例外 + PageScrollShell 优先 + `PERSONA_CHECK_MAIN_SCROLL=1` 设 CI 默认建议）。

---

## 运行指南（验收会话按序）

前置：服务已起（`pnpm --filter web dev` 或 `test:restart`），有真实 `workspaceId`，测试用户可登录。

```bash
# 1. 独立验收器（AC-B1/B2/B3/C1/C2）—— 自带测量、最严
PERSONA_CHECK_WORKSPACE_ID=<id> pnpm --filter web viewport:accept \
  | tee docs/logs/tasks/overflow-reflow-0707/eval/reflow-acceptance.json

# 2. 交叉印证：实施者脚本（AC-A1 默认 + AC-STRICT 严格）
PERSONA_CHECK_WORKSPACE_ID=<id> pnpm --filter web viewport:check \
  | tee docs/logs/tasks/overflow-reflow-0707/eval/viewport-check-default.json
PERSONA_CHECK_MAIN_SCROLL=1 PERSONA_CHECK_WORKSPACE_ID=<id> pnpm --filter web viewport:check \
  | tee docs/logs/tasks/overflow-reflow-0707/eval/viewport-check-mainscroll.json

# 3. 全局门（AC-GLOBAL）
pnpm typecheck && pnpm test && pnpm lint && git diff --check

# 4. 手测项（AC-B3/D1）补 evidence/ 截图；AC-E1 读文档核对
```

env（与 `check-viewport-fit.ts` 同名，缺省回落）：`PERSONA_WEB_BASE_URL`、`PERSONA_CHECK_EMAIL`、`PERSONA_CHECK_PASSWORD`、`PERSONA_CHECK_WORKSPACE_ID`。

## 判收规则

- **全绿**：AC-A1、B1、B2、B3、C1、C2、D1、E1、STRICT、GLOBAL 全通过 → 接收。
- **验收器自检**：实施**前**跑 `reflow-acceptance.ts` 应对 trace/ws-home **报 fail**（组件缺 testid / sticky 陷阱），证明它真在测、非空过；实施**后**应转绿。若实施前就全绿，说明测错了。
- 任一 fail：记录到本目录，交回实施会话（`/goal` 会话），不在验收会话里修实现。
