---
type: feat
scope: docs
layers: [docs]
status: completed
date: 2026-07-09
commits: []
adr: []
---

# docs 重构 v2 — 全量分拣映射表

> 本表是 GOAL.md 各切片的执行真值:executor 不做判断,逐行照搬。
> 编号规则:054 = 本重构任务;新号从 055 起按文档日期顺延,空号不复用。
> frontmatter 规则:仅对迁入类型目录(feat/fix/chore/test/eval)的存量文档补写;core 内文件与 ADR 不加 type frontmatter。目录型条目的 frontmatter 写入其主文档(表中注明)。

## §1 路径依赖扫描命中(2026-07-09 复核)

命令:
```bash
rg -n --hidden --no-ignore -g '!node_modules' -g '!docs/**' -g '!docs_archived/**' -g '!.git/**' "docs/logs|docs/core" .
```

| 文件 | 行 | 引用 | 处置 |
|---|---|---|---|
| CLAUDE.md | 2,3,5,6,8 | 重要参考文件保存位置(docs/core 各处、docs/logs/task_summary) | S6 重写该节 |
| CLAUDE.md | 49 | Testing policy → `docs/logs/logs.md` | S6 改为 `docs/core/testing/free-input-exceptions.md` |
| CLAUDE.md | 53 | i18n 纪律承载文档 `docs/core/architecture/modules/i18n/prd.md` | S6 改为 `docs/core/architecture/modules/i18n.md` |
| CLAUDE.md | 77,79 | Postman policy → `docs/logs/postman/root.json`、`version/` | S6 改为 `docs/core/testing/postman/` |
| .claude/agents/reporter.md | 3,12,13 | `docs/logs/task_summary/`、`docs/logs/tasks/<task>/` | S6 改为类型目录 + `docs/<type>/<NNN>-<scope>-<task>/` 惯例 |
| .claude/agents/tech-designer.md | 13,14,17 | `docs/core/architecture/`、`docs/logs/tasks/<task>/GOAL.md` | S6 同步(techstack 上提、任务目录新位) |
| .claude/agents/product-designer.md | 3,13,16 | `docs/core/product`、`docs/logs/tasks/<task>/PRD.md` | S6 同步 |
| README.md(根,git-tracked) | 11,14 | `docs/core/`、`docs/logs/task_summary/045`–`051` | S6 更新 |
| apps/web/README.md | 7,115 | `modules/i18n/prd.md`、`docs/logs/tasks/overflow-reflow-0707/eval/README.md` | S6 更新(README 属文档指针,非代码) |
| apps/worker/README.md | 54 | `docs/logs/issues/multisource_evidence_id_collision/` | S6 改为 `docs/fix/063-...` |
| packages/db/README.md | 74 | 同上 issue 目录 | S6 同上 |
| packages/ai/README.md | 3 | `docs/core/architecture/techstack/08-...` | S6 改为 `docs/core/techstack/08-...` |
| packages/eval-harness/README.md | 3 | `modules/evaluation/evaluation_e1_e4_implementation_plan_v1.md` | S6 改为 `docs/eval/062-...` |
| apps/web/scripts/reflow-acceptance.ts | 10 | 代码注释引 `docs/logs/tasks/overflow-reflow-0707/eval/README.md` | **不改**(PRD 禁改 apps/ 代码);列后续 fix 任务 |

零命中确认:package.json、eslint.config.mjs、scripts/、eval/、.github/ 无 docs 路径引用;`docs/core/architecture/modules/i18n/eval/` 下 shell 脚本未被任何 package.json script 引用(仅 run-acceptance.sh 内部相对调用,可整体搬移)。

## §2 模块目录盘点(真值留 core / 进展外迁)

`docs/core/architecture/modules/` 实际为 **5** 个模块目录(任务描述中的"6 个"与实际不符,以实际为准)。

