# ADR-015: 不引入模型产出的数值人格维度；强度分档由证据计数在渲染侧确定性派生

Status: accepted 2026-07-04（用户 2026-07-04 确认）

## Decision

1. PersonaDocument **不引入** Agentopia 论文式的 0-100 数值人格/天赋维度或任何模型打分标量。
2. 消费端如需强度分档：从 `person_evidence_index` 的证据计数与跨源复现数在**消费/渲染侧
   确定性派生**（强/中/弱标签），**不写入 PersonaDocument**——不污染 document hash、
   `completed_no_delta` 判定与 drift 指标。
3. 附带补丁：`hasUnsupportedNumericOrFrequencyClaim`（`packages/db/src/profile-build-repository.ts:1589-1599`）
   的频率词表当前全英文（always/never/daily/…），补充中文 token（如 每天/每周/每月/每年/
   总是/从不/一直/每次），随 B3 验证纯函数抽出一并落地——否则该红线拦不住中文频率断言。

## Rationale

- **证据红线无法 ground 数值**：本产品每条观察必须引用可精确命中的原文引文；一个 0-100
  打分不存在可回抄的证据形式，恰是 `unsupported_numeric_or_frequency_claim` 拒绝原因
  制度化排除的对象。
- **论文数值成立的三个前提本产品均不具备**：(a) 数值在角色创作期由设定给出而非从证据抽取；
  (b) 年度更新以全年周记为输入、由环境模型增量修订并 ±5/±3 硬夹紧；(c) 数值服务于
  reward/模拟系统对标量的需求。本产品无 reward 系统，消费是 prompt 条件化——定性模式 +
  例句的条件化效果不劣于数字。
- 数值带来虚假精度与跨 build 可比性评审负担（"62→65 意味着什么"无 rubric 可答）。

## Consequences

- B4/B5 的 per-section prompt 与 emit schema 不含任何数值评分字段。
- 中文频率词补丁进入 B3 验证模块交付物，配中文正反单测。
- 渲染侧强度标签（若产品启用）作为 read model 派生字段实现，位于 profile blocks 渲染或
  Preview API 层，带确定性计算规则说明。

## 未验证项

- 强/中/弱阈值的具体取值（建议初值：证据数 ≥3 且跨源 ≥2 为强；单源单证据为弱；其余为中），
  待 Preview 产品评审。
