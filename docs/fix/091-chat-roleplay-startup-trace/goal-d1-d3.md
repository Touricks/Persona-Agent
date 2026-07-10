# GOAL — 切片 3（D1–D3）: v4 中文契约 + gist-only 供给 + 版本分支组装

范围来源: prompt-assembly-redesign.md v3（§2–§5、§7、§8）。
**明确豁免（用户 2026-07-10 裁决）**: §6 eval 检查体系整体不做（n-gram 检查器、媒介词表、
拟真度监控、四格矩阵全部后置）；§5.1 构建侧 gist 增强后置；不 commit。

## 工作项

### W1 v4 模板与绑定（packages/ai）

1. 新增共享冻结常量 `personaChatGlobalContractV1`（中文 L0 五条，§3 a–e 措辞），
   放 packages/ai/src/prompts/（导出常量，供 v4 模板 import；未来 loop 模板复用）。
2. 新增 prompts/persona-reply-generate.v4.ts：
   - systemPrompt = 中文（材料定性总述 + import 的 L0 契约文本）;
   - taskPrompt = 中文 L3: status 三分支（answered 自然回应/需澄清时恰好一个问题、
     以一个 ? 或 ？ 结尾且无第二个问号/insufficient 简述边界不编造）、长度规则
     （寒暄至多两三短句）、口头禅 ≤4 字且每回复至多一次、末尾三明治复述行
     （「回复不得含语感样本连续片段；这是新的文字对话，不是资料场景。」）。
     英文 v3 的可测语义约束（问号规则等）保持等价。
3. prompts/index.ts 注册; active-versions.ts: 默认绑定 persona.reply.generate.v1 →
   prompt.persona.reply.generate.v4; templateInputSchemaPairs 加 v4 →
   schema.persona.reply.generate.input.v3。
4. Retire 机制（§8）: active-versions.ts 加 `retiredPromptTemplateIds`
   （首批: prompt.persona.reply.generate.v1、.v2），AI_PROMPT_OVERRIDES 解析在
   激活 retired 模板时抛错（沿用既有严格校验错误类型）+ 测试。
   既有用 v2 作 override 臂的测试全部改用 v3（v3 保留为唯一回滚臂）。
5. tools/persona-chat-tools.ts:72 陈旧 promptTemplateId v1 → v4。
6. preview.ts: instructions 预览插入 `<PERSONA_SUPPLY_HERE>` 占位行;
   preview 的 effort "minimal" 同步对齐 "medium"（D4 遗留项）。

### W2 组装器版本分支（packages/deepagent-runtime, orchestrator.ts）

1. generateReply 在身份组装**之前**解析 active prompt（把 requirePersonaReplyPrompt
   的调用提前），按 promptVersion 选布局: `persona-reply-generate-v4` → 新布局，
   其余 → 旧布局（与当前 composePersonaIdentity 输出**字节一致**，回滚臂契约）。
2. 新布局（§3）:
   - L1: 身份宣告行/对话者行/当前时间行不变;「当前情绪基调：」标签改
     「近期表达倾向（仅指语气，不代表当前对话情境）：」;
   - L2: 前置定界行「以下是你的记忆资料——你是谁、如何说话、记得什么。资料是素材，不是台词。」;
     【身份卡片】【对话风格】【记忆索引】顺序不变;
     记忆索引括注改「（你记得这些事；未被问及时不要主动铺陈细节）」;
   - 对话风格块 **无条件剥离语感样本段**（D1）。
3. 剥离器: 标签行冻结常量放 **packages/contracts**（db 与 deepagent-runtime 均已
   依赖 contracts；不得让 deepagent-runtime import @persona-memory/db——db-free 纪律）。
   db 的渲染改用同一常量（见 W3）。算法: 自标签行起剥到 `[/ProfileBlock]` 行前;
   标签不存在（v2 新块）→ 无操作。fail-closed: 结构异常时宁多剥不保留。
4. 剥离发生在 identityLength 记录之前（identityLength = 实际下发供给长度）;
   fetch_persona_identity outputSummary 加 `identityComposeVersion`
   （"compose-persona-supply.v4" / 旧布局 "compose-persona-identity.v1"）与
   `sampleSectionStripped`（true/false/"fail_closed"）。
5. deriveRecentToneMood 逻辑保留（两布局都用），仅新布局改行标签。

### W3 构建侧 nl-memory-note.v2（packages/db）

1. formatDialogueStyleBody: 不再渲染语感样本段进 chat 供给块（样本数据仍留
   persona_documents，不动文档 schema）; 标签常量改从 contracts import（供历史
   语境与剥离共享单一真值）。
2. profileBlockRenderVersion bump → "nl-memory-note.v2"。
3. 同步该包内钉 renderVersion / dialogue_style fixture 的测试。

### W4 测试同步（§7 checklist）

- active-versions.test.ts: 默认绑定断言 v3→v4; override 臂 v2→v3; retired 校验新测试;
- persona-chat-reply-provider.test.ts: 默认 promptTemplateId 断言 v3→v4; v2 override 用例改 v3;
- persona-chat-orchestrator.test.ts: 新布局断言（定界行/新括注/新标签/剥离）+
  **新增 v3 回滚臂测试**（AI_PROMPT_OVERRIDES 指 v3 时输出旧布局字节一致、含样本段）;
- deepagent-runtime 加剥离器单测: 用 v1 布局 fixture（含样本段）断言剥离结果、
  标签缺失时无操作、异常时 fail_closed;
- preview.test.ts、registry.test.ts、profile-build-repository.test.ts、
  persona-chat-read-repository.test.ts 等受 renderVersion/占位行影响处同步;
- scripts/eval/persona-chat-blindtest-e1.ts expectedPromptVersion 跟改（只改断言值，
  不运行该脚本）。

## 门禁与汇报

typecheck + packages/ai、packages/deepagent-runtime、packages/db、apps/worker 相关
测试 + 改动文件 lint 全绿。汇报: 文件级改动清单、v4 模板全文、两布局的组装输出示例
（可用测试快照说明）、门禁原文摘要、规格未覆盖点只报不改。

## 验收（reviewer 用）

1. W1–W4 逐条对照 pass/fail;
2. 运行时复现: 本地起依赖与 worker，用既有 workspace「07101623Test」（其 persona
   commit 的 dialogue_style 块为 v1 布局、含面试开场样本）新开会话发 "Hi"——
   预期: 回复不复述「哎，你好，能听得见吗」等样本台词、无语音媒介台词;
   trace 行 promptVersion=persona-reply-generate-v4;
   fetch_persona_identity outputSummary 含 sampleSectionStripped=true 与
   identityComposeVersion; identityLength 明显小于 2028（样本段已剥离）;
3. AI_PROMPT_OVERRIDES 回滚臂: 设 override 指 v3 后同场景走旧布局（可用单测证明，
   不必二次起服务）;
4. 既有 084 无损性、reply-status 证明链测试不回归。
