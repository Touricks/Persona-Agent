# P8：记忆 RAG 与工具面 v2 —— 用户倾向的事实校验与修正设计

Status: Verified design → **第二轮裁决已完成（2026-07-05，见文末"裁决更新"）**：解冻扩大已批（ADR-017）、RAG 基础设施改为 Qdrant+本地嵌入（ADR-018，覆盖 §3.1/§3.2）、记忆布局 Map 化（ADR-019，decision 工具形态随之演进）、session 摘要仅导入时生成（§4 裁决）→ **第三轮修订（2026-07-05 晚）**：embedding 改字节 Ark 端点（ADR-018 Addendum，本地 sidecar 撤销）；三域形状按 Agentopia 源码校准（ADR-019 Addendum：topic append 化、decision 扁平列表）；§2 工具面以 ADR-017 补注七工具终形态为准（get_decision_block 取消）；执行序列见 `product/chat-execution-plan.md`
Date: 2026-07-05
Owner: Agent/runtime maintainers
Depends On: `p7-voice-core-and-memory-recall-design.md`（三层供给架构，本文档是其 L1/L2 的具体化）
用户裁决记录（2026-07-05）：① **批准** C3/S3 解冻 `fixed-plan-parity` final-input 断言；② E4 judge 采用**纯 LLM judge**；③ 倾向方案 = 工具面收敛为 roles / decision / relationship / topic / history-profile / history-extraction，core_profile 与 dialogue_style 由 orchestrator 注入 system prompt，memory 域用 embedding RAG 细分提取。

---

## §1 用户倾向逐条校验（对照代码事实）

| # | 用户断言 | 判定 | 依据 |
| --- | --- | --- | --- |
| 1 | role_profile / dialogue_style 是更新式而非 append，内容有界，可安全常开注入 | **✔ 成立** | `contracts/persona-document.ts:25–37`：两者同构 `{summary + 3 组 pattern 数组}`，每次 build 整体更新，无 entries 追加 |
| 2 | decision 是 append 且有 summary 的记录格式（"做出决定的内容"） | **✗ 不成立，需修正** | `persona-document.ts:39–44`：`decisionActionProfileSchema` 与 role_profile **完全同构**（`{summary, goalPatterns, tradeoffPatterns, riskAndEvidencePatterns}`），是更新式有界 profile，**没有** entries[]。它现在只是 `get_role_profile_block` 的第三个 section（orchestrator.ts:156） |
| 3 | relationship 是 append 且有 summary | **✔ 成立** | `persona-document.ts:52–69`：B6a file-style，append-only `entries[]`（每 build 一条，旧条永不改写）+ `currentSummary` |
| 4 | topic 是 append 且有 summary | **◐ 半成立** | `persona-document.ts:71–77`：**集合**按 topicKey 增长（append 式），但**单个 topic 是就地更新**（`{summary, stanceOrPreference, ongoingThreads}`，无 entries[]）→ RAG 粒度只能到 topicKey 级块，不能到条目级 |
| 5 | 可用 embedding 模型做 RAG 细分提取 | **✔ 可行，已实测** | `.env.local` 已配置 `EMBEDDING_*`（Ark doubao-embedding-vision-251215）；2026-07-05 真实调用健康，返回向量；`packages/eval-harness/src/embedding-client.ts` 已有带 content-addressed 缓存的客户端模式可提炼共用。**注意**：该端点一次调用返回**一个**融合向量（`docs/reference/embedding/example.md`）→ 批量嵌入 = N 次调用（eval client 并发 4 的先例） |
| 6 | history 拆 history-profile（会话 ID/时间/摘要列表）+ history-extract（原文） | **◐ 方向成立，两个事实缺口** | ① session 表**没有 summary 字段**（`contracts/chat.ts:115–125` 仅 optional `title`）→ 摘要来源需新设计（§4）；② 现有 `get_chat_history_block` **已经支持**任意同 workspace session 的 cursor 分页原文提取（`persona-chat-read-repository.ts:126–136`）→ history-extract 已存在，真正的新工具只有 history-profile |

**修正结论**：五域按供给形态实际分为三类，而非用户假设的两类——

| 形态 | 域 | 供给方式 |
| --- | --- | --- |
| 更新式有界·身份 | role_profile, dialogue_style | **常开**：orchestrator 确定性直取 → system prompt（P7 L1，role_profile 由摘要头升级为全文，因已证有界） |
| 更新式有界·非身份 | decision_action | **按需全量工具**（有界 → 不需要 RAG；不常开 → 决策模式非"存在方式"，寒暄轮不该在场） |
| 增长式·记忆 | relationship（entry 级）, topic（topicKey 级） | **按需 RAG 工具**（真正会随导入无界增长的只有这两处，RAG 的必要性论证成立） |

## §2 工具面 v2（7 工具 = 6 检索 + 1 出口）

用户列表漏了 emit signals——它是检索循环唯一正常出口与策略交棒机制（前次论证：不可拆、不可省）。修正后的 allowlist：

