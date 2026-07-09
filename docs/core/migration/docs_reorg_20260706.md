# Docs 重整记录（2026-07-06）：三视角重组 + persona_memory_v10 解散

Status: executed 2026-07-06
Scope: docs/ 全量重组、docs/data 与根 data/ 迁入 eval/data/、测试夹具迁入 fixtures/、代码硬依赖消除

## 原则（用户裁决）

1. docs/ 中**只有 `docs/customers/` 随 git 提交**（上线只上传该目录）；其余为本地文档区。
2. 代码/工具链不得硬依赖 docs/ 路径（docs 不进 git，fresh clone 会挂）。
3. 单一真值 = `docs/core/`（Agent+开发者共享），`docs/README.md` 按角色导航；历史记录留在 `docs/archive/`；`docs_archived/` 仅作误操作恢复快照。
4. 进 core 的文档须通过时效性审计（对照 ADR-008~019 + 代码现状），带 Status 头；已完结计划/被 ADR 取代的底稿进 archive。

## 仓库级移动（进 git）

| 旧路径 | 新路径 | 说明 |
|---|---|---|
| `data/genshin-multisource/` | `eval/data/genshin-multisource/` | git mv，manifest checksum（内容哈希+相对路径）不受影响 |
| `data/genshin-smoke/`、`data/dedup-smoke/` | `eval/data/genshin-smoke/`、`eval/data/dedup-smoke/` | 未跟踪的 smoke 数据集 |
| `docs/data/{raw,generated,sample}/` | `eval/data/{raw,generated,sample}/` | 数据集原始来源 |
| `docs/reference/input_example/` | `fixtures/input_example/` | 测试消费夹具，git 跟踪；api.test.ts / source-import.test.ts 路径已改 |

代码/配置改动：`packages/eval-harness/src/cli.ts`（5 处默认路径）、`scripts/spikes/profile-build-agentic/spike-b-longinput.ts`、`eslint.config.mjs`（忽略 `docs/**`）、`.gitignore`（`docs/*`+`!docs/customers/`；`eval/*`+`!eval/data/`）、`AGENTS.md`（移除 data/ 锁定段）。

## persona_memory_v10 内容分流

### → docs/core/（现行真值）

| 旧路径 | 新路径 | 审计结论 |
|---|---|---|
| `adr/ADR-001~019` + template | `core/decisions/` | 全部 accepted；003/018/019 含 Addendum；005/006 已加 see-also |
| `architecture/techstack/00,02,03,05,06,07,08,09,11,12` | `core/architecture/techstack/` | current（Status 头标注审计日期） |
| `architecture/techstack/01` | 同上 | current DTO 标准；chat 工具面部分被 ADR-017 取代（Status 标注） |
| `architecture/techstack/04` | 同上 | partially superseded：运行时 LangChain（ADR-008/011）、工具面 v2（ADR-017） |
| `architecture/techstack/14` | 同上 | current 基线；E 系列扩展见 modules/chat |
| `architecture/chat-module/{README,CLAUDE.md,product/chat-execution-plan.md }` | `core/architecture/modules/chat/` | README 重写；execution-plan 为 E 系列权威（E1–E6 done，E7 未开始）；验收夹具移至根 fixtures/chat-acceptance/（git 跟踪，供 scripts/eval 使用） |
| `architecture/personaBuild-module/report/build-merge-framework-review-20260705.md` | `core/architecture/modules/personaBuild/` | current（§3 编排不图化仍有效） |
| `architecture/evaluation-module/{roadmap_v1,e1_e4_plan}` | `core/architecture/modules/evaluation/` | 加 ADR-018 演进注 / E2 基线 pre-B4 注；data 路径已改 eval/data |
| `ui/screen-to-contract-matrix.md` | `core/contracts/` | partially outdated（E2 Preview decision 列表化、chat v2 未覆盖；E7 刷新） |

### → docs/customers/（对外产品包，进 git）

| 旧路径 | 新路径 |
|---|---|
| `product/PRD_v10.md` | `customers/PRD_v10.md` |
| `product/Appendix_v10_quality_roadmap.md` | `customers/quality_roadmap.md` |
| `product/Agentopia_mapping_v10.md` | `customers/agentopia-mapping.md` |
| `architecture/chat-module/product/chat-product-requirements.md` | `customers/chat-product-requirements.md` |
| `architecture/chat-module/product/chat-roadmap.md` | `customers/chat-roadmap.md`（执行序列已被 E 系列取代） |

