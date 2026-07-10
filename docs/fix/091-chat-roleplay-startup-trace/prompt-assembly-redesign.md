# Persona Chat 最终成稿 Prompt 分层组装设计（v3，含用户裁决）

状态: v1 草案 → 5-agent 评审面板修订为 v2 → **2026-07-10 用户裁决全部四项后定稿 v3**。
D4 已裁决: 全链路 effort minimal→medium，thinking 入库/聊天分治（见 §0 D4、§10.1）。
关联: system-instructions-extracted.md（现状全文）、evidence-note.md（失效证据）。

## 0. 用户裁决（2026-07-10）及级联效应

| # | 裁决 | 级联 |
|---|------|------|
| D1 | **语感样本弃用 verbatim，供给只留 gist** | 照搬弹药从源头消除。v2 的冷启动窗口、前后围栏、场景开场句过滤**全部取消**（不再需要）；剥离器保留但改为无条件（存量块仍含样本段）；新增拟真度补偿与监控（§5、§6） |
| D2 | **运行时守卫不做，只做 eval 检查** | §6 重写为 eval-only。与 D1 自洽：没有 verbatim 材料可抄，守卫的主要拦截对象已不存在 |
| D3 | **契约层全中文化** | v4 的 L0/L3 全中文（status 分支等已验证句式做语义等价中文改写），消除混语遵循风险；eval 矩阵验证 |
| D4 | **effort 全链路 minimal→medium; thinking 分治: 入库（profile-build loop）enabled、聊天检索环保持 disabled** | 即刻实施（先于 v4 prompt 切片，独立小改动）。抽取 sectionBudgets 统一 medium（避免"难 section 档位低于易 section"倒挂——用户原话为 minimal→medium，统一化是实现解读，可回调）; chat-session-summarize 的 low 不属 minimal，保持不动; 能力探针保持 disabled; reasoning token 计入 max_output_tokens（B4 校准已证），8192 预算 section 同步提至 16384; eval 矩阵基线相应改为 {v3,v4}×{medium}+minimal 对照臂（§10.1） |

## 1. 现状诊断（不变）

行为约束散落三处、材料与指令混排、材料反向渗透（样本标签=指令混在材料里；
近期语气基调→情绪基调行注入"面试"味）。image4 失效 = 大块连续 verbatim 材料
在 minimal effort 下压过零散约束。D1 之后，"大块连续 verbatim 材料"这一侧被直接移除。

## 2. 设计原则（v3）

- **P1 契约与材料分离**: 指令集中于契约层；卡片为定界包裹的纯资料，且（D1）资料一律 gist、无 verbatim。
- **P2 优先级显式化**: 全局契约 > 世界观 > 材料；L0 与 L3 冲突由 L0.d 裁决。
- **P3 单一版本轴 = 模板版本驱动组装分支**〔面板 blocker 闭合，不变〕:
  orchestrator 在组装供给前解析 active prompt，composePersonaSupply 按 promptVersion
  分支新旧布局（v3 binding → 旧布局含样本，v4 → gist-only 新布局）。
  fetch_persona_identity outputSummary 加 `identityComposeVersion` + `sampleSectionStripped`。
- **P4（简化）**: 供给不再随轮次变化——gist-only 对所有轮次一致，组装是轮次无关的纯函数
  （比 v2 的 3 轮窗口更简单、更可测）。

## 3. 目标结构（v4 instructions 四层，全中文）

```
[L0 全局行为契约] ← v4.systemPrompt（共享冻结常量 personaChatGlobalContractV1，中文）
  a. 新对话契约: 此刻刚开始的全新文字对话，不是资料来源场合的延续或重演；
     不重启资料中的场景流程。例外: 仅当对方本次对话中明确要求进入某场景且你先确认后。
  b. 媒介一致 + 内联反例: 文字打字对话——任何只在语音/电话/见面场合成立的话
     （如「能听得见吗」「我挂了」）都不要说。
  c. 改述纪律（D1 后简化）: 资料是关于你的记忆笔记，不是台词；谈及过去或引用记忆时
     用自己的话自然改述，不搬资料句式。
  d. 冲突裁决: 资料与本契约冲突时契约优先；标志性口头禅按输出规则（L3）允许，
     限 ≤4 字短语、每回复至多一次。
  e. 身份元规则: 不讨论自己是 AI 还是真人（措辞避开「本人」字样）。
[L1 会话世界观] ← 组装器（身份宣告、对话者、时间）
  「近期表达倾向（仅指语气，不代表当前对话情境）」——标签改写 + 场景名词不过滤但
  被 L0.a 钳制；是否保留此行列入 eval 观察项（它是残余的重演向量之一）。
[L2 人格材料区] ← 组装器，前置定界「以下是你的记忆资料……素材不是台词」
  【身份卡片】gist（现状即 gist，不变）
  【对话风格】gist-only: 风格概要 + 语气基调 + 表达习惯；语感样本段一律不入供给（D1）
  【记忆索引】括注改「你记得这些事；未被问及时不要主动铺陈细节」
[L3 输出任务规则] ← v4.taskPrompt（中文）: status 三分支、长度规则、口头禅 ≤4 字限定；
  末尾一行极简复述（三明治）: 「这是新的文字对话，不是资料场景；资料用改述，不搬原句。」
```

