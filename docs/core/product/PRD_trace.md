# Trace 产品需求：Workspace 模型调用可观测台

Status: Accepted and implemented; S6 Browser acceptance complete
Owner: Product maintainers
Last Updated: 2026-07-13
Applies To: Every workspace-owned provider/model request attempt and its Trace UI
Depends On: `docs/core/product/PRD_general.md`, `docs/core/decisions/ADR-007-trace-console-read-only.md`
Implemented By: 101 workspace model-call observability and canonical-v1 baseline
Decision State: Accepted

## 1. 定位与用户价值

Trace 是 workspace owner 的**只读模型交互观测台**。它让用户回看模型实际收到的有效输入、模型实际返回的输出，以及调用的开始时间、耗时、token 和实际推理参数，从而在迭代 prompt 后能依据真实行为比较结果。

它不是工作流审计总览、运维面板、prompt 编辑器或控制台。一个事件代表一次 provider request/response attempt；重试与失败均是独立事件。主时间坐标是请求发出前的 `startedAt`，而不是数据库写入或完成时间。

适用范围是代表某一 workspace 发出的所有注册 provider/model 调用，包括 Persona Chat 检索轮次与最终回复、Profile Build extraction/merge、会话摘要以及后续新增的已注册 surface。没有 workspace 的 capability probe、startup/provider health、embedding/Qdrant、纯 deterministic 工具和队列生命周期不属于 Trace timeline。

## 2. 范围与信息边界

### 2.1 Trace 中必须可见的模型事实

| 区域 | 必须显示或可查看的事实 |
| --- | --- |
| Timeline 行 | 请求开始时间、model/provider surface、prompt 版本与 experiment arm、成功/失败、耗时、token total（未报告时明确显示“未报告”）。 |
| Detail header | model/surface、`promptTemplateId`、`promptVersion`、`contentHash`、`experimentArm`、开始/完成时间、状态、耗时、token 摘要、实际 reasoning/thinking/max-output 参数。 |
| Input | 本次实际发送的 instructions/system prompt、messages 或 structured input、工具声明/schema，以及 runtime/model 参数。 |
| Output | 模型文本或结构化输出、模型发出的 tool calls、provider result、usage；失败时显示可用 input 与已净化 error，绝不编造 output。 |
| 完整性 | capture 状态、校验/版本信息以及明确的 size-limit、retention 或 snapshot-availability 失败原因。 |

Tool declaration 属于 Input；模型发出的 tool call 属于 Output。只有 tool call 而没有文字输出时，tool call 是有效输出，不能渲染为“空回复”。Timeline 不展示 prompt 正文、用户正文、persona 名称、业务执行进度或原始输出；这些敏感内容仅能在已授权的 detail 中查看。

### 2.2 不属于 Trace 的内容

Trace 首页、过滤器、指标和 detail 不得混入 Source Import、speaker binding、candidate/verification、Profile Build 流程状态、merge/version/head、Chat 业务状态、queue/worker 或 generic issue。

若仍需面向用户展示这类业务/运维事实，必须由一个独立、另行立项的 Workspace Operations/Audit 信息架构承接（建议未来路由 `/workspaces/:workspaceId/operations`）。它不能成为 Trace 的 fallback、默认链接、卡片或过滤项。

当前 Profile Build 与 Persona Chat 页面若把 legacy Trace read model 作为业务辅助数据，必须在删除 legacy Trace route/reader 前迁移到各自专用的业务 read path。新 Trace 不承接这类读需求，也不得为了暂时兼容而返回 workflow、queue、chat-status 或 audit DTO；这是 clean-cutover 的排序前置，而不是保留旧 Trace 的理由。

## 3. 访问与敏感数据规则

现有 authenticated workspace-ownership 检查足以授权读取该 workspace 的有效 input/output；不新增 owner/debug capability。prompt、persona supply、用户输入、检索记忆和模型输出属于 workspace owner 可查看的敏感调试数据，而不是公开摘要。

服务端必须在 capture 前、以及每次 API 返回前再次执行 secret redaction。下列内容永远不得进入可读 Trace：API key、`Authorization`/`Cookie`、provider credential、connection string、环境变量/环境 dump 与其他 secret-shaped 字段。前端隐藏或 CSS 掩码不构成安全措施；浏览器也永不获得 MinIO endpoint、object key 或凭证。

detail 页面在 Input/Output 之前固定显示双语敏感数据提示。无认证、跨 workspace、缺失 call id 或网络失败必须返回类型化的无数据/不可用状态，不能留下任何含模型内容的 DOM 或客户端缓存回显。