### chat/(7 文件)
| 文件 | 判定 | 去向 |
|---|---|---|
| README.md(现行事实索引,35 行) | 真值 | 并入一页真值 `modules/chat.md` |
| CLAUDE.md(验收成本约束) | 真值(现行政策) | 并入 `modules/chat.md` 的「验收成本约束」节 |
| chat-product-requirements.md(PRD) | 产品真值 | `docs/core/product/chat_prd_v1.md` |
| chat-execution-plan.md(E1–E7 执行记录) | 进展 | `docs/feat/069-chat-execution-plan.md` |
| chat-roadmap.md(Superseded) | 进展 | `docs/feat/070-chat-roadmap.md` |
| agentopia-mapping.md(reference, not truth) | 进展(设计参考底稿) | `docs/feat/057-chat-agentopia-mapping.md` |
| quality_roadmap.md(质量指标路线图) | 评测方案 | `docs/eval/058-evaluation-quality-roadmap.md` |

### evaluation/(2 文件,无真值页)
| 文件 | 判定 | 去向 |
|---|---|---|
| evaluation_module_roadmap_v1.md | 评测方案 | `docs/eval/061-evaluation-module-roadmap.md` |
| evaluation_e1_e4_implementation_plan_v1.md | 评测方案 | `docs/eval/062-evaluation-e1-e4-implementation-plan.md` |
| (新建) | 真值 | `modules/evaluation.md` 一页:E0–E2 现状 + 指向 eval/ 两篇与 packages/eval-harness/README |

### i18n/(2 文件 + eval/ 资产目录)
| 文件 | 判定 | 去向 |
|---|---|---|
| prd.md(107 行,即模块真值) | 真值 | 移动改名为 `modules/i18n.md`(CLAUDE.md 承载文档指针同步) |
| i18n-execution-master-prompt.md | 进展 | `docs/feat/074-i18n-execution-master-prompt.md` |
| eval/(README、acceptance-manifest.json、gates/×3、run-acceptance.sh) | 测试资产 | `docs/test/075-i18n-acceptance-gates/`(整目录;frontmatter 写入其 README.md) |

### personaBuild/(1 文件,无真值页)
| 文件 | 判定 | 去向 |
|---|---|---|
| build-merge-framework-review-20260705.md | 进展(评审分析,§3 现行指导) | `docs/feat/071-personaBuild-build-merge-framework-review.md` |
| (新建) | 真值 | `modules/personaBuild.md` 一页:指向 techstack/05、ADR-012~016、feat/071 §3 现行指导 |

### transfer/(5 文件)
| 文件 | 判定 | 去向 |
|---|---|---|
| README.md(索引) | 真值 | 并入一页真值 `modules/transfer.md` |
| CLAUDE.md(验收成本约束) | 真值(现行政策) | 并入 `modules/transfer.md` 成本约束节 |
| transfer-backend-design.md(已实现,真值由 ADR-020+代码 README 承载) | 进展(设计定稿记录) | `docs/feat/076-transfer-backend-design.md` |
| transfer-frontend-design-decisions.md(裁决记录) | 进展 | `docs/feat/077-transfer-frontend-design-decisions.md` |
| transfer-execution-master-prompt.md | 进展 | `docs/feat/078-transfer-execution-master-prompt.md` |

### chat 一页真值(modules/chat.md)组成
README.md 全文为骨架 + CLAUDE.md 成本约束整节并入 + 文件表中指向已外迁文档的行改指新路径(feat/069、070、057,eval/058,core/product/chat_prd_v1.md)。transfer.md 同理。

## §3 task_summary 56 篇分拣映射

判据:给用户/调用方新增能力=feat;修正错误行为=fix;两者皆非=chore;测试证据整理=test。
frontmatter 统一 `status: completed`,`date` 取文首日期。列:原文件 | 新路径 | scope | layers | 理由。

