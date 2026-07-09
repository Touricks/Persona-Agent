# 下一轮次提示词：E2 前置排查 + 漂移基准执行

> **已过时（2026-07-03）**：本文档的 T1/T2/T3 已执行完毕（E2 baseline 已跑并完成验收）。当前有效的执行计划见同目录 `e2_remediation_workplan_20260703.md`（E2 整改：embedding 主判据 + 真人工校准）。本文件仅存档。

用途：直接粘贴给下一轮工作会话的开场提示词。设计依据：`evaluation_e1_e4_implementation_plan_v1.md` § 2（E2）与 fixcheck 复验的两条遗留观察（`docs/logs/issues/multisource_evidence_id_collision/` § 7）。

---

## 提示词正文（以下整段可直接粘贴）

本轮目标：完成 E2 漂移基准的前置排查与正式执行。共三个任务，按顺序做，T1 不出结论不得开跑 T3。

### 开工前必读（按序）

1. `docs/persona_memory_v10/architecture/evaluation_module/evaluation_e1_e4_implementation_plan_v1.md` —— § 2（E2 运行矩阵/漂移计算/校准协议/验收）与 § 1.5 后的"E2 前置遗留观察"条目。
2. `docs/logs/issues/multisource_evidence_id_collision/20260703_multisource_evidence_id_collision.md` § 7 —— 两条遗留观察的原始证据与数字。
3. `docs/persona_memory_v10/architecture/techstack/05-profile-build-workflow.md` § 6（验证规则）与 § 7（merge 规则）—— T1 排查的规范基线。
4. `packages/eval-harness/README.md` —— CLI 用法、run/report 产物结构、provider 门禁；数据集受锁规则见根 CLAUDE.md「评测测试集目录锁定（data/）」。
5. `docs/persona_memory_v10/product/Appendix_v10_quality_roadmap.md` § 3 —— Profile Build Drift Rate 的权威定义。
6. 基线证据：`eval/runs/genshin-multisource-laoma-fixcheck-1/`（27/47 接受、relationship_memory 接受 4 条但文档为 0）与 `eval/reports/202607031248-genshin-multisource-build/`。

### T1：排查 relationship_memory 接受后 merge 丢失（阻塞项）

现象：fixcheck 中 relationship_memory 候选接受 4 条（trace `candidateDetail.summaries` 可查），但最终 PersonaDocument 的 `relationshipMemories` 为 0，`changedSections` 不含 relationship_memory。

排查路径：从 `apps/worker/src/profile-merge-service.ts`（`runProfileMergeAndVersion`）入手，追 accepted `observation_records` → merge patch → PersonaDocument 的链路；重点怀疑 counterpart 角色解析（scopeHint.counterpartSpeakerLabel → workspaceRoleId 映射）在 merge 阶段的处理。用 fixcheck workspace 的真实数据（workspace_8843257c-…）对照 DB 行验证假设，不要只读代码。

验收标准（二选一，都要落档）：
- 若是 bug：按本项目纪律走全流程——issue 文档进 `docs/logs/issues/`（新目录）、先写会失败的回归测试、修复、全量门禁绿、重启 worker 后用 `pnpm eval build --roles laoma --repeat 1 --provider real --tag t1check` 复验 relationshipMemories > 0，修复前后数字写进 issue。
- 若是设计行为（例如 merge 有意要求 counterpart 必须为 target 角色）：在 `05-profile-build-workflow.md` § 7 补规范说明 + 在 E1 计划遗留观察条目标注"按设计"，并说明这对 E2 relationship 域漂移指标的含义（该域将恒为空，漂移指标应跳过并在报告注明）。

### T2：引用质量指标入报告（轻量，随 T1 并行）

现象：修复碰撞后仍有 15/47 候选被拒为 `message_outside_build_scope`，现在属模型回抄 messageId 失真问题，是评估应量化的观测指标。

任务：扩展 `packages/eval-harness/src/report.ts` 的 metrics 块（同步更新 `packages/contracts/src/eval.ts` 的 `evalReportSchema`），从各 run 的 `profile-build-trace.json` 汇总 per-section 候选接受/拒绝计数与 rejection reason 分布，输出 `candidateQuality` 指标块。

验收标准：新增 evalReportSchema 字段有单元测试；对既有 fixcheck run 目录跑纯本地分析能重放出 27/47 与 reason 分布；eval-harness README 同步。

### T3：E2 漂移基准（T1 结论后执行）

严格按计划 § 2 执行：
- 运行矩阵：菈乌玛（1601 全 3 章）× 5 次 + 奈芙尔（1604 全 3 章）× 5 次，真 provider，每次全新 workspace（`--repeat 5` 自动编排）。开跑前 `pnpm local:provider:check`，代码有任何变更先重启 worker（`pnpm local:test:restart`——tsx 常驻进程不热加载，这是上一轮踩过的坑）。
- 漂移评估器 `packages/eval-harness/src/evaluators/drift.ts`：三层分开报告——结构漂移（五域块对齐后单侧出现比例）、内容漂移（对齐块语义相似度低于阈值比例；embedding 端点缺失时退化为 n-gram 粗筛 + LLM-judge 二分，judge prompt 版本入指纹）、证据漂移（对齐块 evidence 集合 Jaccard 距离）。纯本地分析，与构建运行解耦（`--suite drift-analyze` 形态，可对已有 run 目录重放）。
- 阈值校准：随机抽 10 对对齐块人工判定 same/different，与自动判定比对；一致率 < 80% 调阈值重跑分析；最终阈值与一致率写报告附注。

验收标准（即计划 § 2.4，逐条对照）：
1. 10 次构建全部留档（含失败重试记录），成本入报告（token 字段产品侧尚缺，记 wall-clock 并注明）。
2. 产出数字：`漂移率 X%（结构）/ Y%（内容）/ Z%（证据），N=5，分角色分域`，指纹（dataset checksum / model / promptVersion=profile-extract-signal-v2 / policyVersion / git commit）在报告头。
3. 人工校准记录（10 对 + 一致率）在报告附注。
4. relationship 域按 T1 结论处理（正常纳入或跳过并注明）。

### 全程纪律（不可省略）

- No-mock 终链：评估链路只走公开 Product API；质量数字必须真 provider；fixture 模式仍未实现、CLI 已显式拒绝。
- `data/` 受锁：不移动不删除；数据集内容不变则 manifest checksum 不动，任何变更须重新生成 manifest。
- 每阶段收尾：`pnpm typecheck && pnpm test && pnpm lint && git diff --check` + rg 扫描 TODO/stub/mock；触碰模块的 README 同一变更内更新。
- 所有新数字必须可复现：命令 + 产物路径 + 指纹三件套，报告落 `eval/reports/`。
- prompt 模板文本若有任何改动，promptVersion 必须升版（漂移基准依赖指纹可比性；基准跑到一半禁止改 prompt/policy）。

---

## 设计说明（不属于提示词本体）

- T1 排在最前且阻塞 T3：relationship 域占五域之一，merge 丢失未定性前跑漂移会产出失真指标，返工成本 10 次真 provider 构建。
- T2 独立且轻量：把"遗留观察 1"直接转化为 E2 报告的常驻指标，一次投入后 E2/E3 全部复用。
- 验收标准全部锚到已有文档（计划 § 2.4、issue § 7、workflow § 6/7），避免下一轮自行发明口径。
