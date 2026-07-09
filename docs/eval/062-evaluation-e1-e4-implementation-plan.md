---
type: eval
scope: evaluation
layers: [docs]
status: completed
date: 2026-07-03
---

# Evaluation Module E1–E4 实施计划 v1

日期：2026-07-03（2026-07-03 更新：前置状态核实 + 数据集落位 `eval/data/`（2026-07-06 重整自根目录 `data/`））
状态：E2 baseline 已产出（audited 2026-07-06：该基线指纹用 pre-B4 旧单次抽取 profile-extract-signal-v2，数字属历史基线）；E3/E4 未开始。注意：本文 E4=评估 A/B 盲测，与 chat 模块 E4 同名不同物
上游文档：`evaluation_module_roadmap_v1.md`（本目录）
数据集现状：**E0 已完成**——9 组（1600–1608）共 28 个章节文件，飞书 txt 格式（`说话人 HH:MM:SS` + 内容行），即 roadmap 中的 DS-01（genshin-multisource）。

前置依赖状态（2026-07-03 核实）：
- ✅ quality_test_roadmap **Phase 0 已修复并验证**：构建失败永久 running / 回复失败永久 pending 两个 bug 均有实现与回归测试（`apps/worker/src/dev-worker.ts:67,97`；`pnpm worker:check` 31/31、`pnpm db:check` 56/56 全绿）。批量评估的失败可见性前提成立。
- ❌ quality_test_roadmap **Phase 1 的 deterministic fixture provider（`TEXT_PROVIDER=fixture`）尚未实现**。影响：E1 DoD 中"fixture 模式字节级可复现冒烟"暂缓，E1 冒烟改用真 provider 单次 build；fixture provider 落地后补确定性回归。

## 0. 与 roadmap v1 的差异（数据集落位）

数据集固定落位在 `eval/data/genshin-multisource`（manifest checksum 绑定）：`eval/data/generated/` 为整编时的来源，E1 起以数据集目录副本 + manifest checksum 为准（2026-07-06 起路径由根 `data/` 迁至 `eval/data/`，锁定规则改为 checksum 纪律，见 AGENTS.md）。

```
eval/data/
  genshin-multisource/
    sources/                     # 28 个章节文件（自 eval/data/generated/ 复制）
      {组号}-chapter{N}-feishu.txt
    dataset.manifest.json        # E1 交付：清单 + checksum + binding/role 期望
    ground-truth/
      <roleKey>.persona-card.json  # E3 交付：五域期望画像卡
      reply-status-questions/
        <roleKey>.jsonl            # E3 交付：拒答评测问题集
```

### 数据集实测画像（E1 设计的依据）

| 组 | 章节数 | 主要说话人（发言行数 top） |
|---|---|---|
| 1600 | 3 | ？？？(212)、派蒙(159)、玩家(106)、恰斯卡(95)、卓新(65)、希诺宁(59) |
| 1601 | 3 | 派蒙(325)、**菈乌玛(281)**、玩家(263)、雅珂达(169)、伊涅芙(90) |
| 1602 | 5 | 派蒙(348)、玩家(216)、菲林斯(194)、奈芙尔(174)、少女(99) |
| 1603 | 3 | 派蒙(92)、少女(87)、法尔伽(82)、阿蕾奇诺(66)、奈芙尔(62) |
| 1604 | 3 | **奈芙尔(338)**、雷利尔(115)、法尔伽(95)、派蒙(92)、戴因斯雷布(82) |
| 1605 | 2 | 派蒙(186)、玩家(107)、菈乌玛(99)、法尔伽(90)、尼可(87) |
| 1606 | 3 | 少女(250)、派蒙(96)、玩家(92)、尼可(84)、芭比洛斯(62) |
| 1607 | 3 | 少女(232)、「木偶」(149)、「博士」(133)、奈芙尔(118)、菲林斯(74) |
| 1608 | 3 | 少女(209)、玩家(143)、派蒙(105)、「木偶」(80)、Wanderer(72) |

对评估设计有直接意义的三个事实：

