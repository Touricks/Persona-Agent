# ADR-014: Merge 不 Agent 化——结构化调用 + 记忆节奏四档位 + 确定性硬夹紧

Status: accepted 2026-07-04（用户 2026-07-04 确认方向）

## Decision

1. Merge 阶段**不接入 agentic 循环**：保持"LLM 单次决策 + 确定性应用 + deterministic_fallback"
   结构（`PROFILE_MERGE_RUNTIME` 开关与 2 次尝试语义不变，`apps/worker/src/profile-merge-service.ts`）。
2. 引入**记忆节奏四档位**（对应 Agentopia 论文 T2「profile 年度修订 vs 记忆文件追加」）：
   - `role_profile` **修订式**：conflict_replace/merge_into 受 per-build 变更条目/比例上限
     （确定性后校验硬夹紧，对应论文 ±5/±3；上限常量入 merge policy 配置）；
   - `topic_memory` **追加式**；
   - `dialogue_style`/`decision_action` **追加 + 去重 + 修改上限**：merge_into 确定性丢弃
     revisedSummary 只吸收 examples；conflict_* 受 per-build 上限；
   - `relationship_memory` **文件式**（论文 characters/<who>.jsonl 对应物）：per-counterpart
     append-only entries 按导入序（build 序，每 build 一个 entry，entry 记录 sourceDocumentIds
     明细）分层；旧 entry 永不改写（可写决策指旧 entry 一律确定性降级）；乱序导入不重排。
3. 通用确定性规则：超限 conflict_replace 降级 conflict_keep_existing；按 observationRecordId
   排序先到先得；normalize 后同文的文本级去重；`mergePolicyVersion` bump。
4. 档位效果由 drift 指标独立归因报告（relationship 域单列口径——追加 entry 天然计入
   content drift，不单列会呈现假阳性）。
5. merge 上下文渲染重构为 per-section 纯函数对 `renderSectionForMerge(document, scope)` /
   `applySectionDecisions(document, decisions)`（document 仍是唯一真值载体，不引入有状态
   store 对象）；未来 RAG 在 renderSectionForMerge 接缝替换。

## Rationale

merge 输入有界（已验证观察 + 当前 PersonaDocument）、输出为单次决策集，agent 循环无增量
价值；把工程投入放在确定性档位规则上，收益（防漂移、防噪声累积、观点时间分层）可测可审计。

## Consequences 与已接受代价

- relationshipMemorySchema v2 是 strict 契约，必须与全部读写者（merge apply/render、
  profile blocks 渲染、web、drift）作为**原子 slice 整体落 B6a**；`personaDocumentVersion`
  bump + 存量 persona_documents 清库/迁移进 B6a 交付物。
- **B4 基线报告使用 v1 relationship 结构**，B6a 切换后 drift 基线可比性打折（以 relationship
  域单列口径部分补救）。
- 切片渲染使语义近邻的 duplicate 判定丢失（topic 碎片化、relationship 旧 entry 重复），
  由文本级去重兜底——已接受代价。
- entry 粒度语义折扣（用户已确认）：一次 build 勾选多文档只产生一层 entry；"一文档一层"
  用法走"一文档一 build"产品引导。

## 未验证项

- role_profile 修订上限的具体数值（B6a 以 drift 对比实验定，初值建议 max(2, 20% 条目数)）。
- relationship entries 在 ≥3 版本累积后的渲染体积（T6 增长控制的触发数据）。
