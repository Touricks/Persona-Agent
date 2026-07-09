---
type: feat
scope: transfer
layers: [docs]
status: completed
date: 2026-07-07
---

# Transfer 模块后端设计 v1

Status: 设计定稿（2026-07-07 grill 轮 Q1–Q10 全裁决），待实现
Depends On: `docs/core/product/PRD_transfer_v1.md`、ADR-020（含 2026-07-07 Addendum）、ADR-018/019
Scope: Fastify API、契约、持久化迁移、导入事务、embedding 异步回填链。前端 UI 设计不在本文档（另由 UI 侧文档承载）。

## 0. 现状锚点（探查确认，2026-07-07）

| 事实 | 位置 |
|---|---|
| PersonaDocument v12 五域 schema；三增长域中**仅 relationship 含工作区相对 id**（`counterpartRoleId`），topic 键为纯文本 `normalizedTopic`，decision 为扁平 append 列表无键 | `packages/contracts/src/persona-document.ts`（decision :50-65 / relationship :76-107 / topic :111-128） |
| `buildPersonaDocumentHash` = `sha256(stableStringify({workspaceId, targetRoleId, 五域}))`，排除 commit id 与时间戳 | `packages/db/src/profile-build-repository.ts:2331-2345` |
| `personaDocumentVersion = "persona-document.v12"` | `packages/contracts/src/persona-document.ts:16` |
| commit 表已有 `source_manifest_hash text NOT NULL` + `source_manifest jsonb`；trigger 为裸 text 列，枚举只在契约层（当前单值 `conversation_profile_merge`） | `packages/db/src/schema.ts:311-331`、`packages/contracts/src/core.ts:34` |
| `workspace_roles` 有 `(workspace_id, display_name)` 唯一索引、`role_metadata jsonb`、`identity_kind`（user_self 每工作区唯一部分索引） | `packages/db/src/schema.ts:47`、`packages/db/src/role-repository.ts` |
| profileClass 不可变由两层夹死：update 契约无该字段（strict）、仓库 UPDATE 只写 display_name/note | `packages/contracts/src/source-role.ts:286`、`packages/db/src/role-repository.ts:221` |
| embedding：Byte Ark 端点（`EMBEDDING_*` env），条目级粒度，单集合 `persona_memory`，点 id = `sha256(personaCommitId+refId)` 幂等；**今日不走 outbox**，在 profile-merge worker 内联同步调用；队列枚举无 embedding job | `packages/embedding/`、`apps/worker/src/persona-embedding-indexer.ts`、`apps/worker/src/profile-merge-service.ts:200-231`、`packages/contracts/src/queue.ts` |
| 可复用重建路径：`indexCommit()` 自包含幂等；backfill CLI 从 DB 读 head 文档重建 | `apps/worker/src/persona-embedding-backfill.ts` |
| 路由惯例：一模块一文件 + `registerZodRoute` + `ApiError` 类型化信封；**代码库零 multipart 依赖**（源导入 = 前端读文件后 JSON `rawText` 上传）；Fastify 默认 bodyLimit 1MB | `apps/api/src/routes/`、`apps/api/src/zod-route.ts`、`apps/api/src/errors.ts` |

## 1. API 路由（4 条，注册于 `apps/api/src/routes/transfer.ts`）

| 路由 | 守卫 | 语义 |
|---|---|---|
| `GET /api/workspaces/:workspaceId/transfer/export`（query `roleId?`） | workspace | 无 roleId=工作区包（kind=workspace），有=单人包（kind=person）。同步纯读，返回**纯 JSON 包体**（无 Content-Disposition）；文件化在前端 Blob 落盘，文件名 `{slug}-{YYYYMMDD}.persona-transfer.json`（slug 清洗对齐 `sanitizeFilename` 前端等价实现） |
| `POST /api/workspaces/import` | **仅用户**（`resolveAuthenticatedUserId`，与 `POST /api/workspaces` 同构，不套 workspace 守卫） | 工作区包导入为新工作区，单阶段（天然无冲突）。请求含 `fileContent` + `workspaceName`（前端本地解析包预填、可改）。URL 挂 workspaces 族（静态段优先于 `:workspaceId`，无路由冲突），代码归 transfer 模块 |
| `POST /api/workspaces/:workspaceId/transfer/import-plan` | workspace | 单人导入分析：**只读零落库**。全量 zod 校验 + manifest 比对 + provenance/同名分析，返回 plan（§3.3） |
| `POST /api/workspaces/:workspaceId/transfer/import` | workspace | 单人导入执行：携 `fileContent` + 决策字段**全量重验**后单事务写入。升格确认不设独立路由——是本请求体的决策字段 |

