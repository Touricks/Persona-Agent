# 087 证据笔记 — 07101623Test "Hi" 轮最终成稿请求的离线重建

日期: 2026-07-10。重建产物: evidence-provider-request-reconstructed.txt（逐字符校验通过）。

## 数据锚点（DB 实查）

- workspace: `workspace_b32b00f3-c67c-4d09-b67c-ce9ead1b5ba1`（07101623Test，08:23 UTC 建）
- session: `chat_session_46850ffc-89da-4a3d-bb4d-dfb4f231d974`（target=字节一面面试官，
  interlocutor_mode=self，counterpart 无）
- 对话: user "Hi"（08:36:16）→ assistant「哎，你好，能听得见吗？今天我们这场面试就先开始哈，
  你先简单做个自我介绍，两到三分钟就行。」（08:36:25）
- trace 行: replyStatus=answered，strategy=langchain，rounds=1（空信号、零检索），
  **promptVersion=persona-reply-generate-v3**，modelRef=doubao-seed-2-1-pro-260628
- tool_calls: fetch_persona_identity → **identityLength=2028**，memoryIndexCount=1
- 本地 JSONL trace 未开启（.env.local 无 PERSONA_LOCAL_TRACE_ENABLED）→ 无原始 payload 留存，
  本文为确定性重建。

## 重建方法与校验

按 composePersonaIdentity（orchestrator.ts:1073）+ v3 模板拼接
（persona-chat-reply-provider.ts:86-89）逐行复原:

1. 两张身份块取自 persona_profile_blocks.content（679 + 902 字符），
   并按 includeProfileBlockId（persona-chat-read-repository.ts:867）补插 blockId 行（各 +60）;
2. 世界观卡片: self 模式默认对话者行 + toISOString 定长 24 字符时间 + 近期语气基调两条并接;
3. 记忆索引: persona_documents 该 commit 下 0 关系 + 0 话题 + 1 决策 → 1 行（与 memoryIndexCount=1 吻合）;
4. **校验: 重建 personaIdentity 长度 = 2028 = trace 记录值**（时间串定长，不影响）。

user 位输入为单条 JSON: `{"lockedReplyStatus":"answered","profileBlocks":[],"historyBlocks":[],"userMessage":"Hi"}`；
请求参数 reasoning.effort=minimal，strict json_schema 输出。

## 根因假设裁决

### H1 确证（主根因）: 语感样本逐字回放

dialogue_style 块「语感样本」段包含源转写台词，模型回复是其中两条的拼接轻改:

| 语感样本（instructions 内逐字存在） | 模型回复 |
|---|---|
| 哎，你好，能听得见吗？ | 哎，你好，能听得见吗？（**9 字逐字**） |
| 哎，好，那我们就，就是 9 点开始，我们先面试吧，你先。简单自我介绍一下，两到三分钟就可以。 | 今天我们这场面试就先开始哈，你先简单做个自我介绍，两到三分钟就行。（轻改写） |

### H3 排除: v3 反照搬 prompt 当时确实在跑

trace promptVersion=persona-reply-generate-v3。且注意 v3 的反照搬条款作用域是
「When the past comes up, recall it...never copying sentence structures from the blocks」——
锚定在**记忆复述**场景；对「风格样本被当作台词库」这一失效模式没有显式禁令，
块内自带的「禁止逐字照搬」标签在 effort=minimal 下不足以约束。

### H2 成立（放大器）: 世界观约束失守 + 无「新对话」契约

世界观卡片明确写了「通过文字与人聊天」，模型仍输出「能听得见吗」（语音语境台词）——
minimal reasoning 下上下文模仿材料压过了世界观约束。卡片也确实没有
「新对话/非源场景重演」契约（composePersonaIdentity 无此行）。
另: 近期语气基调两条均含「面试」字样，经「当前情绪基调」行二次注入世界观卡片，是次级助推。

### H4 基本排除: role_profile 卡片本身健康

身份概要/事实/价值观均为改述 gist，无场景化台词，未见「正在主持面试」类框定。
B5（抽取侧修复）不需要。

## 对方案的修订建议

- B1（世界观补新对话契约）+ B2（语感样本供给收敛）升为主修复，B3（effort 提升）为辅助;
- B4 范围明确: v4 需把反照搬条款从「记忆复述」扩展到「语感样本仅供模仿节奏，
  任何连续片段不得进入回复」;
- B5 撤销（H4 排除）。
- 本次重建耗时且依赖代码细节（blockId 插入、卡片拼装、时间定长），再次印证 A 切片
  （provider 请求落库直查）的必要性。
