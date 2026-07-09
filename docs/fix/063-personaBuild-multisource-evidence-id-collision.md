---
type: fix
scope: personaBuild
layers: [worker, db, contracts]
status: completed
date: 2026-07-03
---

# Issue：多源构建 evidence messageId 跨源碰撞，候选验证批量错杀

日期：2026-07-03
状态：**已修复并复验**（2026-07-03，修复前后对照见 § 7）
严重度：**高**——"多源对话 → 画像"是 PRD 场景 A 核心主张，本 bug 使多源构建的证据验证结构性失效；同时阻塞评估 E2 漂移基准（基准角色 laoma/nefer 均为三章多源）。
发现途径：E1 评估冒烟（`eval/runs/genshin-multisource-laoma-smoke1-1/`，laoma × 1601 三章 × 真 provider）。

## 1. 现象

多源 profile build 状态 completed，但候选验证错杀绝大多数提炼候选：

| 指标 | 冒烟实测（3 源、1450 条消息） |
|---|---|
| 候选总数 | 40（五域都有产出，LLM 提炼正常且高质量） |
| 接受 | 3（dialogue_style 1 + topic_memory 2） |
| 拒绝 | 37（36 × `message_outside_build_scope` + 1 × `context_role_only_counterpart`） |
| role_profile 候选 | 16 个全灭 → **roleProfile 为空** |
| relationship_memory 候选 | 7 个全灭 → relationshipMemories = 0 |

证据：`eval/runs/genshin-multisource-laoma-smoke1-1/profile-build-trace.json` 的 `candidateDetail.summaries` 与 `issues`（37 条 `PROFILE_CANDIDATE_REJECTED`）。

## 2. 根因链（三环节，均已代码级确认）

1. **解析器生成源内局部 ID**：`packages/persona-core/src/source-import.ts:295` `stableSourceMessageId` 按源内序号生成 `source-msg-000001…`，**每个 source document 从 1 重新计数**（源内唯一，跨源必碰撞）。
2. **提炼输入丢弃源限定**：`apps/worker/src/profile-extraction-service.ts:164-168` `buildProviderExtractionInput` 把多源消息扁平合并进一次 provider 调用，`messageId: message.sourceMessageId`；消息行上可用的 `sourceDocumentId` 与全局唯一 `id` 均被丢弃，且无任何源分组标注。
3. **验证要求 ID 全局唯一命中**：`packages/db/src/profile-build-repository.ts:1445-1448` `resolveCanonicalMessage` 仅在 `matches.length === 1` 时解析；索引（`buildVerificationContext` 1318-1323）把 run 内**所有源**的消息按 `sourceMessageId` 合并建键 → 跨源碰撞 ID 命中 ≥2 条 → undefined → 拒绝，reason 记为 `message_outside_build_scope`。

数字验证：三章消息数 687/210/553。ID 1–210 三重碰撞、211–553 双重碰撞、仅 554–687（134 条，占 9.2%）全局唯一——与 3/40（7.5%）接受率吻合；被接受候选的证据只能落在 chapter0 后段。

## 3. 为什么现有测试没抓到

- **全仓库没有任何多源构建测试**：worker 的 `createReadyProfileBuildRun` helper（queue-runtime.test.ts:1558-1648）与 db 的验证 fixture（profile-build-repository.test.ts `createImportedSource`）全部单源，`m1/m2/m3` 天然唯一。
- `message_outside_build_scope` 唯一的现有测试用"不存在的 ID"（0 命中）触发，从未覆盖"≥2 命中"分支。
- quote 校验（`matchQuote`，1487-1493）在 ID 解析**之后**执行，碰撞时根本走不到，无法兜底。

## 4. 修复设计（方案 A：源限定 messageId，双端对称）

- 提炼 prompt 中的 messageId 改为 `src{N}:{sourceMessageId}`（如 `src2:source-msg-000123`）；N = 消息的 `sourceDocumentId` 在 run.sourceDocumentIds **排序副本**中的 1-based 序号，两端用同一纯函数计算，不依赖 SQL 排序。
- 共享助手 `buildExtractionSourceIndexMap` / `qualifiedExtractionMessageId` 放 `packages/contracts/src/profile-build.ts`（worker 与 db 均已依赖 contracts，避免规则漂移）。
- 验证索引**保留**现有 `id`/`sourceMessageId` 别名、**新增** qualified 别名：单源构建裸 ID 仍可解析（向后兼容），多源裸 ID 维持歧义拒绝（保守正确）。
- prompt 模板 taskPrompt 追加"cite each evidence messageId exactly as it appears in the messages list"，`promptVersion` 升 `profile-extract-signal-v2`（templateId 不变，无查找断裂）。
- **边界合规**：源序号是构建内临时坐标，非 backend id——不违反 outputContract 的"模型不接触 backend ids / source document ids"禁令（`sourceDocumentId` 在 `forbiddenModelAuthoredFields`，gate-metadata.ts:31）；`messageId` 属回显引用（不在 `modelAuthoredStringFields`），不触碰 LLM DTO 宽度门禁。

