# ADR-019: 记忆布局对齐 Agentopia Memory Files —— 对象+内容 Map

Status: accepted 2026-07-05；**amended 2026-07-05 晚：按 Agentopia 源码校准三域形状 + M-B 外部轨解散（见 Addendum）；amended 2026-07-05 深夜：Agentopia 借鉴第二轮裁决（见 Addendum B）**

## Decision

1. 确立"**对象 → 内容**的 Map"为增长式记忆域的规范布局，对齐 `docs/reference/agentopia/paper.pdf`（Agentopia，arXiv:2606.07513）§3.1 Memory Files 的三分类：`characters/<who>.txt`（人物）/ `others/<name>.txt`（主题）/ `general.txt`（本体）。
2. 三域逐一处置：
   - **relationship**：**已符合**——`counterpartRoleId → {currentSummary, entries[]}`（B6a file-style 本就以该 paper 的 `characters/<who>` 为原型，`contracts/persona-document.ts:2-4` 注释可证）。无 schema 迁移。
   - **topic**：**已符合**——`topicKey → {summary, stanceOrPreference, ongoingThreads}` 即 `others/<name>` 的类比。无 schema 迁移。
   - **decision_action**：**真正迁移对象**——由平铺有界 profile（`{summary, goalPatterns, tradeoffPatterns, riskAndEvidencePatterns}`）迁移为 `decisionKey → 决策记录` 的 Map 形式（决策对象/情境为键，如"眼睛失明的代价""秘闻馆继承"），append 式随 build 增长。
3. **序列化保持有序数组**（数组元素内含键字段），不改为 JSON object/Record：document hash 的确定性依赖显式排序（importOrdinal / key 排序），数组是既有 stableStringify 纪律下的安全形态。"Map"是语义模型，不是序列化格式。
4. 供给方式沿用 paper 的双通道并映射到 P7 分层：文件摘要自动进 roleplay prompt ≈ L1/摘要头常开；agent 按需取全文 ≈ L2 RAG 工具按需检索（ADR-018）。

## Evidence

- paper.pdf §3.1 "Memory Files"（p.6）：三分类文件布局、read_file/update_file/list_files 三函数、"summaries of recently accessed files automatically included + autonomously retrieve full content on demand" 双通道。
- `contracts/persona-document.ts:39-44`：decisionActionProfileSchema 与 role_profile 同构的平铺形态（p8 §1#2 对用户"decision 是 append 式"假设的证伪——本 ADR 使该假设**变为真**）。
- p8 §1 修正结论表：五域三分（身份常开 / 有界按需 / 增长式 RAG）。

## Rationale

决策是天然的情境性记忆：一个人对"计划失败怎么办"的回答应该回想起具体做过的决定，而非背诵抽象的 goalPatterns。平铺 profile 把决策压成有界模式列表，导入越多信息越挤压；Map 化后决策随导入增长、可被 RAG 按情境召回，与 relationship/topic 的检索形态统一。三个增长域布局统一后，chat 工具面获得一致的 `search_*_memory(key?, query)` 形态。

## Consequences

- **这是 personaBuild 域的 breaking change**：`personaDocumentVersion` 升 v12；decision 域的 extraction prompt、merge applicator（append 规则参照 relationship entries 的确定性 entryId/importOrdinal 纪律）、`formatProfileBlock`、Preview 五域徽章与摘要 UI、迁移（0008，参照 0007 的 wipe 先例或提供 v11→v12 变换）全部联动。~~详细设计走 personaBuild-module 流程另立开发计划，不在 chat S3v2 切片内~~（Addendum 修订：插入 chat 执行流）。
- chat 侧消费变化：ADR-017 工具面 v2 的 `get_decision_block`（有界全量）在本 ADR 落地后升级为 `search_decision_memory`（RAG，qdrant 索引含 decision 条目）——已在 ADR-017 解冻范围内预留（Addendum 修订：过渡形态直接取消）。
- 迁移前后 `dialogue_style`/`role_profile` 不受影响（更新式有界·身份域，L1 常开，非 Map 域）。
- E4/A-B 评测须在 v12 迁移后重建 persona（dataset checksum 纪律照旧）。

## Addendum（2026-07-05 晚）：Agentopia 源码校准 + 插入 chat 执行流

用户指令读源码（`../agentopia/src/agents/data_manager.py`）后的三域形状校准，**取代本 ADR Decision 第 2 条的原方案**：

### A1 源码事实（比 paper §3.1 更精确）

- 三类 scratchpad 的统一原语 = **append-only JSONL**，每行 `{time, summary, content}`（data_manager.py:80-94, :169-227）；
- 读语义：`read_scratchpad` 只返回**最新一条** content（:1803，max_lines=1）——文件是版本历史，读=HEAD；常开供给=近用 pads 的最新 summary（:245-262）；
- relationship = `characters/<who>.jsonl`（按人具体文件）；topic = `others/<thing>.jsonl` 目录（**HashMap<string, Array>**）；decision 类内容落 `general.jsonl` 一条 **flat append list**（目标/计划/反思/教训，prompts.py:296-301, :600）。

### A2 校准后的三域形状（v12 最终形）

| 域 | 原 ADR 方案 | 校准后 | 理由 |
| --- | --- | --- | --- |
| relationship | 不变 | 不变（B6a 即 characters/ 类比） | 已对齐 |
| topic | 不变（就地更新单对象） | **`topicKey → {currentSummary, entries[]}`**（append，merge 键 = 既有 normalizedTopic） | 对齐 others/ 的 HashMap<string,Array>；B6a append 机制可参数化复用 |
| decision | `decisionKey → 决策记录` Map（per-key merge） | **扁平 append 记录列表**（每条自带 subject/situation 标签字段，供分组展示与检索过滤；**无 per-key merge 机制**） | 对齐 general.jsonl 的 list；免去镜像 getOrCreatePendingEntry 全套，实施面显著缩小 |

