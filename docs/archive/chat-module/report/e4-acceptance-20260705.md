# E4 验收报告 — RAG 真分支（qdrant + 字节嵌入）（2026-07-05）

Phase: E4（chat-execution-master-prompt §6）
Status: 完成
前置门槛：E3 验收报告存在✓；EMBEDDING_* 最小请求真实向量返回（2048 维）✓；qdrant docker 本阶段入 compose 并拉起✓；开工时三件套全绿✓。

---

## 1. 实现总览

### E4-1 基础设施
- `docker-compose.yml`：新增 `qdrant` 服务（qdrant/qdrant:v1.12.4，端口 6333，`qdrant_data` 数据卷，TCP healthcheck）。
- `.env.example`：EMBEDDING_* 注释改写（"eval-harness only" → 产品运行时 + eval 共用，ADR-018 Addendum）；新增 `QDRANT_URL` 与 `PERSONA_CHAT_RAG`（默认 off）注释块。`.env.local` 增两变量。
- `packages/local-dev`：`startDockerDependencies` 纳管 qdrant 起停。

### E4-2 packages/embedding 新包
- `EmbeddingClient` 自 eval-harness 提炼：缓存改为**可注入策略**——默认 `InMemoryEmbeddingCache`（产品运行时零文件系统写、不写 eval/ 目录）；`DiskEmbeddingCache` 由 eval-harness 注入其既有 `eval/cache/embeddings/`，缓存键 `sha256(endpointId\ntext)` 与提炼前逐字节兼容（既有缓存文件继续有效，零重复计费）。新增 `embedOne`（chat RAG query 路径）。
- `QdrantClient`：零 SDK 依赖 REST 适配（ensureCollection/upsertPoints/searchPoints/countPoints/retrieveExistingIds/healthCheck）；确定性 UUID 点位 id `pointIdForRef(personaCommitId, refId)`（重跑幂等）；payload 契约按 ADR-018：`{workspaceId,targetRoleId,personaCommitId,blockKind,refId,contentHash,modelId,counterpartRoleId?,topicKey?}`（locator 字段供读侧直取块行）。
- `env.ts`：`resolveEmbeddingEnv`/`resolveQdrantUrl`/`isPersonaChatRagEnabled`/`resolvePersonaRagEnv`（process.env → .env.local 兜底）。
- eval-harness `embedding-client.ts` 改为薄适配层（历史导出面不变，cli/drift 调用点零改动）；eval-harness 18/18 绿。

### E4-3 build 侧嵌入索引
- `apps/worker/persona-embedding-indexer.ts`：savePersonaVersion 产生 commit 后**同步**索引，**失败非致命**（try/catch → 最终 trace `resultSummary.embeddingIndex` 记 `{status:"pending", reason}`，不建新 queue）；`completed_no_delta` 无新 commit 自然跳过；条目级粒度（relationship entry / topic entry / decision record），嵌入文本 = summary + facts/patterns 语句确定性拼接；decision 点位 payload.topicKey = 块行的可排序记录键（`decision:{ordinal6}:{entryId}`）。
- 组合根：`dev-worker.ts` 经 `createPersonaEmbeddingIndexer(process.cwd())` 注入（EMBEDDING_*/QDRANT_URL 缺失 → undefined → 构建记 pending，绝不 mock）。
- `persona-embedding-backfill.ts` CLI 兼作 reconcile：默认扫工作区全部 active head commit；点位 id 确定性 → 已索引 commit 二跑零新增。

### E4-4 三 search 工具 RAG 真分支
- `packages/db` `PersonaMemoryRagSearcher` 结构化端口（db 零 embedding 依赖）；`packages/embedding` `createPersonaMemoryRagSearcher` 实现（query 一次嵌入 → scoped qdrant top-k）。
- 分支规则（§4 规范）：**有对象键 → 定向读（不走 RAG）**；query-only 且注入了 searcher → RAG：top hit 的 locator（counterpartRoleId / topicKey / decision 记录键）→ 取对应块行；嵌入/qdrant 任何失败 → 降级分支 + `fallbackReason=embedding_unavailable`；零命中 → 降级 + `rag_zero_hits`。
- `profileReadToolOutputSchema` 增 optional `retrievalMeta`（strategy/query/hits[{refId,score}]/embeddingEndpointId/fallbackReason；backend-owned，模型永不可见——runtime 只把它复制进 tool_call trace 行 `output_summary.retrieval`）；gate-metadata `ProfileReadToolOutput` += retrievalMeta(owner db)；ai json builder 同步。
- `PERSONA_CHAT_RAG=off`（默认）→ 组合根不注入 searcher → 输出无 retrievalMeta 键，与 E3 **逐字节一致**（db 测试显式断言 `"retrievalMeta" in output === false` 且块文本逐字节相等；E3 全测试网 565 用例在 off 态跑绿即回归证明）。

## 2. 验收标准 → 命令 → 输出摘录

