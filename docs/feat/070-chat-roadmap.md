---
type: feat
scope: chat
layers: [docs]
status: superseded
date: 2026-07-05
---

# Persona Chat 自然对话路线图（M1–M6）

Status: Superseded by execution plan（2026-07-05 晚：本路线图保留为产品里程碑视图；**执行序列以 `chat-execution-plan.md` 的 E1–E7 为准**——映射：M1→E1、M-B+NL渲染→E2、M2→E3、M3→E4、M4→E5、M-ID→E6、M6→E7；**M-B 外部轨已解散**（ADR-019 Addendum A3，v12 插入 E2）；RAG 基础设施以 ADR-018 Addendum 为准（字节 Ark embedding + qdrant，本地 sidecar 撤销））
Date: 2026-07-05
Owner: chat-module maintainers
Depends On: `chat-product-requirements.md`（同目录 PRD）、p6–p8、ADR-017/018/019
承接关系：本路线图把 p7 §5 / p8 §7 的 S 系列切片与 PRD §3–§5 的上下文/规范设计合并为单一执行序列；S 编号在括号内保留可溯。

---

## §0 里程碑总览与依赖图

```text
M1 (S1+S2: prompt v3 + NL渲染) ──→ E4-A/B #1 ──→ M2 (S3v2: 工具面v2+常开层) ──→ E4-A/B #2 ──→ M3 (S4: RAG on)
   零解冻、可即刻动工                    │                ADR-017 已批                  │            ADR-018（缺口补齐后）
                                       │                                              │
                                       └── 不达标即回滚 binding，重新迭代 M1            └──→ M4 (S5: 会话情景记录+摘要) ──→ M-ID (对话者身份+会话沉淀)
外部并行轨（personaBuild 域）：M-B (ADR-019 v12 + ADR-003 Addendum synthetic 排除) ──→ M5 (decision RAG 接入) + M-ID 沉淀 build 侧解禁
收口：M6（E4 终局盲测 + 默认配置切换 + 验收报告）
```

原则：每个里程碑独立可停、可回滚；相邻里程碑之间以 E4 A/B 为推进门槛（p6 §3 纪律）；M-B 在 personaBuild-module 另立开发计划，本路线图只钉接口与时点。

## §1 里程碑明细

### M1 — 回答规范与回忆笔记（S1+S2，零解冻，可即刻动工）

- 内容：
  - 注册 `prompt.persona.reply.generate.v3`：PRD §5 十四条回答规范 + 回忆礼仪（AI_PROMPT_OVERRIDES 切换/回滚）；
  - `formatProfileBlock`（chat 消费路径）JSON → 中文回忆笔记（锚点三件套保留；渲染版本号进 trace）。
- 不触碰：编排、工具面、fixed-plan-parity。
- 验收：pnpm typecheck/test/lint + git diff --check；persona-chat-read 锚点断言更新通过；rebuild 后 Playwright 三轮对话冒烟（渲染生效）；**E4-A/B #1**：{基线, v3, NL渲染, v3+NL} 四臂，硬门槛 = 信息密度、口头禅重复、回忆过拟合率显著改善且拒答正确性零回归。
- 回滚：binding 切回 v2；渲染按版本号并存，rebuild 可回。

### M2 — 工具面 v2 与 Persona 常开层（S3v2，ADR-017 已批）

- 内容：
  - orchestrator 循环外确定性直取 → 组装 PRD §4 C1 身份卡片 + C2 会话世界观 + **C3 记忆索引**（本次借鉴 Agentopia Table 5 的新增项，上限 30、会话内近用优先、交互对象保证在列）→ `personaIdentity` 进 system 位；
  - 工具面 v2 七工具（p8 §2；RAG 工具先走降级全量分支，行为≈现状）；`list_history_sessions` 以零摘要形态出货（title/时间/消息数）；
  - status 两处修订（core 判定前移；零检索寒暄轮 answered）；
  - fixed 路径固定计划按新工具面重写并**重新冻结**；新增负空间断言三件（personaIdentity 恒非空 / 零检索 answered / status 输入隔离）。
- 验收：全套自动化 + fixed/langchain 双路径 parity 测试重新冻结通过；Postman 版本化集合覆盖 chat 全 API 路径（含 typed error envelopes）；Playwright 覆盖 §2 用户故事 1–4；**E4-A/B #2** 对 M1 基线；trace 页面人工核验 identity 注入与工具调用序列。
- 回滚：`PERSONA_CHAT_RUNTIME` kill switch 语义保留；工具面 v2 整体 feature-gate。

### M3 — 记忆 RAG 开启（S4，ADR-018）

- 前置（缺口补齐，均为一次性）：bge-m3 权重下载；宿主机 embedding sidecar（sentence-transformers+MPS）纳入 dev 脚本与 README；docker-compose 增 qdrant + 数据卷；Provider Gate 健康检查通过。
- 内容：build save 增量嵌入（新 entry / content_hash 变更 topic）→ qdrant collection；RAG 工具真分支（query 一次嵌入 + top-k）；`PERSONA_CHAT_RAG=on|off` 开关；trace 记录 query/命中/相似度/模型 id。
- 验收：开关 off 时行为与 M2 逐字节一致（回归断言）；on 时 E4-A/B #3（重点维度：回忆正确性 R2 提升且过拟合率 R3 不回退）；嵌入服务宕机演练 → 降级分支 + fallbackReason 可见于 trace。
- 回滚：开关置 off，qdrant 数据可随时重建（向量不入 document hash）。

### M4 — 会话情景记录与历史摘要（S5 + ADR-003 Addendum A3）

