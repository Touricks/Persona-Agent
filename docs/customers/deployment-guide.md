# PersonaMemory 部署与使用指南

本指南带你在一台机器上从零跑起 PersonaMemory，并完成一次完整的使用流程。

## 1. 环境要求

| 依赖 | 版本要求 | 说明 |
|---|---|---|
| Node.js | >= 22，< 26 | 运行 Web / API / Worker |
| pnpm | 9.15.4（>=9.15.4 <10） | 包管理器（仓库 `packageManager` 已固定） |
| Docker Desktop | 任意近期版本 | 运行数据库等依赖服务 |

另需一个**文本模型服务商的接入凭证**（endpoint 与 API key，兼容 Responses API，例如火山方舟 Ark）——这是分身提取记忆与生成回复的模型来源，没有它系统能启动，但无法执行构建与对话。

## 2. 三步启动

```bash
# ① 安装依赖
pnpm install

# ② 生成本地配置并按下文第 4 节填写
cp .env.example .env.local

# ③ 一键启动：拉起 Docker 服务、初始化存储、执行数据库迁移、启动 API/Web/Worker
pnpm local:dev:start
```

启动完成后访问 `http://127.0.0.1:3000`，注册一个账号即可使用。

## 3. Docker 会安装哪些服务

`pnpm local:dev:start` 会通过 docker compose 自动拉起以下四个服务（无需手动安装）：

| 服务 | 默认端口 | 用途 |
|---|---|---|
| PostgreSQL | 5433 | 产品数据的唯一持久存储（记忆画像、版本、会话、追溯记录） |
| Redis | 6380 | 后台任务队列的运行时传输 |
| MinIO | 9000（API）/ 9001（控制台） | 对象存储，存放导入的原始材料等文件 |
| Qdrant | 6333 | 向量索引，加速对话时的记忆检索（可重建缓存，不是数据真身） |

## 4. `.env.local` 配置

按三组理解：**开箱即用**（保持默认即可）、**必须配置**、**可选增强**。

### 4.1 开箱即用（保持 `.env.example` 默认值）

| 变量 | 说明 |
|---|---|
| `POSTGRES_USER/PASSWORD/DB/PORT`、`DATABASE_URL` | 本地 PostgreSQL 连接（默认端口 5433） |
| `REDIS_PORT`、`REDIS_URL` | 本地 Redis（默认端口 6380） |
| `MINIO_API_PORT/MINIO_CONSOLE_PORT`、`S3_*`、`ARTIFACT_STORE_DRIVER=minio` | 本地对象存储 |
| `QDRANT_URL` | 本地 Qdrant（默认 `http://127.0.0.1:6333`） |

> 默认凭证仅限本机开发使用，不要用于对外环境。

### 4.2 必须配置

| 变量 | 用途 |
|---|---|
| `TEXT_BASE_URL` | 文本模型服务地址（如 `https://ark.cn-beijing.volces.com/api/v3`） |
| `TEXT_ENDPOINT_ID` | 模型 endpoint id |
| `TEXT_API_KEY` | 服务商 API key |
| `AUTH_SESSION_JWT_SECRET` | 登录会话签名密钥。本机开发可留空（有内置默认值），**任何非本机环境必须显式设置** |

配置后运行 `pnpm local:provider:check` 验证模型服务可用（不会打印密钥）。

### 4.3 可选增强

| 变量 | 用途 |
|---|---|
| `EMBEDDING_BASE_URL / EMBEDDING_ENDPOINT_ID / EMBEDDING_API_KEY` | 向量化模型，用于对话时的语义记忆检索 |
| `PERSONA_CHAT_RAG=on` | 打开语义检索。默认 `off`；未配置向量模型时检索自动降级为普通模式，不会伪造结果 |
| `EVAL_HARNESS_SERVICE_TOKEN` | 仅内部评测工具使用，普通部署不需要 |

**注意：`.env.local` 含密钥，已被 git 忽略，切勿提交或外发。**

## 5. 启动后验证

```bash
curl -sS http://127.0.0.1:8787/api/system/health   # API 健康
curl -sS http://127.0.0.1:8787/api/system/ready    # 依赖就绪（数据库/队列/存储）
pnpm local:provider:check                          # 模型服务可用
```

浏览器打开 `http://127.0.0.1:3000` 能看到登录页即部署成功。

## 6. 使用走查（第一次完整体验）

1. **注册并登录**，进入工作台。
2. **创建工作区（Workspace）**：一个工作区对应一个建档项目。
3. **Import 导入对话**：上传对话记录文本（支持飞书群聊导出格式与标准 JSONL）。
4. **Roles 绑定说话人**：把材料里的每个说话人对应到角色，并标记谁是要建档的目标人物。
5. **Profile Build 构建画像**：系统提取五域记忆并归档合并，生成一个新的画像版本；页面可查看每一步进度。
6. **Profile Preview 查看画像**：浏览目标人物的五域记忆与历史版本，需要时可回滚。
7. **Persona Chat 对话**：选择目标人物开启会话，与分身对话。
8. **Trace 追溯**：查看任意一次构建或回复背后使用的记忆与判定过程（只读）。

## 7. 常用运维命令

| 命令 | 作用 | 数据影响 |
|---|---|---|
| `pnpm local:dev:start` | 完整启动（Docker + 迁移 + 三进程） | 无 |
| `pnpm local:test-user:start` | 同上，并自动创建一个测试工作区 | 新增测试数据 |
| `pnpm local:test:restart` | 只重启 API/Web/Worker 进程 | 无（保留全部数据） |
| `pnpm local:services:stop` | 停止仓库托管的三进程 | 无 |
| `pnpm local:integration:reset-start -- --yes` | **破坏性重置**：清空 Docker 数据卷后重建 | **删除全部本地数据**，仅限刻意重置时使用 |

运行日志在 `runtime/dev-logs/`，进程状态在 `runtime/dev-state/`。
