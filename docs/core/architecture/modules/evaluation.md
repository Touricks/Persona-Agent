# Evaluation 模块（评测 harness，现状真值）

Status: E0–E2 已落地；E3–E5 未启动（audited 2026-07-06）
Scope: "测试数据集 → 批量提炼 → 指标产出" 的可复现离线评估链路（`packages/eval-harness`）——让画像提炼质量的每条声明都有可复现命令与证据文件支撑

> 本页为 evaluation 模块的现状真值单页：评测方案与实现计划已外迁 `docs/eval/`；实现真值以代码 README 为准。

## 现行权威

- 代码真值：`packages/eval-harness/README.md`（实现现状、命令、evaluator 与产出）。
- 数据集与 checksum 纪律：`eval/data/`（`dataset.manifest.json` 绑定；数据集内容变更后必须重新生成 manifest，checksum 失配的评估运行结果一律无效）。
- 测试质量门总览：`docs/core/techstack/09-testing-quality-gates.md`。

## 方案与路线（外迁记录）

| 文档 | 定位 | 现路径 |
|---|---|---|
| Evaluation 模块开发路线图 v1 | 模块边界、架构原则、E 系列阶段定义与目标 | `docs/eval/061-evaluation-module-roadmap.md` |
| E1–E4 实现计划 v1 | 分阶段实现计划 | `docs/eval/062-evaluation-e1-e4-implementation-plan.md` |
| 质量指标路线图 | 产品级 P0/P1/P2 质量指标（quality roadmap，指标定义来源） | `docs/eval/058-evaluation-quality-roadmap.md` |

## 决策 / 依赖

- `docs/core/decisions/ADR-018-memory-rag-qdrant-and-local-embedding.md`：Ark embedding 现同时服务 chat 记忆 RAG 产品链路与评估内部相似度评估器（路线图 §1/§4 "embedding 仅评估内部用" 的旧表述已被本 ADR 演进）。