### → docs/reference/agentopia/

`product/paper.pdf`、`architecture/chat-module/reference/*`（4 张 Agentopia 论文表格截图 + screenshot/）。

### → docs/archive/（历史记录，勿作当前事实）

| 旧路径 | 新路径 | 归档原因 |
|---|---|---|
| 顶层 `README/MANIFEST/COMPLETENESS_CHECKLIST` | `archive/v10-meta/` | 索引停留在旧结构 |
| `prompts/*`（全部时间戳目录） | `archive/prompts/` | 一次性执行提示 |
| `docs/audit/*`（整体） | `archive/audit/` | 历史评审记录 |
| chat `p6/p7/p8`、`techstack/`2 份分析、`goal-master-prompt`、`product/chat-execution-master-prompt`、`report/*` | `archive/chat-module/` | 权威已移交 ADR-017/18/19 与 execution-plan；验收证据 |
| personaBuild `p2/p3`、`referenceDocument/p1.md`、`referenceImage/`、`report/*`（除 build-merge review） | `archive/personaBuild-module/` | B1–B6 已完结；p1 旧单次抽取已退役；p2 §3.2 被 ADR-019 取代 |
| workspace `spec.md`、`bulk-delete.md`、`prompts/`、`report/*` | `archive/workspace-module/` | 已实现完毕 |
| `General/promptAllocation/…merge-plan.md` | `archive/prompt-registry/` | 2026-07-03 已实施验收 |
| `General/ui-finetune/`（整体） | `archive/ui-finetune/` | 一次性 finetune 计划与报告 |
| `architecture/techstack/10-codex-implementation-playbook.md`、`13-postman-chat-trace-observability.md` | `archive/techstack/` | 流程性历史文档 / 07-01 slice 已完结 |
| evaluation `e2_remediation_workplan`、`next_round_prompt_20260703_pre_e2` | `archive/evaluation-module/` | 后者自标过时 |
| `docs/core/implementation/slices/chat_deepagent_calibration_v1.md` | `archive/core-slices/` | 文内自标 Superseded by ADR-008 |

## core 现有文件修补（2026-07-06 时效性审计）

- `architecture/agent_v1.md`：**重写**——LangChain createReactAgent 两阶段 + 工具面 v2 + RAG + v12。
- `architecture/backend_v1.md`：迁移清单补 0005–0009、`packages/embedding`、qdrant。
- `architecture/domain_v1.md`：补 v12 记忆布局、session interlocutorMode。
- `architecture/security_v1.md`：补 Ark embedding 外发数据流。
- `implementation/runbook_local_dev.md`：补 qdrant 服务与 EMBEDDING_* provider gate。
- `decisions/README.md`：重写为 ADR-001~019 全索引（原缺 012–016；ADR-018 行按 Addendum 修正）。
- `contracts/openapi.yaml`：Start session 标注 E6 interlocutorMode/counterpartRoleId（已落 API，schema 真值在 packages/contracts chat.ts）。
- 判定 current 保留不动：`runtime_flow_v1`、`frontend_v1`、`product/*`、`testing/*`（缺口记录在 core/README §7）。

## 2026-07-06 后续调整（用户裁决，覆盖上文 customers 映射表）

customers/ 定位从"内部原文收拢"改为"面向客户撰写的文档"：

| 文件 | 二次移动后位置 |
|---|---|
| `customers/PRD_v10.md` | `core/product/PRD_v10.md` |
| `customers/chat-product-requirements.md`、`chat-roadmap.md`、`agentopia-mapping.md`、`quality_roadmap.md` | `core/architecture/modules/chat/` |

customers/ 新建两份对外文档（替代原任务"去内部语汇重写"）：
- `how-it-works.md` — 非技术读者的系统原理介绍（Extract / Merge / Chat agent）。
- `deployment-guide.md` — 部署与使用指南（Docker 服务、.env.local 配置、启动验证、使用走查、运维命令）。

## 后续任务

1. chat E7 收口时刷新 `contracts/screen-to-contract-matrix.md` 与 openapi 会话 schema。
