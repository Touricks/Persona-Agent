# ADR-017: Chat 工具面 v2 与 fixed-plan-parity 解冻范围

Status: accepted 2026-07-05

## Decision

1. 解冻 `packages/deepagent-runtime/src/fixed-plan-parity.test.ts` 的三项 characterization 断言，范围逐项限定：
   - **final provider input 形状**：允许新增 `personaIdentity` 字段（Voice-Core 常开注入），其余字段语义不变；
   - **exact ordered tool plan**：允许针对工具面 v2 **重写** fixed 路径的固定检索计划（工具集合变更所致，非放松奇偶校验纪律——重写后的新计划重新冻结）；
   - **status decision**：允许两处判定修订（见第 3 条），8 枚举与 reasonCode 集合不变。
2. Persona Chat 检索工具面收敛为 **v2（7 工具）**：`list_workspace_roles`、`get_decision_block`、`search_relationship_memory`、`search_topic_memory`、`list_history_sessions`、`get_history_messages`、`emit_persona_reply_signals`。`role_profile` 与 `dialogue_style` 从工具面移除，由 orchestrator 在检索循环外确定性直取并注入 system 位（P7 L1）。
3. status 判定函数两处修订：
   - core 缺失判定前移到检索循环之前（直取失败 → `insufficient_profile`，跳过循环）；
   - `retrievedProfileBlockIds.length === 0` 不再判 `insufficient_profile`，改判 `answered`（voice-only）——寒暄轮零记忆命中是合法状态。

## Evidence

- 设计与校验：`docs/archive/chat-module/p7-voice-core-and-memory-recall-design.md`、`p8-memory-rag-and-tool-surface-v2.md` §1（五域供给形态三分的代码校验表）。
- 病灶实录：`personaBuild-module/report/UX-test-account-20260705.md` §4（口头禅逐字复用、信息密度偏高）；ui-example.png 病灶期"你好，好久不见 → insufficient_profile 拒答"（零检索分支的结构残留，本 ADR 第 3.2 条即其修复）。
- 用户批准记录：2026-07-05 两轮——第一轮批准 final-input 解冻 + 纯 LLM judge；第二轮批准扩大到 tool plan 重写与 status 两处修订。

## Rationale

voice 是人格的存在方式而非证据，必须走确定性通道常开；工具面因此收缩，fixed 路径的固定计划无法在旧工具集合上保持逐字奇偶。解冻是工具面变更的必然推论，不是对 characterization 纪律的放弃：S3v2 落地时以新计划、新 final-input 形状**重新冻结**，并新增负空间断言（`personaIdentity` 在有 commit 会话恒非空；寒暄轮零检索判 answered；identity 注入不改变 status 决策输入）。

## Consequences

- `fixed-plan-parity.test.ts` 按上述范围重写并重新冻结；超出三项范围的改动仍属禁区。
- `assess_persona_reply_status` 的信号输入语义局部变化（core 缺失来源前移），trace 的 `usedProfileBlockIds` 如实记录 identity card 块。
- 工具面 v2 的 registry surface 增删走 `packages/ai` 注册通道；旧 surface（`profile.read.role_block.v1` 的 role_profile/dialogue_style section）废止。
- 后续 ADR-019 生效后，`get_decision_block` 升级为 `search_decision_memory`（decision 域 Map 化后进入 RAG 域），属本 ADR 已解冻范围内的工具面演进。
- **补注（2026-07-05 晚）**：因 ADR-019 Addendum 将 v12 迁移插入 chat 执行流 E2（先于工具面 v2 的 E3），`get_decision_block` 过渡形态**直接取消**——工具面 v2 一次性以三个统一 `search_*_memory({对象键?, query})` 工具出货，v2 的七工具清单相应为：`list_workspace_roles`、`search_relationship_memory`、`search_topic_memory`、`search_decision_memory`、`list_history_sessions`、`get_history_messages`、`emit_persona_reply_signals`。

## Addendum（2026-07-10，fix/091）：Voice-Core 身份供给布局演进（v4 四层 + gist-only）

091 实证了 Voice-Core 供给的一个失效模式：dialogue_style 块的语感样本段把源转写台词逐字送进 system 位，冷启动（零检索寒暄轮）+ minimal reasoning 下模型将其当作台词库回放（照搬面试开场白、媒介错位）。裁决与落地：

- **供给布局按 promptVersion 分支**：`persona.reply.generate.v1` surface 绑定 v4（全中文）时，orchestrator 组装四层布局——L0 全局行为契约（共享冻结常量，含新对话契约/媒介一致/改述纪律/冲突裁决/身份元规则）→ L1 会话世界观 → L2 人格材料区（定界语包裹，指令不入材料）→ L3 输出规则；绑定 v3 及以下时走旧布局（字节一致回滚臂）。本 ADR 的负空间断言不变：`personaIdentity` 在有 commit 会话恒非空、identity 注入不改变 status 决策输入。
- **gist-only 供给（D1 裁决）**：语感样本一律不入 chat 供给——构建侧 `nl-memory-note.v2` 不再渲染该段，存量 v1 块由 orchestrator 读时按 contracts 冻结常量 `DIALOGUE_SAMPLE_LABEL` 剥离（fail-closed）。样本数据保留于 persona_documents 供后续 surface/A-B 使用。
- **档位（D4 裁决）**：最终成稿 reasoning.effort minimal→medium；检索环 thinking 保持 disabled（与 profile-build loop 的 enabled 分治）。
- **档位注（094）**：上列档位/thinking 值自 094 起不再硬编码，而是经 env 注入的默认值（loader `apps/worker/src/model-reasoning-config.ts`）——代码默认即本 D4 裁决值，未设 env 字节复现 D4 行为，`.env.local` 可覆盖（本地 merge 档已设 low）。此为供给机制变化，D4 裁决值本身不变。
- 运行时复现证据与完整设计：`docs/fix/091-chat-roleplay-startup-trace/`（prompt-assembly-redesign.md、evidence-note.md）。

## Addendum（2026-07-12，chore/101）：canonical v1 prompt baseline

为后续 A/B 实验建立无历史回滚臂的基线，所有 provider prompt surface 重置为唯一
canonical v1。该重置只改变 prompt lineage identity，不回退 091 已接受的四层供给行为：

- `persona.reply.generate.v1` 的 canonical prompt v1 逐字节保留重置前当前有效的全中文
  四层 prompt 内容；其他 surface 同样保留各自重置前当前有效内容。非当前 prompt source、
  rollback arm 与 compatibility fallback 从仓库物理移除。
- 本 Addendum **取代** 2026-07-10 Addendum 中“按 `promptVersion` 分支供给布局”的裁决。
  Orchestrator 固定使用独立身份 `compose-persona-supply.v6`；prompt、supply layout、input/output
  schema 与 policy 各自独立版本化，运行时不得再以 `promptVersion` 选择行为。
- 历史 Trace 继续保留当时真实的 v2/v3/v4 identity；当前与未来调用记录 canonical v1 的
  content hash 与 `experimentArm=baseline`。未来实验从 v2 开始并使用显式、不可变的 arm
  identity，不复活已删除版本。
