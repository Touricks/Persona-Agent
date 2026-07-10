---
type: fix
scope: chat
layers: [infra,worker,db,contracts]
status: completed
date: 2026-07-10
---

# 091 — Chat 启动时 Roleplay 行为矫正 + Trace 升级（provider 请求可见）

> 编号说明: 本任务在 worktree 中以 087 立项，收尾合并时与主仓库
> `docs/fix/087-web-roles-view-history` 撞号，按 draft 让号规则重领 091。
> 文中「087-A」「087-B」等切片代号保留原立项编号语义（本任务的 Trace/Roleplay 两切片）。

- 类型: fix（含一个支撑性 feat 子项：Trace 升级，部分完成遗留）
- 状态: 主体（Roleplay 矫正 D1–D4）完成并验收; 087-A 半成品遗留（见待办末条）
- 来源: docs/draft/issuelist/tmp.md P0 条目
- 参考截图: reference/image4.png（自 issuelist 复制）

## 问题陈述

### 1. Chat 启动时虚拟人格的角色扮演行为需要矫正

用户启动 Chat 后，Roleplay 应基于虚拟人格的**身份**和**对话风格**回答用户问题。
image4 现象：persona「字节一面面试官」，用户发送 "Hi"，persona 回复
「哎，你好，能听得见吗？今天我们这场面试就先开始哈，你先简单做个自我介绍，两到三分钟就行。」
右侧「记忆上下文」显示已使用记忆:「角色与身份」「对话风格」，生效版本 #1。

具体成因需深究——当前无法确认模型在对话启动后实际收到了什么（system prompt、
profile 注入、历史消息），因此无法定位是 prompt 组装问题、profile 读取问题
还是模型行为问题。

### 2. Trace 系统升级：前端展示发给 provider 的实际内容

以 feat/084（chat message 单一真值/消息格式）为参考。当前 Trace 系统持久化的
信息（feat/017 持久化、feat/019 只读 Console）不足以回答「模型到底收到了什么」。
需求：用户在前端能查看对话启动后发给 provider 的请求内容（messages/system/tools），
以支撑问题 1 的根因定位与后续验收。

## 依赖关系

问题 2 是问题 1 的诊断前置：先让 provider 请求可见，才能确证 roleplay 偏差的成因。

## 待办

- [x] 代码探索: chat 启动 → 回复生成全链路（prompt 组装、profile/memory 注入点）→ problem-survey.md §2
- [x] 代码探索: 现有 trace 持久化结构与 Console UI 展示能力 → problem-survey.md §4
- [x] 成因假设清单 + 验证方式 → problem-survey.md §3（H1–H4）
- [x] 解决方案讨论稿（roleplay 矫正 + trace 升级两部分）→ solution-discussion.md
- [x] 切片 2 提前完成（离线重建替代复现）: 07101623Test "Hi" 轮最终成稿请求逐字符重建，
      identityLength 2028 校验通过 → evidence-note.md + evidence-provider-request-reconstructed.txt。
      结论: H1 确证（语感样本拼接回放）、H2 成立（放大器）、H3/H4 排除。
- [x] 提示词策略四项裁决（2026-07-10，详见 prompt-assembly-redesign.md §0）:
      D1 语感样本弃用 verbatim 只留 gist；D2 反照搬只做 eval 不上运行时守卫；
      D3 v4 契约层全中文化；D4 effort 全链路 minimal→medium + thinking 入库/聊天分治。
- [x] D4 已实施（executor 实现 + reviewer 放行，未 commit，详见 prompt-assembly-redesign.md §12）。
- [x] 切片 3: D1–D3 实施完成（2026-07-10，executor+reviewer 放行，未 commit，
      详见 prompt-assembly-redesign.md §13; 规格 goal-d1-d3.md）。运行时复现:
      image4 同 persona 发 "Hi" 不再重演面试脚本，trace promptVersion=v4、
      sampleSectionStripped=true。eval 检查体系（§6）按用户裁决豁免后置。
- [~] 切片 1（087-A）: 设计定稿为 A3′（MinIO 对象 + DB 引用行，solution-discussion.md）+
      GOAL 已备（goal-trace-a.md）。**实现中止于 W1/W2 半成品**（2026-07-10 用户裁决收尾）:
      contracts schema、0015 migration（含 0000 bootstrap 镜像）、db repository+测试、
      worker ALS 上下文/hook/redact-secrets/reply-provider 接线已落且门禁全绿，
      **但功能未验收**; W3（API 读路径）/W4（Web 展示）未实施。恢复开发时从
      goal-trace-a.md W2.3（dev-worker 装配）与 W3 起步。
- [ ] 后置: 087-A W3/W4 与验收、§6 eval 检查体系、§5.1 构建侧 gist 增强、拟真度量化（§5.2）

## 收尾备注（2026-07-10）

本任务在 git worktree 中进行，收尾时发现主仓库已前进（0710_dev 分支，090 等任务落库），
且另一会话的 subagent 曾循 GOAL 文档中的 worktree 绝对路径把 087-A 半成品写入本
worktree——worktree 与主线的进度错配是本次收尾提前的直接原因。半成品经最小修复
（一处 exactOptionalPropertyTypes 类型错、一处跨包类型 import 归属、workspace install）
达到门禁全绿后随分支合并保留。
