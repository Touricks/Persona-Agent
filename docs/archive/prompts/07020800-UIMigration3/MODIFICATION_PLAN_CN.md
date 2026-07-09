# 修改计划说明

## 上一版提示词的主要问题

1. **缺少 R1.5 硬门槛**
   上轮审计已经说明：`/` 与 `/workspaces/[workspaceId]` 只算 narrow pass，shell/status truth/deep route body 未完成。原任务列表仍然直接从 R2 开始，容易把半成品 shell 扩散到所有模块。

2. **“一次性按顺序完成”没有 stop gate**
   旧版虽然有 R2–R7，但没有明确要求每个 sprint 完成后必须截图、审计、通过 gate 后才能继续。Codex 可能在一个大任务里连续改完，最后才发现视觉不对或旧 body 仍在 active route。

3. **任务文件依赖外部 universal header，不够自包含**
   旧版每个 task 都写 `Use the universal Design-Parity Sprint header`，但如果 Codex 只读单个文件，关键规则会丢失。新版增加 `00_universal_design_parity_contract.md`，并在 master prompt 中强制先读。

4. **缺少 route composition audit**
   上轮失败点之一是“旧 module body inside new shell”。旧版没有强制每个 sprint 先列出 active route import、旧 visual component、data hook、目标 component。新版每个 sprint 都加入 Pre-implementation Route Composition Audit。

5. **没有把 hardcoded readiness/status 作为 blocking issue**
   上轮审计指出 Workbench `ready` 和 shell fallback status 是问题。新版加入 Data Truth Rule：产品态字段只能来自 API/read model/loading/empty/unknown/hidden，不能默认 ready。

6. **视觉验收不够硬**
   旧版主要是 typecheck/test/lint + 简单截图要求。新版每个 sprint 加入可勾选 visual parity checklist、browser evidence、route verdict 和 sprint log。

7. **设计读取方式仍可能被跳过**
   旧版要求读相关 section，但没有完整 design read gate。新版要求先完整阅读主设计 HTML 与 imports，之后每个 sprint 再读取相关 section。

8. **line number 依赖过强**
   旧版直接引用 line ranges。新版保留设计区段目标，但要求用 `rg` anchors 定位并阅读 surrounding HTML/CSS，避免设计稿行号变化后失效。

9. **后端补丁优先级不清**
   旧版容易让 Codex 花大量时间补 read model。新版明确：visual parity first；只有页面无法 truthfully render 时才做最小 backend/API 补丁。

## 新版如何执行

1. 先发 `codex_master_sequential_prompt.md`。
2. Codex 必须先读 `tasks/00_universal_design_parity_contract.md`。
3. 先执行 R1.5。R1.5 不通过，不进入 R2。
4. R2–R6 每个模块独立替换 active route body，不允许旧 body inside new shell。
5. 每个 sprint 后更新 `docs/audit/ui-migration-sprint-log.md`，运行 checks，截图。
6. R7 做最终 QA/evidence pack。
7. 最后用 `tasks/08_audit_prompt.md` 做一次 audit-only 验收。
