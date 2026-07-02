当前实现截图参考status/current/
目标实现文件参考docs/reference/UI_design
目标实现截图参考status/target/
- 如果当前参考不足以满足要求，使用web-access通过chrome接管claude design收集信息。

P0 — 全局问题（阻断信任感，优先修）
1. 侧边栏工作区身份卡片显示错误 + 冗余 现象：除 Workspace Home 外，Import / Roles / Profile Build / Profile Preview / Chat / Trace 六个模块页的侧边栏工作区卡片都硬编码显示 "PersonaMemory / Workspace Observatory"，而不是当前实际工作区名称（只有 Workspace Home 正确显示 "Test"）。这是真正的 bug，不只是文案冗余。

验收标准：
移除 "Workspace Observatory" 副标题文字。
卡片主标题必须绑定当前 workspace.name，在全部 7 个模块页与 Workspace Home 上保持一致（同一工作区下，切换任意模块，卡片文字不变）。
回归测试：至少切换 2 个不同工作区，确认卡片随之更新。
2. 左下角登录态信息丢失 现象：所有模块页左下角只剩免责声明文字，账户头像 / 用户名 / 邮箱 / 退出登录按钮全部缺失。

验收标准：
左下角恢复：头像（或首字母）+ 用户名 + 邮箱（两行）+ 退出登录入口，作为侧边栏底部正常文档流的一部分。
不与上方免责声明文字重叠（在最窄支持宽度下截图验证）。
点击退出登录后返回登录/工作台入口页。

P1 — 模块内一致性与内容质量
3. Chat 模块存在两套不一致的实现（chat.png vs chat2.png） 现象：主 Chat 页显示 "PERSONA CONTACTS"（复数、可搜索、3 个联系人），从 Trace "Open chat trace" 跳转后的页面显示 "PERSONA CONTACT"（单数、仅锁定 1 个联系人），左侧还多出三个冗余状态行（"Active version #2" / "Profile updated…" / "Conversation updated…"），这是我们之前修正过的"重复会话信息"问题换了个地方重新出现。

验收标准：
只保留一套 Chat UI 组件；从 Trace 跳转时应该是"预选中某个联系人"的同一个 Chat 页，而不是渲染出结构不同的第二个页面。
左侧联系人卡片信息不重复堆叠（版本号只出现一次）。
"Open Profile Preview" / "Open Trace" 这类跳转入口只保留一处（建议放右侧 Memory Context 面板，不要在联系人卡片里再重复一份）。

4. Persona 回复内容疑似接近原始转写文本 现象：孟凡石的回复是大段连续长段落，语气和长度都很像直接摘录/复述导入的原始对话，而不是针对当前问题生成的自然对话轮次。

验收标准：
抽查 5 条回复，人工确认回复内容是"针对当前问题的合成回答"，不是原始 source 文本的逐句复现（可用简单的文本相似度检测：与任一 source 消息的重合度不超过一个阈值，例如连续重合超过 30 个字即判定为疑似泄漏）。
单条回复长度建议有软上限（如 4-6 句），过长应视为异常并触发 warning。
5. Profile Preview 的 "Identity facts" 存在重复/未去重内容 现象："认为美国学校资源更自由…" 等条目在列表中出现两次（仅标点不同），属于候选观察项未合并去重就直接展示。

验收标准：
同义/近似条目（相似度超过阈值）在展示前必须合并为一条。
单个 domain 展示条数设上限（如最多 8-10 条 + "查看全部"），不要把所有候选原文堆出来。
抽查 3 个 target 的 Role & Identity，确认无逐字重复条目。
6. Roles 页面出现两个同名 "PROCESSED SOURCE HISTORY" 区块 现象：左侧卡片和右侧面板标题相同但内容不同（一个显示单条摘要，一个显示可滚动的 5 条列表），信息架构重复冲突。

验收标准：
只保留一个 "Processed Source History" 区域（建议保留右侧可滚动列表版本，删除左侧重复卡片，或将左侧摘要合并为右侧列表的一部分）。
验证：同一个来源文件的状态（parsed / bound / messages）只需要在页面上查到一次即可确认，不需要对照两个区块。
7. Workbench 工作区卡片的 "N roles" 未匹配规范要求的 "target persona count" 现象：卡片显示 "4 roles"，实际是 target+context 总数，规范要求展示的是 target persona（画像）数量，不应与普通角色数混淆。

验收标准：
卡片改为展示 "N personas"（仅统计 target 且已进入 Persona 体系的角色），与 context 角色数分开或不展示。
与 Profile Build 页 "Target Roles" 卡片的数字保持一致（同一工作区下两处数字应能对上）。
P2 — 待确认（不一定是 bug，需要复核）
Trace 左侧筛选类目计数之和（138）大于顶部 "All 126"，需确认是否为多标签重叠计数（如果是有意设计，需要在 UI 上做一句极简说明，避免被当作数据错误）。
Role 页与 Trace 页截图角落出现的 "localhost:3000/workbench" 与 "https://outlook.office.com/mail/" 悬浮提示，看起来是浏览器状态栏而非应用内元素，建议确认非应用内残留的可点击链接。
建议顺序：先修 P0 的两项（工作区名称绑定 + 登录态信息），验收标准都可以直接用于测试用例；然后处理 P1 中的 Chat 重复实现与 Profile Preview 去重，这两项对用户信任感影响最大。