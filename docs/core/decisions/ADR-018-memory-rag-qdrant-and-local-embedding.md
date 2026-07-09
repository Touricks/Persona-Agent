# ADR-018: 记忆 RAG 基础设施 —— Qdrant + 本地 Embedding

Status: accepted 2026-07-05（用户裁决，覆盖 p8 §3 第 1 条的"暂不引入向量库"建议）；**amended 2026-07-05 晚：embedding 供应方改字节 Ark 端点，"本地模型"半边撤销（见 Addendum）**

## Decision

1. **向量库**：docker-compose 新增 `qdrant` 服务，作为 persona 记忆向量的唯一存储；不采用 pgvector（`postgres:16-alpine` 无该扩展），不采用 p8 原建议的"应用层暴力余弦"。
2. **嵌入模型**：chat RAG 使用**本机本地 embedding 模型**（经宿主机 HTTP sidecar 服务），不使用 Ark 云端嵌入端点。Ark `EMBEDDING_*` 配置保留，仅继续服务 eval-harness E2 drift 评测（既有用途，两者互不混用，trace/报告各记各的 endpoint id）。
3. **降级纪律不变**（p8 §3.6）：本地嵌入服务不可用时，RAG 工具退回真实数据的非 RAG 检索（currentSummary+最新 entries / 词面匹配），trace 标 `fallbackReason: embedding_unavailable`；实施 RAG 切片前须对本地服务走 External Provider Gate 健康检查。
4. **向量不入 document hash** 的硬约束不变（嵌入输出非确定，qdrant 中的向量视为可重建缓存，允许随时 backfill 重算）。

## Evidence（2026-07-05 本机核查）

- `pip3 list`：`sentence-transformers 5.1.2` / `transformers 4.57.6` 已安装；`torch.backends.mps.is_available() == True`。
- **缺口 1**：HF 缓存（`~/.cache/huggingface/hub`）中**无任何 embedding 模型权重**（仅两个数据集）——"本机已安装本地模型"目前只有库，没有权重，首次使用需一次性下载（建议 `BAAI/bge-m3`，中文能力与长文本支持）。
- **缺口 2**：本机无任何在跑的推理服务（ollama 未安装；1234/8080/8000/11434 端口均无响应）——需要新增一个宿主机 sidecar 进程暴露 embedding HTTP 接口。
- 平台事实：Apple Silicon 上 docker 容器无 GPU → 嵌入服务放**宿主机**（MPS 加速），qdrant 放 docker；两者经 localhost 互通。

## Rationale

用户裁决 qdrant + 本地模型的收益：嵌入零 API 成本与零外发（源文本不出本机）、向量检索能力随规模增长不需重构。代价与前提如实记录：新增两个运维面（qdrant 容器 + 宿主机 sidecar），且 sidecar 是 dev 环境的宿主进程（`persona-dev-runtime-gotchas` 类问题需在 test:restart 脚本中纳管）。p8 原建议基于"数百向量不值得新基础设施"的量级判断——用户以长期演进优先覆盖该判断，本 ADR 记录覆盖关系。

## Consequences

- docker-compose 新增 `qdrant` 服务与数据卷；`.env` 新增 `LOCAL_EMBEDDING_BASE_URL`（sidecar 地址）与 `QDRANT_URL`；`.env.example` 同步。
- 新增宿主机 embedding sidecar（sentence-transformers + MPS，模型权重一次性下载后离线可用）；其启停纳入 dev 脚本与 README 运行手册。
- p8 §3.2 的 `persona_memory_embeddings` 表由 qdrant collection 取代：`{collection: persona_memory, payload: {workspaceId, targetRoleId, personaCommitId, blockKind, refId, contentHash, modelId}}`；Postgres 不存向量。
- 嵌入时机与增量规则不变（build save 时嵌新增 entry / content_hash 变更的 topic；ADR-019 生效后含 decision 条目）。
- trace 记录 query 原文、命中 refIds、相似度、本地模型 id；嵌入模型换版 = 全量重嵌 + trace 版本号递增（新旧语义不混版本纪律）。

## Addendum（2026-07-05 晚）：embedding 供应方改字节 Ark 端点

用户裁决：chat RAG 的 embedding 改用 **.env.local 已配置的字节 Ark 端点**（`EMBEDDING_*`，doubao-embedding-vision-251215，2026-07-05 实测健康）；本 ADR 原 Decision 第 2 条（本机本地模型 + 宿主机 sidecar）**撤销**——Evidence 节记录的两个实施缺口（无模型权重、无 serving 进程）随之消失，无需补齐。

- **Qdrant 半边维持**（用户同日二次确认）：docker-compose 新增 qdrant 服务与数据卷；`.env` 增 `QDRANT_URL`；Apple Silicon 宿主 sidecar 的运维考量不再适用。
- **Ark 嵌入端点的用途边界更新**：原"仅供 eval-harness E2 drift"扩展为"产品运行时（chat RAG）+ eval-harness 共用"；`.env.example` 的 "eval-harness only / NOT part of the product runtime chain" 注释须同批改写。
- **EmbeddingClient 提炼为新包 `packages/embedding`**（EmbeddingClient + qdrant 适配 + env 解析）：`packages/ai` 是零依赖纯注册表/提示词包，不容纳网络与 fs 客户端；磁盘缓存做成可注入策略——产品运行时不写 `eval/` 目录，eval-harness 注入其既有 `eval/cache/embeddings/` 缓存。
- 降级纪律（Decision 第 3 条）、向量不入 document hash（第 4 条）、增量嵌入规则、trace 版本纪律全部不变；嵌入粒度按 ADR-019 第二次修订统一为**条目级**（relationship entry / topic entry / decision record）。
- 实施定位：chat 执行计划 E4 阶段（`architecture/chat-module/product/chat-execution-master-prompt.md`）。