| 标准 | 命令/操作 | 输出摘录 |
|---|---|---|
| 开关双态回归 | off：全仓 `pnpm test`（不注入 searcher 的 E3 断言网）+ db 字节一致断言；on：见下三行 | off 态 565/565 全绿；db 测试断言 off 输出无 retrievalMeta 键且 profileBlock 与降级分支逐字节相等 |
| build 后 qdrant 计数 = 文档条目计数 | SQL jsonb 条目求和 vs qdrant countPoints（按 commit 过滤） | 「博士」`persona_commit_480cb7ac…`：doc_entries=16, qdrant_points=**16**；少女 `persona_commit_c806c624…`：17=**17** |
| 增量断言（二次零新增） | backfill CLI 二跑（reconcile） | 三个 commit 全部 `indexed=0 skipped=16/17/12`（点位 id 确定性幂等） |
| worker 内联索引真实构建证据 | e2-rebuild 脚本一次真实构建（build 侧代码变更豁免，单次 extraction） | run `profile_build_run_b0a4c166…` 最终 trace `resultSummary.embeddingIndex`：两 target `status:"indexed"` indexedCount 16/17，endpoint `doubao-embedding-vision-251215` |
| RAG on 真实 trace（query/refIds/相似度/endpoint） | PERSONA_CHAT_RAG=on + fixed 运行时一轮「有人说你做事不择手段…」 | trace `chat_trace_aabf987d-93ff-4197-8058-ef82a1fa5240`（answered/fixed）：三 search 全 `strategy:"rag"`，query 原文、命中 refIds+score（如 topic 命中 `topic:研究者与反派身份:…` 0.275、`topic:人际关系与利益:…` 0.296——与问句零字面重叠的纯语义命中）、endpoint id 入 trace |
| qdrant 宕机演练成对证据 | `docker stop persona-memory-qdrant` → 同会话一轮 → `docker start` | trace `chat_trace_fb6abdf0-9478-482a-8429-a714ccc5d122`：reply_status=**answered**（降级 tail 命中照常作答）+ retrieval `{"strategy":"degraded","fallbackReason":"embedding_unavailable","hits":[]}` |
| 机器指标回归（过拟合不因 RAG 上升） | metrics 脚本跑 RAG-on 两会话 | meanOverfit=0 maxOverfit=0 repeatsPerPair=0（e4-machine-metrics-20260705.json） |
| 硬边界：聊天轮零 DB 写 | 嵌入写全部发生在 build 侧/backfill；聊天轮仅读 qdrant | 读侧代码路径无任何 upsert；qdrant 点位数在聊天验收前后不变（34→45 全部来自 rebuild） |
| 零嵌入调用限制解除但成本可控 | EmbeddingClient 内容寻址缓存 | rebuild 33 条目一次性计费；reconcile/重复文本走缓存零计费 |
| 回归尾栏 | typecheck/test/lint/diff-check 真退出码 | 0 / 0（69 files, **565 tests**）/ 0 / 0；rg 扫描实现文件仅测试内边界 fake（外部嵌入端点 fetch，政策允许） |

## 3. 测试新增
- `packages/embedding/src/embedding.test.ts`（4 用例）：内存缓存零文件写 + 远端去重；磁盘缓存跨实例复活（第二实例断网 fetch 仍命中）；cosine/pointId 确定性；**真 qdrant 往返**（隔离随机 collection：ensureCollection 幂等、upsert 幂等、scoped 过滤搜索排序、blockKind 过滤、retrieveExistingIds、错误 scope 计数 0）。
- `apps/worker/src/persona-embedding-indexer.test.ts`（3 用例）：v12 文档扁平化（refId/locator/文本拼接）；真 qdrant 幂等索引 + reconcile skip 计数（隔离 collection，assert 维度冲突教训：共享 collection 为真实 2048 维）；未配置 env → undefined。
- `packages/db` RAG 分支用例（1 大用例）：端口 stub 注入（端口即基础设施边界）——三域 locator 路由 + retrievalMeta 断言、定向键绕过 RAG、失败→embedding_unavailable、零命中→rag_zero_hits、**off 态字节一致**。
- 既有断言改动：**零**（E3 测试网未动任何一条冻结断言；新增均为新文件/新用例）。

## 4. 观察与遗留（不阻塞验收）
1. **langchain 运行时下 RAG 实际触发率低（良性）**：记忆索引卡让模型几乎总能给出对象键（subject/topicKey）→ 走定向读（按 §4 规范"有键→定向"）；query-only 的 RAG 分支主要服务 fixed 计划与模糊问题兜底。实测 langchain 轮模型自带 `subject:"利益说服合作的回应"` 定向命中。这是"定向优先、语义兜底"的合理层级，记录备 E7 评估。
2. 相似度分数量级偏低（0.2-0.3 区间，doubao multimodal 端点对短中文 query 的典型余弦范围）——top-k 排序有效（语义命中正确），但未来若加相似度阈值须按该端点实测分布校准，不可照搬 0.7 类经验值。
3. E4 期间发现三个 search 的 fixed 降级分支整句 ILIKE 几乎恒空（E3 已知行为，RAG 恰好补上这一层）；宕机降级时 decision tail 仍供块，人格可作答。
4. 嵌入内容缓存为进程内存级（产品运行时不落盘）；worker 长驻使跨构建重复文本免计费，但 worker 重启后首建会重新计费全部条目。若成本成为问题，可在 ADR 修订后为产品运行时配独立磁盘缓存目录（非 eval/）。
5. story4 播种的 `persona_commit_e3story4broken` 也被 backfill 索引（12 点位）——qdrant 数据视为可重建缓存，无碍；如清理 story4 种子可连带删点位。

## 5. 佐证材料
- fixture：`report/e4-fixture-20260705.json`（rebuild 产物：新 commits/roles）
- 指标：`report/e4-machine-metrics-20260705.json`
- 关键 trace：RAG 命中 `chat_trace_aabf987d`；宕机降级 `chat_trace_fb6abdf0`；langchain 定向 `chat_trace_6879a1e6`；构建索引 run `profile_build_run_b0a4c166`
- 终态：`PERSONA_CHAT_RAG=off`（ADR-018 默认），运行时恢复 langchain，qdrant 容器运行中（45 点位）
