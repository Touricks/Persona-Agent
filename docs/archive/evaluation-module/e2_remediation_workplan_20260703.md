# E2 整改执行计划：embedding 主判据 + 真人工校准 + 漂移重分析

日期：2026-07-03
状态：T0–T3 已完成（2026-07-03；证据：eval/reports/202607031642-e2-drift-embedding/、eval/calibration/202607031632/、implementation plan § 2.4/2.5 更新）。T4 独立，待排期
背景：E2 baseline 验收结论（`evaluation_e1_e4_implementation_plan_v1.md` § 2.4）——执行器与数据链路合格，但内容漂移主判据（char n-gram）对中文语义改写系统性失效，且校准的 "manual" 标签由自动近似复核冒充、循环自证，**漂移数字降级为不可对外引用**。本计划完成整改。10 次 e2baseline 构建产物全部复用，除 embedding 调用外零 LLM 成本。
取代：`next_round_prompt_20260703_pre_e2.md`（该文档的 T1/T2 已完成，E2 baseline 已跑，勿再执行）。

## 开工必读

1. `evaluation_e1_e4_implementation_plan_v1.md` § 2.2–2.5（漂移三层定义、验收降级注记与整改路径）。
2. `eval/reports/202607031350-e2baseline-drift/eval-report.json`（被降级的 n-gram 基线，`metrics.drift.calibration` 即问题现场）。
3. `docs/logs/issues/relationship_memory_missing_counterpart_scope/`（T4 依据）。
4. `docs/reference/` 下 API 调用示例（Source Of Truth 纪律：接 embedding 端点前先读参考文件确认请求形态）。
5. `packages/eval-harness/README.md` 与 `src/evaluators/drift.ts` 现状。

## T0：前置门禁（硬性，不满足即暂停询问用户）

- [x] `.env.local` 必须已配置 `EMBEDDING_BASE_URL` / `EMBEDDING_ENDPOINT_ID` / `EMBEDDING_API_KEY`（**2026-07-03 检查时尚未配置**——缺失时暂停并请用户填写，绝不允许用 n-gram fallback 顶替产出质量数字）。
- [x] 单条中文文本 curl 冒烟 embedding 端点，确认返回向量维度与计费正常。
- [x] 顺手修正 `.env.example` 中失效的注释行（仍引用已删除的 `EMBEDDING_MODEL_ID`；指纹实际记 `EMBEDDING_ENDPOINT_ID`）。

## T1：embedding 客户端 + 内容层主判据切换

改动范围（全部在 eval-harness 与 contracts，**不触碰产品运行链路**）：

- [x] `packages/eval-harness/src/embedding-client.ts`（新增）：批量 embed；**内容寻址缓存**——`sha256(text + endpointId)` → 向量，落盘 `eval/cache/embeddings/`（gitignore），保证重跑零重复调用、结果确定。
- [x] `packages/eval-harness/src/evaluators/drift.ts`：内容层主判据改为 embedding 余弦相似度 + 固定阈值（初值可用 0.85，以 T2 校准为准）；n-gram 保留为显式 fallback，fallback 产出的报告在 `metrics.drift.method` 与 summary.md 顶部标注"内容漂移数字不得对外引用"。
- [x] `packages/contracts/src/eval.ts`：drift 块新增 `method`、`embeddingEndpointId` 指纹字段（schema + eval-harness 单测同步）。
- [x] CLI：`drift-analyze` 增加 `--embedding on|off`，默认 `on`；`on` 且未配置环境变量时**报错退出**，不静默降级。
- [x] 单测：缓存命中路径、余弦计算、未配置时的拒绝路径。
- [x] 收尾：`pnpm typecheck && pnpm test && pnpm lint && git diff --check` + rg 扫描；eval-harness README 同步。

## T2：校准包生成 + 真人工标注（human-in-the-loop，不可替代）

- [x] 新命令 `calibration:pack`：从 10 个 e2baseline run 的对齐内容块中**分层抽样 ≥10 对**（两角色、多域覆盖），输出盲评包 `eval/calibration/<ts>/pack.md`（隐藏自动判定与相似度分值）+ `pairs.jsonl`。
- [x] **执行到此暂停，把 pack.md 交给用户人工标注**（每对 same/different + 一句理由）。**禁止 agent 代填 manual 标签**——上一轮验收降级的直接原因就是自动复核冒充人工。
- [x] 新命令 `calibration:score`：读回人工标注，计算自动判定一致率；一致率 < 80% 则调整阈值重跑（纯本地）直至达标或记录不可调和的分歧样本。最终阈值、一致率、标注人与日期写入报告附注。

## T3：漂移重分析与报告

- [x] 对既有 10 个 e2baseline run 目录重跑 `drift-analyze --embedding on`，产出 `eval/reports/<ts>-e2-drift-embedding/`；summary.md 附与 n-gram 基线（202607031350）的并列对照段。
- [x] 更新 `evaluation_e1_e4_implementation_plan_v1.md` § 2.4/2.5：校准条目从 [!] 恢复为 [x]（附新证据），漂移数字标注"可对外引用"或如实记录剩余限制（如 relationship 空域 denominator）。
- [x] 报告指纹核验：dataset checksum / promptVersion / policyVersion / gitCommit / embeddingEndpointId 齐全。

## T4（独立任务，可另行排期）：relationship 候选契约收紧

依据 issue 建议：verifier 对 `relationship_memory` 候选要求可解析 counterpart（verified non-target evidence speaker role，或 unambiguous `scopeHint.counterpartSpeakerLabel` 匹配 context binding），不满足即拒绝（新增 rejection reason 或复用现有）。

- [ ] 纪律同前：先写会失败的回归测试 → 修复 → 门禁 → **重启 worker（`pnpm local:test:restart`，tsx 不热加载）** → 单次真 provider 构建复验。
- [ ] **版本语义注意**：verifier 规则变更会改变候选接受分布，跨轮次数字不可比——落地时需升 policyVersion（或至少在其后所有 eval 报告注明 verifier 变更点与生效 commit），且不得与 T3 重分析混在同一批构建产物里解读。
- [ ] 该修复只影响未来构建；若要让 relationship 域漂移指标有意义，需要修复后的新构建轮次（作为新 baseline 标注，不覆盖 e2baseline）。

## 全程纪律

- 评估链路只走公开 API；`data/` 受锁（本计划不触碰数据集，manifest checksum 不应变化）。
- 质量数字必须真 embedding/provider 产出；任何 fallback 产物明确标注不可引用。
- 真人工标注环节不可由 agent 代劳；校准记录含标注人。
- 每个任务收尾跑全量门禁；触碰模块的 README 同一变更内更新。
- E2 产物解读禁止混入 T4 之后的构建（policy 语义边界）。

## 完成定义（DoD）

T0–T3 全部勾选、新漂移报告指纹齐全且校准协议真实执行、计划文档 § 2.4 状态恢复、门禁全绿。T4 单独验收。
