# 核心业务 DTO 索引

> 只放指针,不复制类型定义。类型真值以 `packages/contracts/src/` 源码为准;本页仅列模块文件路径 + 一句话语义,便于按业务域定位。DTO ↔ 屏幕/接口映射见同目录 `contract_mapping.md`、`screen-to-contract-matrix.md`。

| 模块文件 | 语义 |
|---|---|
| `packages/contracts/src/core.ts` | 共享原子 schema、标识符别名与枚举(所有契约的基元层)。 |
| `packages/contracts/src/auth.ts` | 用户账户、会话、注册/登录/登出 请求-响应 DTO。 |
| `packages/contracts/src/source-role.ts` | 源、说话人、角色与绑定 DTO。 |
| `packages/contracts/src/profile-build.ts` | 画像构建 DTO:构建范围、候选观察、合并补丁;含 workspace 单飞行冲突错误码常量 `profileBuildRunConflictErrorCode`(409 `PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT`)。 |
| `packages/contracts/src/queue.ts` | Redis/BullMQ 运行时的队列 payload schema。 |
| `packages/contracts/src/persona-document.ts` | PersonaDocument 与五域画像 DTO(含 file-style 关系/话题记忆、决策记录)。 |
| `packages/contracts/src/version.ts` | 版本与 head 移动 DTO(commit / head movement)。 |
| `packages/contracts/src/profile-preview.ts` | Profile Preview 仪表盘只读读模型 DTO。 |
| `packages/contracts/src/chat.ts` | Persona Chat、回复状态与聊天转录 DTO；消息为 sender 四值 + channel + content union 形态（ADR-021）。 |
| `packages/contracts/src/trace-console.ts` | ADR-022 workspace-wide model-call Trace schema：服务端脱敏的 event metadata、完整 record、list/detail availability 与 canonical snapshot；不含 legacy Profile/Chat Trace DTO、object key 或凭证。 |
| `packages/contracts/src/transfer.ts` | Transfer(画像记忆导出/导入)DTO(ADR-020;仅 head 快照包)。 |
| `packages/contracts/src/gate-metadata.ts` | DTO gate 元数据与字段归属矩阵(field ownership)。 |
| `packages/contracts/src/eval.ts` | eval-harness 评测资产契约(dataset manifest / run / report);非产品 DTO,不入 index 导出面。 |
| `packages/contracts/src/index.ts` | 契约包公共入口:统一 re-export schema、类型与 gate 元数据。 |
