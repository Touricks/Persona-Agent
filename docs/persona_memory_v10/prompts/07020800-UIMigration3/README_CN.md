# PersonaMemory UI Migration Prompt Pack — Revised after R1 Audit

本包是对 `07020800-UImigration3.zip` 的修订版，目标是让 Codex 可以一次性按顺序推进 R1.5 → R2 → R6 → R7，但每个 sprint 都必须有独立 gate、截图、测试和停止条件。

## 为什么修订

上轮 R1 审计显示：

1. `/` 与 `/workspaces/[workspaceId]` 已经直接渲染新的 Observatory composition，值得保留。
2. 但是 shared shell 尚未达到可验收状态：部分 route status / readiness 仍有 hardcoded fallback。
3. 深层 workspace subroutes 仍然是旧 module body inside new shell，不能称为完整 UI migration。
4. 之前 tasklist 太容易让 Codex “连续推进”，缺少每个 sprint 的 hard stop / audit gate。
5. 之前提示词写了 `Use the universal Design-Parity Sprint header`，但单独执行 task 文件时 header 不一定在上下文里。
6. 之前提示词过度依赖 line numbers，容易在设计稿变动后失效。
7. 浏览器截图与 visual parity checklist 不够硬，Codex 可能只跑 typecheck/test/lint 就宣称完成。

## 使用建议

推荐直接把 `codex_master_sequential_prompt.md` 发给 Codex，并把 `tasks/` 目录一起放到 repo 的 `docs/audit/ui-migration-prompts/` 或粘贴给 Codex。

主控 prompt 要求：

- 先执行 Source Double-Check Gate。
- 先完整阅读 `PersonaMemory Observatory.dc.html`、`PersonaMemory Landing.dc.html` 和 imports。
- 先执行 R1.5；R1.5 未通过就停止，不进入 R2。
- 每个 sprint 前做 route composition audit。
- 每个 sprint 后跑 checks、截图、更新 sprint log。
- 如果视觉 parity 或 data truth gate 失败，停止并向用户报告，不继续下一个 sprint。

## 文件说明

- `codex_master_sequential_prompt.md`：一次性按顺序执行的主控提示词。
- `tasks/00_universal_design_parity_contract.md`：所有 sprint 的通用合同。
- `tasks/01_r1_5_shell_home_parity_gate.md`：R1.5，修 shell/workbench/workspace home/status truth。
- `tasks/02_r2_import_roles.md`：Import + Roles / Binding。
- `tasks/03_r3_profile_build.md`：Profile Build。
- `tasks/04_r4_preview_restore.md`：Profile Preview + Version / Restore。
- `tasks/05_r5_chat_import.md`：Persona Chat + Explicit Chat Transcript Import。
- `tasks/06_r6_trace_console.md`：Trace Console。
- `tasks/07_r7_qa_evidence.md`：最终 QA / evidence pack。
- `tasks/08_audit_prompt.md`：实现完成后的审计提示词。