| # | 工具 | 输入 | 返回 | 检索方式 |
| --- | --- | --- | --- | --- |
| 1 | `list_workspace_roles` | — | 角色花名册块 | 现状不变 |
| 2 | `get_decision_block` | roleId | decision_action 全量块（有界） | 现状 `get_role_profile_block` 收缩为单 section（role_profile/dialogue_style 从工具面**移除**，改由 L1 常开） |
| 3 | `search_relationship_memory` | counterpartRoleId + query（模型自拟） | `currentSummary`（恒带）+ top-k entries | **RAG**：query 一次嵌入 → 对该 counterpart 的 entry 向量余弦 top-k；无 embedding 配置时**降级** = currentSummary + 最新 entries（= B6a 现状行为） |
| 4 | `search_topic_memory` | query（模型自拟） | top-k topic 块 | **RAG**：topicKey 级向量余弦 top-k；降级 = 现状 topicHint 词面匹配（`searchTopicSectionProfileBlock`） |
| 5 | `list_history_sessions`（新增） | — | 同 workspace + 同 targetRoleId 会话列表：id / createdAt / title / summary / status，**排除当前会话** | 纯 DB 读；当前会话不在列（其近 20 条已由 recentMessages 直注 loop prompt，agent.ts:194） |
| 6 | `get_history_messages` | sessionId + beforeMessageId? + limit | 该会话分页原文块 | = 现 `get_chat_history_block` 原样改名（跨 session 能力已存在） |
| 7 | `emit_persona_reply_signals` | 三信号通道 | 结束检索 + 交棒策略 | 现状不变 |

L1 注入（orchestrator，检索循环外确定性执行）：`role_profile` 全文 + `dialogue_style` 全文（NL 渲染 + examples 语感样本标注）→ `personaIdentity` 字段 → provider system 位。

## §3 RAG 基础设施设计

1. **不引入 pgvector**：当前镜像为 `postgres:16-alpine`（docker-compose.yml:5，无 pgvector）；单 persona 的向量量级 = counterpart 数 × entry 数 + topic 数（数十至数百条）→ 应用层暴力余弦毫秒级即可。避免为毫秒级问题引入新基础设施依赖；量级破万再议 pgvector（预留升级路径，不预建）。
2. **新表 `persona_memory_embeddings`**：`{id, workspace_id, target_role_id, persona_commit_id, block_kind('relationship_entry'|'topic'), ref_id(entryId|topicKey), content_hash, embedding_endpoint_id, vector(jsonb/float8[]), created_at}`。
3. **向量不入 document hash**：embedding 是 provider 输出（非确定），进 `profile_document_hash` 会破坏 replay 可复现性 → 独立表、允许缺失、可 backfill 重算。这是硬约束，不是偏好。
4. **嵌入时机 = build save（worker 侧）**：relationship entries append-only → 只嵌新增条（旧向量零重算，append 设计的直接红利）；topic 就地更新 → 按 content_hash 变更才重嵌。单次 build 增量嵌入 = 新 entry 数 + 变更 topic 数次调用，worker 异步可接受。
5. **查询时**：每次 RAG 工具调用对模型自拟 query 做一次嵌入调用（实测端点单向量/次）。trace 记录：query 原文、命中 refIds、相似度分数、embedding_endpoint_id（延续"新旧语义不混版本"纪律）。
6. **降级不是 mock**：EMBEDDING 配置缺失/不健康时，工具退回 §2 表中的降级分支——返回的仍是**真实持久化数据**的非 RAG 检索（现状行为），trace 标 `fallbackReason: embedding_unavailable`。与"provider 缺失禁用 mock"红线不冲突，但**首次实施 RAG 切片前仍须走 External Provider Gate 健康检查**（本文档 §1#5 即本次检查记录）。
7. **独立开关**：`PERSONA_CHAT_RAG=on|off`。工具面 v2 可先带降级分支落地（行为 ≈ 现状全量），RAG 作为后续切片单独开启并 A/B——每步独立可停。

## §4 history-profile 的摘要来源（新决策点，session 无 summary 字段）

| 候选 | 机制 | 评价 |
| --- | --- | --- |
| **a. 归档/导入时一次性生成（推荐）** | imported 会话在导入链路生成摘要（该链路本就有写权限）；普通会话在用户触发 archive 时生成一次 | 写点明确、每会话一次、成本有界 |
| b. 零摘要（title + 时间 + 消息数） | 不新增任何写点 | 弱但零成本，可作 a 落地前的过渡形态 |
| c. 工具调用时动态摘要 | 每次聊天额外 provider 调用 | ✗ 贵、慢、同一会话反复摘要 |

**不变量论证（需用户确认边界解释）**："普通聊天零长期记忆写入"红线保护的是 **persona 记忆**（persona 文档/commit/blocks）；session 摘要是 **chat 域的会话元数据**，不进 persona 文档、不产生 commit、不影响 document hash。方案 a 的两个写点（导入时、归档时）都由**用户显式动作**触发，非聊天轮内静默写入。若用户不认可此边界解释，则退用 b。

## §5 status 政策交互（8 枚举不动，判定函数两处必要修订）

