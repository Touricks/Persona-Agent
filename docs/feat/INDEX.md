# feat 索引

> 各切片条目由 reporter 收尾时追加(本次重构统一由 S6 补登）。

| 编号 | scope | layers | 标题 |
|---|---|---|---|
| 001 | infra | [infra] | Monorepo and Stack Foundation |
| 002 | contracts | [contracts] | Contracts and DTOs |
| 003 | db | [db] | PostgreSQL and Drizzle Foundation |
| 004 | infra | [infra] | ArtifactStore / MinIO-Compatible Storage |
| 005 | worker | [worker,db] | Redis/BullMQ Outbox Foundation |
| 006 | api | [api] | Fastify Product API Foundation |
| 007 | web | [web] | Next.js/MUI Web Shell |
| 008 | import | [api,db,web] | Workspace, Source Import, and Canonicalization |
| 009 | roles | [api,db,contracts] | Role Registry and Per-Source Speaker Binding |
| 010 | personaBuild | [api,db,worker] | Profile Build Workflow Skeleton |
| 011 | infra | [contracts,infra] | Provider and Tool Surface Registry |
| 012 | personaBuild | [worker,contracts] | Extraction as Controlled Workflow Tool |
| 013 | personaBuild | [db,contracts] | Profile Merge and PersonaDocument Version Save |
| 014 | personaBuild | [db,contracts] | Restore and Retention |
| 015 | chat | [contracts,infra] | Persona Chat Profile Read Tools |
| 016 | chat | [contracts,infra] | Reply Status Toolcall Enforcement |
| 017 | chat | [db,contracts] | Persona Chat Trace Persistence |
| 018 | chat | [api,db,worker,contracts] | Agent chat transcript import |
| 019 | trace | [api,db,web,contracts] | Trace Console Read-Only UI/API |
| 022 | workspace | [api,db] | Workspace Module Phase 1 |
| 023 | workspace | [web] | Workspace Web UX and Route Migration |
| 025 | workspace | [contracts,api,db,web] | Workspace Bulk Delete |
| 027 | roles | [api,web] | Roles Source Binding UI |
| 028 | infra | [infra] | Local Runtime Command Suite |
| 029 | roles | [contracts,db,api] | Role Registry Binding Phase 1 Clarification |
| 030 | roles | [web] | Role Registry Binding Phase 2 UX |
| 031 | personaBuild | [api,web] | Profile Build Start Surface |
| 033 | personaBuild | [web] | Profile Build Explainability Phase 1 |
| 034 | personaBuild | [contracts,db] | Profile Build Candidate Verification Phase 2 |
| 035 | personaBuild | [worker] | Profile Build Worker Orchestration Phase 3 |
| 036 | personaBuild | [worker,db] | Profile Build Merge Version Retention |
| 037 | personaBuild | [api,web] | Profile Preview Dashboard |
| 040 | chat | [api,db,testing] | Postman, Persona Chat Entry, and Local Model Call Traces |
| 041 | chat | [api,db,web,contracts] | Persona Chat Session Detail And Message API Skeleton |
| 042 | chat | [worker,infra] | Persona Chat Response Worker Orchestrator |
| 043 | trace | [web] | Persona Chat Trace Detail UI |
| 044 | chat | [api,web,worker] | Chat Transcript Import Runtime UI |
| 045 | web | [web] | UI Migration Phase 1 Workspace Home |
| 046 | web | [web] | UI Migration Phase 2 Import And Roles |
| 047 | web | [web] | UI Migration Phase 3 Profile Build Explainability |
| 048 | web | [web] | UI Migration Phase 4 Profile Preview Version Restore |
| 049 | web | [web] | UI Migration Phase 5 Persona Chat And Explicit Chat Transcript Import |
| 050 | web | [web] | UI Migration Phase 6 Trace Console Observatory |
| 053 | infra | [infra] | ArtifactStore 后端开关 + 启动自愈 bucket，移除 minio-init |
| 054 | docs | [docs] | docs 目录 v2 重构(本目录) |
| 055 | transfer | [contracts,db,api,worker,web] | Transfer 模块实现轮交付报告（2026-07-07） |
| 056 | i18n | [web] | i18n 模块实现轮报告（2026-07-07） |
| 057 | chat | [docs] | Agentopia Mapping for PersonaMemory v10 |
| 060 | web | [web,docs] | UI Migration Status Slice |
| 069 | chat | [docs] | Chat 模块执行计划（E1–E7） |
| 070 | chat | [docs] | Persona Chat 自然对话路线图（M1–M6） |
| 071 | personaBuild | [docs] | Build/Merge 框架评审：merge 策略、status 判定与编排复杂度 |
| 074 | i18n | [web] | i18n 模块实现执行提示词 |
| 076 | transfer | [docs] | Transfer 模块后端设计 v1 |
| 077 | transfer | [docs] | Transfer 模块前端实现方案（UI/Layout 裁决记录） |
| 078 | transfer | [docs] | Transfer 模块实现执行提示词 |
| 079 | web | [web,product] | UI 微调设计方案：双语切换器 + 页面溢出可滚动 |
| 082 | docs | [docs] | draft 工作区 + docs-finalize skill + core 结构契约 + 去版本号命名 |
| 084 | chat | [contracts,db,deepagent-runtime,api,worker,web] | Chat 消息单一真值：sender 词表/channel/content union 统一与中间轮落库（ADR-021） |
| 086 | personaBuild | [db,contracts,api,worker,web] | Profile Build run 生命周期监护：queued 看门狗 / running lease / 健康门 503 / 前端三级信号 |
| 099 | web | [web] | 追踪落地页满宽 opt-in + 对话页联系人/记忆块整块折叠（可持久化） |
| 100 | web | [web] | Workspace 页面响应式宽度与非 Chat 板块折叠 |
| 101 | trace | [contracts,db,api,worker,web,infra] | Workspace 全模型调用可观测性基线 |