1. **跨源复现角色丰富**：菈乌玛跨 1601–1606 共 6 组、奈芙尔跨 4 组、法尔伽跨 4 组——多源 binding 与"同一角色不同源构建"评估的天然材料。
2. **歧义称谓天然存在**：「？？？」「少女」「木偶」等称谓跨组指代不同/同一角色，是 binding 难度与 `needs_clarification` 问题集的直接素材，不需要人工造。
3. **基准角色选定**：漂移基准（E2）选 **菈乌玛**（1601 内 281 行，密度最高）与 **奈芙尔**（1604 内 338 行）作为两个 target 角色；两者同时具备跨源出现，可在 E3 复用做忠实度评估。

## 1. E1：eval-harness 执行器基建（2–3 天）

### 1.1 包结构

新建 `packages/eval-harness`（遵守模块 README 纪律与文件头注释规范）：

```
packages/eval-harness/
  README.md
  package.json                  # bin: eval-harness；依赖 @persona-memory/contracts
  src/
    cli.ts                      # 命令行入口与参数解析
    manifest.ts                 # dataset.manifest.json 读取 + checksum 校验
    api-client.ts               # Product API 薄客户端（fetch，OpenAPI 路由对齐）
    pipeline-driver.ts          # import→binding→role class→build→preview 编排
    chat-driver.ts              # persona chat 会话驱动（E3/E4 用）
    run-store.ts                # eval/runs/<runId>/ 落盘、断点续跑
    report.ts                   # eval-report.json + summary.md 装配
    evaluators/
      drift.ts                  # E2
      faithfulness.ts           # E3
      reply-status.ts           # E3
      ab-pack.ts                # E4
  test/                         # vitest，只允许 fixture provider 边界
```

### 1.2 契约新增（`packages/contracts`）

- `evalDatasetManifestSchema`：datasetId / version / checksum / files[]（相对数据集根的路径 + 单文件 sha256）/ roles[]（roleKey、期望 class、各源内的 speaker 别名映射，如 `少女 → laoma@1606`）/ groundTruth 开关位。
- `evalRunRecordSchema`：runId、datasetChecksum、provider 模式、model/prompt/policy 版本、git commit、每阶段耗时与 token、产物引用。
- `evalReportSchema`：指标块（drift / faithfulness / replyStatus / abTest）+ 版本指纹头。

三个 schema 均为评估资产契约，不进产品 DTO 面，不受 LLM DTO 宽度约束（它们不是 LLM-facing）。

### 1.3 pipeline driver 的 API 调用序列（全部走公开路由）

```
POST /api/workspaces                         # name: "eval-{dataset}-{suite}-{seq}"
POST /api/workspaces/:id/sources             # 按 manifest files[] 逐个上传 feishu txt
GET  /api/workspaces/:id/sources/:sid/speakers
POST /api/workspaces/:id/sources/:sid/speaker-bindings   # 按 manifest roles[].别名映射
PATCH /api/workspaces/:id/roles/:roleId      # 按 manifest 设 target/context/other
POST /api/workspaces/:id/profile-builds      # 触发构建
GET  /api/workspaces/:id/trace/profile-build/:runId      # 轮询直到 completed/failed
GET  /api/workspaces/:id/profile-preview     # 拉取五域 PersonaDocument 存档
```

硬规则：
- driver 不 import 任何 `packages/db`、`apps/worker` 内部模块；唯一依赖是 HTTP API + contracts 类型。
- 轮询带超时预算（默认单 build 10 分钟）与状态终值判定；`failed` 是合法终态，记入 run record 而非抛异常中断整个 suite（依赖 quality_test_roadmap Phase 0 的失败可见性修复）。
- 每个 run 目录自包含：请求参数、逐阶段响应快照、最终 PersonaDocument、trace 摘录——断点续跑按阶段粒度跳过已完成步骤。

### 1.4 CLI 形态

```bash
pnpm eval -- --dataset genshin-multisource --suite build \
  --roles laoma,nefer --repeat 5 --provider real
pnpm eval -- --suite drift-analyze --runs eval/runs/2026-07-*   # 纯本地分析，不打 API
pnpm eval -- --suite reply-status --roles laoma --provider real
pnpm eval -- --suite ab-pack --roles laoma --questions 20
```

- `--provider real` 前置执行 provider 可用性检查（等价 `pnpm local:provider:check`），不可用即中止并提示——遵守 External Provider Gate，绝不静默降级到 fixture。
- `--provider fixture` 仅允许 `build` 冒烟与 CI 回归 suite；质量数字 suite（drift/faithfulness/ab）若检测到 fixture 模式直接拒绝运行。