- 内容：chat 文件导入链路生成会话摘要（一次性，导入事务内）；`list_history_sessions` 返回会话情景记录头 `{createdAt, title, summary?, 对话人, status, 消息数}`；原生会话零摘要形态维持至 M-ID 沉淀动作接入（p8 §8.2 裁决，不做 archive 写点，永不自动）。
- 验收：导入 E2E（含摘要落库与工具可见）；摘要不含原始文档整段复制的断言（Preview 红线的邻接检查）；用户故事 5 Playwright 通过。

### M-ID — 对话者身份与会话沉淀（ADR-003 Addendum，依赖 M4）

- 内容：
  - session 数据模型增 `interlocutorMode` + `counterpartRoleId`；创建会话 UX 用 role registry 选择组件（零自由文本）；C2 对话者字段接真值；relationship 记忆按 counterpart 定向供给；
  - self 会话"沉淀该会话"显式动作：复用 `agent-chat-imports` 确认门 + speaker binding，沉淀时生成会话摘要（显式动作时点，与裁决同源）；
  - roleplay 会话：沉淀入口不可见 + API 数据层 typed error 双重拒绝；
  - **提取侧 synthetic 排除**（persona 合成发言不得作任何域事实证据；只动用户 profile + user-owned RelationshipMemory）属 personaBuild 域，**搭 M-B 车实施**——M-ID 的沉淀链路在 M-B 完成前对 build 侧以特性门禁默认关闭。
- 验收：用户故事 7 Playwright 全路径（self 沉淀成功 / roleplay 双重拒绝）；Postman 覆盖沉淀 API 成功与 typed error；负空间断言：沉淀 build 产物中目标人格五域 diff 为空、无 persona 侧发言被引为证据。

### M-B（外部轨）— decision Map 化 + synthetic 排除（ADR-019 + ADR-003 Addendum，personaBuild 域）

- 在 personaBuild-module 另立开发计划：PersonaDocument v12、decision 域 extraction/merge、迁移 0008、Preview UI 联动；**同车实施** ADR-003 Addendum 的提取侧规则（speaker synthetic 标记 + 只动用户 profile/user-owned RelationshipMemory 的证据资格过滤）。本路线图仅钉三个接口：块渲染沿用 S2 回忆笔记形态；嵌入沿用 M3 增量规则；沉淀源的提取资格过滤。
- 时点：可与 M3/M4 并行；M5 与 M-ID 沉淀 build 侧解禁前必须完成。

### M5 — decision 记忆接入（依赖 M-B + M3）

- 内容：`get_decision_block` → `search_decision_memory`（ADR-017 已预留）；C3 索引增加决策键位行；E4 增补决策情境题（用户故事 6）。
- 验收：三 RAG 域形态一致性断言；E4-A/B #4。

### M6 — 收口

- E4 终局盲测（全维度 + 两个机器指标）对最初基线出总报告；默认 binding/开关切至终态；验收报告写入 `chat-module/report/`（"标准 → 命令 → 输出摘录/trace id/截图路径"格式）；模块 README 与 Screen-to-Contract Matrix 更新。

## §2 全局验收纪律（每个里程碑通用）

0. **成本约束（chat-module/CLAUDE.md，2026-07-05）**：真实接口验收统一用 `TestData/1607-chapter1-feishu.txt` 单源 + 「博士」/少女双 target（余者 context）+ 单次提取不测漂移；同周期复用已建 commit；突破限定先报成本获批。
1. 自动化：pnpm typecheck / test / lint + git diff --check；rg 扫 TODO/FIXME/stub/mock 并解释测试边界 mock。
2. Provider Gate：TEXT_*（每碰 provider 切片）+ 本地嵌入 sidecar（M3 起）。
3. 浏览器验证（Browser Testing Policy）：Playwright 优先，覆盖对应用户故事；证据目录沿用 `apps/web/output/playwright/`。
4. Postman：M2 起每里程碑复制 root.json 出版本化集合，覆盖新增/变更 API 路径。
5. E4：纯 LLM judge（已裁决）+ 回忆过拟合 n-gram 重叠率 + 口头禅跨轮重复率两个机器指标；persona 用 `data/genshin-smoke` 构建控制成本；dataset checksum 纪律。
6. 不变量抽查：零长期记忆写入（M4 的导入摘要属导入链路）、trace 只读、8 枚举不变、自由文本仅聊天框。

## §3 风险与对策（Top 4）

| 风险 | 对策 |
| --- | --- |
| C3 记忆索引使常开层随记忆增长膨胀 | 硬上限 30 项 + 每项一句摘要；索引体量断言进测试；超限截断策略（近用优先）记 trace |
| M2 重新冻结后 parity 测试再度僵化，阻碍后续演进 | 冻结断言按 ADR-017 的"三项限定"结构组织，每项独立可再解冻；解冻流程走 ADR |
| 本地嵌入 sidecar 成为 dev 环境新的残留状态源（参照 worker 多进程教训） | sidecar 纳入 test:restart 脚本统一启停；健康检查进 Provider Gate；qdrant 数据可重建 |
| M-B（v12 迁移）拖期阻塞 M5 | M5 与 M4 解耦，M1–M4 价值独立成立；decision 域在 M5 前维持 `get_decision_block` 有界形态 |

## §4 决策点记录与待批

- 已批：ADR-017/018/019、ADR-003 Addendum（对话者身份三态矩阵 + 显式沉淀 + synthetic 排除搭 M-B 车，2026-07-05）、E4 纯 LLM judge、session 摘要仅显式动作时生成。
- **本路线图待批**：① PRD §3 C3 记忆索引（新增采纳项）纳入 M2 范围；② M1 即刻动工；③ M-B 在 personaBuild-module 立项时点。
