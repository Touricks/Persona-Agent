# ADR-013: 确定性验证以 Dry-run 工具进入抽取循环，模型永不裁决验证结果

Status: accepted 2026-07-04

## Decision

1. ProfileBuild 的确定性验证逻辑从 `packages/db/src/profile-build-repository.ts` 抽出为
   无 DB 依赖的纯函数模块（B3 落 `packages/db/src/profile-build-verification.ts`）；
   循环内 dry-run 工具（`profile.extract.verify.dryrun.v1`，`runtime: policy_tool`、
   `dbWritePermission: none`）与终局权威 verify **调用同一函数体**，parity 单测钉死。
2. 模型只拿到每条候选的 `accept/reject + rejectionReason + remediationHint`，永不拿到
   backend id，永不裁决接受/拒绝；"dry-run 通过 ≠ 最终必然接受"（终局权威 verify 附带
   跨候选去重与 trace 落库，语义差异写入工具 description）。
3. dry-run 注入的消息集**恒为全量 run 消息**（与权威基准一致；即使未来启用分页读，
   dry-run 的判定 scope 不随分页收窄）。
4. **确定性指针修复**（B3 落地）作为验证第 0 级：quote 在 build 范围内经 `matchQuote`
   **exact 分支唯一命中**而 messageId 回抄失真 → 修复指针后再验证并记 `pointerRepaired: true`；
   normalized 分支命中不修复；多重/零命中维持拒绝。
5. 拒绝原因修正指引表按**可修正/不可修正**分类进入 registry 工具 description：
   `quote_mismatch`、`message_outside_build_scope` 可修正；`speaker_binding_missing`、
   `other_role_excluded`、`context_role_only_counterpart`、`target_role_not_target` 属
   绑定/角色硬规则，指引"换证据或放弃该 pointer"，防循环烧轮次于必败重试。

## Evidence

- **Spike D（scripts/spikes/profile-build-agentic/spike-d-pointer-uniqueness.ts，2026-07-04）**：
  对 1,249 条真实已验证引文（35 个 run，按 filename 内容对齐到未脱敏 scope）测量 exact
  includes 唯一性：

  | quote 长度桶 | n | 唯一精确命中 | 唯一命中且消息正确 | 多重命中 |
  |---|---|---|---|---|
  | ≤8 字符 | 30 | 90.0% | 90.0% | 10.0% |
  | 9–16 | 97 | 100% | 100% | 0 |
  | 17–32 | 490 | 98.4% | 98.4% | 1.6% |
  | ≥33 | 632 | 100% | 100% | 0 |
  | **合计** | **1,249** | **99.1%** | **99.1%** | 0.9% |

  唯一命中的消息 100% 是正确消息；normalized-only 命中为 0（exact-only 修复零损失）。
  红队预测的"短引文 includes 多重命中 → 修复率趋 0"未在真实数据上成立（真实引文 90% 长度 ≥17）。
- **观测缺口（本 ADR 附带记录）**：被拒 `observation_records` 不持久化 evidencePointers
  （`evidence_ref_ids=[]`，scope 仅存 evidencePointerCount）；completed run 的 canonical
  消息正文被 retention 置换为 `[discarded after successful merge]` 占位符。二者叠加使
  历史被拒候选无法离线重放——Spike D 因此采用"已验证引文的唯一性上界"口径。
  **B3 应为 rejected 行补充脱敏指针元数据（messageId + quote 长度/哈希），使未来可离线分析。**

## Rationale

99.1% 的唯一命中率意味着指针修复能以零模型成本回收绝大部分"quote 正确、messageId 抄错"
的拒绝（该类占多源碰撞修复后剩余拒绝的 32%）；dry-run 与权威共用函数体消除两套验证漂移；
可修正性分类保护 recall 与轮次预算。

## Consequences

- B3 验收含反向断言：normalized-only 命中不修复；多重命中维持拒绝；dry-run/权威 parity。
- B5 dry-run 工具输出附 remediationHint；kill criterion 覆盖维用数据集聚合口径。

## 未验证项

- 真实"回抄失真"候选的 quote 保真率（历史数据不可得，B5 中文 fixtures 构造后补测）。
- 非 genshin 语料（口语碎片化更强）下的短引文唯一性分布。
