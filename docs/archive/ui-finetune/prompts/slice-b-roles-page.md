# Slice B — Roles / Binding：people 面板收纳 + 卡片降噪 + binding 列表滚动

> 使用方式：把下面代码块整体作为提示词发给实现 agent。前置：Slice A 已合入。

```text
阅读 docs/persona_memory_v10/architecture/ui-finetune/spec.md、
docs/reference/UI_design/project/PersonaMemory Observatory.dc.html 的 Roles 段
（line 511-620）与 docs/reference/UI_design/screenshot/target/role.png。
本次只实现 Slice B（Roles / Binding 页）。Slice C–E 一律不做；
发现设计原型与本提示词矛盾时，以本提示词为准（原型卡片仍显示 Updated 日期
与 Edit 按钮，本提示词的 D3 决策覆盖它）；其他矛盾停下来问我。

前置决策（已定，不得重新讨论）：
- D2：Target People / Context People 面板列表体 maxHeight 300px + overflowY:auto；
  Source Speaker Binding 的 speaker 决策列表 maxHeight 420px + overflowY:auto；
  Pending source queue / Processed source history 维持现有
  ExpandableListSection 策略不动。
- D3：RoleListItem 只显示 头像缩写 + displayName + note（note 为空显示 "No note"）；
  createdAt / updatedAt / RoleClassChip 从卡片移除（面板标题已有 class 语义与
  计数徽标）；Edit 收进卡片右上角三点菜单：
  IconButton（aria-label="Role actions"，MoreVertIcon）+ MUI Menu，
  菜单项 "Edit" 触发既有 onStartRoleEdit。Edit dialog 与
  updateWorkspaceRole API 行为不变。
- 布局对齐 role.png：Target/Context People 两面板并排占页面上部，
  合计高度 ≤ 主内容区可视高度的 1/2。

开工前门槛（任一不满足即暂停求助）：
1. Slice A 已在当前分支且 pnpm test 通过（AppShell 为视口框架）；
2. 本地存在一个 workspace，其角色数 ≥ 8 个 target + ≥ 3 个 context，
   且至少 1 个 pending source（speaker ≥ 3）；不足则先通过既有 Import/Roles
   流程用 docs/reference/ 下的输入样例造数，禁止直写数据库或 mock read model。

范围锁定（只许改这些文件，超出即停）：
- apps/web/src/roles/RoleRegistryPage.tsx
- apps/web/src/roles/RoleRegistryPage.test.tsx
- apps/web/scripts/check-viewport-fit.ts（把 roles 路由加入清单）
- apps/web/README.md（组件行为清单同步）

硬边界（违反任一条即失败）：
- 零数据层改动：role-binding-client.ts、contracts、API 零 diff；
  绑定五决策工作流（Existing/New target、Existing/New context、Other）、
  commit 校验逻辑、draft state 结构全部不变；
- 不新增任何自由文本输入；不删除 Edit dialog 里的 displayName/note 字段；
- SSR 稳定：卡片不再渲染日期后，不得在别处引入非确定性时间格式化；
- ExpandableListSection 的 expandListsForServerRender 语义保持；
- 既有测试断言的变更仅限"卡片不再显示 createdAt/updatedAt/Edit 文案"这一
  需求本身导致的部分（现断言在 RoleRegistryPage.test.tsx:27-29），
  逐条在报告中说明理由；其余断言不得放宽。

验收标准（逐条给证据：标准 → 命令 → 输出摘录/截图路径）：

[单测层]
B1. 卡片降噪的结构断言：render RoleListItem 后，
    断言含 role.displayName 与 note 文本；断言不含 "createdAt"、"updatedAt"
    字样与该 role 的 ISO 时间字符串；断言存在 aria-label="Role actions" 按钮。
    命令 pnpm --filter @persona-memory/web test -- RoleRegistryPage → 通过。
B2. 三点菜单行为断言：点击 Role actions → Menu 打开 → 点击 "Edit" →
    onStartRoleEdit 收到该 role（vi.fn 断言）。同上命令。
B3. 工作流不变量：既有 commit/binding 相关测试全部原样通过
    （不允许修改这些断言）。同上命令，输出 0 failed。

[浏览器层]（Playwright，1440×900 与 1280×800，真实后端数据）
B4. 反向不变量——8+ target 角色时窗口与 main 均不滚动：
    viewport:check 对 /workspaces/$ID/roles?sourceDocumentId=$SRC 断言
    窗口 scrollHeight/scrollWidth 达标，且 main.scrollHeight <= main.clientHeight+1。
    命令 pnpm --filter @persona-memory/web viewport:check → pass。
B5. 结构断言——列表内滚：Target People 列表容器
    scrollHeight > clientHeight（证明确实溢出）且 clientHeight <= 320，
    页面整体不滚（B4）。用 Playwright evaluate 输出两个数值到报告。
B6. 占比断言——people 区域 ≤ 1/2：Target+Context 面板包围盒高度
    ≤ 0.5 × main.clientHeight（evaluate 输出数值）。
B7. 端到端菜单路径：浏览器里点三点菜单 → Edit → 修改 note → Save →
    卡片 note 更新（截图前后对比，存 report/assets/）。
B8. binding 列表内滚：选中 pending source（speaker ≥ 3）后，
    speaker 决策列表容器 clientHeight <= 440 且页面不滚；
    五个决策按钮、Commit bindings 按钮均在视口内可点击（截图）。

[负空间]
B9. 数据层零 diff：git diff --stat -- apps/web/src/roles/role-binding-client.ts
    packages/contracts apps/api → 空输出。
B10. screen_to_contract_matrix 核对：布局收纳未新增 UI-owned product state，
    报告中显式声明核对结论。

全局回归固定尾栏：pnpm typecheck && pnpm test && pnpm lint；git diff --check；
rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" 触碰的实现文件；
hydration:check 与 viewport:check 通过；apps/web/README.md 已同步。

报告写入 docs/persona_memory_v10/architecture/ui-finetune/report/slice-b.md；
未满足项显式列出。
```
