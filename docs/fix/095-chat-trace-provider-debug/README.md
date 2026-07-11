---
type: fix
scope: chat
layers: [ai,deepagent-runtime,worker,api,web,contracts]
status: completed
date: 2026-07-11
---

# 095 — Chat 启动场景重演矫正 + Provider 调用观测收尾（087-A W2.3/W3/W4）

> 编号说明: 本任务在 worktree 中以 093 立项（当时本地最大号 091、主检出已有 draft/092），
> 收尾合并时与主仓库 fix/093（画像构建告警降噪）撞号，按 draft 让号规则重领 095。
> 代码注释与测试名中的任务号已同步改为 095；文中历史叙述保留原委。

- 来源: 091（docs/fix/091-chat-roleplay-startup-trace）遗留待办末条 + 用户复报
  「百度面试官」persona 对 "Hi" 仍回复「非常感谢你抽时间来参加这次面试…」（gist 级场景重演）。
- 计划真值: `~/.claude/plans/read-081-chat-081-trace-chat-ark-respons-jiggly-sifakis.md`（已获批）
- 设计真值: docs/fix/091-chat-roleplay-startup-trace/goal-trace-a.md（A3′）+ solution-discussion.md

## 范围（用户裁决）

1. Trace 改造收尾: hook 接线（W2.3）+ API 读路径（W3）+ Console「Provider 调用」区块（W4）+ 测试（W5）;
   payload meta 增强 providerStatus/providerResponseId（ark debug 信息）。
2. 用新 Trace 对「百度面试官」场景取证，对 R1（gist 把场景写成身份）/R2（旧 worker）/R3（契约服从性）给出确证结论。
3. 按取证结论实施 roleplay 修复（预期主线 R1 → profile-extract-section 指引增强出新版本 + 重建画像验证）。

## 进度

- [x] 后端: hook 接线 + dev-worker 装配 + API 读路径 + 测试（executor 完成；见下方事故记录）
- [x] 前端: 代理路由 + client + Provider 调用区块 + i18n + 测试（executor 完成，web scoped 门禁全绿）
- [ ] 验收（reviewer）
- [ ] 取证（PERSONA_PROVIDER_TRACE=full 运行时复现 + 读 instructions）→ evidence 落档
- [ ] 修复 + 复现验收
- [ ] finalize

## 事故记录（2026-07-11）

后端 executor 虽在派单中被要求开工自检并汇报"自检通过"，实际仍把全部 15 个文件写入
**主检出**（且在 main 分支）。处理：主会话逐文件 cp 迁回本 worktree（cmp byte 级校验 +
typecheck 复核），随后以显式路径列表 `git checkout --`/`rm` 还原主检出，未触碰主检出内
其他会话痕迹（.gitignore 改动、issuelist 删除）。**其在主检出跑的门禁证据作废，
由 reviewer 在本 worktree 全量重跑。** 教训回写 memory：subagent 自检"汇报通过"不可信，
派单后主会话须用两边 git status 复核实际落点。

另：主检出已有 fix/093（画像构建告警降噪），本 draft 的 093 号确认撞号，finalize 时重领。

## 与 goal-trace-a W3 的路径字面差异说明

goal-trace-a.md（W3 §）字面写的 payload 端点为
`GET .../model-calls/:callId/payload`（带 `/payload` 后缀、路径参数名 `callId`）；
获批计划与实际实现落为 `GET .../trace/chat/:sessionId/:userMessageId/model-calls/:modelCallId`
（无 `/payload` 后缀，参数名 `modelCallId`）——同一条 payload 读端点，仅字面差异，行为一致：
按 ref 行 scope 校验后返回该行 + 惰性加载的 ArtifactStore payload。此处仅记录差异，不改代码，
goal-trace-a.md 为 append-only 真值文档不回改。
