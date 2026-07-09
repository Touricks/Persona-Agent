---
type: eval
scope: evaluation
layers: [docs]
status: completed
date: 2026-07-03
---

# Evaluation Module 开发路线图 v1：接入测试数据集，评估画像提炼效果

日期：2026-07-03
状态：架构设计稿（audited 2026-07-06：§1/§4 "embedding 仅评估内部用" 已被 ADR-018 演进——Ark embedding 现同时服务 chat 记忆 RAG 产品链路；E2 已落地，E3–E5 未启动）
上游依据：
- `docs/audit/claude/20260702_product_audit.md`（结论：整个 stack 覆盖了"构建、存储、追踪"，唯独没有"度量"）
- `docs/audit/claude/20260702_quality_test_roadmap.md`（Phase 1 fixture provider / Phase 3 LLM 质量评估的前置定义）
- `docs/customers/quality_roadmap.md`（14 项 P0 硬指标 + 10 项观测指标的定义来源）

## 1. 目标与不做什么

**目标**：建立一条"测试数据集 → 批量提炼 → 指标产出"的可复现评估链路，让产品报告中关于画像提炼质量的每一条声明（漂移率、忠实度、拒答正确率、画像增量价值）都有一条可复现命令和一份证据文件支撑。核心是把 Appendix § 3 的 Profile Build Drift Rate 等指标从"定义"变成"数字"。

**不做什么**：
- 不做在线评估 / 生产监控（P0 是离线批量评估）。
- 不做向量检索或 embedding 基建的通用化（语义相似度评估器内部可以用 embedding，但不进产品链路）。
- 不做 consent 产品化和真实 IM 数据接入（真实数据仅限自授权的可选切片，见 § 6）。
- 不扩大合成数据量（审计结论：P0 指标全是 fixture 型，不吃量）。

## 2. 模块边界与架构原则

```
┌─────────────────────────────────────────────────────────┐
│  eval-harness（新增 packages/eval-harness）              │
│                                                          │
│  datasets/manifest ──► pipeline driver ──► evaluators    │
│        │                    │                  │         │
│        │              （只走公开 API）      指标计算       │
│        ▼                    ▼                  ▼         │
│  数据集登记表          真实 import/build/chat   eval-report.json │
└─────────────────────────────────────────────────────────┘
              ▲ 只读产品真相，绝不写入 ▲
```

五条硬边界（与项目既有纪律一致）：

1. **评估链路只通过公开 API 驱动产品**（Fastify Product API），不直连内部 repository、不绕过 worker。这保证评估的是用户真正经历的链路，也符合 "No mock final-chain gate"。
2. **eval-harness 不持有产品真相**。评估运行产生的 workspace 使用 `eval-` 前缀命名并在运行后可整体删除；指标结果落地为文件（`eval-report.json`），不新增产品 DB 表。
3. **两种 provider 模式，用途严格分开**：
   - `fixture` provider（确定性假 provider，quality_test_roadmap Phase 1 交付）：只用于结构性/不变量指标和 E2E 回归，结果字节级可复现。属于"真系统边界"的允许 mock。
   - 真实 provider：所有质量数字（漂移率、忠实度、盲测）必须用真 provider 跑出，报告中注明 model/prompt/policy 版本。
4. **每份 eval-report 带完整版本指纹**：dataset checksum、model id、prompt/policy 版本、git commit、时间戳——与产品 versioning 哲学一致，保证任何数字可追溯复现。
5. **ground truth 与源数据分离存放**：标注是评估资产不是产品输入，放 `eval/datasets/<id>/ground-truth/`，绝不进入 import 链路。

## 3. 测试数据集设计

### 3.1 数据集清单（P0）