| # | 原文件(docs/logs/task_summary/) | 新路径(docs/) | scope | layers | date | 理由 |
|---|---|---|---|---|---|---|
| 000 | 000-repository-audit-preflight.md | chore/000-infra-repository-audit-preflight.md | infra | [docs] | 2026-06-30 | 仓库审计/预检,无新能力 |
| 001 | 001-monorepo-stack-foundation.md | feat/001-infra-monorepo-stack-foundation.md | infra | [infra] | 2026-06-30 | pnpm workspace 地基,新增开发能力 |
| 002 | 002-contracts-dto.md | feat/002-contracts-dto-foundation.md | contracts | [contracts] | 2026-06-30 | 契约包新建 |
| 003 | 003-postgres-drizzle.md | feat/003-db-postgres-drizzle.md | db | [db] | 2026-06-30 | 持久化地基 |
| 004 | 004-artifact-store.md | feat/004-infra-artifact-store.md | infra | [infra] | 2026-06-30 | 对象存储能力 |
| 005 | 005-redis-bullmq-outbox.md | feat/005-worker-redis-bullmq-outbox.md | worker | [worker,db] | 2026-06-30 | 队列/outbox 运行时 |
| 006 | 006-fastify-api-foundation.md | feat/006-api-fastify-foundation.md | api | [api] | 2026-06-30 | Product API 地基 |
| 007 | 007-nextjs-mui-web-shell.md | feat/007-web-nextjs-mui-shell.md | web | [web] | 2026-06-30 | Web shell 新建 |
| 008 | 008-workspace-source-import-canonicalization.md | feat/008-import-workspace-source-canonicalization.md | import | [api,db,web] | 2026-06-30 | 源导入+规范化能力 |
| 009 | 009-role-registry-speaker-binding.md | feat/009-roles-registry-speaker-binding.md | roles | [api,db,contracts] | 2026-06-30 | 角色注册/绑定能力 |
| 010 | 010-profile-build-workflow-skeleton.md | feat/010-personaBuild-workflow-skeleton.md | personaBuild | [api,db,worker] | 2026-06-30 | 构建工作流骨架 |
| 011 | 011-provider-tool-surface-registry.md | feat/011-infra-provider-tool-surface-registry.md | infra | [contracts,infra] | 2026-06-30 | provider/工具面注册表 |
| 012 | 012-extraction-controlled-workflow-tool.md | feat/012-personaBuild-extraction-controlled-workflow-tool.md | personaBuild | [worker,contracts] | 2026-06-30 | 受控抽取工具 |
| 013 | 013-profile-merge-version-save.md | feat/013-personaBuild-profile-merge-version-save.md | personaBuild | [db,contracts] | 2026-06-30 | 合并+版本保存 |
| 014 | 014-restore-retention.md | feat/014-personaBuild-restore-retention.md | personaBuild | [db,contracts] | 2026-06-30 | restore/retention 能力 |
| 015 | 015-persona-chat-profile-read-tools.md | feat/015-chat-profile-read-tools.md | chat | [contracts,infra] | 2026-06-30 | chat 画像读工具 |
| 016 | 016-reply-status-toolcall-enforcement.md | feat/016-chat-reply-status-toolcall-enforcement.md | chat | [contracts,infra] | 2026-06-30 | 回复状态强制 toolcall |
| 017 | 017-persona-chat-trace-persistence.md | feat/017-chat-trace-persistence.md | chat | [db,contracts] | 2026-06-30 | chat trace 持久化 |
| 018 | 018-agent-chat-transcript-import.md | feat/018-chat-agent-transcript-import.md | chat | [api,db,worker,contracts] | 2026-06-30 | agent 会话转录导入链(scope 存疑:chat vs import,取 chat) |
| 019 | 019-trace-console-readonly-ui-api.md | feat/019-trace-console-readonly-ui-api.md | trace | [api,db,web,contracts] | 2026-06-30 | Trace Console 只读面 |
| 020 | 020-quality-gates-release-scans.md | chore/020-infra-quality-gates-release-scans.md | infra | [testing] | 2026-06-30 | 质量门跑批,无新能力 |
| 021 | 021-docs-adr-synchronization.md | chore/021-docs-adr-synchronization.md | docs | [docs] | 2026-06-30 | 文档/ADR 同步 |
| 022 | 022-workspace-module-phase-1.md | feat/022-workspace-module-phase-1.md | workspace | [api,db] | 2026-06-30 | workspace 生命周期 API |
| 023 | 023-workspace-web-phase-2.md | feat/023-workspace-web-phase-2.md | workspace | [web] | 2026-06-30 | workspace 路由/UX 迁移 |
| 024 | 024-workspace-module-phase-3-cleanup.md | chore/024-workspace-phase-3-cleanup.md | workspace | [db,docs] | 2026-06-30 | 审计+清理为主(含少量 drift 修正,存疑 chore/fix,取 chore) |
| 025 | 025-workspace-bulk-delete.md | feat/025-workspace-bulk-delete.md | workspace | [contracts,api,db,web] | 2026-06-30 | 批量删除能力 |
| 026 | 026-workspace-hydration-infrastructure.md | fix/026-web-workspace-hydration-infrastructure.md | web | [web,infra] | 2026-06-30 | 修复 `/` hydration 错误行为 |
| 027 | 027-roles-source-binding-ui.md | feat/027-roles-source-binding-ui.md | roles | [api,web] | 2026-06-30 | 以 bug 报告开场但交付全新数据背书绑定 UI(存疑 feat/fix,取 feat) |
| 028 | 028-local-runtime-commands.md | feat/028-infra-local-runtime-commands.md | infra | [infra] | 2026-06-30 | 本地运行时命令套件 |
| 029 | 029-role-registry-binding-phase1-clarification.md | feat/029-roles-binding-phase1-clarification.md | roles | [contracts,db,api] | 2026-06-30 | 绑定语义 P1(note/五决策/批量绑定) |
| 030 | 030-role-registry-binding-phase2-ux.md | feat/030-roles-binding-phase2-ux.md | roles | [web] | 2026-06-30 | 绑定 P2 前端工作流 |
| 031 | 031-profile-build-start-surface.md | feat/031-personaBuild-start-surface.md | personaBuild | [api,web] | 2026-07-01 | 以"P0 gap"开场但交付构建启动面新能力(存疑 feat/fix,取 feat) |
| 032 | 032-profile-build-run-audit.md | chore/032-personaBuild-run-audit.md | personaBuild | [docs] | 2026-07-01 | 明示 audit-only,无实现 |
| 033 | 033-profile-build-explainability-phase1.md | feat/033-personaBuild-explainability-phase1.md | personaBuild | [web] | 2026-07-01 | 构建可解释性 UI P1 |
| 034 | 034-profile-build-candidate-verification-phase2.md | feat/034-personaBuild-candidate-verification-phase2.md | personaBuild | [contracts,db] | 2026-07-01 | 候选观察验证读模型 |
| 035 | 035-profile-build-worker-orchestration-phase3.md | feat/035-personaBuild-worker-orchestration-phase3.md | personaBuild | [worker] | 2026-07-01 | worker 编排 P3 |
| 036 | 036-profile-build-merge-version-retention.md | feat/036-personaBuild-merge-version-retention.md | personaBuild | [worker,db] | 2026-07-01 | 合并/版本/retention P4 |
| 037 | 037-profile-preview-dashboard.md | feat/037-personaBuild-profile-preview-dashboard.md | personaBuild | [api,web] | 2026-07-01 | Preview 仪表盘 P5 |
| 038 | 038-profile-build-trace-diagnosis-fix.md | fix/038-personaBuild-trace-diagnosis.md | personaBuild | [web,worker,infra] | 2026-07-01 | 修复 trace 代理/状态映射/抽取参数 |
| 039 | 039-profile-build-discarded-source-guard.md | fix/039-personaBuild-discarded-source-guard.md | personaBuild | [api,db,web] | 2026-07-01 | 修复已丢弃源可重复构建 |
| 040 | 040-postman-chat-trace-observability.md | feat/040-chat-postman-trace-observability.md | chat | [api,db,testing] | 2026-07-01 | chat 入口 + postman + 本地模型调用留痕 |
| 041 | 041-chat-session-message-api.md | feat/041-chat-session-message-api.md | chat | [api,db,web,contracts] | 2026-07-01 | 会话/消息 API 骨架 |
| 042 | 042-chat-response-worker-orchestrator.md | feat/042-chat-response-worker-orchestrator.md | chat | [worker,infra] | 2026-07-01 | provider-backed 回复 worker |
| 043 | 043-chat-trace-detail-ui.md | feat/043-trace-chat-detail-ui.md | trace | [web] | 2026-07-01 | Trace Console chat 详情页(scope 存疑:trace vs chat,取 trace) |
| 044 | 044-chat-transcript-import-runtime-ui.md | feat/044-chat-transcript-import-runtime-ui.md | chat | [api,web,worker] | 2026-07-01 | 转录导入运行时+UI(scope 存疑:chat vs import,取 chat,与 018 一致) |
| 045 | 045-ui-migration-phase1-workspace-home.md | feat/045-web-ui-migration-phase1-workspace-home.md | web | [web] | 2026-07-01 | UI 迁移 P1 |
| 046 | 046-ui-migration-phase2-import-roles.md | feat/046-web-ui-migration-phase2-import-roles.md | web | [web] | 2026-07-01 | UI 迁移 P2 |
| 047 | 047-ui-migration-phase3-profile-build.md | feat/047-web-ui-migration-phase3-profile-build.md | web | [web] | 2026-07-01 | UI 迁移 P3 |
| 048 | 048-ui-migration-phase4-profile-preview-restore.md | feat/048-web-ui-migration-phase4-profile-preview-restore.md | web | [web] | 2026-07-01 | UI 迁移 P4 |
| 049 | 049-ui-migration-phase5-chat-import.md | feat/049-web-ui-migration-phase5-chat-import.md | web | [web] | 2026-07-01 | UI 迁移 P5 |
| 050 | 050-ui-migration-phase6-trace-console.md | feat/050-web-ui-migration-phase6-trace-console.md | web | [web] | 2026-07-01 | UI 迁移 P6 |
| 051 | 051-ui-migration-phase7-qa-evidence.md | test/051-web-ui-migration-phase7-qa-evidence.md | web | [testing,docs] | 2026-07-01 | QA 回归证据整理,无实现(存疑 test/chore,取 test) |
| 052 | 052-failure-visibility-and-ui-refinements.md | fix/052-web-failure-visibility-ui-refinements.md | web | [web,worker] | 2026-07-02 | 主体为 B1/B2/F1 失败可见性修复(混有 UI 微调,存疑,取 fix) |
| 053 | 053-artifact-store-driver-switch-ensure-bucket.md | feat/053-infra-artifact-store-driver-switch.md | infra | [infra] | 2026-07-06 | ensureBucket 自愈 + 显式驱动开关为新能力(存疑 feat/chore,取 feat) |
| 054 | (2026-07-07-transfer-module-implementation.md) | feat/055-transfer-implementation-report.md | transfer | [contracts,db,api,worker,web] | 2026-07-07 | 补号 055:transfer 实现轮报告(git 提交 874c152 早于 i18n 收尾) |
| 055 | (2026-07-07-i18n-implementation-report.md) | feat/056-i18n-implementation-report.md | i18n | [web] | 2026-07-07 | 补号 056:i18n 实现轮报告(实现晚于 transfer 提交) |