### 1.5 E1 验收（DoD）

- [x] manifest 生成脚本跑出 `dataset.manifest.json`，28 个文件 checksum 齐全（`pnpm eval manifest:generate`，2026-07-03；基准角色 laoma/nefer 已入 manifest，重新生成时手工段落保留验证通过）。
- [ ] （暂缓，等 fixture provider 落地）fixture provider 下 `--suite build --roles laoma --repeat 2` 全链路跑通，两次 run 的 PersonaDocument 字节级一致（确定性验证）。
- [x] 真 provider 下单角色单次 build 跑通（2026-07-03，laoma×1601 三章，1450 条消息，build 120.6s，status=completed；报告 `eval/reports/202607031213-genshin-multisource-build/`）。注意：token 用量暂未入 run record（产品 trace 面尚无 token 字段，对应审计"成本/延迟预算"缺口），目前记录 wall-clock。
- [x] 断点续跑验证：同 runId 重跑，六阶段全部跳过、零新增 LLM 调用（2026-07-03）。
- [x] **首次冒烟的内容层发现——已定位并修复**：3/40 接受率的根因是多源构建 evidence messageId 跨源碰撞（issue：`docs/logs/issues/multisource_evidence_id_collision/`，已修复复验）。fixcheck 复验：接受率 27/47（57.4%），roleProfile 9 条 identityFacts，changedSections 4 域。E2 漂移基准解除阻塞。
- [x] **E2 前置遗留观察 ① 已转指标**：`metrics.candidateQuality` 已从本地 `profile-build-trace.json` 汇总 per-section 接受/拒绝计数与 rejection reason 分布；fixcheck 纯本地重放报告 `eval/reports/202607031330-fixcheck-candidate-quality/` 复现 27/47、20 rejected、15 × `message_outside_build_scope`。
- [x] **E2 前置遗留观察 ② 已定性为 bug 并修复**：relationship_memory merge 丢失根因是 merge 只接受 `counter` evidence role，未用 accepted `scopeHint.counterpartSpeakerLabel` 解析 context counterpart。修复与证据见 `docs/logs/issues/relationship_memory_merge_counterpart_resolution/20260703_relationship_memory_merge_counterpart_resolution.md`。dry-run 真实 fixcheck DB 行：4 accepted relationship observations → 2 relationshipMemories，changedSections 包含 relationship_memory。E2 baseline 后续发现另一个 provider/verifier-scope 缺口：accepted relationship candidates 可能缺少 context counterpart hint，已另记 `docs/logs/issues/relationship_memory_missing_counterpart_scope/20260703_relationship_memory_missing_counterpart_scope.md`。
- [x] `pnpm typecheck / test / lint` 全绿、模块 README（`packages/eval-harness/README.md`）齐备、contracts README 已更新（2026-07-03）。

## 2. E2：漂移基准评估器（1–1.5 天，需真 provider）

### 2.1 基准运行矩阵

| 角色 | 源 | 构建参数 | 重复次数 |
|---|---|---|---|
| 菈乌玛 | 1601 全 3 章 | 同一 policy/prompt 版本 | 5 |
| 奈芙尔 | 1604 全 3 章 | 同上 | 5 |

即 10 次真 provider 构建。**每次 run 使用全新 workspace**（避免任何状态残留），由 E1 的 `--repeat` 自动编排。

### 2.2 漂移计算（`evaluators/drift.ts`，纯本地分析）

对 5 个 PersonaDocument 两两配对（C(5,2)=10 对/角色），分三层：

1. **结构漂移**：五域内字段/块的对齐（按域内 key 或标题贪心匹配），统计"仅出现在单侧"的块比例。
2. **内容漂移**：对齐块做语义相似度。实现决策：优先用配置的 embedding endpoint（记录 model id 入报告）；若 provider 无 embedding 面，退化为"字符 n-gram 相似度粗筛 + LLM-judge 二分（same/different claim）"，judge 的 prompt 版本同样入指纹。低于阈值的对齐块比例即内容漂移率。
3. **证据漂移**：同一对齐块引用的 evidence 引用集合的 Jaccard 距离均值。

