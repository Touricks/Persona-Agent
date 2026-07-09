---
type: fix
scope: personaBuild
layers: [worker, infra]
status: completed
date: 2026-07-04
---

# Issue：Profile Build 显示 "Build failed" —— provider（Ark Responses API）网络不可达，非代码缺陷

日期：2026-07-04
状态：**根因已确认，等待用户处理网络/代理环境**（无需代码修复；已登记一项顺带发现的可选诊断增强）
严重度：**高（当前完全阻塞）但非代码 bug**——测试账号 f36meng@gmail.com 在浏览器中进入 Profile Build 触发的两次真实构建（2026-07-04 02:58、03:03 UTC）均失败，`pnpm local:provider:check` 本身在本机复验时同样 100% 失败。
发现途径：用户浏览器截图报告 "Build failed"（本会话 Image #1）+ 数据库 `profile_build_runs`/`provider_traces` 直查 + 本机网络分层诊断（curl/dig/ifconfig）。

## 1. 现象

- 浏览器：进入 Profile Build 后横幅显示 "Build failed"（`apps/web/src/profile/ProfileBuildPage.tsx:859-862` 的固定文案，仅提示"打开 Trace 查看持久化详情"，不含具体原因）。
- 数据库最近两次构建：

| profile_build_run_id | status | result_summary.failureCode | created_at (UTC) |
|---|---|---|---|
| `...d9464e2c...` | failed | `WORKER_RETRYABLE_PROVIDER` | 2026-07-04 03:03:19 |
| `...ae4b9042...` | failed | `WORKER_RETRYABLE_PROVIDER` | 2026-07-04 02:58:37 |

- 两次构建的 `profile_build_steps` 均在 `extract_profile_patch` 步骤失败（`prepare_build` 成功，后续 `merge_profile_patch`/`save_persona_version`/`retention_cleanup`/`verify_candidate_signals`/`write_trace` 全部因上游失败级联标记 failed）。
- 对应 `provider_traces` 行：`provider_surface_id = profile.extract.signal.v1`，`parse_status = failed`，`rejection_reason = "fetch failed"`（每次构建下有 3 条，对应 BullMQ 3 次重试）。
- 上一次成功的 provider 调用记录在 **2026-07-03 14:18:24 UTC**（`profile.merge.patch.v1` 与 `profile.extract.signal.v1` 均为 `parsed`）；此后到 2026-07-04 02:58 之间约 12.5 小时无任何 provider 调用记录，02:58 起 100% 失败，直至本报告撰写时（03:1x UTC）仍未恢复。

## 2. 根因链（网络层，代码行为完全符合设计）

1. **重试与退避按设计工作**：`apps/worker/src/bullmq-task-client.ts:32-40` 配置 `attempts: 3` + 指数退避（1s 起）。两次失败构建各自产生 3 条 `parse_status=failed` 的 provider trace，时间间隔约 1.2s/2.3s，与退避配置吻合——BullMQ 层重试机制本身没有问题。
2. **错误分类按设计工作**：`apps/worker/src/errors.ts` 将 provider 调用异常分类为 `retryable_provider`；`apps/worker/src/worker-runtime.ts:147-150` `exhaustionFailureCode` 在 3 次重试耗尽后生成 `WORKER_RETRYABLE_PROVIDER` 并写入 `result_summary.failureCode`——这是"provider 不可达"这一真实状况的正确、诚实的映射，不是误判。
3. **"fetch failed" 的真实来源是本机网络路径，不是 provider 或应用代码**：
   - `pnpm local:provider:check`（`packages/local-dev`，纯粹的健康探针，未被本会话此前的 Phase 1/2 改动触碰）直接复现同样的 `fetch failed`，与是否经过 `@persona-memory/ai/client` 无关。
   - `curl -v https://ark.cn-beijing.volces.com/api/v3` 100% 复现失败，报 `LibreSSL SSL_connect: SSL_ERROR_SYSCALL`（TLS 握手阶段被重置），耗时约 0.2s（是主动重置，不是超时）。
   - 同时 `curl https://www.google.com`、`curl https://www.baidu.com` 均返回 200——**本机通用互联网连通性正常**，问题精确定位在到 `ark.cn-beijing.volces.com` 这一个域名/出口路径上。
   - `dig ark.cn-beijing.volces.com`（无论指定系统 DNS 223.5.5.5 还是公共 DNS 8.8.8.8）均解析到 `198.18.0.184`——该 IP 段（198.18.0.0/15）是常见的代理/VPN 工具"Fake-IP"透明劫持段；本机确实存在一个 `utun98` 接口，地址为 `198.18.0.1/30`，是典型的系统级代理/VPN 工具（如 Clash/Mihomo/Surge 等 TUN 模式）特征。
   - 本机出口公网 IP（`curl https://ifconfig.me`）为境外 IP 段，与国内云服务商（火山引擎 Ark）常见的"境外来源连接被 WAF/网络策略重置"现象一致。

**结论**：这是本机代理/VPN 工具对 `ark.cn-beijing.volces.com` 这一国内域名的路由异常（可能是分流规则把该域名错误地经由境外出口节点转发，导致火山引擎侧重置连接；也可能是代理隧道自身对该目标的转发链路故障），**不是本次或历史任何一次代码改动引入的回归**，两次失败构建之间没有任何代码变更。

## 3. 为什么不是代码问题（排除依据）

