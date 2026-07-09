---
type: fix
scope: chat
layers: [worker, contracts]
status: completed
date: 2026-07-03
---

# Issue：needs_clarification 判定边界不清晰

日期：2026-07-03
状态：已确认，**暂不修复**——当前优先推进评估测试集工作（E1–E4），本 issue 作为已知边界问题登记，评估设计需绕开/量化它（见 § 5）。
影响面：Persona Chat 回复状态判定（`needs_clarification` / `insufficient_profile` / `answered` 分支）、Appendix 硬指标 "Reply Status Branch Correctness"、DS-02 拒答评测集标注。

## 1. 结论

`needs_clarification` 的边界**机制层清楚、语义层不清楚**，且存在一个与中文数据集直接冲突的缺口：兜底路径的歧义检测只认英文字面短语，中文歧义问题在降级模式下必然判不出歧义。

## 2. 判定链路现状（三层）

### 2.1 决策规则层（确定性，清楚）

状态不由最终回复模型自评，由策略函数锁定（`packages/deepagent-runtime/src/orchestrator.ts:585`，`assessReplyStatusDecision`），优先级硬编码：

1. `ambiguitySignals` 非空 → `needs_clarification`（**歧义优先于画像缺失**：即使检索到 0 个画像块，只要有歧义信号就先问澄清）；
2. 否则 `missingProfileSignals` 非空或检索到 0 个画像块 → `insufficient_profile`；
3. 否则 → `answered`。

符合 ADR-005 设计意图（状态先锁定，防止最终模型把无根据回答合理化）；trace 记录信号计数与决策，可审计。锁定后最终回复必须恰好输出一个澄清问题（prompt 强制单问号，`packages/provider-surface/src/index.ts:171`）。

### 2.2 信号产生层（边界开始模糊）

两条产生路径，语义完全不同：

- **langchain 运行时**（`signalSource: "model"`）：模型经 `emit_persona_reply_signals` 工具自报信号。"什么算歧义"的全部定义是 prompt 一句话（`packages/provider-surface/src/index.ts:185`）："ambiguitySignals are for unresolved target, counterpart, or topic references such as '那件事' with no usable context"，外加一个中文示例。无量化标准（几个候选指代算歧义？近轮上下文部分可消解算不算？），无反例（何时不该报），边界实质交给模型自由裁量。
- **regex 兜底**（`signalSource: "regex_fallback"`，langchain 失败降级或 fixed 模式）：`detectAmbiguitySignals`（`orchestrator.ts:712`）只匹配 7 个英文字面短语（"which target"、"which person"、"who should"、"which counterpart"、"which relationship"、"what topic"、"which topic"）。中文歧义问题——「那件事你怎么看？」「她后来怎么样了？」——在兜底路径下产生零歧义信号，直接落到 `answered` 或 `insufficient_profile`。

### 2.3 reasonCode 细分层（脆弱）

三类歧义（`ambiguous_target_role` / `ambiguous_counterpart` / `ambiguous_topic`）的区分靠在信号字符串里嗅探英文关键词 "target" / "counterpart"（`orchestrator.ts:618`），否则一律落 `ambiguous_topic`。模型若用中文写信号文本，分类失真——该映射非契约保证，只是字符串巧合。

## 3. 按当前定义，应返回 needs_clarification 的场景

PRD § 8.2 为类目级定义（目标角色 / 对话对方 / 话题三者之一无法消解），落到实现：

| reasonCode | 场景 | 澄清槽位 |
|---|---|---|
| `ambiguous_target_role` | 分不清用户在问哪个 target 角色 | `target_role` |
| `ambiguous_counterpart` | 提到的关系对象无法解析到已注册角色 | `counterpart_role` |
| `ambiguous_topic` | 「那件事」类指代，近轮上下文与检索块都无法消解 | `topic` |

优先级语义：任一歧义信号压过画像缺失信号（§ 2.1 规则 1 先于规则 2）。该优先级目前仅存在于代码，PRD/Appendix 未记载。

## 4. 边界不清楚的三个具体点

1. **语义标准缺失**：模型路径下 "ambiguous" 的操作化定义只有一句 prompt + 一个示例。「他怎么样？」在上文刚提过某人时算不算歧义，取决于模型当次发挥。DS-02 评测集 `ambiguous` 类问题的人工标注目前没有可依据的判定准则——标注和系统行为将各说各话。
2. **双路径行为分裂**：model 路径和 regex 兜底路径边界完全不同。provider 抖动导致降级时，同一条中文歧义问题会从 `needs_clarification` 漂移成其他状态。
3. **中文覆盖为零**：兜底正则全英文，`inferTopicHint`（`orchestrator.ts:700`）也只认英文词——产品数据与用户全是中文。Appendix 硬指标 "Reply Status Branch Correctness: 100% targeted fixtures" 当前能过，是因为现有 fixture 用英文短语构造；换成中文自然语料即不成立。

## 5. 对评估测试集工作（E1–E4）的直接约束

推进测试集时按以下方式吸收本 issue，而非等修复：

1. **DS-02 标注指南先行**：`ambiguous` 类问题标注时，附带记录"期望歧义类型"（target/counterpart/topic）与"消解上下文是否存在"两个字段——即便系统侧标准未定，标注侧先做到操作化，日后可复用为 prompt 的正反例来源。
2. **E3 拒答评估必须按 `signalSource` 分层报告**（model vs regex_fallback 分开统计分支正确率），否则数字不可比。`signalSource` 已入 trace/decision 结构，评估器可直接读取。
3. **评估报告中，兜底路径的中文歧义正确率预期为低值**，属已知问题而非新发现；报告注明本 issue 引用，避免误判为回归。
4. E2 漂移基准不受本 issue 影响（不走 chat 链路）。

## 6. 修复建议（登记备用，暂不排期）

- 把歧义判定准则写成操作化定义（正例 + 反例 + "近轮可消解则不算"规则）进 provider-surface prompt，并与 DS-02 标注指南同源维护——一份定义两处用。
- reasonCode 改为模型直接输出契约约束的枚举，替代英文关键词嗅探。
- 兜底正则补中文模式；或在 `docs/core/architecture/agent_v1.md` 明确声明：兜底路径只保证 `insufficient_profile` 的保守性，不保证歧义识别。
- 将 § 3 的优先级语义（歧义压过画像缺失）补记入 PRD § 8.2 / Appendix。

## 7. 相关文件

- `packages/deepagent-runtime/src/orchestrator.ts:585,618,700,712`
- `packages/provider-surface/src/index.ts:171,185`
- `docs/persona_memory_v10/adr/ADR-005-reply-status-as-toolcall.md`
- `docs/persona_memory_v10/product/PRD_v10.md` § 8.2、gate 28/29
- `docs/persona_memory_v10/architecture/evaluation_module/evaluation_e1_e4_implementation_plan_v1.md` § 3
