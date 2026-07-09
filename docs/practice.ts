declare const llm: LLMClient;        // llm.chat(messages, tools) -> Promise<LLMResponse>
declare const db: SqlStore;          // Postgres：角色/commit/文档/head（关系型是主存储）
declare const vector: VectorStore;   // Qdrant：单 collection，payload filter 做租户隔离
declare const queue: TaskQueue;      // BullMQ + outbox：构建/嵌入/回复全部异步 worker 化

const MAX_AGENT_STEPS = 8;

// ---------- 1. 数据模型（必须真代码，这是核心强项） ----------

// 所有增长域条目共享的溯源纪律：谁产生的、第几轮导入、来自哪些源文件
interface MemoryEntryBase {
  entryId: string;                   // 确定性 id = hash(runId + ordinal)，重放同输入 => 同 id 同 hash
  importOrdinal: number;             // 第 N 次构建产生，块渲染取"最新 N 条"
  sourceDocumentIds: string[];       // 证据回溯到源聊天记录
}

// 五域人格文档（v12）。序列化是有序数组而非 object：内容 hash 依赖确定性排序。
interface PersonaDocument {
  workspaceId: string;
  targetRoleId: string;

  // —— 身份域 ×2：有界、就地更新、每轮回答【常开注入 system prompt】——
  roleProfile: { summary: string; identityFacts: Fact[]; valuesAndMotivations: Pattern[] };
  dialogueStyleProfile: { summary: string; tonePatterns: Pattern[]; expressionPatterns: Pattern[] };

  // —— 增长域 ×3：append-only、随导入增长、【RAG 按需检索】——
  // 关系域：对象人物 -> 分层观察（v1 的两层 Map 保留，但 value 升级为带溯源的结构化条目）
  relationshipMemories: Array<{
    counterpartRoleId: string;       // 工作区内真实角色外键（不是裸名字——同名不同人可区分）
    currentSummary: string;
    entries: Array<MemoryEntryBase & {
      summary: string;
      knownFactsAboutCounterpart: Fact[];
      interactionPatterns: Pattern[];
      perceivedCounterpartView?: Fact[];  // "我猜TA怎么看我"——仅有文本证据才入库
    }>;
  }>;
  // 话题域：话题 -> 态度与进行中线索
  topicMemories: Array<{
    topicKey: string; normalizedTopic: string; currentSummary: string;
    entries: Array<MemoryEntryBase & { summary: string; stanceOrPreference: Pattern[] }>;
  }>;
  // 决策域：扁平 append 记录（情境性记忆："遇到过什么决定、当时怎么选的"）
  decisionActionProfile: {
    currentSummary: string;
    records: Array<MemoryEntryBase & { subject: string; summary: string; content: string }>;
  };
}

// 版本化：每次构建产出一个 commit，文档 hash 是内容寻址的
interface PersonaCommit {
  id: string;
  commitNumber: number;              // per-(workspace, role) 递增链
  trigger: "conversation_profile_merge" | "memory_import";  // 本地构建 / 迁移导入，审计可辨
  documentHash: string;              // sha256(stableStringify(五域))，排除时间戳/commit id
}

// ---------- 2. 构建管线（编排真代码；每步内部 TODO） ----------
async function buildPersona(workspaceId: string, sourceFile: string): Promise<void> {
  // ① 源导入：原文 -> 规范化消息（说话人、时间、messageId——后面证据引用的锚点）
  const messages = await normalize(sourceFile);      // TODO: 解析聊天导出格式，赋稳定 messageId

  // ② 说话人绑定：源说话人 -> 工作区角色（人工确认，不让 LLM 猜身份）
  const bindings = await bindSpeakers(messages);     // TODO: 建议候选 + 用户确认 bind/create

  // ③ 逐域抽取：一域一个受限 LLM 调用，输出 zod 严格校验的 patch（不是自由文本）
  const patches = [];
  for (const section of ["role", "style", "decision", "relationship", "topic"]) {
    patches.push(await extractSection(section, messages, bindings));
    // TODO: prompt 要点——只允许引用 messageId 作证据；没证据的推断不准输出（防幻觉入库）
  }

  // ④ 确定性 merge：纯函数，无 LLM。旧 entry 永不改写，新 entry 按键 append；
  //    键 = counterpartRoleId / normalizedTopic；文本级去重；每轮修订量硬夹紧。
  const nextDoc = mergePatches(await loadHeadDoc(workspaceId), patches); // TODO: applicator 规则表

  // ⑤ 提交：内容 hash -> 同 hash 去重 -> 新 commit -> head 前移（回滚 = head 指回旧 commit）
  const hash = sha256(stableStringify(nextDoc));
  const commit = await db.insertCommit({ trigger: "conversation_profile_merge", documentHash: hash, doc: nextDoc });

  // ⑥ 嵌入回填：异步出队（outbox 与 ⑤ 同事务），条目级粒度，不阻塞"可聊"
  await queue.enqueue("index_persona_embeddings", { workspaceId, commitId: commit.id });
}