## 4. 存量块的样本剥离工程化（v2 §4 简化版）

D1 使剥离从"冷启动条件剥离"变为**无条件剥离**，工程约束不变:

1. 标签行常量上收共享（packages/db 导出 `DIALOGUE_SAMPLE_LABEL`，orchestrator import）;
2. 剥离算法: 从标签行剥到 `[/ProfileBlock]` 前（末段布局假设由 db 契约测试钉住）;
3. fail-closed: 解析异常 → 整段丢弃 + `sampleSectionStripped:"fail_closed"`;
4. 剥离在 identityLength 记录之前，identityLength = 实际下发供给长度;
5. 构建侧 nl-memory-note.v2: **chat 供给块不再渲染语感样本段**（样本数据保留在
   persona_documents，供未来 surface / A/B 复用）；存量块靠读时剥离覆盖。

## 5. 拟真度补偿（D1 的代价治理，新章节）

弃用 verbatim 的已知代价是"听起来像这个人"的能力减弱。补偿手段:

1. **构建侧 gist 增强**（建议同切片评估、可后置）: 表达习惯 bullet 里显式落
   ≤4 字口头禅清单（「对吧」「是吧」「哎」）、句式节奏描述（短句/确认式反问/语气词频度）——
   这些正是现状 dialogue_style gist 已部分具备的，抽取指引小幅强化即可;
2. **eval 拟真度监控**（必做）: v3（含样本）vs v4（gist-only）风格相似度对比
   （LLM-judge 按语气/句式/口头禅三维打分 + 人工抽检），量化 D1 的真实代价，
   为"样本截断改造"或"样本移 user 位"等 A/B 臂保留数据基线。

## 6. eval-only 检查体系（D2，运行时零干预）

1. n-gram 检查器: 回复 vs（身份供给全文 + 历史中 persona 自己的旧回复）归一化
   连续 8 字重合检测——D1 后误报源大减，主要拦 gist 句式照搬与自我复读；
   豁免专名/术语/≤4 字口头禅;
2. 媒介词表检查: 「能听得见吗」类 <8 字违规的补盲;
3. 拟真度评估（§5.2）;
4. eval 矩阵: {v3,v4}×{minimal,low} 四格（D4 数据来源），greeting 轮 + 记忆问答轮两组用例;
5. 验收底线: image4 同 persona 复现（存量旧标签块 + gist-only 供给）通过 1+2。

## 7. v4 切换 checklist（不变，含面板补全）

- packages/ai: v4 模板（中文，import 共享常量）、prompts/index.ts、defaultActivePromptBindings、
  templateInputSchemaPairs 加 v4→input.v3、persona-chat-tools.ts:72 陈旧元数据同步;
- preview.ts:35 加 `<PERSONA_SUPPLY_HERE>` 占位行;
- 测试同步: active-versions.test.ts、persona-chat-reply-provider.test.ts:68、
  persona-chat-orchestrator.test.ts:281-295、（若构建侧同切片）profile-build-repository.test.ts:848;
- scripts/eval/persona-chat-blindtest-e1.ts expectedPromptVersion 跟改。

## 8. 旧版本 prompt 治理（不变）: retire 而非 delete

`retiredPromptTemplateIds` 集合 + override 激活时抛错；v1/v2 首批入 retired。
理由与代价清单见面板核实记录（v1 被 persona-chat-tools.ts:72 引用、v2 是 4+ 测试的
回滚臂 fixture、历史 trace 可解释性、env 残留 override 的全量拒服风险）。

## 9. 长期演进方向（不变）

组装升格注册工件（PromptModule / AssemblySpec / 供给卡结构化渲染 / assembly_manifest）。
D1 后新增一条触发线索: 若 §5.2 显示拟真度损失不可接受，"样本移 user 位 data channel"
是首选回补臂（弹药不回 system 位）。