- 两条 import 路由设**路由级 `bodyLimit` 20MB**；超限映射类型化 `file_too_large`（不裸抛 413）。前端读文件时做同值预检。
- 服务层：`apps/api/src/transfer-service.ts`（依赖注入，同现有 `*-service.ts` 惯例）。
- OpenAPI 经 `registerZodRoute` 自动进 `/openapi.json`。

## 2. 契约（新建 `packages/contracts/src/transfer.ts`）

### 2.1 常量与包格式

```ts
export const transferFormatVersion = "persona-transfer.v1";
```

包顶层（全部 strictContractObject）：

```
{ formatVersion, personaSchemaVersion,      // 必须 === personaDocumentVersion，否则 schema_version_mismatch
  kind: "workspace" | "person",
  manifest: { packageHash, documents: [{ roleId, documentHash }] },   // 按 roleId 排序
  roles: [{ id, displayName, profileClass, identityKind?, origin }], // 完整角色目录（workspace 包含裸角色；person 包含主角色+被引用 counterpart 目录）
  documents: [{ roleId, document: PersonaDocument }] }                // 有 active 文档的角色
```

- **包级 hash** = `sha256(stableStringify({formatVersion, personaSchemaVersion, kind, roles, documents:[{roleId, documentHash}]}))`，按 roleId 排序。锁"角色目录+逐文档 hash 清单"，正文由逐文档 hash 锁，不重复。
- **origin 粘性**：导出时 `origin = 已存 origin ?? {workspaceId: 当前, roleId: 当前}`。

### 2.2 错误码（PRD §3 全集 + 落点）

`schema_version_mismatch`、`invalid_transfer_file`（JSON 解析失败/zod 严格校验失败）、`document_hash_mismatch`、`role_name_conflict`、`person_already_exists`（origin 命中已有 target）、`file_too_large`。全部走 `ApiError` 信封（`errors.ts` 惯例）。

### 2.3 plan 响应（单人）

```
{ person: { displayName, wasUserSelf: boolean,          // user_self 包 → 前端提示"原工作区导出者本人"并引导改名
    resolution:
      | { kind: "create" }                              // 无冲突：预填包内名可改
      | { kind: "name_conflict" }                       // 同名已有角色：强制改名（升格作为显式选项仅当同名者为 context，见 PRD 决议 #10）
      | { kind: "upgrade_suggested", roleId }           // origin 命中已有 context → 默认建议升格
      | { kind: "blocked_person_already_exists" } },    // origin 命中已有 target → merge 场景，阻断
  counterparts: [{ packageRoleId, displayName, origin,
    resolution:
      | { kind: "auto_create" }                         // 无冲突，静默建 context
      | { kind: "origin_match", existingRoleId }        // origin 命中 → 静默复用，免确认（审阅列表只读展示"已自动接通"）
      | { kind: "name_conflict", suggestedBindRoleId } }] }  // 同名 → 用户决策
```

### 2.4 execute 请求（单人）

```
{ fileContent: string,
  personDecision: { kind: "create", displayName } | { kind: "upgrade", roleId },
  counterpartDecisions: [                               // 仅 name_conflict 项，必须逐项显式
    { packageRoleId, action: "bind_existing", existingRoleId }
  | { packageRoleId, action: "create_renamed", newName } ] }
```

- execute 全量重跑 plan 分析；冲突集合与决策集合不匹配（新冲突无决策 / 决策引用已消失角色）→ **409 + 最新 plan 载荷**，前端原地重渲染补决策。后端不做"缺省即绑定"的隐式补全——前端 radio 默认选中"绑定"是纯 UX。
- `create_renamed` 新名再撞唯一索引 → `role_name_conflict` 内联报错。
- 改名/命名均复用现有具名表单组件，符合"自由文本仅限 chatting"政策，无需 logs.md 例外。

### 2.5 导入成功响应契约（两条路由都要定义，zod strict）

共同字段：`embeddingIndexing: "queued" | "unavailable"`——事务提交时已知是否插入 outbox 行，零额外成本；`unavailable` = EMBEDDING env 缺失未入队。前端结果步静态渲染、不轮询（前端裁决 #8）。

**`POST /api/workspaces/import`（工作区导入）响应：**

```
{ workspaceId, workspaceName,
  roles: [{ roleId, displayName, profileClass, identityKind, hasDocument }],  // 全角色注册表落地结果
  commitIds: string[],                    // 每个有文档角色一条 memory_import commit
  embeddingIndexing: "queued" | "unavailable" }
```

**`POST .../transfer/import`（单人导入）响应：**

```
{ personRoleId,                            // 主人物落地角色（create 新 id / upgrade 复用原 roleId）
  personAction: "created" | "upgraded",
  commitId,                                // memory_import commit #1
  counterparts: [{ packageRoleId, roleId, outcome: "created" | "reused_origin" | "bound_existing" | "created_renamed" }],
  embeddingIndexing: "queued" | "unavailable" }
```