// ---------- 3. 检索层（v1 的 graphRoute+vectorSearch 合并为一层） ----------
// worker 侧消费 ⑥：一个 entry 一个向量点。点 id = hash(commitId + refId) => 重试/重建幂等。
async function indexCommit(doc: PersonaDocument, commitId: string): Promise<void> {
  for (const e of flattenEntries(doc)) {             // TODO: 三个增长域拍平成 {refId, text, keys}
    await vector.upsert({
      id: hashPointId(commitId, e.refId),
      vector: await embed(e.text),                   // TODO: Ark embedding 端点 + 内容 hash 缓存
      payload: { workspaceId: doc.workspaceId, targetRoleId: doc.targetRoleId,
                 blockKind: e.kind,                  // relationship_entry | topic_entry | decision_record
                 counterpartRoleId: e.counterpartRoleId, topicKey: e.topicKey },
    });
  }
}

// 检索 = payload filter（结构过滤，v1 图库路由的职责） + 语义 topK
async function searchMemory(q: string, filter: {
  workspaceId: string; targetRoleId: string; blockKind: string;
  counterpartRoleId?: string; topicKey?: string;     // 调用方（LLM 工具参数）可锁定"边"
}, k = 4) {
  return vector.search(await embed(q), filter, k);
}

// ---------- 4. 工具面（真代码：七工具，身份域不在其中） ----------
// role_profile / dialogue_style 不做工具：每轮确定性注入 system prompt（L1 常开），
// 模型"不用决定要不要想起自己是谁"。工具只覆盖增长域与会话历史（L2 按需）。
const TOOLS = [
  { name: "search_relationship_memory",  // args: { counterpartRoleId?, query }
    description: "回忆目标人物与某人的关系记忆；不指定对象则跨对象语义检索" },
  { name: "search_topic_memory",         // args: { topicKey?, query }
    description: "回忆目标人物在某话题上的态度与进行中线索" },
  { name: "search_decision_memory",      // args: { query }
    description: "回忆目标人物做过的相关决定与当时的取舍" },
  { name: "list_workspace_roles",        // 解决"'老王'是谁"——名字到 roleId 的寻址
    description: "列出工作区内已知人物" },
  { name: "list_history_sessions" }, { name: "get_history_messages" },  // 跨会话记忆
  { name: "assess_persona_reply_status", // 策略工具：答不了时结构化上报缺口，而非编造
    description: "上报本轮回答状态：ok / 需澄清（缺对象或话题）/ 资料不足" },
] as const;

// ---------- 5. Agent 主循环（react 循环：全部真代码） ----------
async function replyOnce(sessionId: string, userMsg: string): Promise<string> {
  const head = await loadHeadDoc(/* by session's targetRole */);

  // L1：身份域快照确定性拼进 system prompt——每轮组装，随 head 版本变化
  const messages: any[] = [
    { role: "system", content: renderSystemPrompt(head.roleProfile, head.dialogueStyleProfile) },
    ...(await loadSessionWindow(sessionId)),         // TODO: 会话窗口 + 溢出摘要
    { role: "user", content: userMsg },
  ];

  for (let step = 0; step < MAX_AGENT_STEPS; step++) {
    const resp = await llm.chat(messages, TOOLS);

    if (resp.status === "content") {
      await trace(sessionId, messages, resp);        // TODO: 全链路 trace 落库（工具调用可回放审计）
      return resp.content!;
    }

    if (resp.status === "tool_call" && resp.tool) {
      let result: unknown;
      const { name, args } = resp.tool;
      if (name.startsWith("search_")) {
        // v1 的"先 graphRoute 再 vectorSearch"两跳，坍缩成一次带结构过滤的检索
        result = await searchMemory(args.query, {
          ...sessionScope(sessionId),                // workspaceId + targetRoleId 服务端注入，模型不可越权
          blockKind: kindOf(name),
          counterpartRoleId: args.counterpartRoleId, topicKey: args.topicKey,
        });
      } else if (name === "assess_persona_reply_status") {
        result = await recordReplyStatus(args);      // TODO: 结构化缺口落库，前端提示"多导入些对话"
      } else {
        result = await dispatchAux(name, args);      // TODO: roles / history 两组只读工具
      }
      messages.push({ role: "assistant", tool_calls: [resp.tool] },
                    { role: "tool", content: JSON.stringify(result) });
      continue;
    }
    break;
  }
  return degradeReply();                             // TODO: 步数耗尽的降级话术（不硬编）
}

// SYSTEM_PROMPT 要点（renderSystemPrompt 的模版骨架）：
//   你在扮演 {role_profile.summary 注入的具体人物}；语气遵循 {dialogue_style 注入}；
//   资料里没有的就承认不知道（可调 assess_persona_reply_status 上报，禁止编造）；
//   回忆具体的人/事/决定时先调对应 search_*_memory，引用检索到的原文口径回答。
