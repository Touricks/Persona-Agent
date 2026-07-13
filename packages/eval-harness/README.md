# @persona-memory/eval-harness

评估执行器：把 checksum 绑定的数据集（`eval/data/`）批量喂给产品链路（import → speaker binding → role class → profile build → preview），产出带版本指纹的 `eval-report.json`。对应 `docs/eval/062-evaluation-e1-e4-implementation-plan.md` 的 E1 交付。

## 代码文件

| 文件 | 职责 |
|---|---|
| `src/cli.ts` | CLI 入口：`manifest:generate`（重扫 sources 生成/刷新 manifest，保留手工编辑的 roles 等段落）、`build`（跑评估管线并装配报告）、`dedup-check`（B3 去重验收场景）、`drift-analyze`（E2 漂移分析，`--embedding on|off` 默认 on）、`extraction-quality`（对已装配报告做纯本地抽取质量再分析，`--baseline` 附 95% recall gate）、`calibration:pack`（生成人工盲评包）与 `calibration:score`（回读人工标注并校准阈值）。 |
| `src/manifest.ts` | `dataset.manifest.json` 的生成、加载、逐文件 sha256 与数据集级 checksum 校验。 |
| `src/api-client.ts` | Product API 薄 HTTP 客户端（fetch + 超时 + 类型化错误）。评估链路只允许通过这里触达产品；Profile Build 轮询走专用 status，token 只读取 canonical model-call metadata 的 origin/usage 字段，绝不读取 Trace input/output。Product API 的 workspace 路由现在要求鉴权：客户端在 `EVAL_HARNESS_SERVICE_TOKEN`（或构造参数 `serviceAccountToken`）存在时自动带上 `Authorization: Bearer` 头，由 API 端解析为固定的 `user_service_eval` 服务账号，从而在无浏览器会话的前提下继续正常调用。 |
| `src/pipeline-driver.ts` | 单角色管线编排：建 workspace → 逐源导入 → 按 manifest 别名确认 binding → 发起 build → 轮询专用 status 至终态 → 落盘 status、origin-scoped model-call metadata 与 preview。阶段粒度断点续跑。 |
| `src/run-store.ts` | `eval/runs/<runId>/` 落盘：run-record.json（含阶段时间线）+ 命名 JSON 工件（导入响应、Profile Build status、body-free model-call metadata、PersonaDocument preview）。 |
| `src/report.ts` | 汇总 run records 与本地 `profile-build-status.json`、`profile-build-model-calls.json` 为 `eval-report.json` + `summary.md`，含 build completion、candidateQuality、tokenUsage 指标与 provider/policy/prompt/git 指纹。 |
| `src/embedding-client.ts` | embedding 适配层（ADR-018 Addendum 提炼后）：实现移入共享包 `@persona-memory/embedding`，此处保留历史导出面（`EmbeddingClient`+`cacheDir` 选项 / `resolveEmbeddingEnv` / `requireEmbeddingEnv` / `cosineSimilarity`）并在构造时注入 `eval/cache/embeddings/` 磁盘缓存（缓存键 `sha256(endpointId+text)` 与提炼前逐字节兼容，重跑零重复计费；产品运行时默认内存缓存、不写 eval/ 目录）。 |
| `src/evaluators/drift.ts` | E2 漂移评估器：按角色/五域两两比较 PersonaDocument block，输出结构/内容/证据三层漂移。内容层主判据为 embedding 余弦相似度（对齐下限 0.5，内容阈值初值 0.85，以人工校准为准）；char n-gram Jaccard 仅作显式 fallback，其产出的报告标注"不得对外引用"。校准块只透传人工结果，绝不自动生成 manual 标签。 |
| `src/evaluators/extraction-quality.ts` | B3 抽取质量评估器（纯本地报告分析，零 provider/API/DB/embedding 调用）：输入 = 已装配 `eval-report.json` 的 `metrics.buildCompletion.attempted` 与 `metrics.candidateQuality.runs[]`。输出 `buildTotalLossRate`（候选数 0 的 run / attempted）、`chatReadiness`（role_profile accepted>0 的 run / attempted）、`sectionCoverage`（五域各一行 accepted>0 的 run 占比）、`perSectionAcceptedCount`（每域接受观察数数据集聚合 sum + per-run 明细 + 95% recall gate 阈值），并提供 `evaluateRecallGate` 做候选 vs 基线的 B5 kill criterion 判定。报告标签用 `extraction-fixed-baseline`/`extraction-agentic`（刻意命名而非编号，不占用 E3 忠实度 / E4 A/B 盲测编号）。 |
| `src/calibration.ts` | 人工校准协议（T2）：分层抽样对齐块生成盲评包（隐藏相似度与自动判定）、解析人工标注、按固定阈值计算一致率、搜索满足 ≥80% 一致率门槛的阈值、装配可持久化的校准结果。 |
| `src/dedup-check.ts` | B3 去重验收场景：同一 source 在同一 workspace 导入两次，第二次 build 必须以 `completed_no_delta` 终态收尾，否则报错。 |
| `src/eval-harness.test.ts` | 单元测试（仅 mock 真系统边界：临时目录文件系统与外部 embedding 端点注入 fetch；不 mock 任何产品内部模块），覆盖 candidateQuality 分布重放、n-gram/embedding 双路 drift 分析、embedding 缓存命中与未配置拒绝路径、校准抽样/标注解析/阈值搜索、以及 extraction-quality 对 E2 基线的自校准（内联 fixture 复现 40%/40% + 存在磁盘报告时对真实 `eval-report.json` 二次校验）。 |

