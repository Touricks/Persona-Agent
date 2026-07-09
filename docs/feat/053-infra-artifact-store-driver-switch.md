---
type: feat
scope: infra
layers: [infra]
status: completed
date: 2026-07-06
---

# 053 — ArtifactStore 后端开关 + 启动自愈 bucket，移除 minio-init

日期：2026-07-06
分支：0702_v10_s3

## 背景与目标

`minio-init` 是 docker-compose 里的一次性容器，唯一职责是在本地 MinIO 起来后创建应用所需的 bucket（`mc mb --ignore-existing`）。应用代码此前**没有**任何建 bucket 逻辑，冷启动 / `docker compose down -v` 之后必须依赖该 init 容器，导致：

1. 部署时该 init 步骤"带还是不带"没有干净答案（本地便利件，生产接真实 S3 时不该 ship）。
2. 后端选择是隐式的（`hasAnyS3Setting`：只要有任意 `S3_*` 就走 S3），而 `.env` 里已有的 `ARTIFACT_STORE_DRIVER=minio` 是**死变量**（代码从未读取）。

目标：应用启动时自愈 bucket，彻底删除 minio-init；用已存在的 `ARTIFACT_STORE_DRIVER` 作为显式后端开关，支持 `.env.local` 切换本地/S3。

## 改动清单与落点

- `packages/object-store/src/s3-artifact-store.ts`
  - 新增 `ensureBucket()`：HeadBucket → 缺失则 CreateBucket，幂等；镜像 `packages/embedding` 的 `ensureCollection` 范式。
  - 新增错误判别 helper `isBucketMissingError`（404/NotFound/NoSuchBucket）与 `isBucketAlreadyOwnedError`（BucketAlreadyOwnedByYou/BucketAlreadyExists，处理并发建桶竞态）。
  - import 追加 `HeadBucketCommand`、`CreateBucketCommand`（同 `@aws-sdk/client-s3`，**零新增依赖**）。
- `packages/object-store/src/types.ts`：`ArtifactStore` 接口新增可选 `ensureBucket?()`；导出 `ArtifactStoreDriver` 类型。
- `packages/object-store/src/config.ts`：新增 `resolveArtifactStoreDriver(env)`——`local` → local；`minio|s3` → s3；未设置回退到旧的 `S3_*`-presence 检测；非法值抛 `ArtifactConfigError`。
- `apps/api/src/runtime-services.ts`：`createRuntimeArtifactStore` 改用 `resolveArtifactStoreDriver`，删除 `hasAnyS3Setting`/`s3ConfigKeys`；`ApiRuntimeServices` 暴露 `artifactStore` 供上层 await。
- `apps/api/src/server.ts`：`createRuntimeApiApp` 中在 `createApiApp` 之前 `await runtimeServices.artifactStore.ensureBucket?.()`（fail-loud：抛错则不 listen）。
- `docker-compose.yml`：删除整个 `minio-init` 服务（含 `setup` profile）。
- `packages/local-dev/src/local-dev.ts`：`startDockerDependencies` 移除 `docker compose --profile setup up minio-init` 调用。
- `.env.example`：为 `ARTIFACT_STORE_DRIVER` 补注释（`local | minio | s3` 语义）。`.env.local` 已含该变量（`minio`），无需改。
- 文档：更新 `packages/object-store/README.md`、`apps/api/README.md`、`packages/web`/`apps/web` 与 `packages/local-dev/README.md` 中关于 minio-init / bucket 初始化的描述。
- 测试：`object-store.test.ts` S3 往返用例改为先 `await store.ensureBucket()`（自足化）；新增 `resolveArtifactStoreDriver` 三组单测（显式值 / 回退 / 非法值）。

## 关键设计点

- **仅 API 接入**：worker 不使用 object-store，唯一 S3 实例化点是 `runtime-services.ts`。
- **生产 CreateBucket 权限**：HeadBucket-first 天然规避——bucket 已存在时只读，正常生产路径不需要 CreateBucket 权限；仅桶真缺失时才尝试创建。
- **不复刻 `mc anonymous set none`**：MinIO 新建 bucket 默认私有，CreateBucket 已复刻最终状态，避免多要 PutBucketPolicy 权限。
- **向后兼容**：`ARTIFACT_STORE_DRIVER` 未设置时保留旧隐式行为，不破坏未设该变量的环境。

## 验证证据

- `pnpm typecheck`：通过。
- `pnpm lint`（eslint `--max-warnings=0`）：通过。
- `pnpm test`：**68 文件 / 600 用例全通过**（含 `runtime source import route uses real DB and ArtifactStore dependencies` 真实 DB+ArtifactStore 写路径，以及新增 driver 单测）。
- `pnpm --filter @persona-memory/object-store object-store:check`：8/8 通过（对真实 MinIO 往返，含 ensureBucket）。
- **CreateBucket 路径实测**（非破坏性，throwaway bucket）：新桶不存在 → ensureBucket 后存在（CreateBucket 分支 OK）→ 再次 ensureBucket 幂等（HeadBucket-exists 分支）→ 清理删除。未触碰用户真实数据桶。
- **真实运行时启动实测**：以新代码在隔离端口 8799 启动 API（不影响 8787 运行栈），`/api/system/ready` 返回 `status: ready`，artifact 检查项为 `s3-artifact-store`——证明 `ARTIFACT_STORE_DRIVER=minio` 开关解析为 S3、且启动前 `await ensureBucket()` 未阻断/未崩溃即进入 listen。验证后已停 8799，8787 用户栈完好。
- `git diff --check`：干净。
- `rg TODO/FIXME/stub/mock`（实现文件）：仅命中两处既有无关注释（E5 summarizer boundary / "no silent mock fallback"）。

## 浏览器 UX 说明

本切片为基础设施改动（bucket provisioning + 后端开关），**未改动任何 web 路由处理器或 UI 行为**；artifact 写路径由 object-store 集成测试 + 上述真实 DB import 路由集成用例 + 隔离端口 API 启动（s3-artifact-store ready）共同覆盖。故未额外跑浏览器 Import 点击流；如需 UI 级回归，可按 `apps/web/README.md` 手动流执行。

## 影响与后续

- 部署侧：不再需要 ship 任何 bucket 初始化容器/步骤；应用自身保证。生产可通过 `ARTIFACT_STORE_DRIVER` 或既有 IaC 建桶（配合 HeadBucket-first）无缝工作。
- 若未来需要"缺桶仅告警不阻断启动"，可在 `ensureBucket` 的 CreateBucket catch 分支加环境判定，届时再议。