- 409 replan 响应（决策集合不匹配）：`{ error: {...} }` 信封之外附最新 plan 载荷（信封 `issues` 或专用字段，实现时定；前端步 2 原地重渲染——见前端 §2 推导决策）。

## 3. 导入执行语义

### 3.1 hash 校验与 id 重映射时序（不可调换）

1. `JSON.parse` + zod 严格校验（失败 → `invalid_transfer_file`）；`personaSchemaVersion` 比对（→ `schema_version_mismatch`）。
2. **对包内原文**（旧 workspaceId/targetRoleId/counterpartRoleId）逐文档重算 `buildPersonaDocumentHash` 比对 manifest，再验包级 hash（→ `document_hash_mismatch`）。
3. 全量 id 重映射：按角色目录建 旧id→新id 映射；文档内需重写的**仅** `workspaceId`、`targetRoleId`、`relationshipMemories[].counterpartRoleId`（v12 中 topic/decision 域无工作区相对 id）。`sourceDocumentIds`、evidence id（`src{N}:{sourceMessageId}`）为不可验证 provenance，**原样保留不重写**。
4. 落库时重算新 hash 存 `profile_document_hash`——**必然 ≠ manifest hash，此为正确语义**（manifest 见证导出时刻对象，落库 hash 见证本工作区对象）。勾稽链：commit `source_manifest` jsonb 存 `{kind:"transfer_import", formatVersion, packageManifestHash, origin, exportedDocumentHash}`；`source_manifest_hash` 列 = packageManifestHash。
5. `persona_commits_workspace_role_hash_idx` 天然兼容：新 hash 含新 workspaceId/targetRoleId，同包多次导入不同角色/工作区不冲突。

### 3.2 单事务边界（单人导入）

一个 DB 事务内顺序执行，失败全回滚，无中间态：

角色写入（新建 / `upgradeRoleClassToTarget` 升格 / counterpart 落地或复用，含 origin 持久化）→ `memory_import` commit #1 → persona_documents → persona_heads → profile blocks（确定性重建，零 LLM）→ outbox 行（embedding job）。

工作区导入同理放大：创建工作区 → 全角色注册表 → 每个有文档角色一条 `memory_import` commit + 文档 + head + blocks + **每角色一行 outbox**（共享同一 packageManifestHash）。

### 3.3 身份与升格

- **user_self**：工作区导入原样保留 `identity_kind='user_self'`；单人导入**一律落 `imported`**（无条件——user_self 是"工作区操作者"席位标记，不随人物迁移；跨账号导入他人 user_self 时其目的为学习该人物，plan 的 `wasUserSelf` 标记引导改名）。单人路径永不触发 `workspace_roles_user_self_unique_idx` 冲突。
- **升格**：`RoleRepository.upgradeRoleClassToTarget(workspaceId, roleId)` —— `UPDATE ... SET profile_class='target' WHERE workspace_id=$1 AND id=$2 AND profile_class='context'`，影响行数 0 抛类型化错误（并发保护顺带解决）。仅 transfer-service 事务内调用；`updateWorkspaceRoleRequestSchema` 与公开 role API 零改动，"仅 Transfer 触发"由调用拓扑保证、方向单一性由 SQL 谓词保证。

## 4. 持久化变更（迁移清单）

| 变更 | 内容 |
|---|---|
| 迁移 000N | `workspace_roles` 加 `origin_workspace_id text NULL`、`origin_role_id text NULL`；部分索引 `(workspace_id, origin_workspace_id, origin_role_id) WHERE origin_workspace_id IS NOT NULL`。本地原生角色恒 NULL 不回填（"是否导入而来"从 NULL 性直读） |
| 契约 | `personaVersionTriggerSchema`（`core.ts:34`）扩为 `["conversation_profile_merge", "memory_import"]`；检查按 trigger 过滤/断言的读模型与测试（`profile-build-repository.ts:3687`、`trace-console-repository.ts:1208`） |
| commit 表 | **零迁移**（`source_manifest_hash`/`source_manifest` 列已存在，trigger 为裸 text） |
| 契约宽度门 | origin 两列进 role 读模型契约；`docs/core/contracts/screen-to-contract-matrix.md` 若涉 Roles 屏需同步 |
| home-summary 读模型 | 见 §4.1——`transferExport`/`transferImport` 两个 module key 的 readiness 与 primaryCount 查询（真实后端工作，勿漏） |

### 4.1 home-summary 读模型连动（接住前端裁决 §1#2/#3）