计数核对:56 篇 = feat 46(含补号 055/056)+ fix 4(026/038/039/052)+ chore 5(000/020/021/024/032)+ test 1(051)。迁移完成后 `docs/logs/task_summary/` 应为空目录并删除。

## §4 docs/logs 其余目录 + core 内部落位

### issues/(5 目录 15 文件 → fix/,PRD 判据:issues 即修复方案)
目录型条目整目录 `git mv`,frontmatter 写入括号内主文档。

| 原路径(docs/logs/issues/) | 新路径(docs/) | scope | layers | date |
|---|---|---|---|---|
| UI-finetune-0703/(README、report、image×3、evidence/×3) | fix/067-web-ui-finetune-0703/(frontmatter→report.md) | web | [web] | 2026-07-03 |
| multisource_evidence_id_collision/20260703_....md | fix/063-personaBuild-multisource-evidence-id-collision.md(拍平单文件) | personaBuild | [worker,db,contracts] | 2026-07-03 |
| needs_clarification_module_ambiguous/20260703_....md | fix/064-chat-needs-clarification-boundary.md(拍平) | chat | [worker,contracts] | 2026-07-03 |
| relationship_memory_merge_counterpart_resolution/20260703_....md | fix/065-personaBuild-relationship-memory-merge-counterpart-resolution.md(拍平) | personaBuild | [worker,db] | 2026-07-03 |
| relationship_memory_missing_counterpart_scope/20260703_....md | fix/066-personaBuild-relationship-memory-missing-counterpart-scope.md(拍平) | personaBuild | [worker,contracts] | 2026-07-03 |
| profile_build_fail-0704/20260704_profile_build_fail_provider_unreachable.md | fix/068-personaBuild-profile-build-fail-provider-unreachable.md(拍平) | personaBuild | [worker,infra] | 2026-07-04 |
| 0706-chat-test/(issueslist.md、image.png) | fix/072-chat-test-issues-0706/(frontmatter→issueslist.md) | chat | [web,worker] | 2026-07-06 |