**被否方案**：
- 直接喂 canonical `message.id`：违反"模型不接触 backend ids"的既有边界设计。
- 验证端 quote 消歧：模糊匹配可能把证据误绑到另一源的同文本消息（审计精度受损），且需改校验顺序、影响面更大。

## 5. 顺带发现（登记，不在本次修复范围）

1. **reason 命名失真**：`message_outside_build_scope` 的真实语义包含"ID 歧义（≥2 命中）"，与字面"超出构建范围（0 命中）"不符。改枚举是契约变更，暂不动；trace 阅读者需知晓。
2. **死枚举值**：`profileCandidateRejectionReasonSchema`（contracts/profile-build.ts:203-214）中 `target_role_not_target` 无任何代码路径产出。
3. **验证规则无规范文档**："唯一命中"行为在 docs/core 与 techstack 文档中均无定义，纯实现细节；本次修复后在 `05-profile-build-workflow.md` 补规则说明。
4. 未覆盖测试的 rejection reason：`target_role_unresolved`、`target_role_mismatch`、`no_valid_evidence`（可作后续回归锁补充）。

## 6. 修复验证计划

1. 先写会失败的多源回归测试（db：两源各含 `m1`，qualified 引用应接受、裸 `m1` 应歧义拒绝、单源裸 ID 应保持接受；worker：多源 providerInput 的 qualified 形态断言 + 端到端接受路径）。
2. 实施修复后测试转绿；`pnpm typecheck / test / lint / git diff --check` 全绿。
3. 真 provider 端到端复验：`pnpm eval build --dataset data/genshin-multisource --roles laoma --repeat 1 --provider real --tag fixcheck`，对比基线 3/40 与空 roleProfile。

## 7. 修复结果（2026-07-03 复验）

- [x] 回归测试红→绿：db 新增 2 个多源测试（qualified 接受 + 裸 ID 歧义拒绝语义锁），worker 新增 1 个（providerInput qualified 形态断言 + 端到端接受）；修复前按预期失败，修复后 db 58/58、worker 32/32、全仓 328/328 全绿。
- [x] fixcheck 接受率：**27/47（57.4%）**，基线 3/40（7.5%）——`eval/reports/202607031248-genshin-multisource-build/`，run 目录 `eval/runs/genshin-multisource-laoma-fixcheck-1/`。
- [x] roleProfile 非空：**9 条 identityFacts**（基线为空）；changedSections 从 2 域升至 4 域（decision_action / dialogue_style / role_profile / topic_memory），topicMemories 2→6。

实施内容（与 § 4 设计一致）：contracts 新增 `buildExtractionSourceIndexMap` / `qualifiedExtractionMessageId` 共享助手；worker `buildProviderExtractionInput` 输出 qualified id（越界源触发 invariant 错误）；db `buildVerificationContext` 增加 qualified 别名索引（保留裸 ID 别名向后兼容）；prompt 模板 taskPrompt 要求逐字回抄 messageId、`promptVersion` 升 `profile-extract-signal-v2`。README（contracts/db/worker）与 `05-profile-build-workflow.md` § 6 已同步。

### 复验后遗留观察（非本 issue 范围，供 E2 前置判断）

1. 仍有 15 × `message_outside_build_scope`（占候选 32%）：结构性碰撞已消除后，剩余属模型引用质量问题（回抄 ID 失真或引用列表外 ID），是评估模块后续要量化的指标，不再是验证层 bug。
2. relationship_memory 接受 4 条但最终文档 relationshipMemories = 0、changedSections 不含 relationship_memory——accepted 观察在 merge 阶段未落入文档，疑似 counterpart 解析或 merge 规则问题，**建议单独排查**。
3. 4 × `context_role_only_counterpart` 与 1 × `quote_mismatch` 属规则按设计工作。

## 8. 相关文件

- `packages/persona-core/src/source-import.ts:295`
- `apps/worker/src/profile-extraction-service.ts:157-172`
- `packages/db/src/profile-build-repository.ts:1318-1323,1371-1448`
- `packages/contracts/src/profile-build.ts:171-175,203-214`；`packages/contracts/src/gate-metadata.ts:31,55-59`
- `packages/provider-surface/src/index.ts:149-161`
- 冒烟证据：`eval/runs/genshin-multisource-laoma-smoke1-1/`、`eval/reports/202607031213-genshin-multisource-build/`