| ID | 名称 | 来源 | 用途 | 状态 |
|---|---|---|---|---|
| DS-01 | genshin-multisource | 现有 9 组原神多章节剧本（feishu txt） | 漂移基准、忠实度、多源 binding | 数据已有，需整编 + manifest |
| DS-02 | reply-status-questions | 人工构造，每 persona 30–50 条三类问题（画像内 / 歧义 / 画像外） | 拒答分支正确率 | 需新建 + 人工标注 |
| DS-03 | persona-ab-blind | DS-01 的子集角色 + 对照 prompt | 画像增量 A/B 盲测 | 需新建评测脚本 + 打分表 |
| DS-04 | self-authorized-real（可选） | 自己参与的飞书群聊导出（对方知情同意） | 真实数据可信度切片 | 可选，1 天 |

**主动利用合成数据的优势**（审计建议）：原神角色人设公开可校验，DS-01 的 ground truth 直接依据公开人设卡编写，第三方可肉眼复核——这是合成数据罕见的优势，报告中应正面陈述"故意选公开人设角色做基准"。

### 3.2 数据集目录与 manifest 规范

```
eval/datasets/
  genshin-multisource/
    manifest.json          # 数据集元数据（见下）
    sources/               # 原始 feishu txt / jsonl，与 import API 接受的格式一致
      chapter-01.txt
      ...
    ground-truth/
      <role>.persona-card.json   # 五域期望画像卡（人工依公开人设编写）
      bindings.json              # 期望的跨源 speaker → role 归并
  reply-status-questions/
    manifest.json
    questions/<role>.jsonl       # {question, expected_status, category, notes}
```

`manifest.json` 契约（Zod schema 进 `packages/contracts`，命名 `evalDatasetManifestSchema`）：

```jsonc
{
  "datasetId": "genshin-multisource",
  "version": "1.0.0",
  "checksum": "sha256:…",          // sources/ 全量内容哈希，报告引用
  "sourceFormat": "feishu_txt",
  "roles": [
    { "roleKey": "hutao", "class": "target", "sourceRefs": ["chapter-01.txt", "chapter-03.txt"] }
  ],
  "groundTruth": { "personaCards": true, "bindings": true },
  "license": "synthetic-public-ip", // 或 self-authorized-real
  "notes": "原神公开剧情，人设公开可校验"
}
```

`persona-card.json`（忠实度评估的 ground truth，按五域组织）：

```jsonc
{
  "roleKey": "hutao",
  "domains": {
    "role_profile":       { "must_contain": ["…"], "must_not_contain": ["…"] },
    "dialogue_style":     { "traits": ["…"] },
    "decision_action":    { "patterns": ["…"] },
    "relationship_memory":{ "expected_edges": [{ "to": "zhongli", "nature": "…" }] },
    "topic_memory":       { "expected_topics": ["…"] }
  },
  "annotator": "…", "annotatedAt": "…", "basis": "公开人设卡 URL/出处"
}
```

## 4. 指标体系：提炼效果四个维度

| 维度 | 指标 | 计算方式 | 对应 Appendix 指标 |
|---|---|---|---|
| **稳定性** | Profile Build Drift Rate（分域） | 同源同参数 N=5 次构建，字段级结构 diff + 语义相似度（embedding 余弦 + 阈值），人工抽检校准阈值 | Profile Build Drift Rate |
| **忠实度** | Faithfulness / Coverage / Hallucination Rate | 画像内容对照 persona-card：must_contain 命中率（coverage）、must_not_contain 违例率（hallucination）、LLM-judge rubric 打分 + 人工抽检 20% | （新增，补 ground truth 缺口） |
| **行为正确性** | Reply Status Branch Correctness | DS-02 逐条对话，统计 `answered / needs_clarification / insufficient_profile` 分支与标注的一致率；toolcall 覆盖率从 trace 表直接统计（确定性） | Reply Status Branch Correctness、Reply Status Toolcall Coverage |
| **增量价值** | Persona A/B Preference Rate | "有画像 Persona Chat" vs "无画像直接 prompt 角色扮演"，同题双答盲测，3–5 名熟悉角色者打分 | （新增，回答"比一句 system prompt 强在哪"） |