## 4. 数据产品契约与干净切换

用户指定的 workspace 级可读工件是：

```text
${workspaceId}/trace/events.json
```

每个仍被保留的 event 必须在该对象内**直接包含完整、服务端脱敏后的 logical record**：输入、输出（或 sanitized error）、时间、状态、usage、参数和 prompt identity。metadata 加 payload reference、旧业务表 join、前端重组或仅依赖 per-call object 均不是有效的产品记录。per-call immutable object 可以作为恢复/校验副本，但永远不能替代 `events.json` 内的完整事件。

101 是干净切换：新 Trace 的列表、cursor 与 availability 只读取新的 `workspace_model_call_events` metadata；detail 只读取 complete canonical `events.json` record。它绝不读取或 backfill legacy `persona_chat_model_call_refs`、`provider_traces`、artifact 或旧 API。旧 chat/profile-build 嵌套路由、UI/API reader、writer、redirect 和 legacy data fallback 均不保留。删除前必须先解除 Profile Build/Persona Chat 等业务页面对旧 Trace read model 的辅助依赖并接到专用业务 read path。是否物理删除旧表/工件由后续 consumer scan 决定；在那以前，它们只能是惰性历史，绝不构成第二个新 Trace 数据源。

超出认可大小的事件必须显示 `capture_size_limit_exceeded` 与已测大小/限制，并明确没有保存完整 input/output；不得截断后假装完整。retention 过期必须展示不可用时间范围、数量和原因，不能伪装为空列表或完整历史。每个列表响应都带 workspace 级 retention aggregate（reason/range/count）；即使当前 snapshot 是 `current`，该 aggregate 仍告知用户已过期的历史范围，且不保存或暴露过期 model-call ID。

## 5. 路由与核心交互

| Canonical route | 产品目的 |
| --- | --- |
| `/workspaces/:workspaceId/trace` | 唯一 Trace landing page；按 `startedAt` 倒序的 workspace model-call timeline。 |
| `/workspaces/:workspaceId/trace/model-calls/:modelCallId` | 一个模型调用的稳定、可分享（在同一 workspace 授权内）detail 地址。 |

Timeline 只允许时间范围、status、model identifier、model surface/kind 过滤；分页可按 cursor 载入，但必须保持完整排序并显式说明更早项目尚未载入。点击整行进入 canonical detail URL，不能用会丢失地址的 modal-only/drawer-only 选择态代替。

Detail 由 above-the-fold metadata、敏感数据提示、Input、Output 和紧凑的 capture/provider strip 组成。Input 的 Instructions、Messages/structured input、Tools/runtime parameters，以及 Output 的 Model response、model-emitted tool calls、provider result、usage 各自可展开/折叠；折叠仅影响对应 pane，保持 `aria-expanded` 与正确的焦点顺序。Trace 不提供编辑 prompt、replay/retry、写入、手工 DTO、下载或批量导出控制。

如一个 new-schema metadata 仍存在而 canonical snapshot 缺失、不匹配或尚未包含该 record，detail 显示类型化不可用原因且绝不渲染 input/output；服务端不回退到 recovery object、outbox 或 legacy Trace。若 cleanup 已删除 metadata，URL 中的 ID 与任意未知 ID 无从区分：页面获得的是 404 与 workspace 级 retention context，而不是“这个具体 ID 已过期”的断言。只有 metadata 仍存在且其已知时间落在 retention 条件内，才可对该 detail 显示 `retention_expired`。

## 6. Prompt baseline 与实验身份

当前每个注册 provider prompt surface 的有效内容已在 098 与 099 各自取得已接受的真实 provider completion evidence 后，冻结为 byte-equivalent 的 canonical `v1` baseline。该重置只改变 lineage，没有改变有效 prompt 内容、工具面、模型参数、supply layout 或 response-schema 行为；非当前 prompt source 已物理移除。

每次模型调用都必须记录并显示 `promptTemplateId`、`promptVersion`、`contentHash`、`experimentArm`。没有实验分配时 arm 固定为 `baseline`；后续实验只能从 immutable `v2+` 开始。Trace 在 timeline 以紧凑 version/arm chips 呈现，在 detail 展示完整 identity/hash。

101 不实现 A/B assignment、流量分配、实验管理界面、prompt editor、diff/replay 或 prompt export。任何 runtime 的 contract/supply/schema 行为都不得继续由 `promptVersion` 字符串暗中分支；版本重置前必须将这些行为身份分离并保持 v1 行为不变。

