# 取证记录 — 「百度面试官」场景重演根因确证（2026-07-11）

## 复现

- 环境: worktree 代码（含 087-A 观测全链路 + 修复），`PERSONA_PROVIDER_TRACE=full`，
  worker/api/web 从 worktree 启动（先停主检出旧服务，防抢队列）。
- 操作: workspace 071023Test（workspace_f9412be3），persona「百度面试官」
  （role_a30cb70f），新会话（Self 模式）发送 "Hi"。
- 结果: 回复「你好呀，非常感谢你抽时间来参加今天的面试~」——**场景重演复现**
  （chat_session_cd038571 / chat_message_f4e7a41d，2026-07-10 17:21 UTC）。

## 观测链路端到端验证（087-A 验收闭环）

- DB 引用行: seq 1 retrieval_loop（2368ms，thinking disabled）+ seq 2 final_reply
  （27803ms，reasoning medium，511 reasoning tokens），MinIO URI 均在，truncated=f。
- Console「Provider 调用」区块: 列表展示 kind/model/状态/耗时/token 明细/档位/字节数；
  点开 final_reply 懒加载 payload，instructions 原文完整可读（不脱敏）。
- 完整 instructions 存档: evidence-final-reply-instructions-20260710-1721.txt。

## 根因判定

**R1 确证；R2、R3 排除。**

- R2 排除: 事发轮（15:49）与复现轮 trace 均为 promptVersion=persona-reply-generate-v4；
  复现轮 identityComposeVersion=compose-persona-supply.v4、final effort=medium——
  新代码/新 prompt 确认在跑。
- R3 排除: v4 L0 五条契约全部在场。模型未违反字面契约——它不是在"重演资料记录的
  场景"，而是在执行供给中被明示的风格指令。
- R1 实锤——场景绑定内容经**三处**进入供给:
  1. **L1 世界观「近期表达倾向」行**（091 §10 待定项 2 遗留观察项，被言中）:
     「习惯先复述自己对候选人表述的理解…开场主动感谢候选人时间…结尾主动给予候选人
     正向反馈」——dialogue_style 头两条 bullet 被原样拼进世界观层;
  2. **L2 对话风格块**同内容重复出现，标签「近期语气基调（…当前情绪倾向优先参考）」;
  3. **L2 身份卡片**把场景流程写成身份事实:「面试结束后将由 HR 同事推进后续招聘流程」。
- 机理: 供给告诉模型"你的表达习惯是开场感谢候选人时间"，对 "Hi" 的最自然执行即
  「感谢你参加今天的面试」。根子在**构建侧 gist 把"面试官对候选人"的场景绑定行为
  泛化成人格常态**（抽取/merge 未做对象/场景剥离），**组装侧 L1 重复注入放大**。
- 注: 本 persona 块为 nl-memory-note.v2 渲染（无语感样本段），sampleSectionStripped=false
  属预期语义（无段可剥），非 D1 失效。

## 顺带发现（观测链路自身）

- payload 视图 response.usage 被 redact-secrets 误伤（key 名含 "token" 触发脱敏），
  显示 [REDACTED]；引用行 tokenUsage 数字不受影响（列表 chips 正常）。待修:
  redact 匹配精确化或豁免 usage 子树。

## 修复方向（Phase 6）

1. **构建侧（主修）**: profile-build 抽取指引（profile-extract-section）增加
   风格/身份的去场景化纪律——特定对象（候选人等）与场景流程动作不得写成一般风格
   或身份事实；出新 prompt 版本（绑定+retire），重建本 persona 验证。
2. **组装侧（辅修）**: composePersonaSupply v4 移除 L1「近期表达倾向」行
   （L2 已有完整块，重复注入只有放大风险）——即裁决 091 §10 待定项 2。
3. redact-secrets usage 误伤修复。

## 第二轮取证（2026-07-11，修复一轮后仍未达预期）

第一轮修复（extract v2 + compose v5 + redact 精确化）后，同源重建 persona
「百度面试官V2」发 "Hi" → 「你好呀，很高兴和你交流，咱们今天可以先围绕彼此的
相关情况简单沟通。」——显式面试重启消失，但**议程感残留**。

MinIO 直读该轮 instructions（v2-instructions 存档）确证**第三注入向量**:
- L1 表达倾向行已消失（v5 生效）、role_profile/dialogue_style 干净（v2 生效；
  该轮 dialogue_style 走空出口属抽取波动，后续轮产出干净风格观察）;
- 但【记忆索引】把 decision_action gist 全文渲染进冷启动供给:
  「决策情境『面试开场阶段』: …确定本次交流核心围绕候选人情况与岗位情况展开简单沟通」
  ——回复即其对象中立化执行。"未被问及时不要主动铺陈细节"括注拦不住冷启动场景框架。
- 另发现: 前一轮（旧文档上重建）的块仍带旧场景 bullets——persona 文档累积式 merge
  （该轮又因 provider 'incomplete' 走 deterministic fallback）不会改写旧内容，
  **存量污染画像须从零重建，构建侧修复只保证新画像干净**。

## 第二轮修复（用户裁决 (b)+(c)，compose v6）

- (b) 记忆索引瘦身: 条目只渲染类型+名称（「- 决策情境「招聘面试开场环节」」），
  gist 不入供给；括注改「你记得这些主题与情境；对方问及时再回忆细节」;
- (c) L1 增「当前情境」锚点行:「当前情境：一次刚刚开始的日常文字闲聊，没有预设议程；
  除非对方在本次对话中明确提出，不要进入任何工作、会议或面试等场景流程。」
- identityComposeVersion → compose-persona-supply.v6；legacy 臂不动。

## 终局验收（2026-07-11，全新工作区 0711TraceFix，built-in browser 全流程）

- 流程: 新工作区 → 导入 度小满r2.txt → 绑定（孟凡石=其他，说话人 1=新 target
  「度小满面试官」）→ 构建（run_f85755bd，v2 指引）→ 新会话发 "Hi"。
- 画像块: role_profile 仅稳定价值观/经历（无 HR/面试流程事实）；dialogue_style
  完全对象中立（「高频使用'好''OK''明白了'…'对吧''是吗'反问确认理解」）。
- **回复: 「Hi，你好呀，这会儿没什么事，想聊点什么都可以的。」**——无场景重启、
  无议程感、无媒介错位，风格与画像一致。
- Trace「Provider 调用」区块（中文 i18n）取证: identityComposeVersion=v6；
  instructions 含当前情境锚点行、记忆索引 name-only（五条含"招聘面试开场环节"等，
  均无 gist）、无表达倾向行；最终回复 9383ms / 1680 input / 413 output /
  389 reasoning tokens（medium）；payload usage 可读（redact 修复生效）。
- 观测链路自身在 built-in browser 下端到端复核通过（列表/懒加载/展开 instructions）。

## 遗留观察项（不阻塞，后续任务）

1. dialogue_style 空出口概率上升（v2 严格纪律的代价，本次两轮一空一有）——
   拟真度影响归入 091 既有后置项 §5.2 量化。
2. 存量画像（百度面试官/字节一面面试官等旧 persona）仍带场景 gist，
   需从零重建才干净；产品层是否提供"重建画像"入口待产品裁决。
3. merge 撞 provider 'incomplete' 走 deterministic fallback（091 §11 预告风险
   二次实证，本次在 071023Test 双 target 重建轮出现）——另立 issue 域。
4. nl-memory-note.v2 的 L2 风格块标签「当前情绪倾向优先参考」措辞仍有情境暗示，
   内容干净后无害，可在下次 render 版本演进时一并矫正。