漂移率的分解定义（避免单一数字掩盖问题）：
- **结构漂移**：五域块的增删（run 间对齐后统计字段出现/消失）；
- **内容漂移**：对齐字段的语义相似度低于阈值的比例；
- **证据漂移**：同一结论引用的 evidence 集合的 Jaccard 距离。

## 5. 开发路线图

依赖前提：quality_test_roadmap 的 **Phase 0（失败路径缺陷修复）与 Phase 1（fixture provider + E2E）先行完成**——没有 fixture provider，评估链路无法做确定性回归；没有失败可见性，批量评估运行会静默卡死。

### Phase E0：数据集整编与契约（1–1.5 天）

- [ ] `packages/contracts` 新增 `evalDatasetManifestSchema`、`evalReportSchema`（Zod）。
- [ ] 建 `eval/datasets/` 目录，整编 DS-01：现有 9 组剧本入库 sources/、写 manifest、算 checksum。
- [ ] 挑 2 个多源覆盖最好的角色，人工编写 persona-card ground truth（依公开人设，标注出处）。
- [ ] 编写 DS-02 问题集初稿（2 个角色 × 30–50 条 × 三类），标注期望 status。

**产出可声明**：「评估数据集有版本化 manifest 与 ground truth 标注规范，checksum 可追溯。」

### Phase E1：eval-harness 执行器基建（2–3 天）

- [ ] 新建 `packages/eval-harness`（含模块 README、文件头注释，遵守 README discipline）。
- [ ] **pipeline driver**：读 manifest → 调 Product API 创建 `eval-` workspace → import sources → 依 manifest 完成 binding/role class → 触发 build → 轮询到完成/失败 → 拉取 PersonaDocument 与 trace。全程只走公开 API。
- [ ] **运行编排**：支持 `--repeat N`（漂移用）、`--provider fixture|real`、失败重试与超时预算；批量运行时逐 run 记录 token 用量与耗时（从 trace/响应头取，取不到先记 wall-clock）。
- [ ] **报告器**：输出 `eval/reports/<timestamp>-<dataset>/eval-report.json` + 人读 summary.md；报告头写满版本指纹（§ 2 第 4 条）。
- [ ] 根 package.json 增加 `pnpm eval -- --dataset <id> --suite <name>` 入口。
- [ ] 冒烟：用 fixture provider 对 DS-01 单角色跑通全链路，验证字节级可复现。

**产出可声明**：「存在可一键运行的评估执行器，固定数据集批量构建可复现。」

### Phase E2：稳定性评估——漂移基准（1–1.5 天，需真 provider）

- [ ] 漂移评估器：结构 diff（域/字段对齐）+ 语义相似度（embedding）+ 证据 Jaccard，三项分开报告。
- [ ] 跑基准：2 角色 × 同源同参数 × 5 次构建（真 provider），出首份漂移率数字。
- [ ] 人工抽检 10 对 diff 校准语义阈值，把阈值写进报告附注。

**产出可声明**：「画像构建漂移率 X%（结构）/ Y%（内容）/ Z%（证据），N=5，模型与 prompt 版本见报告指纹。」——审计"最小补验证建议"第 1 条落地。

### Phase E3：忠实度 + 拒答行为评估（2–3 天，需真 provider + 人工标注）

- [ ] 忠实度评估器：persona-card 对照（must_contain / must_not_contain 规则先行，LLM-judge rubric 补充语义匹配），人工抽检 20%。
- [ ] 拒答评估器：pipeline driver 扩展 chat 模式，DS-02 逐条发问 → 收 status → 与标注比对；toolcall 覆盖率从 trace 表统计。
- [ ] 输出 Faithfulness/Coverage/Hallucination 与 Branch Correctness 数字进 eval-report。

**产出可声明**：「画像忠实度 X%、幻觉率 Y%、拒答分支正确率 Z%（N=…）」——审计建议第 2 条落地；场景 B 从"可验证"变"已验证"。