- 契约：`workspaceHomeModuleKeySchema` / `workspaceHomeActivityKeySchema`（`packages/contracts/src/source-role.ts:93` 一带，strict enum）新增 `transferExport`、`transferImport`。
- **transferExport 卡**：readiness = 工作区内 ≥1 角色有 active PersonaDocument（`persona_heads.active_commit_id IS NOT NULL` 存在性查询）；`primaryCount` = 有 active 文档的角色数（同一查询 count）。
- **transferImport 卡**：恒 ready；`primaryCount` = 经导入落地的角色数 = **commit 链以 `memory_import` 开链**的 distinct 角色数（`persona_version_commits WHERE trigger='memory_import' AND commit_number=1` 按 target_role_id 去重计数）。
- 落点：home-summary 读模型（`home-summary` 查询所在 repository）加两段查询；shell read-model 与 `moduleVisuals` 为前端侧连动（见前端 §1#2/#3、§2 图标裁决）。

## 5. Embedding 异步回填链（仅 Transfer，merge 内联路径本轮不动）

- `packages/contracts/src/queue.ts`：新队列 `persona-embedding` + job `index_persona_embeddings`，payload `{workspaceId, targetRoleId, personaCommitId}`。
- 入队：导入事务内插 outbox 行（outbox 模式本义：核心写与入队同事务，杜绝"导入成功但任务丢失"）。`outbox-repository.ts` 的 `insertPendingForTest` 提升为正式事务内 helper（其注释本已预告 "future API transaction helpers"）。
- worker handler：按 commitId 从 DB 加载文档（复用 `persona-embedding-backfill.ts` 加载逻辑）→ 既有 `indexCommit()`。点 id = `sha256(personaCommitId+refId)` 确定性 → 重试幂等。
- 降级：`EMBEDDING_*` env 缺失时导入照常成功（indexer 本就 optional 注入）；outbox 30s 退避重试至 `failed_final`；兜底 = backfill CLI 手动重建。UI 文案"导入后短时间内记忆检索可能未预热"覆盖此窗口。
- 接受的不对称：build=内联同步、import=outbox 异步，双触发形态共用同一 `indexCommit()`；统一迁移为后续独立任务。

## 6. 实现时验证清单（非决策项）

1. profile blocks 确定性重建函数可从 merge 路径外调用（现居 `profile-build-repository.ts`，含 block hash `sha256(documentHash:section:content)` 纪律）——若耦合则抽到可共享位置。
2. profileClass 消费点审计（ADR-020 Consequences 点名四处）：speaker binding `expectedClass` 读实时 class 非缓存；Roles UI 分类无客户端缓存粘旧；`normalizeBindingAction` 对"曾 context 现 target"无历史假设；persona agent 卡片 eligibility 实时查 head+class。
3. External Provider Gate：embedding 链验收前健康检查 `EMBEDDING_*` + `QDRANT_URL`（最小请求）。

## 7. 测试与验收（对齐 PRD §7 / ADR-020 Acceptance Evidence；成本约束见本目录 `CLAUDE.md`）

**数据面统一绑定 `fixtures/chat-acceptance/`**（单源 `1607-chapter1-feishu.txt` + 双 target「博士」/少女），复用按 chat 成本纪律已构建的验收工作区，Transfer 侧不为导出重新 build；坏包由好包程序化篡改生成，不落静态夹具（导出包含构建期新 id，静态好包无法跨构建复用）。

- **契约测试（零 provider）**：hash 失配、版本失配、同名阻断、merge 阻断（`person_already_exists`）、决策集合不匹配 409 + replan 载荷、`file_too_large`、kind 错位、升格并发（行数 0 路径）。
- **Postman（零 provider）**：复制 `docs/logs/postman/root.json` → `docs/logs/postman/version/{YYYYMMDDHHmm}-transfer.json`，覆盖 4 条路由成功路径 + §2.2 全部类型化错误信封；变量泛化（`baseUrl`/`workspaceId`/roleId 等），零密钥。
- **Playwright 三链路**（成本账与前置条件详见 `CLAUDE.md` 三链成本账；①③零 LLM 先跑，②唯一消耗链最后跑）：
  ① 导出验收工作区→导入为新工作区→角色注册表/快照/origin 结构比对；
  ② 导出「博士」→导入另一工作区→源导入（同一单源）+RoleBinding `bind_existing`→build 追加 `conversation_profile_merge`（1 次构建）→chat 冒烟（≤2 轮）；
  ③ 导入「博士」→少女成 context→导入少女包→升格→关系记忆同 roleId 接通（Preview 断名恢复断言，不跑 chat）。
- **嵌入断言**：只验响应 `embeddingIndexing` 静态值与 outbox 行存在性，不轮询不等预热（召回质量归 chat/eval 轨道）。
- 常规门：`pnpm typecheck` / `pnpm test` / `pnpm lint` / `git diff --check`；实现文件 rg 扫 TODO/FIXME/stub/mock。