## 7. 视觉、响应式与状态验收

视觉意图延续 PersonaMemory Observatory 的暗海军蓝/星场 shell、低对比圆角面板、克制的 cyan/purple emphasis 与紧凑 chips；`docs/reference/UI_design/project/PersonaMemory Observatory.dc.html` 仅是壳层与质感参考。该原型中混合业务 timeline 和右侧抽屉的 Trace 内容已被本 PRD 明确取代，不能作为功能或信息架构依据。

目前没有可作为最终实现逐像素比对的 Browser reference。因此下列量化口径和禁止模式是 reviewer 的直接验收依据：

| 视口/区域 | 必须满足的量化规则 |
| --- | --- |
| Timeline，1440 × 900 | 应用侧栏后只保留一个主内容列；紧凑 header/filter 下 timeline 占用可用高度；无 category rail 和 business detail rail。每个可交互 row 至少 56 px 高，垂直节奏 8–12 px，整行可键盘操作，禁止水平裁切。 |
| Detail，1440 × 900 | 容器至少 960 px 时 Input/Output 等宽两列；metadata 在其上；每个内容 pane 内部滚动高度 480–560 px，页面不得为阅读长输入/输出产生非受控横向滚动。 |
| Timeline 与 Detail，390 × 844 | 单列；header/filter chips 可换行；Input 后接 Output 堆叠；页面无横向滚动，只有长 code/text pane 自己可内部滚动。 |

| 状态或交互 | 预期表现 |
| --- | --- |
| Loading | 显示保留 time/model/status/duration 轮廓的 skeleton rows，不得显示陈旧业务卡片。 |
| Empty | 显示“尚无模型调用”及 model-backed workspace action 产生记录的说明；不提供 import/build/queue CTA。 |
| Succeeded | 显示成功、完整 input/output 和已报告 metadata。 |
| Failed | 显示失败、开始时间/耗时、可用 input、provider status、sanitized error；不伪造 output。 |
| Capture size / retention | 显示 failed/incomplete、精确原因和 limit/范围事实；列表始终保留 workspace 级 retention aggregate；不显示截断或虚构内容。 |
| Retention gap | 明确识别不可用时间范围/数量/策略原因，不能看起来像空历史。 |
| Unauthorized / missing id / network | 类型化 unavailable/error；不渲染任何模型内容；只在安全时提供 retry。 |
| Row selection / pane collapse | 进入 canonical URL，焦点与 selected state 明显；仅折叠目标 pane。 |

禁止模式：将业务/队列/审计卡加入主 timeline；用无 URL 的抽屉替代 detail；在 Trace 直接编辑、重放或重试；展示 raw secret/header/config；仅在 CSS 层脱敏；静默截断；在新 TSX 中硬编码可见文案而不使用 `t()` 与对应 `en`/`zh` `trace` namespace。

## 8. 产品验收与非目标

在至少一个 Chat 路径和一个 non-Chat 路径产生模型调用后，workspace owner 必须在同一按 `startedAt` 排序的 timeline 中看到所有调用，并可从 stable id 打开完整 detail。每一可见事件至少显示 stable identity、model/surface、终态、开始时间、耗时、capture integrity；provider 没有返回的 usage/parameter 必须标识为未报告。

实现验收还必须证明：完整 retained event 的 input/output 直接在 `events.json` 中；两次服务端 redaction 生效；workspace ownership 未泄漏跨租户内容；Profile Build/Persona Chat 等业务页面的辅助数据已从 legacy Trace reader 迁往专用业务 read path 后，旧 Trace reader/writer/route 才不再工作；v1/baseline identity 在 098/099 前置证据后既可由 Chat 也可由 non-Chat 事件证明；1440 × 900 与 390 × 844 的所有状态矩阵通过 Browser 验收。

本版本不交付 Operations/Audit 页面、A/B assignment/allocation、实验管理、prompt 编辑/导出、replay/retry、下载/批量复制、浏览器直接对象存储访问，也不以 098/099 的通过替代全 workspace observability 的验收。

## 9. 相关真值

- `docs/core/product/PRD_general.md` — 产品总纲与模块边界
- `docs/core/decisions/ADR-007-trace-console-read-only.md` — Trace 只读底线
- `docs/draft/101-chat-model-observability-baseline/product-design.md` — 本次设计过程与详细验收输入（非长期真值）
- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html` — 仅视觉语言参考；其 legacy Trace IA 不再适用
