# Slice C — Chat：固定高度会话框 + 三栏内部滚动 + 滚动到底部

> 使用方式：把下面代码块整体作为提示词发给实现 agent。前置：Slice A 已合入。

```text
阅读 docs/persona_memory_v10/architecture/ui-finetune/spec.md、
docs/reference/UI_design/project/PersonaMemory Observatory.dc.html 的 Chat 段
（line 818 起，注意外层 height:640px;max-height:70vh 与消息区
flex:1;min-height:0;overflow-y:auto）与
docs/reference/UI_design/screenshot/target/chat.png。
本次只实现 Slice C（Chat 页布局）。Slice D/E 一律不做；
发现文档间矛盾时停下来问我，不要自行裁决。

前置决策（已定，不得重新讨论）：
- D4：三栏 grid 外层容器在 lg 断点固定 height:640px、maxHeight:70vh
  （xs/md 维持文档流）；会话面板去掉 minHeight:{lg:640} 改为 height:100%；
  消息列表（PersonaChatPage.tsx:889）去掉 minHeight:330，保留
  flex:1 + minHeight:0 + overflowY:auto；联系人面板与 Memory context 面板
  各自 height:100% + overflowY:auto。
- 滚动行为：消息列表在 ①会话初次加载 ②新消息追加（含 persona 回复轮询到达）
  时滚动到底部（scrollTop = scrollHeight，禁用平滑动画保证确定性）；
  用户向上拖拽浏览历史时不被强制拉回——只有当滚动位置本就在底部附近
  （距底 < 80px）或消息是自己刚发出的，才自动跟随。
- 布局之外零行为改动：轮询、session 解析、import 流程、错误处理全部不动。

开工前门槛（任一不满足即暂停求助，禁止用 mock 绕过）：
1. Slice A 已在当前分支且 pnpm test 通过；
2. .env.local 的 TEXT_BASE_URL / TEXT_ENDPOINT_ID / TEXT_API_KEY 存在且
   preflight 可调通（B8 需要真实发消息验证自动滚动；provider 不健康则暂停
   向我确认，禁止 mock 回复）；
3. 本地存在一个可聊天 target（有 active profile version），且至少一个
   session 已有 ≥ 15 条消息；不足则先真实对话补足。

范围锁定（只许改这些文件，超出即停）：
- apps/web/src/chat/PersonaChatPage.tsx
- apps/web/src/chat/PersonaChatPage.test.tsx
- apps/web/scripts/check-viewport-fit.ts（把 chat 路由加入清单）
- apps/web/README.md

硬边界（违反任一条即失败）：
- 普通聊天路径除 trace 外零 DB 写的既有语义不动（本 slice 不碰任何 client 调用）；
- persona-chat-client.ts、contracts、API、轮询间隔与状态机零 diff；
- 不新增自由文本输入（composer 是唯一合法自由输入，保持原样）；
- composer 在任何消息量下都必须在视口内可见可用——不允许用"页面滚到底部
  才能看到输入框"的旧行为回归；
- 自动滚动必须用 ref + effect 实现，不得用 setTimeout 轮询 DOM，
  不得引入 Date.now/随机数进渲染路径；
- 不得为使测试通过而修改既有测试断言；因移除 minHeight 或结构调整导致的
  测试变更逐条说明理由。

验收标准（逐条给证据：标准 → 命令 → 输出摘录/截图路径）：

[单测层]
C1. 结构断言：会话就绪状态下消息列表容器带可识别 data-testid
    （如 chat-message-scroll），其 sx 含 overflowY:auto 且不再含 minHeight:330；
    外层三栏容器 lg 高度 640。命令
    pnpm --filter @persona-memory/web test -- PersonaChatPage → 通过。
C2. 既有会话/导入/错误分支测试 0 failed（断言未放宽）。同上命令。

[浏览器层]（Playwright，1440×900 与 1280×800，真实后端 + 真实 provider）
C3. 反向不变量——15+ 条消息时窗口与 main 均不滚动：
    viewport:check 对 /workspaces/$ID/chat?sessionId=$SESSION 断言达标。
    命令 pnpm --filter @persona-memory/web viewport:check → pass。
C4. 结构断言——消息区内滚：消息列表 scrollHeight > clientHeight
    （证明长对话确实溢出）且 composer 的 boundingBox 完整在视口内
    （evaluate 输出数值 + 截图）。
C5. 拖拽浏览：脚本把消息列表 scrollTop 设为 0（模拟用户上翻），
    截图可见最早消息，且窗口未滚动、composer 仍可见。
C6. 加载即到底：刷新页面进入该 session，断言
    scrollTop + clientHeight >= scrollHeight - 5（初次加载停在最新消息）。
C7. 三栏独立滚动：联系人列表与 Memory context 面板各自
    scrollHeight <= clientHeight 或可内滚，互不影响窗口（evaluate 数值）。
C8. 运行时层——真实回复的自动跟随：在浏览器发一条真实消息，
    等 persona 回复出现后断言消息列表仍停在底部（距底 < 80px），
    报告附该回复的 trace id；随后把列表上翻到顶再收一条回复，
    断言 scrollTop 未被强制拉回底部。
    （回复内容质量不在本 slice 验收范围——只断言结构与滚动。）

[负空间]
C9. 客户端/契约零 diff：git diff --stat --
    apps/web/src/chat/persona-chat-client.ts packages/contracts apps/api
    → 空输出。
C10. xs 视口无横向滚动：viewport:check 或 Playwright 390×844 断言
     scrollWidth <= innerWidth+1（移动端纵向滚动允许）。

全局回归固定尾栏：pnpm typecheck && pnpm test && pnpm lint；git diff --check；
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" 触碰的实现文件；
hydration:check 与 viewport:check 通过；apps/web/README.md 已同步。

报告写入 docs/persona_memory_v10/architecture/ui-finetune/report/slice-c.md；
未满足项显式列出。
```
