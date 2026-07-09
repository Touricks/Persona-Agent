# UI Finetune 最终验收矩阵

Date: 2026-07-03
判定命令：`PERSONA_CHECK_MAIN_SCROLL=1 PERSONA_CHECK_*=<fix-20260703.md 记录的 id> pnpm --filter @persona-memory/web viewport:check`
结果：**checked: 30, failures: 0**

## 路由 × 视口矩阵

desktop 列 = 文档零滚动 + main 零滚动 + 骨架锚点全部在视口内；390×844 列 = 零横向滚动。

| 路由 | 1440×900 | 1280×800 | 390×844 | 骨架锚点 |
|---|---|---|---|---|
| workbench | ✅ | ✅ | ✅ | catalog 滚动区 |
| workspace-home | ✅ | ✅ | ✅ | —（原生达标） |
| roles | ✅ | ✅ | ✅ | target/context/binding/pending/processed 5 入口 |
| profile-build | ✅ | ✅ | ✅ | readiness/scope/timeline/run 4 入口 |
| profile-preview | ✅ | ✅ | ✅ | selector/第5域头/timeline/read-model 4 入口 |
| chat | ✅ | ✅ | ✅ | contacts/composer/memory-context 3 入口 |
| trace | ✅ | ✅ | ✅ | —（timeline 已折叠收纳） |
| trace-chat-session | ✅ | ✅ | ✅ | —（列内滚 + 只读验证） |
| trace-chat-message | ✅ | ✅ | ✅ | 同上 |
| trace-profile-build | ✅ | ✅ | ✅ | 同上 |

## 收纳策略落点（spec D2 三选一最终分布）

| 页面 | maxHeight+内滚 | ExpandableListSection | 其他 |
|---|---|---|---|
| Roles | people 列表（clamp 200-300px）、binding 决策列表、pending 源列表、sources 列 | processed 源历史（原有） | 两段式 band 布局 |
| Chat | 消息区（flex 内滚）、contacts、memory context | — | lg 固定 640px/70vh 三栏 + 智能滚动跟随 |
| Profile Build | scope chips（72px）、左右两列（列级内滚） | timeline / processed sources（原有）| PersistedBuildRun 移入左列 |
| Profile Preview | selector chips（96px）、accordion 区（列级）、AccordionDetails（38vh）、右列 | version timeline（原有） | accordion 默认全收起 |
| Trace 详情 ×2 | 左列（列级）、tool-call 列表（480px）、右列 | build 详情三处 Expand（原有） | grid 行高 minmax(0,100%) 修裁剪 bug |
| Workbench | catalog 网格区 | — | — |

## 遗留风险与说明

1. **锚点检查依赖有数据的 workspace**：`viewport:check` 自动发现的第一个 workspace 若无 persona 文档/ready target，chat composer 与 preview accordion 锚点会以 missing 失败——这是预期语义（防空数据平凡通过），运行时必须传 `PERSONA_CHECK_WORKSPACE_ID`（已记录于 fix 报告）。
2. **Build 页 Five-Domain / Build scope 卡为列内滚内容**（非首屏锚点），详见 fix 报告披露 2。
3. **xs 视口**只承诺零横向滚动；纵向为自然文档流。
4. 同 worktree 的 langchain/historyBlocks 工作流 diff 与本次 UI 修复相互独立；收口时 repo 级 typecheck/test/lint 已全绿（319 tests passed），两条工作流建议分开提交。
5. `screen_to_contract_matrix.md` 核对：本次修复未新增任何 UI-owned product state、未改动任何 DTO/contract/API 调用（`git diff --stat` 中 packages/contracts、apps/api、数据层 client 文件零 UI-fix 改动）——无需更新矩阵。

## 证据索引

- 数值/交互/运行时证据与命令：`fix-20260703.md`
- 截图：`assets/`（roles/chat/build/preview/workbench/trace-chat-detail/trace-build-detail × 1440×900 + 1280×800，及 roles-edit-before/after、chat-scrolled-top、chat-c8-reply、preview-accordion-open）
- 历史：`slice-a-e.md`（首次实现自报）→ `review-20260703.md`（评审发现问题）→ `fix-20260703.md`（本次修复闭环）