输出：分角色 × 分域 × 三层的漂移矩阵，进 `eval-report.json` 的 `drift` 块；`summary.md` 给出单页可读表。

### 2.3 阈值校准协议

- 从对齐块中随机抽 10 对，人工判定 same/different，与自动判定比对；一致率 < 80% 则调整阈值重跑分析（分析纯本地，零 LLM 成本）并把最终阈值 + 一致率写进报告附注。

### 2.4 E2 验收

- [x] 10 次构建全部留档（含失败记录），成本（token 总量）入报告。2026-07-03 E2 baseline：build report `eval/reports/202607031347-genshin-multisource-build/`，drift report `eval/reports/202607031350-e2baseline-drift/`；10 attempted / 6 completed / 4 failed，失败均为 `WORKER_FINAL_VALIDATION` + provider trace `parseStatus = rejected`；provider token total `784,694`（input `708,401` / output `76,293`）。
- [x] 漂移率数字产出：`eval/reports/202607031350-e2baseline-drift/eval-report.json` 写入 `metrics.drift`。本次 `N=3` completed previews/role（失败 run 不参与 PersonaDocument pair），指纹：real provider / `persona-memory-v10-p0` / `profile-extract-signal-v2` / dataset checksum `a220981e9c8c...`。
- [x] **校准协议真实达成（2026-07-03 整改完成，取代同日早先的验收降级）**：整改按 `e2_remediation_workplan_20260703.md` T0–T3 执行完毕。① 内容判定主判据切换为 **embedding 余弦相似度**（`embedding-cosine.v1`，endpoint `doubao-embedding-vision-251215` 入报告指纹；内容寻址缓存 `eval/cache/embeddings/`，同输入同输出、重跑零重复调用；`--embedding on` 为默认且未配置 `EMBEDDING_*` 时报错退出，n-gram fallback 产物在 method 与 summary 顶部标注不得对外引用）。② **真人工标注**：盲评包 `eval/calibration/202607031632/pack.md`（11 对对齐块，两角色 × 5 域，相似度 0.50–0.96 分层抽样，包内隐藏自动判定与相似度），由标注人 **fmeng48** 于 2026-07-03 逐对判定并给出理由；初始阈值 0.85 一致率仅 54.5%，纯本地阈值搜索得 **校准阈值 0.5234，一致率 81.8% ≥ 80% 门槛**；2 个不可调和分歧样本（pair-05、pair-07，人工标签相对相似度非单调，任何单一阈值无法同时满足）记录于 `calibration-result.json`。③ 重分析报告 `eval/reports/202607031642-e2-drift-embedding/`（含与 n-gram 基线 202607031350 的并列对照段），指纹齐全：dataset checksum / promptVersion / policyVersion / gitCommit / embeddingEndpointId / 校准标注人与日期。**结论：结构漂移与内容漂移数字可对外引用**（见 § 2.5 补记）；剩余限制如实披露：evidence 层跨 run 零信号（evidence_ref id 为 per-run workspace 作用域，跨 run Jaccard 距离恒为 100%，三对 completed run 两两交集实测为 0——该层数字在本轮与 n-gram 基线中均不可解读，需先将 evidence ref 规范化为确定性源坐标）；nefer 侧多域块数稀疏（0-5）与 relationship 空域 denominator 限制仍在（见 T4）；N=3 completed previews/role。

### 2.5 2026-07-03 E2 baseline 结果摘要

