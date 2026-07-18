# 计划文档区

本目录提供计划模板，并为其他计划类工具保留独立子目录。初始化时不在这里创建具体任务结论，也不预建任何审计工具的输出目录。

## 使用方式

- 必需模板位于 `docs/plan/templates/`；正式执行时复制到 `docs/processing/<NNN>-<scope>-<slug>/` 后再填写，并把 `task_manifest` 设置为 execution skill 创建的权威 manifest。
- 可选模板位于 `docs/plan/templates/optional/`；仅在 API、数据、AI、部署或专项验证面适用时复制。
- 本地未定型内容放在被 Git 忽略的 `docs/draft/`；需要协作、批准或执行的正式任务位于 `docs/processing/`。
- 其他工具如需自己的 `docs/plan/<tool-name>/`，由该工具首次实际运行时按需创建；项目初始化不创建空输出目录。

## 模板纪律

- 模板只描述字段、证据要求和填写说明，不包含任何项目产品结论。
- 复制后的任务文档必须以仓库事实和用户裁决替换提示文字。
- 任务状态、type、scope、layers 和日期只记录在同目录权威 manifest；计划文档只保存自己的文档状态。
- 只有用户可以批准范围扩张或相应 execution workflow 规定的人工门；批准证据记录在任务的 `DECISIONS.md` 并引用明确 revision。
- 完成归类时由 docs-finalize 在 main runtime approval 后核准最终 type，分配 permanent 编号（变更时记录 `renumbered_from`），提交精确 closeout diff，并更新根 `docs/INDEX.md`；它不修改 `docs/core` 或推送远端。
