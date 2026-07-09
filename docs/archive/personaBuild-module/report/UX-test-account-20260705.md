# 最终 UX 行为测试报告 — 测试账号全流程 + 对话自然度（对照 referenceImage/ui-example.png）

Date: 2026-07-05
Scope: 目标条件"完成后使用提供的测试账号进行 UX 行为测试。与虚拟人格对话时得到的回应应该更自然而非如上传文件所示"
Account: f36meng@gmail.com（用户提供的测试账号，真实登录会话）
Workspace: MyfirstWork（`workspace_3fa9b634-…`，即 ui-example.png 所在工作区）
Result: **通过**。参考截图的两种病灶（insufficient_profile 拒答 / "数到十"式舞台腔）在三轮实测中全部消失；三轮回复均 `answered`、贴人设、可对话、证据接地。残留的次一级质量观察（口头禅复用、第二轮信息密度偏高）如实记录于 §4。

---

## 1. 测试设置

- 迁移 0007 清空了 persona 版本态，测试场从"重建"开始（真实用户会经历的路径）。
- 该工作区仅存一个可重建源（`1608-chapter0-feishu.txt`，632 条消息、22 个说话人；另一源已被 retention 依策略丢弃）。该源无"博士"发言，选择 **奈芙尔**（28 条发言、ui-example.png 联系人列表成员）为测试目标。
- 22 个说话人经绑定流补确认（匹配已有角色→绑定既有 target，其余→context 角色；全程无自由文本输入，符合 Testing policy）。
- Profile Build（B6 终版代码，PROFILE_BUILD_RUNTIME=fixed）：run `profile_build_run_54872d6d-…` → **completed，五域全 extracted**（v2 relationship entries）。
- 执行脚本：`apps/web/scripts/check-ux-test-account.ts`（登录/绑定/构建）+ `check-ux-test-account-chat.ts`（Preview + 三轮对话）；证据目录 `apps/web/output/playwright/ux-test-account/`。

## 2. 对话实录（chat_session_316398dc-…，逐轮 DB 原文）

| # | 用户 | 状态 | 人格回复（奈芙尔） |
| --- | --- | --- | --- |
| 1 | **你好，好久不见**（与 ui-example.png 完全相同的开场白） | **answered** | "…行了，别磨蹭了。怎么，隔了这么久才来，是秘闻馆外又出什么新鲜事了？重新捋一捋吧——先说说你这段时间都撞见了什么。" |
| 2 | 最近过得怎么样？ | **answered** | "还能怎么样，瞎是躲不掉的了，但我已经赚了那么久，这也没什么好想的。……我猜努昂诺塔不只是一个'锚点'，更可能是她的一部分……等我眼睛看不见的时候，秘闻馆就交给雅珂达。……行了，别磨蹭了，有什么想问的尽管说。"（全文见 DB/截图） |
| 3 | 如果一个计划进行到一半失败了，你会怎么办？ | **answered** | "……重新捋一捋吧。这世界太过庞大……可计划走到半途就断了，不代表前面的路全都错了——挽救世界的命运与援助同伴，这两件事本就是没有因果关系的并行选项。若剩下的路只有一条，就算要付上眼睛看不见的代价，那也没什么好想的……就别磨蹭了，接着往下走就是。" |

## 3. 对照 ui-example.png 的判定

| 参考截图病灶 | 本测试 | 证据 |
| --- | --- | --- |
| 病灶 1：同款开场白"你好，好久不见"触发 **insufficient_profile 拒答**（"我目前没有可用的个人设定资料…"） | **消失**：answered + 在人设内自然回应并反问（"先说说你这段时间都撞见了什么"）——真实对话行为 | 轮 1 实录；`03-chat-turn-1.png`；右栏 Reply status=answered |
| 病灶 2：**舞台腔倒计时**（"在我数到十之前，做出决定。一，二，三…"）对用户单方面施压表演 | **消失**：三轮无任何倒计时/威胁式表演；语气贴角色（急性子"别磨蹭了"、口头禅"重新捋一捋吧"）但面向对话而非表演 | 三轮实录正则断言 noCountdownTheatrics=true |
| Memory used 仅 2/5 域（Role & Identity + Dialogue Style） | **3 域**（+Topics），且五域全部 extracted 可用 | `03-chat-turn-3.png` 右栏；run resultSummary |
| 人格列表多数 Ready 但版本态与内容不透明 | Preview 五域三态徽章 + 中文摘要 + relationship 分层可查（B6b/B6a） | `02-preview.png` |

evidence.json 机器断言：`noRefusal: true`、`noCountdownTheatrics: true`；`allAnswered` 字段因脚本读取了 outbox 的 `completed` 而非 replyStatus 记为 false——**以 DB `reply_status` 三行 `answered` 与 UI 截图 answered 徽章为准**（脚本字段提取缺陷，非产品行为）。

## 4. 如实记录的残留观察（次一级质量，非参考截图病灶）

1. **口头禅跨轮复用**："重新捋一捋吧 / 别磨蹭了 / 已经赚了那么久"在三轮中反复出现——dialogue_style 模式被回复模型过度采样。属"像这个人但重复感偏高"，而非"不像人"。
2. **第二轮信息密度偏高**：对"最近过得怎么样"的回答铺陈了较多剧情实体（努昂诺塔/雅珂达/哥伦比娅），接近自述小结而非闲聊节奏。
3. 建议的后续旋钮（**不在本 roadmap 范围，留用户裁决**）：`persona.reply.generate` prompt 模板迭代（注册 v3 模板走 AI_PROMPT_OVERRIDES 切换，加入"避免逐字复用同一口头禅/控制单轮信息量"类软约束）——该通道不触碰 chat 工具调用编排与 fixed-plan-parity 断言，属架构预留的 prompt 治理路径；是否属"chat 模块边界内"由用户决定。

## 5. 负空间与运维核对

- 全流程可见自由文本输入仅 chat 消息框与联系人搜索过滤器（Testing policy 通过；绑定/构建/预览全部为选择与按钮）。
- 单 worker 进程；services 为 B6 终版代码（迁移 0007 后重启）。
- 充值后 provider 首个 run 曾残留一次 403 余波（run `d9464e2c` failed，WORKER_RETRYABLE_PROVIDER）——重试后链路正常，符合失败分类设计。

## 6. 证据清单

- `apps/web/output/playwright/ux-test-account/01-build-live.png`（构建实时五域时间线）
- `.../02-preview.png`（五域徽章 + 摘要）
- `.../03-chat-turn-{1,2,3}.png`（三轮对话 + answered 徽章 + Memory used 三域）
- `.../evidence.json`；DB 会话 `chat_session_316398dc-…` 原文（本报告 §2）
- Build run：`profile_build_run_54872d6d-…`（completed，五域 extracted）