### Phase E4：画像增量 A/B 盲测（1–2 天，含人工排期）

- [ ] A/B 脚本：同一问题集，A 臂走 Persona Chat（有画像），B 臂走同 model 裸 prompt 角色扮演；输出去标识的双答对照表。
- [ ] 3–5 名熟悉角色的打分人盲评（偏好 + 理由），统计偏好率与置信区间。
- [ ] 结果进 eval-report + 报告叙事："这套画像流水线比一句 system prompt 强在哪"。

**产出可声明**：「盲测中有画像回答偏好率 X%（n 名评审 × m 题）」——审计称之为"最有说服力的一张牌"。

### Phase E5：CI 集成与质量报告装配（0.5–1 天）

- [ ] fixture-provider 确定性子集（结构指标、toolcall 覆盖率、manifest 校验）进 CI 门禁；真 provider 质量套件保持手动触发（成本原因），但命令与产物路径固化。
- [ ] 质量报告附录建立「声明 → 复现命令 → 证据文件」三列映射，接入 quality_test_roadmap Phase 4 的装配表。
- [ ] （顺手项，审计建议）Trace Console 增补 token/延迟字段的展示，使成本预算有记录面。

### 里程碑总览

| 阶段 | 工期 | 依赖 | 关键产出 |
|---|---|---|---|
| E0 数据集整编 | 1–1.5 天 | 无 | manifest 契约 + DS-01/02 + ground truth |
| E1 执行器基建 | 2–3 天 | quality_test_roadmap P1 fixture provider | `pnpm eval` 全链路可跑 |
| E2 漂移基准 | 1–1.5 天 | E1 + 真 provider | 漂移率数字 |
| E3 忠实度+拒答 | 2–3 天 | E1 + 标注完成 | 忠实度/幻觉/分支正确率数字 |
| E4 A/B 盲测 | 1–2 天 | E2/E3 后（画像质量已知） | 偏好率数字 |
| E5 CI+报告 | 0.5–1 天 | E2–E4 | 声明-命令-证据映射 |

总计约 8–12 人日；E0 与 quality_test_roadmap Phase 0/1 可并行。

## 6. 风险与对策

| 风险 | 等级 | 对策 |
|---|---|---|
| 真 provider 配额/稳定性导致批量运行中断 | 高 | 依赖 quality_test_roadmap Phase 0 的失败可见性修复先行；driver 支持断点续跑（按 run 粒度落盘）；评估前跑 `pnpm local:provider:check` |
| 人工标注是唯一不可自动化环节 | 中 | E0 就启动标注（与 E1 并行）；预算 2–3 人日提前排期 |
| LLM-judge 评估器自身不可靠 | 中 | 规则先行（must_contain/not_contain），judge 只做补充；人工抽检 20% 并报告 judge-人工一致率 |
| 语义相似度阈值武断 | 中 | 阈值经人工校准并写入报告附注；漂移率同时报告三个分解维度而非单一数字 |
| 评估成本失控 | 低 | E1 起逐 run 记录 token；漂移基准规模固定（2×5），扩量需显式决策 |
| 合成数据被质疑 | 低 | 正面陈述"公开人设可校验"策略；可选 DS-04 补一份自授权真实案例（一个真实案例 + 九个合成基准，比十个合成基准可信一个量级） |

## 7. 与既有文档的关系

- 本路线图是 `20260702_quality_test_roadmap.md` **Phase 3 的架构展开**：那份文档定义了"要评什么"，本文档定义"数据集怎么接、执行器怎么建、指标怎么算、边界在哪"。
- Appendix_v10_quality_roadmap.md 的指标定义保持权威；本模块新增的忠实度/增量价值指标建议在下一次 Appendix 修订时并入 § 3 观测指标表。
- 实施时按 `architecture-module-change` 的局部实现纪律推进，不扩展为全局重构。