- 确定性 id 纪律沿用：entryId 由 `hashId(runId:ordinal)` 类确定性函数生成，replay 复现同 document hash。
- 序列化仍为有序数组（本 ADR Decision 第 3 条不变）。
- 嵌入粒度三域统一为**条目级**（联动 ADR-018 Addendum）。
- **语义差异如实记录（不照抄）**：Agentopia 的 entries 是"整体内容的版本"（读=HEAD），我们的 entries 是"逐 build 增量分层"（块渲染=最新 N 条）——保留增量语义（build 溯源需要）；供给哲学（最新摘要常开索引 + 全文按需）两者一致。

### A3 M-B 外部轨解散

用户裁决 decision 变更**直接插入当前任务流**：v12 迁移不再另立 personaBuild 开发计划，落 chat 执行计划 **E2 阶段**（`architecture/chat-module/product/chat-execution-master-prompt.md`）；块 key 列复用 `persona_profile_blocks.topic_key`（唯一索引已含 `COALESCE(topic_key,'')`，零索引改动，迁移 0008 更新列 COMMENT 声明其为通用 memory key）。

## Addendum B（2026-07-05 深夜）：Agentopia 借鉴第二轮裁决

对照 Agentopia 人物建模的四个提升点，用户逐点裁决如下（前两点为新增决策，后两点为既有设计确认，全部并入 E2/E3/E6 现有阶段，不新增阶段与迁移）：

### B1 relationship 双向视角子域（采纳，入 v12）

- v12 relationship entry 新增子域 **`perceivedCounterpartView`**（"对方眼中的目标人物"，对齐 Agentopia `characters/<who>.jsonl` 中"我猜他对我的看法"层），与 `knownFactsAboutCounterpart / interactionPatterns / relationshipBoundaries` 并列。
- 抽取：relationship 域抽取 schema 同一次调用增加该候选子域字段，**零额外 LLM 调用**。
- **证据纪律（推断性内容从严）**：仅在有文本依据时填写并引 evidenceRefs 证据句；**不允许无直接证据的弱推断入库**（与"资料没有的就说不知道"产品底线一致）。
- merge：`mergeSubsectionSections` 映射表增一行 → relationship_memory，自动继承 relationship 全部铁律（旧 entry 永不改写、pending entry append、文本去重），零新 merge 逻辑。
- 消费：NL 回忆笔记 relationship 段渲染双向视角行；E6 roleplay 定向供给自然携带（验收断言见执行计划 E6）。
- 时机理由：搭 E2 迁移 0008（wipe 式）顺风车；此时不进 v12，后续需 v13 再 wipe 一次。

### B2 dialogue_style 承载会话情绪（采纳，读侧实现，零 schema 改动）

- 会话情绪由 **dialogue_style 域承载**，随每次导入构建自然波动（波动机制已存在：新增 tonePatterns 无上限 + conflict_replace 每 build ≤3 次，ADR-014 层级不变）。
- 新增的只是**读侧显式暴露**：
  1. E2 NL 渲染 dialogue_style 分"**近期语气基调**（最近 build 触及的 tonePatterns，排前并标注）/ 一贯基调"两层，数据来源为观测 build 溯源，确定性；
  2. E3 C2 会话世界观卡增"**当前情绪基调**"optional 字段，从近期语气基调确定性派生（Voice-Core 直取已含 dialogue_style，零额外检索）。

### B3 有界人格数值演化（不做，引用 ADR-015 既有裁决）

Agentopia 的数字量表（性格年 ±5、天赋 ±3）是作者预设的虚构人设参数，非从文本推断；对真实用户无 ground truth，模型打分即幻觉（ADR-015 已禁模型生成数值人格维度）。"有界"需求已有两层覆盖：merge per-build 修订上限（ADR-014）+ eval-harness 文本级 drift 指标。**不新建设**。

### B4 会话沉淀候选（维持 E6 既有设计）

"用户自由选择是否将当前对话导入记忆、导入只影响用户自己的 profile、不影响对话人物（防漂移）"即 ADR-003 Addendum 既有裁决（self 会话显式沉淀动作 + 提取资格矩阵 + 目标人格五域零触碰）。不引入 agent 主动标记机制，**计划零改动**。

## Addendum C（2026-07-10，fix/091）：renderVersion nl-memory-note.v2——语感样本退出 chat 供给块

091 实证「语感样本 imitate-don't-copy 标签」在 minimal reasoning 下无约束力（源转写台词被逐字回放）。裁决：chat 供给走 gist-only——

- 构建侧 `formatDialogueStyleBody` 不再渲染语感样本段进 dialogue_style chat 供给块，renderVersion 锚点 bump `nl-memory-note.v1 → v2`；样本数据（pattern.examples）仍存 persona_documents，文档 schema 不变。
- 存量 v1 块（persona commit 不可变）由 deepagent-runtime 读时剥离覆盖：标签行冻结常量 `DIALOGUE_SAMPLE_LABEL` 上收 contracts 作单一真值，剥离自标签行至块闭合前、异常时 fail-closed（宁多剥），`sampleSectionStripped` 落 trace。
- 本 Addendum 只改渲染/供给层；B2 两级语气基调布局、E3 decision 分块、B1 perceivedCounterpartView 等本 ADR 其余裁决不变。拟真度损失量化与样本回补臂（如降位 user 位）见 `docs/fix/091-chat-roleplay-startup-trace/prompt-assembly-redesign.md` §5/§9（后置）。
