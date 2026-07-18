# 正式任务执行区

`docs/processing/<NNN>-<scope>-<slug>/` 保存需要跨会话或跨 agent 追踪的正式任务。这里的文档和执行证据进入 Git；个人探索草稿放在被 `.gitignore` 忽略的 `docs/draft/`。

## Manifest 是状态入口

每个 processing 包只能声明一个权威 execution manifest。PRD、MDD、TRD、实施计划和契约文档只保存文档级 frontmatter，通过 `task_manifest` 指向该文件，不复制任务状态。

所有 execution manifest（Initial Wave v1 / Append Wave v2 的 `wave-manifest.json`、debug 的 `TASK.md`）共用同一 identity policy：`provisional_until_merge`。目录名里的 `NNN` 只是创建时按 `docs/INDEX.md` 与当前 worktree 的 `docs/processing/*` 计算出的临时坐标，不同 worktree 可以重复，不进入产品代码、代码注释或跨任务持久引用。执行期间的稳定身份是 `execution_series_id` + `wave_id`（Wave）或任务 slug（debug）。permanent NNN 由 `docs-finalize` 在 merge 时统一分配；编号变更时在最终 manifest 记录 `renumbered_from`。

如果一个更大的 Issue 吞并了若干较小调查，应把仍有价值的证据合入存活的 Issue，并直接丢弃尚未 integration 的小 worktree；被丢弃的候选不占永久编号。需要作为历史保留的调查，必须先由权威 execution skill 验证为 `abandoned`，再把精确 worktree、branch、HEAD 与 processing package 交给 `docs-finalize` 统一合入代码和 tracked 文档并收尾。

未来 workflow 必须先声明 manifest schema 与 closeout 行为。Agent 不得根据目录名或裸 `NNN` 猜任务状态。

## 执行与人工门

- 创建任务的 execution skill 定义合法状态机，并把当前状态写在权威 manifest。
- 产品、公开契约、数据迁移或部署范围发生实质扩张时，停止产品代码修改，记录 runner book，并等待用户批准该明确 revision。
- executor 只能在 manifest 状态、用户授权证据和批准 revision 都允许时实施。
- reviewer 只在实现存在后独立验收；通过后任务停在 `accepted_pending_closeout`，等待用户批准收尾。

## 交付与归档

execution skill 在 reviewer 接受后，把精确 worktree、branch、HEAD、authority 和 package digest 交给 `docs-finalize`。用户明确要求合并即授权它在预检通过后执行 integration，并从 clean canonical main 的固定 HEAD 验证和重启；merge 事务在锁内分配 permanent NNN，需要时执行 typed renumber 并记录 `renumbered_from`，再更新索引和归档路径。

最终 approval-target digest 同时绑定 merge/runtime receipt、canonical docs diff、编号映射与 cleanup 目标。用户批准该 digest 后才提交归档/index 并非强制删除已完全合并的本地 worktree/branch；拒绝或失败保留 processing 和 worktree，不自动 revert main。

根 `docs/INDEX.md` 只登记已完成 finalization 的任务；processing 任务不提前入表。