## 业务逻辑与硬边界

- **只走公开 API**：不 import `packages/db`、`apps/worker` 内部模块；唯一产品依赖是 HTTP 路由 + `@persona-memory/contracts`。
- **鉴权旁路**：Product API 的 workspace 路由现在按登录用户所有权隔离；本工具作为无浏览器会话的脚本客户端，需要在环境中设置 `EVAL_HARNESS_SERVICE_TOKEN`（与 `apps/api` 侧同名环境变量一致）才能创建/读取 workspace，否则调用会收到 `401 AUTH_SESSION_REQUIRED`。该 token 解析为固定服务账号 `user_service_eval`，不是真实用户会话。
- **数据集 checksum 绑定**：数据集根目录默认 `eval/data/genshin-multisource`。运行前强制校验 manifest checksum，字节漂移即拒跑；数据集内容变更后必须重新生成 `dataset.manifest.json`（checksum 失配的评估运行结果一律无效）。
- **B3 去重验收**：`dedup-check` 把同一 source 导入同一 workspace 两次并各跑一次 build，第二次 build 必须 `completed_no_delta`。结果依赖抽取稳定性：小数据集 `eval/data/dedup-smoke`（manifest checksum 绑定）是验收数据集；更大数据集可能因抽取采样方差合法地产生 delta。
- **Provider 门禁**：`build --provider real` 前置执行 `pnpm local:provider:check`，失败即中止；`--provider fixture` 当前直接报错（deterministic fixture provider 尚未实现，见 quality_test_roadmap Phase 1）。
- **失败是合法终态**：build `failed`/`cancelled` 记入 run record 与报告，不中断整个 suite。
- **候选质量与成本可本地重放**：报告读取每个 run 目录的 `profile-build-status.json`，从安全的 per-section candidate/verified/rejected 计数汇总 `metrics.candidateQuality`（不再保留逐条 rejection reason）；从 origin-scoped `profile-build-model-calls.json` 的 canonical metadata tokenUsage 汇总 `metrics.tokenUsage`。两种工件都不含模型 input/output、provider 响应或对象存储引用，报告阶段不重新调用 Product API 或 provider。
- **Embedding 门禁（无静默降级）**：`drift-analyze`/`calibration:pack` 默认 `--embedding on`；`EMBEDDING_BASE_URL`/`EMBEDDING_ENDPOINT_ID`/`EMBEDDING_API_KEY` 未配置时直接报错退出。显式 `--embedding off` 走 n-gram fallback，`metrics.drift.method` 与 summary.md 顶部标注内容漂移数字不得对外引用。embedding 向量走 `eval/cache/embeddings/` 内容寻址缓存，同输入同输出、重跑零重复调用。
- **抽取质量指标先自证再验收**：`extraction-quality` 是纯本地报告再分析，对 E2 历史报告 `202607031350-e2baseline-drift` 必须复现 `buildTotalLossRate=40%`、`chatReadiness=40%`（p3 roadmap §4 验收）。denominator 恒为 `buildCompletion.attempted`；总损口径 = 该 run 无候选 trace 或 `totalCount=0` 均计为损失；`perSectionAcceptedCount` 走数据集聚合口径（sum + per-run，B5 recall 护栏基础，逐 run 逐 section 硬压会被方差误杀）。报告标签 `extraction-fixed-baseline`/`extraction-agentic` 刻意命名，不占用 E3/E4 编号。
- **人工校准不可代劳**：`calibration:pack` 产出的 `pack.md` 必须由真人填写 same/different（也接受 是/否、相同/不同）与理由（盲评：包内不含相似度与自动判定）；`calibration:score --annotator <name>` 回读标注计算一致率，<80% 时在纯本地搜索可达标阈值，最终阈值/一致率/标注人/日期写入 `calibration-result.json`，经 `drift-analyze --calibration` 进入报告 `metrics.drift.calibration`。agent 代填 manual 标签是上一轮验收降级的直接原因，被明令禁止。
- **评估工作区隔离**：workspace displayName 以 `ev-` 前缀命名（≤15 字符产品限制），评估产生的 workspace 不自动删除，便于事后 Trace 检查；清理走产品 bulk-delete。

