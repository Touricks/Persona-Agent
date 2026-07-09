# 产品质量报告测试方法 Roadmap

日期：2026-07-02
目标：让产品质量报告中的**每一条声明都有一条可复现命令和一份证据文件支撑**，而不是「功能已实现」式的口头断言。
配套文档：《20260702_ui_gap_attribution_report.md》（本 roadmap 的 Phase 0 直接消化其发现）。

## 一、现状基线：有什么，缺什么

**已有的验证资产：**
- 单元/集成测试 273 个全绿（vitest，真实 Postgres 隔离 schema，非 mock 库）
- `pnpm typecheck / test / lint` 三门禁 + drift 扫描（TODO/stub、越权 BullMQ、原始文本泄漏）
- `pnpm web:hydration-check`（Playwright 水合检查）
- Postman 集合（仅 JSON 校验，Newman 未安装未执行）
- Appendix_v10_quality_roadmap.md 已定义 14 项 P0 硬指标 + 10 项观测指标（**只有定义，没有产出数字的执行器**）

**结构性缺口（按对质量报告可信度的伤害排序）：**
1. **异步失败路径零覆盖**——273 个测试全绿的同时，存在「构建失败永久 running」「回复失败永久 pending」两个严重 bug，证明现有测试只测成功路径。
2. **无可重复的主链路 E2E 脚本**——docs 自己承认只有手动浏览器 smoke。
3. **无 LLM 质量评估执行器**——14 项硬指标无一有跑出来的数字。
4. **解析器无边界/属性测试**——feishu 幻影 speaker bug 即为证据。
5. smoke 清单是人肉核对清单，未固化为断言。

## 二、Roadmap（四个阶段，每阶段有明确的「可声明产出」）

### Phase 0：缺陷修复 + 回归锁（1–2 天）

> **状态更新（2026-07-03）**：B1/B2 已修复并验证。证据：`apps/worker/src/worker-runtime.ts` 的 `failed` 监听 + exhaustion 回调；`apps/worker/src/dev-worker.ts:67`（build 队列 → `markProfileBuildRunFailed`）与 `:97`（chat 队列 → `markFailedFinalByJobId`）；回归测试 `apps/worker/src/queue-runtime.test.ts:696-876`（含 failed_final 翻转与"不覆盖 completed"保护）、`packages/db/src/profile-build-repository.test.ts:1094-1140`（幂等）。`pnpm worker:check` 31/31、`pnpm db:check` 56/56 全绿。Phase 1 的 deterministic fixture provider（`TEXT_PROVIDER=fixture`）**尚未实现**。

原则：**每个 bug 先写一个会失败的测试，再修复**——这些测试就是失败路径覆盖的第一批种子。

| 任务 | 回归测试形态 |
|---|---|
| B1/B2：BullMQ `failed` 监听 + `markProfileBuildRunFailed` / outbox `failed_final` 翻转 | worker 测试：注入 provider 永久失败 → 断言 `profile_build_runs.status = 'failed'`、response-status 返回 `failed` |
| F1：Chat 轮询 | web 组件测试：mock status pending→completed，断言 UI 自动出现回复 |
| B3：feishu 解析器守卫 | persona-core 单测：含 "9:30" 类内容行的 fixture，断言 speaker 集合不含幻影项 |
| F2：`/` → Workbench | 路由测试 + hydration-check 覆盖 `/` |
| F3/F4：Import 布局 + Trace 时区 | smoke 断言（进 Phase 1 脚本）+ 三处 `timeZone: "UTC"` 单测 |
| C1：schema 统一 | contracts 测试：`workspaceRecordSchema` 输出必须能被前端消费路径接受 |

**阶段完成后可声明**：「已知缺陷全部有回归测试锁定；测试套件覆盖成功与失败双路径的关键状态转换。」

### Phase 1：确定性主链路 E2E（2–3 天）

1. **Deterministic Fixture Provider**：实现一个实现 provider 接口的固定输出假 provider（受 `TEXT_PROVIDER=fixture` 环境变量控制），使 E2E 不依赖真 LLM、不产生费用、结果字节级可复现。这是整个 roadmap 最重要的一块基建——后面所有确定性指标都建在它上面。
2. **Playwright 主链路脚本**（`e2e_plan_v1.md` 定义的 journey）：创建 workspace → 导入源（feishu + jsonl 各一）→ 绑定 speaker → 分类角色 → 启动构建 → 等待完成（真轮询）→ 查看 Preview 五域 → restore 历史版本 → 开聊天会话 → 发消息 → 等待回复出现 → 查看 Trace 三级详情 → 显式 chat import。
3. **smoke 清单固化**：SM-1~SM-7 + 六条硬边界逐项变成 Playwright 断言（含「提交控件在文本区上方」的布局断言、Trace 页无任何 mutation 请求的网络断言）。
4. 安装 Newman，把 Postman 集合纳入 `pnpm` 脚本。