- `packages/ai/src/client/ark-responses-client.ts` 的请求构造、`packages/local-dev` 的健康探针、`apps/worker` 的重试/分类逻辑三者互相独立，但**全部**在同一时间窗口开始失败，且失败方式一致（`fetch failed` / TLS 重置），说明故障点在三者共同依赖的"本机到 provider 的网络路径"上，而非任一模块的逻辑。
- 2026-07-03 14:18 之前，同一套代码（含当日新上的 LLM merge 调用链）多次真实调用 provider 均成功（见 `provider_traces` 历史行，`profile.merge.patch.v1`/`profile.extract.signal.v1` 均 `parsed`）。
- `git log` 在 02:58 之前没有涉及 provider 调用路径的新提交/未提交改动（本会话此前的 Phase 1/2 工作均在故障窗口之前已验证通过）。

## 4. 顺带发现（诊断可见性缺口，登记为可选增强，非本次根因）

`provider_traces.rejection_reason` 已经忠实记录了 `"fetch failed"` 这类可读原因（数据库里可直接查到），但**前端从未渲染这个字段**：

- `apps/web/src/profile/ProfileBuildPage.tsx` 的 `ProviderTraceSummary` 组件（907-928 行）只统计 `total/parsed/rejected/failed` 四个计数 Chip，不展示任一具体 trace 的文本。
- `apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx` 同样只用 `detail.providerTraces` 做计数（271-284 行），从未按条渲染 `trace.rejectionReason`。
- 契约层（`packages/contracts/src/profile-build.ts:296-313` `providerTraceSchema`）本就包含 `rejectionReason` 字段并已经过 API 透传到前端类型——**数据全链路已经打通，只是没有 UI 消费它**。

后果：本次排障必须直连 Postgres 才能看到 `"fetch failed"` 这个关键字，普通用户/未来排障者在只用浏览器 Trace Console 的情况下完全看不到失败原因，只能看到 "1 failed" 的计数 Chip。

## 5. 修复计划

### 5.1 用户侧（必须，无法由本次会话直接代为执行——不可静默切到 mock，按项目 External Provider Gate 规则暂停 provider 相关实现工作）

1. 检查本机代理/VPN 工具（观察到的 TUN 接口为 `utun98`，地址 `198.18.0.1/30`，典型 Fake-IP 模式）的分流规则，为 `ark.cn-beijing.volces.com`（以及 `*.volces.com`）添加**直连**规则，或改走可正常访问境内服务的节点/出口，而不是当前被重置的境外出口。
2. 若代理工具本身没有问题，需确认当前代理节点的出口 IP 是否被火山引擎 Ark 侧策略拒绝（例如非中国大陆 IP 段被 WAF 重置），必要时更换到可正常访问 Ark 的出口节点，或在火山引擎控制台核实该 endpoint 的访问限制。
3. 恢复后先跑 `pnpm local:provider:check` 确认健康（预期输出健康探针成功，而非 `fetch failed`），再重新触发 Profile Build 复验。
4. 本次会话不会尝试修改代码去"绕过"或"重试更多次"这个网络故障——重试次数增加对一个持续性、非瞬时的连接重置没有意义，且会掩盖真实的网络问题。

### 5.2 代码侧可选增强（不阻塞、不属于本次根因修复，仅为下次同类故障缩短排障时间）

- 在 `TraceConsoleProfileBuildDetailView.tsx`（以及必要时 `ProfileBuildPage.tsx` 的 Provider Trace 卡片）为 `parseStatus` 为 `failed`/`rejected` 的每条 provider trace 渲染 `rejectionReason` 文本（复用契约里已有的字段，无需改 API/DB）。
- 评估是否需要在 `redacted_request`/`result_summary` 里额外标注"网络层错误"（`fetch failed`/`TypeError`）与"provider 返回业务错误"（HTTP 4xx/5xx）的区分标签，方便一眼判断是网络问题还是 provider 侧问题——当前两者都归为 `retryable_provider`，对重试策略而言是合理的（都应重试），但对人工排障不够直观。

此增强项未经用户确认前不会实施；如需要，将作为独立小改动提出（预计改动面：仅 `TraceConsoleProfileBuildDetailView.tsx` 一个组件 + 对应快照测试，不涉及契约/DB/worker）。

## 6. 复验计划（网络恢复后）

1. `pnpm local:provider:check` 恢复健康。
2. 浏览器重跑一次 Import → Profile Build，确认 `extract_profile_patch` 步骤 `parse_status = parsed`，run 状态为 `completed` 或 `completed_no_delta`（视候选内容而定），不再是 `failed`。
3. 确认 `provider_traces` 新记录 `parse_status = parsed` 且无 `rejection_reason`。
4. 若用户希望实施 §5.2 的诊断可见性增强，另起改动并跑 `pnpm typecheck && pnpm test && pnpm lint && git diff --check`。

## 7. 相关文件

- `apps/web/src/profile/ProfileBuildPage.tsx:859-862,907-928`
- `apps/web/src/trace/TraceConsoleProfileBuildDetailView.tsx:271-284`
- `packages/contracts/src/profile-build.ts:296-313`
- `apps/worker/src/bullmq-task-client.ts:32-40`
- `apps/worker/src/worker-runtime.ts:94-150`
- `apps/worker/src/errors.ts`
- `packages/local-dev`（`provider:check` 健康探针）
- 数据库证据：`profile_build_runs`（`...d9464e2c...`、`...ae4b9042...`）、`provider_traces`（`provider_trace_1099ce16-e6a0-4645-9c53-a53b0f22bb8c` 等）