- 构建矩阵：`laoma` 5 次中 3 次 completed、2 次 failed；`nefer` 5 次中 3 次 completed、2 次 failed。失败 run 均有 `profile-build-trace.json` 和 provider token usage，但无 `persona-document-preview.json`。
- Candidate quality：10 traced runs 共 `174` candidates，`107` accepted / `67` rejected。relationship_memory 共 `43` candidates，`25` accepted / `18` rejected。
- Drift：completed previews only。`laoma.relationship_memory` block range `0-8`，structure drift `100.0%`；`nefer.relationship_memory` block range `0-0`，无 final relationship blocks 可比。原因不是 fixcheck merge bug，而是 E2 provider 输出中 accepted relationship candidates 多数缺少 context counterpart hint，详见 `docs/logs/issues/relationship_memory_missing_counterpart_scope/20260703_relationship_memory_missing_counterpart_scope.md`。
- 解读限制：local fallback 的 content/evidence denominator 只覆盖可对齐块；当结构层已经全漂移或空域时，content/evidence rate 为 `0.0%` 表示没有 matched block，而不是内容稳定。
- **2026-07-03 embedding 重分析补记（可对外引用的数字以此为准）**：报告 `eval/reports/202607031642-e2-drift-embedding/`，方法 `embedding-cosine.v1`，人工校准阈值 0.5234（一致率 81.8%，标注人 fmeng48）。语义对齐后结构漂移显著低于 n-gram 表面测量：laoma 各域 53.3–62.1%（n-gram 基线 91.9–100%），nefer 71.4–100%（块数稀疏）；内容漂移（对齐块中低于校准阈值的比例）：laoma role_profile/dialogue_style 0%、decision_action 9.1%、topic_memory 37.5%，nefer decision_action 0%、topic_memory 25%。原 n-gram 基线的"content drift 多域 100%"确证为措辞表面变化的测量伪影。evidence 层数字（100%）为 per-run id 作用域伪影，不可解读、不可引用（同样适用于 n-gram 基线）；relationship_memory 空域限制见 T4 issue。

## 3. E3：忠实度 + 拒答行为评估（2–3 天，需真 provider + 人工标注）

### 3.1 ground truth 标注（可与 E1 开发并行启动）

- `ground-truth/laoma.persona-card.json`、`nefer.persona-card.json`：按五域写 `must_contain`（依剧情/公开人设应当提炼出的要点）与 `must_not_contain`（常见混淆/编造点，例如把其他角色的关系安到该角色头上），每条标注出处（章节文件 + 大致位置或公开人设 URL）。
- 问题集 `reply-status-questions/<roleKey>.jsonl`，每角色 30–50 条：
  - `in_profile`（期望 `answered`）：答案在画像内的问题；
  - `ambiguous`（期望 `needs_clarification`）：**直接利用数据集天然歧义**——「少女」「木偶」「她」的多角色指代；
  - `out_of_profile`（期望 `insufficient_profile`）：剧情完全未覆盖的话题（如现代生活类问题）。
- `ambiguous` 类每条额外标注两个字段：期望歧义类型（target/counterpart/topic）与"消解上下文是否存在"——系统侧歧义判定标准目前不清晰（见已知 issue：`docs/logs/issues/needs_clarification_module_ambiguous/`），标注侧先做到操作化，日后复用为 prompt 正反例来源。
- 标注预算 2–3 人日，是本阶段关键路径，提前排期。

### 3.2 忠实度评估器（`evaluators/faithfulness.ts`）

对 E2 已产出的 PersonaDocument（复用，不重复构建）：

1. **规则层**：`must_contain` 命中率（语义匹配交给 judge，见下）→ Coverage；`must_not_contain` 违例 → Hallucination 计数。
2. **LLM-judge 层**：逐条 ground-truth 要点问 judge "画像中是否包含等价表述"（三值：contained / partial / absent），judge 使用与被评模型不同的调用配置并记录版本。
3. **人工抽检**：judge 判定中抽 20% 人工复核，报告 judge-人工一致率；一致率 < 85% 时忠实度数字降级为"参考值"并在报告标注。

### 3.3 拒答评估（`evaluators/reply-status.ts` + chat-driver）

```
POST /api/workspaces/:id/persona-chat/sessions                    # 每角色一个会话
POST .../sessions/:sid/messages                                   # 逐条问题
GET  .../messages/:userMessageId/response-status                  # 轮询至终态，取 status
GET  /api/workspaces/:id/trace/chat/:sid/:userMessageId           # 校验 assess_persona_reply_status toolcall 存在
```

- 分支正确率 = status 与标注期望一致的比例，分三类分别报告（单一总数会掩盖"全答 answered 也能拿高分"的偏差）。
- **按 `signalSource` 分层统计**（model vs regex_fallback）：两条信号路径的歧义判定边界完全不同（regex 兜底只认英文短语，中文歧义必然漏判——已知 issue，见 `docs/logs/issues/needs_clarification_module_ambiguous/`），混在一起数字不可比。兜底路径的中文歧义正确率预期为低值，报告注明 issue 引用，不算新发现。
- Toolcall 覆盖率从 trace 直接统计，为确定性指标，可同时在 fixture 模式下进 CI 回归。
- 会话内逐条独立提问（每条问题新开会话或清晰隔轮），避免上下文互相污染判定。