### tasks/(2 条目 → feat/、fix/)
| 原路径(docs/logs/tasks/) | 新路径(docs/) | scope | layers | date |
|---|---|---|---|---|
| 2026-07-07-ui-i18n-and-overflow-scroll-design.md | feat/079-web-ui-i18n-overflow-scroll-design.md | web | [web,product] | 2026-07-07 |
| overflow-reflow-0707/(GOAL、PRD、design、eval/×4、evidence/×7) | fix/080-web-overflow-reflow-0707/(整目录;frontmatter→PRD.md) | web | [web] | 2026-07-07 |

### postman 两处合并 → docs/core/testing/postman/
| 原路径 | 新路径 |
|---|---|
| docs/core/contracts/postman/postman_newman_v1.md | docs/core/testing/postman/postman_newman_v1.md |
| docs/core/contracts/postman/fixtures/(README.md 等) | docs/core/testing/postman/fixtures/ |
| docs/logs/postman/README.md | docs/core/testing/postman/README.md |
| docs/logs/postman/root.json | docs/core/testing/postman/root.json |
| docs/logs/postman/version/(23 个 json;勘误:原写 24,经 c53c7c3 核实) | docs/core/testing/postman/version/ |

core 内文件不加 type frontmatter。合并后 `docs/core/contracts/postman/` 与 `docs/logs/postman/` 删除。

