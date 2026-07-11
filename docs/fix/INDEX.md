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
| 087 | web | [web] | 角色模块"查看历史"点击无反馈：选中来源滚动+高亮反馈与"正在查看"态 |
| 088 | web | [web,contracts] | 画像构建进度 UX：本地时区时间 / 层级时间线 / 终态刷新只读恢复 / 移除运行元数据模块+侧栏构建警告 badge |
| 089 | web | [web] | 画像构建 409 同 runId 接管后轮询永久卡 loading：pollGeneration 强制重启轮询 effect |
| 090 | web | [web] | 画像构建页构建后状态文案：运行块提示收敛 / completedBody 语病 / 可构建来源空态双分支+标题消歧 / 绑定就绪度中性归档 |
| 091 | chat | [infra,worker,db,contracts] | Chat 启动 Roleplay 照搬源场景台词矫正（v4 中文契约 + gist-only 供给 + 推理档位分治；087-A Trace 观测半成品遗留） |
| 093 | web | [web] | 画像构建告警降噪：quote_mismatch 属校验层正常修正行为，移除侧栏构建警告徽章与追踪详情页"追踪问题"面板 |
| 094 | personaBuild | [infra,worker,db,api,web,contracts] | 抽取五域全并发+容量/推理参数 env 化；merge 截断止损与 run 终态聚合；Trace 调用详情三层接通（原 092，撞号让号） |
| 095 | chat | [ai,deepagent-runtime,worker,api,web,contracts] | Chat 启动场景重演矫正（extract v2 去场景化 + supply v6 记忆索引 name-only/当前情境锚点）+ Provider 调用观测收尾（087-A 接线/读路径/调试区块，key 含 callId，与 094 收敛单实现；原 093 撞号让号） |
| 097 | chat | [web] | user_self 画像前端唯一性守卫（创建弹窗禁用+Chat 导入区块入口隐藏，后端 409 兜底保留）+ Trace 会话级详情页消息下钻入口面板（Provider 调用区块自追踪导航可达）；附 095 观测链路运行时验收补做 |