1. **core 缺失判定前移**：role_profile/dialogue_style 改由 orchestrator 确定性直取后，"核心档案缺失"在**进入检索循环之前**即可判定 → 直接 `insufficient_profile`，跳过整个 loop（省成本，行为更确定）。`missing_role_profile` reasonCode 语义不变，信号来源从循环内工具失败变为循环前直取失败。
2. **"零检索 = insufficient" 分支失效**：`assessReplyStatusDecision` 的 `retrievedProfileBlockIds.length === 0` 分支（orchestrator.ts:639）在新架构下错误——寒暄轮检索循环**合法地**可以零命中记忆域（voice 常开已保证可回应）→ 该分支须改为 `answered`（voice-only，reasonCode `ok_profile_context`）。这正是 ui-example.png "你好，好久不见 → 拒答"病灶的最后一处结构残留。
3. ambiguity → needs_clarification 通道原样不动。

## §6 解冻范围的诚实扩大（须用户重新确认）

用户批准的是 **final-input 断言**解冻。但工具面 v2 实际触碰 `fixed-plan-parity.test.ts` 钉住的**三项**中的两项以上：

| 冻结断言 | 是否触碰 | 原因 |
| --- | --- | --- |
| final provider input 形状 | ✔ 已批准 | `personaIdentity` 新字段 |
| **exact ordered tool plan** | **✔ 未批准，本方案必须触碰** | 工具集合本身变了（移除 2 个 section 检索、新增 3 个工具）→ fixed 路径的固定检索计划必须针对新工具面**重写**。重写后 fixed plan 自洽性良好：fixed 路径无模型 → 无自拟 query → RAG 工具天然走降级全量分支 |
| status decision | ◐ 局部 | §5 两处判定修订（枚举与 reasonCode 不动） |

**若仅维持已批准的 final-input 解冻，工具面 v2 无法落地**（只能做 P7 原 S3：Voice-Core 注入 + 工具面不动）。请求扩大解冻至上表三项，范围如各行所限。

## §7 实施切片重排（每步独立可停、可 A/B）

| 切片 | 内容 | 前置 |
| --- | --- | --- |
| S1 | prompt v3（P7 L3，照旧先行） | 无 |
| S2 | 块/卡片 NL 渲染（P7 L2，范围=memory 域块 + L1 身份卡片） | 无 |
| **S3v2** | 工具面 v2 + Voice-Core 注入 + status 两处修订 + fixed plan 重写 + 新负空间断言（personaIdentity 恒非空于有 commit 会话；zero-retrieval 寒暄轮 answered；status 决策输入隔离） | §6 扩大解冻获批 |
| **S4** | RAG 基础设施：embeddings 表 + build 侧增量嵌入 + 查询嵌入 + `PERSONA_CHAT_RAG` 开关（off 时 S3v2 行为不变） | S3v2；Provider Gate 嵌入端点复检 |
| S5 | history-profile 摘要生成（§4 方案 a 两个写点） | §4 边界解释获用户确认；未确认前 list_history_sessions 用 b 形态出货 |

E4 评测按已裁决执行：**纯 LLM judge** 五维 rubric + 两个机器指标（回忆过拟合 n-gram 重叠率、口头禅跨轮重复率）。A/B 臂追加 {S3v2, S3v2+S4(RAG on)} 对照。

## §8 待用户裁决 → 裁决更新（2026-07-05 第二轮，全部已决）

1. **§6 解冻范围扩大**：**已批准** → `adr/ADR-017-chat-tool-surface-v2-and-fixed-plan-parity-unfreeze.md`（三项逐一限定范围，重写后重新冻结）。
2. **§4 session 摘要**：**已裁决收窄**——摘要仅在**用户导入 chat 文件时**生成（导入链路本有写权限），普通会话**不自动生成**（归档时也不生成，推荐项 a 的 archive 写点被否）。后果：`list_history_sessions` 中原生会话仅有 title/时间/消息数（§4 方案 b 形态），imported 会话有完整摘要。
3. **decision_action 定位**：用户裁决**不接受**"有界按需、不 RAG"的保守修正，改为**迁移使假设成真**——decision_action 按 Agentopia memory files 布局 Map 化（`decisionKey → 决策记录`，append 式）→ `adr/ADR-019-memory-layout-object-content-map.md`。迁移属 personaBuild 域（PersonaDocument v12），落地后本文档 §2 的 `get_decision_block` 升级为 `search_decision_memory`（RAG 三域统一形态）。relationship/topic 经 paper §3.1 对照**已符合** Map 布局（`characters/<who>` / `others/<name>` 类比），无迁移。
4. **RAG 基础设施（覆盖 §3.1/§3.2）**：用户裁决改为 **Qdrant（docker）+ 本机本地 embedding 模型（宿主机 sidecar，MPS）** → `adr/ADR-018-memory-rag-qdrant-and-local-embedding.md`。本机核查（2026-07-05）：`sentence-transformers 5.1.2`+MPS 就绪，但**无模型权重、无 serving 进程**——实施前须一次性下载权重（建议 bge-m3）并新增 sidecar，纳入 dev 脚本。Ark 云端嵌入保留仅供 eval-harness。§3.3–3.7 的降级纪律、hash 硬约束、增量嵌入规则、trace 版本纪律**全部继续有效**。