### logs.md
| 原路径 | 新路径 | 理由 |
|---|---|---|
| docs/logs/logs.md | docs/core/testing/free-input-exceptions.md | 记录现行获准的自由输入豁免=系统现状(Testing policy 持续追加),归 core;CLAUDE.md L49 路径同步 |

### core 内部重整(S2)
| 原路径 | 新路径 | 说明 |
|---|---|---|
| docs/core/architecture/techstack/(14 文件) | docs/core/techstack/ | 整目录上提 |
| docs/core/implementation/runbook_local_dev.md | docs/core/deploy/runbook_local_dev.md | deploy/ 新建 |
| docs/core/implementation/slices/ui_migration_readiness_v1.md | docs/feat/060-web-ui-migration-readiness.md | 事后综述=进展;frontmatter: feat/web/[web,docs]/completed/2026-07-02 |
| docs/core/implementation/(空壳) | 删除 | |
| docs/core/migration/persona_memory_v10_to_core_20260701.md | docs/chore/059-docs-v10-to-core-migration-report.md | 历史迁移记录;frontmatter: chore/docs/[docs]/completed/2026-07-02 |
| docs/core/migration/docs_reorg_20260706.md | docs/chore/073-docs-reorg-20260706.md | 同上;date 2026-07-06 |
| docs/core/migration/(空壳) | 删除 | |
| (新建) | docs/core/contracts/dto_index.md | 核心业务 DTO 索引,只放指针:逐一列 `packages/contracts/src/` 的 14 个模块文件(auth/chat/core/eval/gate-metadata/persona-document/profile-build/profile-preview/queue/source-role/trace-console/transfer/version/index)+ 每文件一句话语义 |
| (新建) | docs/chore/081-docs-reorg-v2-mapping.md | 本次重构映射记录:指向 feat/054-docs-reorg-v2/mapping.md + 迁移摘要;frontmatter: chore/docs/[docs]/completed/执行日 |

