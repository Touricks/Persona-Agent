# @persona-memory/eval-harness

评估执行器：把受锁数据集（根目录 `data/`）批量喂给产品链路（import → speaker binding → role class → profile build → preview），产出带版本指纹的 `eval-report.json`。对应 `docs/persona_memory_v10/architecture/evaluation_module/evaluation_e1_e4_implementation_plan_v1.md` 的 E1 交付。

## 代码文件

| 文件 | 职责 |
|---|---|
| `src/cli.ts` | CLI 入口：`manifest:generate`（重扫 sources 生成/刷新 manifest，保留手工编辑的 roles 等段落）与 `build`（跑评估管线并装配报告）。 |
| `src/manifest.ts` | `dataset.manifest.json` 的生成、加载、逐文件 sha256 与数据集级 checksum 校验。 |
| `src/api-client.ts` | Product API 薄 HTTP 客户端（fetch + 超时 + 类型化错误）。评估链路只允许通过这里触达产品。 |
| `src/pipeline-driver.ts` | 单角色管线编排：建 workspace → 逐源导入 → 按 manifest 别名确认 binding → 发起 build → 轮询至终态 → 拉取 preview。阶段粒度断点续跑。 |
| `src/run-store.ts` | `eval/runs/<runId>/` 落盘：run-record.json（含阶段时间线）+ 命名 JSON 工件（导入响应、build trace、PersonaDocument preview）。 |
| `src/report.ts` | 汇总 run records 为 `eval-report.json` + `summary.md`，含 build completion 指标与 provider/policy/prompt/git 指纹。 |
| `src/eval-harness.test.ts` | 单元测试（仅触碰临时目录文件系统，不 mock 任何产品内部模块）。 |

## 业务逻辑与硬边界

- **只走公开 API**：不 import `packages/db`、`apps/worker` 内部模块；唯一产品依赖是 HTTP 路由 + `@persona-memory/contracts`。
- **数据集受锁**：数据集根目录默认 `data/genshin-multisource`（仓库根 `data/` 为受锁目录，见根 CLAUDE.md/AGENTS.md）。运行前强制校验 manifest checksum，字节漂移即拒跑。
- **Provider 门禁**：`build --provider real` 前置执行 `pnpm local:provider:check`，失败即中止；`--provider fixture` 当前直接报错（deterministic fixture provider 尚未实现，见 quality_test_roadmap Phase 1）。
- **失败是合法终态**：build `failed`/`cancelled` 记入 run record 与报告，不中断整个 suite。
- **评估工作区隔离**：workspace displayName 以 `ev-` 前缀命名（≤15 字符产品限制），评估产生的 workspace 不自动删除，便于事后 Trace 检查；清理走产品 bulk-delete。

## 用法

```bash
# 刷新数据集 manifest（在仓库根目录执行）
pnpm eval -- manifest:generate --dataset data/genshin-multisource

# 单角色单次构建冒烟（真 provider）
pnpm eval -- build --dataset data/genshin-multisource --roles laoma --repeat 1 --provider real

# E2 漂移基准形态
pnpm eval -- build --dataset data/genshin-multisource --roles laoma,nefer --repeat 5 --provider real
```

产物：`eval/runs/<runId>/`（断点续跑用）与 `eval/reports/<reportId>/eval-report.json|summary.md`。

## 依赖

- `@persona-memory/contracts`（`./eval` 导出的评估资产契约：manifest / run record / report schema）
- 运行期：Product API（默认 `http://127.0.0.1:8787`，`pnpm local:dev:start` 启动）、真 provider（经 `pnpm local:provider:check` 验证）

## 消费方

- 评估执行人（CLI）；E2 漂移评估器将读取 `eval/runs/` 下的 PersonaDocument 工件；质量报告引用 `eval/reports/` 产物。
