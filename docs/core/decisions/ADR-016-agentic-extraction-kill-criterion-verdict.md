# ADR-016: B5 agentic extraction kill criterion 判定 —— 否决默认切换，fixed 保持默认

Status: Accepted
Date: 2026-07-04
Deciders: Agent/runtime maintainers（执行 p3-profile-extraction-roadmap.md §6 预设纪律）
Relates: ADR-011（deepagents 否决先例/kill criterion 纪律）、ADR-012（agentic runtime 形态）、ADR-013（dry-run 在环验证）、B4/B5 验收报告

## 背景

p3 路线图 §0 立场 4 与 §6 规定：agentic extraction runtime 必须带 kill criterion 上场——`extraction-agentic` 报告在**覆盖/拒绝率/成本**三维不优于 `extraction-fixed-baseline` 即否决默认切换，fixed 保持默认（永久熔断路径 + 归因基线）。两份报告同数据集（`genshin-multisource`，checksum a220981e…c124e3）、同模型端点、各 10 runs（laoma/nefer × 5）。

## 判定数据（2026-07-04）

- fixed 基线：`eval/reports/202607042018-genshin-multisource-build`（tag fixedb2）
- agentic 候选：`eval/reports/202607042207-genshin-multisource-build`（tag agentic1；PROFILE_BUILD_RUNTIME=langchain；50/50 section steps `strategy='langchain'` 且 `fallbackReason IS NULL`——无 fallback 静默主路径；平均 2.76 轮、最大 5 轮 ≤ 上限 8）

| 维度 | 门槛 | fixed 基线 | agentic | 判定 |
| --- | --- | --- | --- | --- |
| 覆盖（per-section acceptedCount 数据集聚合 ≥ 基线 95%） | 五域全过 | role 96 / dialogue 36 / decision 73 / relationship 84 / topic 79（合计 368） | role 92✓ / dialogue 69✓ / decision 86✓ / **relationship 77✗**（门 79.8，为基线 91.7%）/ **topic 75✗**（门 75.05） | **FAIL**（2/5 域未过） |
| 验证拒绝率（不劣于基线 9.8%；E2 38.5%） | ≤ 基线 | 40/408 = 9.8% | 12/411 = **2.9%** | PASS（dry-run 在环反馈有效） |
| 每 build token 成本（≤ 2× fixed 基线；ADR-012 经济性立场） | ≤ 783k | 391.7k（62.8% 缓存命中） | **1,122k（2.87×）**（输入 10.86M/缓存 6.27M=57.7%；循环逐轮重复注入 68k 级 payload 是结构性成本） | **FAIL** |

辅助观测：两 runtime 均 buildTotalLossRate 0%、chatReadiness 100%、五域 sectionCoverage 100%、10/10 completed；墙钟 agentic 251–442s vs fixed 241–366s。

## 决定

1. **`PROFILE_BUILD_RUNTIME` 默认保持 `fixed`**。B6 的"默认切 langchain"项按路线图预设取消，B6 其余内容（merge 节奏档位、relationship v2、UI/观测收口）照常执行。
2. agentic runtime **保留在 env 开关后面**（`PROFILE_BUILD_RUNTIME=langchain` 显式启用），作为已验证可用的实验通道：端到端正确性、dry-run 反馈闭环、per-section 降级 fallback、trace 可观测均有 B5 验收证据；不删除代码。
3. 复核触发条件（重新评估本判定的前提，满足其一即可另立 ADR 重评）：(a) provider 定价/缓存语义变化使循环成本 ≤ 2× 基线；(b) fixed 基线覆盖出现系统性缺口（如新域/新语料类型下 fixed 覆盖 < 90%）而 agentic 展示增量；(c) 循环形态改变（如共享轮间前缀的 provider 原生会话缓存）消除结构性重复注入成本。

## 已接受代价

- dialogue_style（+92%）与 decision_action（+18%）两域 agentic 覆盖显著更高的增益被放弃（fixed 该两域绝对覆盖已 100% sectionCoverage，增量为密度而非有无）。
- 拒绝率 9.8%→2.9% 的改善不随默认路径生效；其主要机制（拒绝原因修正指引表）已同时服务于 fixed 通道的 prompt 与 Trace 展示。

## 未验证项

- 单一 run 内五域串行 vs 并行循环的成本差（本轮四域并发 2 与 fixed 相同形态）。
- relationship_memory 覆盖差（91.7%）是方差还是系统性（n=10；未做多轮重跑——按 ADR-011 纪律不做"钓鱼式"重跑）。
