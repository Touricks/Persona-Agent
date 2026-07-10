# fix 索引

> 各切片条目由 reporter 收尾时追加(本次重构统一由 S6 补登）。

| 编号 | scope | layers | 标题 |
|---|---|---|---|
| 026 | web | [web,infra] | Workbench Landing Hydration Infrastructure |
| 038 | personaBuild | [web,worker,infra] | Profile Build Trace Diagnosis Fix |
| 039 | personaBuild | [api,db,web] | Profile Build Discarded Source Guard |
| 052 | web | [web,worker] | Async Failure Visibility And Post-Migration UI Refinements |
| 063 | personaBuild | [worker,db,contracts] | 多源构建 evidence messageId 跨源碰撞，候选验证批量错杀 |
| 064 | chat | [worker,contracts] | needs_clarification 判定边界不清晰 |
| 065 | personaBuild | [worker,db] | relationship_memory accepted observations skipped during merge |
| 066 | personaBuild | [worker,contracts] | relationship_memory candidates missing counterpart scope |
| 067 | web | [web] | UI Finetune 0703 — Fix Report |
| 068 | personaBuild | [worker,infra] | Profile Build 失败：provider（Ark Responses API）网络不可达 |
| 072 | chat | [web,worker] | Chat 测试问题清单 0706 |
| 080 | web | [web] | 页面溢出 / 视口回流（Reflow）修复 |
| 083 | web | [web,contracts,db] | 工作台 UI 渲染四问题修复（Loading 闪烁 / 落地页精简 / 动态区拆卡补空态 / 界面全量中文化） |
| 085 | personaBuild | [db,contracts,api,web] | Profile Build 触发幂等：5min 无反馈诊断 + workspace 单飞行 409 |
| 091 | chat | [infra,worker,db,contracts] | Chat 启动 Roleplay 照搬源场景台词矫正（v4 中文契约 + gist-only 供给 + 推理档位分治；087-A Trace 观测半成品遗留） |