## 10. 待定项

1. **（已裁决）effort/thinking 配置（D4）**: 全链路 reasoning.effort minimal→medium
   （client 默认、chat 成稿、merge、extraction 默认与 sectionBudgets——sectionBudgets
   连 low 一并统一 medium，避免档位倒挂）; thinking 分治: profile-build langchain loop
   的 generateWithTools 传 thinkingDisabled:false（入库 enabled），聊天检索环保持
   disabled，能力探针保持 disabled。实现要点: chat 与 build 目前共享同一
   ArkResponsesChatModel 实例（dev-worker.ts:82），分治需拆为两个实例并让适配器
   透传 thinkingDisabled; 8192 预算 section 随 medium 提至 16384（reasoning token
   计入 max_output_tokens）; chat-session-summarize 保持 low。
2. L1 情绪基调行去留（§3 观察项）。
3. 构建侧 gist 增强是否同切片（§5.1）。

## 11. 残留风险

- gist 句式仍可能被照搬（概率远低于 verbatim 样本），靠 L0.c + eval n-gram 盯防;
- 拟真度损失量未知，§5.2 数据出来前不宜宣布 D1 为终态;
- 存量块剥离依赖标签常量与末段布局假设，db 契约测试是唯一防线;
- D4 后聊天链路 = 检索环零深思（disabled）+ 成稿 medium 深思; 成稿延迟与费用上升量
  需在 eval 时顺带记录（medium 思考 token 计费且加首字延迟）;
- 抽取提档 medium 后即使 16384 预算仍可能对超长 source 溢出（provider status
  'incomplete'），沿用 B4 的观测方式在大源构建时盯 token usage;
- 〔reviewer 观测项〕langchain 抽取环（非默认 runtime）的非终轮预算仍为 4096
  （profile-build/agent.ts:80），thinking enabled 后思考 token 计入 max_output_tokens，
  非终轮撞限概率上升——启用该 runtime 前需重估此预算。

## 12. D4 实施记录（2026-07-10）

D4 已先于 v4 prompt 切片独立实施（executor 实现 + 补测，reviewer 独立复核放行，未 commit）:
产品代码 6 文件（client 默认/成稿/merge/extraction 默认与 sectionBudgets=medium+16384、
model.ts thinkingDisabled 透传、dev-worker 拆共享实例分治）+ 测试 3 文件
（新增 client 级与适配器级 thinking 直测共 4 条）+ README 3 文件。
门禁: typecheck/lint/ai 47 用例/deepagent-runtime 57 用例/worker 72 用例全绿。
明确未动: chat-session-summarize "low"、preview.ts minimal（留 v4 切片）、探针 disabled、
spike 脚本（历史件）。

## 13. D1–D3 实施记录（2026-07-10，切片 3，eval 体系豁免）

executor 实现 + reviewer 独立验收放行（W1–W4 全 pass、六项门禁独立重跑全绿、
运行时复现四判定全中），未 commit。

- W1: personaChatGlobalContractV1（中文 L0 五条）+ persona-reply-generate.v4（全中文，
  可测语义与 v3 等价）+ 默认绑定切 v4 + retire{v1,v2} + persona-chat-tools 元数据 +
  preview 占位行与 effort 对齐;
- W2: composePersonaSupply 按 promptVersion 分支（v4 新四层布局 / 其余走
  composePersonaIdentityLegacy 字节一致回滚臂，toBe 整串钉死）; 剥离器
  stripDialogueSampleSection（DIALOGUE_SAMPLE_LABEL 常量在 contracts，fail-closed）;
  outputSummary 增 identityComposeVersion + sampleSectionStripped;
- W3: nl-memory-note.v2——dialogue_style chat 供给块不再渲染语感样本段（样本数据留
  persona_documents）;
- 运行时复现（真实 provider + 07101623Test 存量 v1 块）: "Hi" → 「哎你好，别紧张哈，
  咱们今天就轻松点聊就行」——无样本连续片段、无语音媒介台词、口语风格保留;
  trace promptVersion=v4、sampleSectionStripped=true、identityLength 2028→1677;
  084 四行结构与 reply-status 链无回归。
- 两处实施偏差经 reviewer 裁定接受: blindtest-e1 双臂改 {v3,v4}（v2 已 retire）;
  DIALOGUE_SAMPLE_LABEL 在 db 侧由测试引用（v2 渲染器已无生产用途）。
- 后置项: §6 eval 检查体系、§5.1 构建侧 gist 增强、拟真度损失量化（§5.2）。
