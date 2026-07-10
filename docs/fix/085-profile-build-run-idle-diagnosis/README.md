---
type: fix
scope: personaBuild
layers: [db,contracts,api,web]
status: completed
date: 2026-07-10
---

# 085 — Profile Build 点击“构建运行”后前端 5min 无反馈诊断

- Status: completed
- Created: 2026-07-09
- Scope: profile-build（apps/web Profile Build 页面 + Product API + worker 链路）

## 问题陈述（用户报告）

端到端测试进行到画像构建（Profile Build）时，用户点击“构建运行”后：

1. 前端 UI 没有任何用户提示，5 分钟内前端没有任何变化；
2. 需确认后端是否拥有幂等控制（重复点击/重复提交是否会重复起 run）;
3. 需分析从前端视角看状态机 5 分钟 idle 的根因。

## 待产出

- `analysis.md` — 端到端诊断分析报告（复现证据、链路定位、幂等性结论、根因）

## 过程记录

- 2026-07-09 建档，启动 /diagnose 诊断流程。
- 2026-07-09 诊断完成：根因 = worker 进程缺失（outbox pending 无人投递，run 吸收在 queued）；触发接口无幂等（三次点击三个 run）；报告见 [analysis.md](analysis.md)，复现截图 [profile-build-stuck-queued.png](profile-build-stuck-queued.png)。诊断复现新建了 run `6e921806`（queued），清理建议见报告 §6。
- 2026-07-09 清理执行（用户授权）：9 个滞留 run 置 cancelled、3 条 pending outbox 置 failed_final，浏览器复核页面回到干净态；并解答"docker 容器全启 ≠ worker 在跑"（compose 只含基础设施，见 analysis.md §7.1/§7.2）。
- 2026-07-10 实施 + 验收完成：落地 workspace 单飞行幂等（同 workspace 同时仅一个 queued/running run，重复触发 409，前端自动接管既有 run）；reviewer 独立复核 10 条标准全 PASS。报告见 [implementation.md](implementation.md)。Status → completed-pending-finalize。
