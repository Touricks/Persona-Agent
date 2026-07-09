# personaBuild 模块（画像构建/合并，现状真值）

Status: current（audited 2026-07-06）——「E1–E7 期间不建议编排图化」仍为现行有效指导（见框架评审 §3）
Scope: profileBuild 的 agentic 抽取、分域 merge 策略、版本/retention/restore、chat insufficient_profile 判定标准

> 本页为 personaBuild 模块的现状真值单页：构建工作流技术真值由 techstack + ADR 承载；框架评审（进展）外迁 `docs/feat/071-personaBuild-build-merge-framework-review.md`。

## 现行权威

- 技术真值：`docs/core/techstack/05-profile-build-workflow.md`（构建工作流）、`docs/core/techstack/06-versioning-retention-restore.md`（版本 / retention / restore）。
- 决策权威（读这里，不读底稿）：
  - `docs/core/decisions/ADR-012-profile-build-agentic-extraction-runtime.md` — agentic 抽取运行时。
  - `docs/core/decisions/ADR-013-dryrun-verify-tool-in-extraction-loop.md` — 抽取环内 dry-run/verify 工具。
  - `docs/core/decisions/ADR-014-merge-structured-with-memory-rhythm-tiers.md` — 结构化 merge 与记忆节律分层。
  - `docs/core/decisions/ADR-015-no-model-authored-numeric-persona-dimensions.md` — 禁模型自撰数值维度。
  - `docs/core/decisions/ADR-016-agentic-extraction-kill-criterion-verdict.md` — 抽取 kill 判据 verdict。

## 框架评审（进展，§3 现行有效）

- `docs/feat/071-personaBuild-build-merge-framework-review.md`：merge 策略现状、chat insufficient_profile 判定标准、外层编排迁移 LangGraph/deepagent 的复杂度评估、版本回滚与 checkpointer 关系。**§3「E1–E7 期间不建议编排图化」为现行有效指导**（其余节为讨论稿，落地需另立 ADR）。
