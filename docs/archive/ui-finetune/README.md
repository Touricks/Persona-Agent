# UI Finetune — 视口平铺执行计划

目标：浏览器 100% 缩放下每页组件一屏平铺，长内容改为面板内滚动。
验收方法论遵循 `docs/audit/claude/验收标准提示词指导/20260702_2227.md`：
先验收不变量再验收功能；每条标准 = 一条命令 + 一个预期输出；分层证据；
强制暴露未满足项。

## 文件索引

| 文件 | 内容 |
|---|---|
| `spec.md` | 现状审计（file:line 证据）、目标布局规则 D1–D6、slice 拆分、全局不变量 |
| `report/slice-a-e.md` | 首次实现的自报证据（合并版） |
| `report/review-20260703.md` | 实现评审：达成/未达成清单与复跑验证 |
| `report/fix-20260703.md` | 修复报告：代码改动、造数、逐条证据、披露事项 |
| `report/final.md` | 最终矩阵：30 项路由×视口验收、收纳策略落点、遗留风险 |
| `report/assets/` | 双基线视口截图与交互前后对比 |

## 使用方式

一次一个 slice：复制对应 prompts 文件中的代码块作为提示词发给实现 agent，
按 A → B → C → D → E 顺序执行（B–E 依赖 A；B 与 C 互不依赖）。
单个 slice 失败可整体废弃重来，不影响其他 slice。

## 关键决策速览（详见 spec.md §3）

- D1 框架：根 `height:100dvh; overflow:hidden`，`<main>` 内滚兜底（对齐设计原型）。
- D2 收纳三选一：面板 `maxHeight+overflowY:auto` / `ExpandableListSection` / sticky 栏；不做分页与虚拟滚动。
- D3 Roles 卡片：只留 姓名 + note；Edit 收进右上角三点菜单；people 区 ≤ 主内容区 1/2。
- D4 Chat：lg 断点会话区 `height:640px; maxHeight:70vh`，消息区内滚 + 智能跟随到底部。
- D5 验收工具：`apps/web/scripts/check-viewport-fit.ts`（`viewport:check`），逐 slice 扩路由清单。
- D6 全程 SSR 稳定、零契约变更、Trace 只读、不新增自由文本输入。