## 用法

```bash
# 刷新数据集 manifest（在仓库根目录执行）
pnpm eval -- manifest:generate --dataset eval/data/genshin-multisource

# 单角色单次构建冒烟（真 provider）
pnpm eval -- build --dataset eval/data/genshin-multisource --roles laoma --repeat 1 --provider real

# E2 漂移基准形态
pnpm eval -- build --dataset eval/data/genshin-multisource --roles laoma,nefer --repeat 5 --provider real

# B3 去重验收：同源二次导入必须 completed_no_delta
pnpm eval -- dedup-check --dataset eval/data/dedup-smoke --role laowang

# E2 漂移分析（embedding 主判据，默认 on；--baseline 附并列对照段，--calibration 附人工校准）
pnpm eval -- drift-analyze --dataset eval/data/genshin-multisource --roles laoma,nefer --tag e2baseline \
  --calibration eval/calibration/<ts>/calibration-result.json --baseline eval/reports/202607031350-e2baseline-drift

# n-gram fallback（产出数字不得对外引用，summary 顶部有警告）
pnpm eval -- drift-analyze --tag e2baseline --embedding off

# B3 抽取质量指标（纯本地再分析，零 provider/DB）：对 E2 历史报告自校准，须复现 40%/40%
pnpm eval -- extraction-quality --report eval/reports/202607031350-e2baseline-drift --label extraction-fixed-baseline
# 候选 vs 基线的 95% recall gate（B5 kill criterion）：--baseline 指向 fixed 基线报告，--format table|json|both
pnpm eval -- extraction-quality --report eval/reports/<candidate> --baseline eval/reports/<fixed-baseline> --format both

# T2 人工校准：先生成盲评包，交人工标注 pack.md，再回读打分
pnpm eval -- calibration:pack --tag e2baseline --pairs 10
pnpm eval -- calibration:score --pack eval/calibration/<ts> --annotator <name>
```

产物：`eval/runs/<runId>/`（断点续跑用，含 `profile-build-status.json`、`profile-build-model-calls.json` 与 `persona-document-preview.json`）、`eval/reports/<reportId>/eval-report.json|summary.md`、`eval/calibration/<ts>/pack.md|pairs.jsonl|pack-meta.json|calibration-result.json` 与 `eval/cache/embeddings/`（gitignore）。

## 依赖

- `@persona-memory/contracts`（`./eval` 导出的评估资产契约：manifest / run record / report schema）
- 运行期：Product API（默认 `http://127.0.0.1:8787`，`pnpm local:dev:start` 启动）、真 provider（经 `pnpm local:provider:check` 验证）、外部 embedding 端点（`.env.local` 的 `EMBEDDING_*`，仅 drift/calibration 使用，不进产品链路）

## 消费方

- 评估执行人（CLI）；E2 漂移评估器将读取 `eval/runs/` 下的 PersonaDocument 工件；质量报告引用 `eval/reports/` 产物。


## Two-tier eval cost profile (2026-07-04, B6 closeout)

Provider-backed builds dominate eval cost (~330k input tokens per full-dataset run before caching).
Two locked datasets now serve two purposes:

| Tier | Dataset | Recipe | Runs | Approx cost | Use for |
| --- | --- | --- | --- | --- | --- |
| stability-smoke | `eval/data/genshin-smoke` (per-role smallest chapter, byte-copies of the full set's files; checksum-locked own manifest) | `pnpm eval -- build --dataset eval/data/genshin-smoke --roles laoma,nefer --repeat 2 --provider real --tag <tag>` | 4 | ~0.2–0.4M tokens (~3% of a full baseline) | routine repeated-import/build stability regression, provider-recovery checks |
| full-baseline | `eval/data/genshin-multisource` (checksum a220981e…) | `--repeat 5`, both roles | 10 | ~3.6–11M tokens (fixed/agentic) | formal phase acceptance, kill-criterion comparisons, drift baselines |

Rules: cross-report comparisons (extraction-quality `--baseline`, drift PRE/POST) must stay within
ONE dataset tier — smoke runs are never compared against full-baseline reports. The smoke dataset is
additive; `eval/data/genshin-multisource` content and checksum are untouched.
