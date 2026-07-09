# ADR-003: Conversation-only Memory Update

Status: accepted in v10 draft; **amended 2026-07-05（会话沉淀通道与身份资格矩阵，见 Addendum）**

## Decision

Long-term memory updates only through conversation source extraction and merge.

## Consequences

- User corrections are modeled as user-assistant conversation sources, not direct profile patches.
- User correction cannot directly modify another role's target profile.
- Agent chat transcript import can update only user's own profile or user-owned RelationshipMemory.

## Addendum（2026-07-05）：Persona Chat 会话沉淀通道

本修订不改变 Decision 本身（长期记忆仍只经对话源提取合并更新；聊天轮内零写入不变），而是把原 Consequence 第 3 条细化为可实施的资格矩阵，并补充其成立前提。

### A1 会话身份模式（session 级，创建时经选择组件确定，零自由文本）

- `interlocutorMode: 'self'`——用户以本人身份对话，`counterpartRoleId` = 用户在 workspace 绑定的角色；
- `interlocutorMode: 'roleplay'`——用户扮演某既有角色对话，`counterpartRoleId` = 被扮演角色。

### A2 记忆资格矩阵

| 模式 | 可否沉淀进记忆库 | 提取范围 |
| --- | --- | --- |
| self | ✔ 仅经用户显式"沉淀该会话"动作（不默认、不自动） | **只动用户本身的记忆数据**：用户 profile 与 user-owned RelationshipMemory（= 原 Consequence 3 原文）。证据仅限用户侧真实发言 |
| roleplay | ✗ **数据层拒绝**（typed error，非仅 UX 隐藏）——扮演产生的是虚构证据，B6a append-only entries 使污染事实上不可逆 | — |

- **对话人物（persona）的记忆数据零触碰**：目标人格的五域文档不因任何聊天会话沉淀而更新——persona 侧发言是模型合成，作为其自身域证据会形成自我反馈回路（口头禅自我强化、风格漂移固化）。
- **合成发言的证据地位**：persona 侧发言在提取中仅作对话上下文，**不得成为任何域的事实证据**（包括 user-owned RelationshipMemory 中"对方说过什么"类事实——虚拟人格的话不是原型人物的话）。
- roleplay 模式的读侧补偿：`counterpartRoleId` 确定后 relationship 记忆定向供给（读增强、零写入）。

### A3 会话情景记录（沉淀之外的可回忆性保证）

人格对过往聊天的"回忆"不经五域记忆，而经**会话情景记录**：每个会话持久化 `{时间戳(createdAt), 摘要(summary), 对话人(targetRoleId + counterpartRoleId + interlocutorMode), 原始消息}`，由 history 工具（`list_history_sessions` / `get_history_messages`）按时间/对话人索引。摘要在用户显式导入/沉淀动作时生成（与 p8 §8.2 裁决同源：显式动作时生成，永不自动）。

### A4 关联

- chat 侧设计：`architecture/chat-module/product/chat-product-requirements.md` §7（对话者身份）；工具面 v2 = ADR-017。
- 提取侧 synthetic 发言排除逻辑属 personaBuild 域，随 PersonaDocument v12（ADR-019）一并实施。