**阶段完成后可声明**：「P0 九步用户旅程有可一键复现的端到端脚本（`pnpm e2e`），每次发布前自动执行」——这是从「我提供了功能」升级为「我实现了场景闭环」的最低门票。

### Phase 2：失败路径与不变量指标（2–3 天）

把 Appendix 14 项硬指标中**可确定性验证**的部分做成执行器，输出 `quality-metrics.json`：

- **失败注入矩阵**（worker 层）：provider 超时 / schema 校验失败 / worker 停机 / Redis 中断 → 断言 run 状态、head 不移动、outbox 状态各自正确。对应指标：Head Atomicity（0 失败）、Provider 失败分类。
- **不变量 fixture**：restore 只移指针不产生 commit；merge 失败不动 head；chat import 只更新 user 侧 profile（ownership）；source discard 后 PersonaDocument 仍可读；多源 A/B+B/C 绑定正确率。
- **解析器属性测试**（fast-check 之类）：随机生成含时间串/多行/CRLF/BOM 的对话文本，断言 speaker 集合封闭于头部行集合。
- **DTO 宽度扫描**：LLM DTO ≤3 模型生成字符串、≤8 顶层字段的静态扫描进 CI。

**阶段完成后可声明**：Appendix 中约 9/14 项硬指标附带可复现数字（fixture pass rate、0 失败计数），写入质量报告的指标表。

### Phase 3：LLM 质量评估（3–5 天，需要真 provider）

与产品审查（20260702_product_audit.md）的最小补验证建议衔接：

1. **漂移基准**：2 个原神角色 × 同源同参数 × 5 次构建 → 输出 Profile Build Drift Rate。评估器先用字段级 diff + 语义相似度，人工抽检校准。
2. **拒答评测集**：每 persona 30–50 条三类问题（画像内 / 歧义 / 画像外），人工标注期望 status → 输出 Reply Status Branch Correctness 与 toolcall 覆盖率（后者可从 trace 表直接统计，是确定性指标）。
3. **画像增量 A/B**：同一角色「有画像 Persona Chat」vs「无画像直接 prompt」盲测，3–5 名熟悉角色者打分 → 回答「这套画像流水线比一句 system prompt 强在哪」。
4. 执行器形态：vitest 驱动的 eval suite 或独立 `pnpm eval` 脚本，输出带时间戳与 model/prompt 版本号的 `eval-report.json`（版本号入库使结果可追溯，与产品的 versioning 哲学一致）。

**阶段完成后可声明**：「画像稳定性漂移率 X%、拒答分支正确率 Y%（N=…）、盲测偏好率 Z%」——质量报告的核心数字页。

### Phase 4：质量报告装配（0.5 天）

建立「声明 → 命令 → 证据」三列映射表，作为质量报告附录：

| 报告声明 | 复现命令 | 证据文件 |
|---|---|---|
| 九步旅程闭环 | `pnpm e2e` | Playwright report + trace |
| 失败可见性/头指针原子性 | `pnpm test --filter worker` | quality-metrics.json |
| 漂移率 / 拒答正确率 | `pnpm eval` | eval-report.json |
| 契约一致性 | `pnpm typecheck && pnpm test --filter contracts` | CI 日志 |

## 三、声明分级（写报告时对照使用）

- **现在就能声明**：门禁全绿、契约驱动 DTO、versioning/restore/审计的 fixture 级正确性。
- **Phase 1 后能声明**：「实现了 xxx 场景闭环」（可一键复现的九步 E2E）。
- **Phase 2 后能声明**：Appendix 硬指标表（确定性部分）。
- **Phase 3 后能声明**：画像质量数字（漂移、拒答、增量价值）——在此之前，质量报告中凡涉及「画像准确/稳定」的表述一律降级为「机制已就绪，指标待测」。

## 四、风险与依赖

- Phase 1 的 fixture provider 是 Phase 2/3 的前置；优先级不可调换。
- Phase 3 依赖真 provider 配额与稳定性（B1/B2 修复后失败至少可见）。
- 人工标注（拒答评测集、盲测）是唯一不可自动化的环节，预算 2–3 人日，建议提前排期。
