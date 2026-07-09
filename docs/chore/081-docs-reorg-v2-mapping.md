---
type: chore
scope: docs
layers: [docs]
status: completed
date: 2026-07-09
---

# docs 重构 v2 映射记录

本次（2026-07-09）把 `docs/` 重组为两层结构：`docs/core/` 只保留"系统现在是什么"的真值，`docs/feat|fix|chore|test|eval/`（预留 `ci/`、`build/`）承载 append-only 过程记录，按 conventional-commit type 分类，各带 `INDEX.md`。

## 迁移摘要

- `docs/logs/` 整目录消失，111 个文件按类型落位并统一 `<NNN>-<scope>-<slug>` 命名 + frontmatter（`type/scope/layers/status/date`）。
  - `task_summary/`（56 篇）→ 按判据拆入 feat/fix/chore/test（含补号 055/056）。
  - `issues/`（→ fix，063–068、072）、`tasks/`（→ feat/079、fix/080）。
  - `postman/` 合并进 `docs/core/testing/postman/`（root.json + version/ 23 个 json + README）。
  - `logs.md`（自由输入豁免记录）→ `docs/core/testing/free-input-exceptions.md`（属现状真值）。
- `docs/core/` 内部重整：`architecture/techstack/` 上提为 `docs/core/techstack/`；`implementation/`、`migration/` 拆散（runbook → `deploy/`，其余进 chore/059、073 与 feat/060）；新增 `contracts/dto_index.md`。
- `architecture/modules/<module>/` 目录压成每模块一页真值 `modules/<module>.md`，模块内进展文档外迁至 feat/eval/test。

## 换算说明

历史文档正文里大量 `docs/logs/...`、`docs/persona_memory_v10/...` 旧路径为历史事实，一律不改写；阅读者靠本记录换算到新坐标。

## 执行真值

全量逐行分拣映射表（§1 依赖扫描处置、§2 模块盘点、§3 task_summary 56 篇、§4 issues/tasks/postman/core 内部落位、§5 新号 055–081、§6 111 文件对账）见 `docs/feat/054-docs-reorg-v2/mapping.md`；目标结构、命名/frontmatter 约定与锁定决策见 `docs/feat/054-docs-reorg-v2/PRD.md` 与 `docs/feat/054-docs-reorg-v2/GOAL.md`。
