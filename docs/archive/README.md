# docs/archive/ — 历史执行记录归档

本目录内容是**一次性产物**：验收报告、执行提示词、已完结计划、被 ADR 取代的设计底稿、历史审计。**勿作为当前事实阅读**——现行真值在 `docs/core/`，取代关系见 `docs/core/migration/docs_reorg_20260706.md` 映射表。

## 目录索引

| 目录 | 内容 |
|---|---|
| `audit/` | 原 docs/audit/ 整体：UI 迁移审计、像素一致性报告、claude 产品审核（2026-07-02 前后） |
| `v10-meta/` | 原 persona_memory_v10 顶层 README/MANIFEST/COMPLETENESS_CHECKLIST（索引已过期） |
| `prompts/` | 全部时间戳任务提示目录（06301500-initial_prd ~ 07021600-UIparity2，含 07012100-UImigration(fail)） |
| `chat-module/` | p6/p7/p8 设计底稿（权威已移交 ADR-017/18/19）、LangChain 复杂度分析与迁移计划、goal/execution master prompts、P1–P5 与 E1–E6 验收报告、盲测 JSON、evidence 截图 |
| `personaBuild-module/` | p1（旧单次抽取快照，已退役）、p2/p3（B 系列已完结）、B1–B6 验收报告、UX 测试报告、参考截图 |
| `workspace-module/` | spec.md 与 bulk-delete.md（已实现完毕）、s1–s4 提示词、phase1–6 报告 |
| `prompt-registry/` | packages/ai 统一注册表 + LLM merge 计划（2026-07-03 已实施验收） |
| `techstack/` | 10-codex-implementation-playbook（流程性历史）、13-postman-chat-trace-observability（07-01 slice 已完结） |
| `core-slices/` | chat_deepagent_calibration_v1（文内自标 Superseded by ADR-008） |
| `ui-finetune/` | 视口平铺 finetune 计划、slice 提示词、执行/评审报告与截图 |
| `evaluation-module/` | e2 整改计划、next_round_prompt（自标过时） |

## 约定

- 归档文件内部的相对链接不维护（指向移动前的路径属正常现象）。
- 新的一次性产物（验收报告、执行提示词）继续按模块归档到本目录。