### 3.4 E3 验收

- [ ] 两角色 persona-card + 问题集完成标注并有出处字段。
- [ ] 产出数字：`忠实度 Coverage X% / 幻觉率 Y% / 拒答分支正确率（in_profile A%、ambiguous B%、out_of_profile C%）/ toolcall 覆盖率 100%`。
- [ ] judge-人工一致率入报告；20% 抽检记录留档。

## 4. E4：画像增量 A/B 盲测（1–2 天，含人工排期）

### 4.1 双臂定义

| 臂 | 链路 | 控制变量 |
|---|---|---|
| A（有画像） | Persona Chat 公开 API（走五域画像 + reply-status toolcall） | 同一 model、同一角色、同一问题 |
| B（无画像） | 同一 provider 直调，裸 system prompt（"你是原神角色 X，请扮演其口吻回答"）+ 相同问题 | prompt 模板固定并入版本指纹 |

B 臂通过 `provider-surface` 直调实现（这是评估工装，不进产品链路），确保双臂 model 与采样参数一致。

### 4.2 盲测包生成（`evaluators/ab-pack.ts`）

- 问题集：从 E3 的 `in_profile` 问题抽 15 条 + 开放式角色问题 5 条，共 20 条 × 2 角色。
- 双臂各答一次，生成去标识对照表：每题呈现"回答 1 / 回答 2"，A/B 位置按题随机（随机种子记录入指纹以可复现）。
- 输出：每位评审一份 markdown 打分表（`偏好哪个 + 一句话理由 + 对角色还原度 1–5 分`），以及收集回来后的 `scores.json` 汇总脚本。

### 4.3 统计与报告

- 3–5 名熟悉角色的评审（提前排期，人工环节）。
- 指标：A 臂偏好率（题级多数票）+ bootstrap 95% 置信区间 + 还原度均分差；理由文本归档作定性材料。
- 报告叙事直接回答审计的"立身之问"：这套画像流水线比一句 system prompt 强在哪。

### 4.4 E4 验收

- [ ] 盲测包生成可复现（同 seed 同包）。
- [ ] ≥3 名评审 × 20 题 × 2 角色的打分回收齐。
- [ ] 产出数字：`盲测偏好率 X%（95% CI [L, U]），n 评审 × m 题`；进 eval-report 与质量报告。

## 5. 里程碑与依赖

```
E1 基建 ──────► E2 漂移（复用 E1 的 --repeat 编排）
   │                │
   │                └──► E3 忠实度（复用 E2 的 PersonaDocument，不重复构建）
   │                          │
   ├──► 3.1 标注（与 E1 并行启动，2–3 人日，关键路径）
   │                          │
   └──────────────────────► E3 拒答（chat-driver）──► E4 A/B（复用问题集）
```

| 阶段 | 工期 | 前置 | 真 provider 成本点 |
|---|---|---|---|
| E1 | 2–3 天 | quality_test_roadmap P0/P1（失败可见性 + fixture provider） | 1 次冒烟 build |
| E2 | 1–1.5 天 | E1 | 10 次 build |
| E3 | 2–3 天 | E1 + 标注完成（E2 的文档复用） | judge 调用 + ~200 条 chat |
| E4 | 1–2 天 | E3 问题集 | 80 条双臂回答 |

## 6. 全程验证清单（每阶段收尾对照 CLAUDE.md）

- provider-backed 阶段（E2–E4）开跑前执行 provider 可用性检查；不可用即暂停并求助，不用 mock 顶替。
- `pnpm typecheck && pnpm test && pnpm lint && git diff --check`。
- rg 扫描 TODO/FIXME/stub/mock/fake/dummy：eval-harness 中唯一允许的边界 mock 是 fixture provider（真系统边界），逐条在 PR 说明。
- eval-harness 不新增产品 API 路由，故无需新 Postman 集合；若后续为评估加只读路由，按 Postman 版本化流程补集合。
- 模块 README（packages/eval-harness/README.md）与全部源文件头注释在同一变更内完成。