## §5 新增编号总表(055–081)

| 号 | 类型/路径 | 来源 |
|---|---|---|
| 055 | feat/055-transfer-implementation-report.md | task_summary 2026-07-07-transfer |
| 056 | feat/056-i18n-implementation-report.md | task_summary 2026-07-07-i18n |
| 057 | feat/057-chat-agentopia-mapping.md | modules/chat(v10 期参考,frontmatter date 2026-06-30) |
| 058 | eval/058-evaluation-quality-roadmap.md | modules/chat/quality_roadmap.md(date 2026-06-30) |
| 059 | chore/059-docs-v10-to-core-migration-report.md | core/migration |
| 060 | feat/060-web-ui-migration-readiness.md | core/implementation/slices |
| 061 | eval/061-evaluation-module-roadmap.md | modules/evaluation(date 2026-07-03) |
| 062 | eval/062-evaluation-e1-e4-implementation-plan.md | modules/evaluation(date 2026-07-03) |
| 063–068 | fix/(见 §4 issues 表) | docs/logs/issues |
| 069 | feat/069-chat-execution-plan.md | modules/chat(date 2026-07-05) |
| 070 | feat/070-chat-roadmap.md | modules/chat(date 2026-07-05;status: superseded) |
| 071 | feat/071-personaBuild-build-merge-framework-review.md | modules/personaBuild(date 2026-07-05) |
| 072 | fix/072-chat-test-issues-0706/ | docs/logs/issues |
| 073 | chore/073-docs-reorg-20260706.md | core/migration |
| 074 | feat/074-i18n-execution-master-prompt.md | modules/i18n(date 2026-07-07) |
| 075 | test/075-i18n-acceptance-gates/ | modules/i18n/eval(date 2026-07-07) |
| 076 | feat/076-transfer-backend-design.md | modules/transfer(date 2026-07-07) |
| 077 | feat/077-transfer-frontend-design-decisions.md | modules/transfer(date 2026-07-07) |
| 078 | feat/078-transfer-execution-master-prompt.md | modules/transfer(date 2026-07-07) |
| 079 | feat/079-web-ui-i18n-overflow-scroll-design.md | docs/logs/tasks |
| 080 | fix/080-web-overflow-reflow-0707/ | docs/logs/tasks |
| 081 | chore/081-docs-reorg-v2-mapping.md | 本任务新建 |

迁入类型目录的模块进展文档 frontmatter:type 取目录类型,status 一律 completed(070 用 superseded),date 取文首日期。

## §6 docs/logs 111 文件对账

task_summary 56 + issues 15 + logs.md 1 + postman 25(README+root.json+version×23)+ tasks 14 = 111。全部在 §3/§4 落位,无遗漏。(勘误:原写 postman 26/总 112;version 数经安全网提交 c53c7c3 核实为 23,迁移前后差集为空、零丢失。)
