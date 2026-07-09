# docs/ 导航（按读者角色）

2026-07-06 重整：persona_memory_v10 已解散。三视角分区——**Agent+开发者共享真值在 `core/`，客户文档在 `customers/`，历史记录在 `archive/` 与 `logs/`**。

Git 边界：docs/ 中只有 `customers/` 随仓库提交，其余为本地文档区（无版本历史，误操作恢复用根目录 `docs_archived/` 快照）。

## Agent 阅读路径

按序加载：

1. `core/README.md` — 真值包总览、阅读顺序、Known Gaps
2. `core/architecture/*_v1.md` — 域/运行时/前端/后端/agent/安全 综合层
3. `core/decisions/README.md` — ADR-001~019 索引（带 Addendum 的以附录为准）
4. `core/architecture/techstack/` 与 `core/architecture/modules/` — 编号标准与模块现行文档
5. `core/contracts/` — 路由映射、openapi 骨架、screen-to-contract 矩阵
6. `core/implementation/runbook_local_dev.md` — 本地运行与 provider gate

规则：
- 文档头的 `Status:` 是时效声明；`partially superseded` 必须跟随指针读取代文档。
- `archive/` 与 `logs/` 是历史记录，**勿作为当前事实引用**。
- 测试夹具在根 `fixtures/`，评测数据集在根 `eval/data/`（checksum 绑定）——不在 docs/ 下。

## 开发者阅读路径

- 真值：同上 Agent 路径（core/ 即开发者手册）。
- 开发历史：`logs/issues/`（零散 bug 记录）、`logs/task_summary/`（历史任务实现）、`logs/postman/`（API smoke 集合，root.json 为基线模板）。
- 参考资料：`reference/UI_design/`（前端设计）、`reference/responseAPI_example/`（外部 API 调用示例）、`reference/embedding/`、`reference/agentopia/`（论文与表格截图）。
- 工具目录：`agents/`（speckit 组件依赖）。
- 历史执行记录：`archive/`（验收报告、执行提示词、旧审计、已完结计划——见 `archive/README.md` 索引）。

## 客户阅读路径

`customers/` — 面向客户撰写的文档（见 `customers/README.md`）：`how-it-works.md`（非技术读者的系统原理介绍）、`deployment-guide.md`（部署与使用指南）。内部 PRD/roadmap 原文不在此目录（分别在 `core/product/` 与 `core/architecture/modules/chat/`）。

## 目录一览

```text
docs/
  README.md      本导航
  core/          Agent+开发者单一真值（架构/决策/契约/测试/运行手册）
  customers/     面向客户的介绍与部署文档（唯一进 git 的子目录）
  reference/     参考资料（UI 设计、外部 API 示例、Agentopia 论文）
  logs/          开发历史（issues / task_summary / postman / logs.md）
  agents/        speckit 组件依赖
  archive/       历史执行记录归档（勿作当前事实）
```
