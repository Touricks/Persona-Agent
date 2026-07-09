---
type: feat
scope: docs
layers: [docs]
status: completed
date: 2026-07-09
commits: []
adr: []
---

# PRD:docs 目录 v2 重构(conventional-commits 型分类)

## 背景与问题

当前 docs 结构(v1,2026-07-06 重整确立)存在三处混杂,削弱了 docs/core 作为 Plan agent 全局上下文包的可用性:

1. **真值与进展混住**:`docs/core/architecture/modules/` 中,模块设计真值(如 `i18n/prd.md`、`transfer-backend-design.md`)与开发进展记录(roadmap、execution-plan、master-prompt、review)同目录并列,Plan agent 读 core 时被一次性喂进大量过程性内容。
2. **功能交付与 bug 修复混住**:`docs/logs/task_summary/`(56 篇)与 `docs/logs/tasks/` 不区分 feat/fix/chore;`docs/logs/issues/` 的修复方案另立一处。
3. **同类内容两处存放**:postman 资产分裂在 `docs/core/contracts/postman/`(方案+fixtures)与 `docs/logs/postman/`(root.json+version/)。

## 目标

1. `docs/core/` 精简为**只描述"系统现在是什么"**的真源包,服务 Plan agent 全局上下文:产品方向、技术栈选择、部署方案、前后端契约、核心业务 DTO 索引、测试方案(postman/newman 及 JSON 集合)、ADR。
2. 过程性文档按 conventional-commits 类型归入顶层类型目录:`feat/`(开发进展)、`fix/`(bug 修复方案)、`chore/`(无法归类的维护记录)、`test/`(测试数据整理方案)、`eval/`(评测方案),并预留 `ci/`、`build/`。
3. 模块混杂问题用 **scope 命名 + frontmatter** 解决,不加目录层级;git commit 的 `type(scope):` 与 docs 的 `<type>/<NNN>-<scope>-` 构成同一坐标系,可互查。

## 核心判据(唯一分界线)

> 描述"系统现在是什么"(契约、选型、结构、策略)→ `core/`,持续改写;
> 描述"某次改动做了什么/怎么做"(计划、进展、修复、证据)→ 类型目录,append-only 不再改写。

## 目标结构

```
docs/
├── core/                    # 唯一真源(每文件带 Status 头)
│   ├── README.md            #   入口导航,保持一页
│   ├── product/             #   产品方向(现有,修剪)
│   ├── techstack/           #   技术栈选择(architecture/techstack/ 上提一级)
│   ├── architecture/        #   全局 6 张 _v1 视图 + modules/<module>.md 每模块一页真值
│   ├── contracts/           #   openapi.yaml、contract_mapping、dto_index.md(新,只放指针)
│   ├── deploy/              #   部署方案(新;runbook_local_dev 迁入)
│   ├── testing/             #   test_strategy、e2e_plan、postman/(合并两处 postman 资产)
│   └── decisions/           #   ADR(不动)
├── feat/  fix/  chore/  test/  eval/    # append-only 类型目录,各带 INDEX.md
├── ci/  build/              # 预留,README 占位
├── customers/  reference/  archive/     # 不动(2026-07-09 起 docs/ 全量进 git,迁移可经 git 历史回滚)
```

## 命名与元数据约定

- 文件名:`<NNN>-<scope>-<slug>.md`,编号全局递增(延续 task_summary 的 000-053,本任务即 054)。
- scope 词表(与代码对齐):业务模块 `chat / personaBuild / transfer / i18n / evaluation / workspace / import / roles / trace` 优先;纯技术面用包名 `web / api / worker / db / contracts / persona-core / eval-harness / infra / docs`。
- frontmatter 必填:`type / scope / layers / status / date`;选填:`commits / adr`。`layers` 回答"前后端/db/产品哪层动了"。
- 每类型目录维护 `INDEX.md`(一行一条:编号 | scope | layers | 标题);reporter agent 收尾时追加。
- commit message 纪律同步:按 `type(scope): ...` 书写,与 docs 坐标系对齐。

## 范围外(本次不做)

- `customers/`、`reference/`、`archive/` 内容不动。
- 不改任何 `apps/`、`packages/` 代码;若扫描发现代码硬依赖 docs 路径,单独立 fix 任务处理,不混入本次。
- 不重写文档内容本身(模块一页真值的压缩除外);只搬移、重命名、加 frontmatter。
- ci/、build/ 只建占位,不产内容。

## 已锁定决策

| 决策 | 裁决 |
|---|---|
| `chro` vs `chore` | 用 `chore`,与 commit type 同拼写以支持 git↔docs 互查 |
| scope 用子目录还是命名+frontmatter | 命名+frontmatter;本项目切片几乎全跨层,子目录会造成归属两难 |
| `docs/test/` 与 `core/testing/` 关系 | 并存:core/testing=测试策略与契约(常改写);docs/test=测试数据整理过程(append-only) |
| DTO 进 core 的形式 | `dto_index.md` 只放指针(`packages/contracts/src/...` + 一句话语义),不复制类型定义 |
| postman 资产归属 | 合并到 `core/testing/postman/` 一处;CLAUDE.md Postman policy 路径同步更新 |
| task_summary 编号 | 保留原编号迁移;新文档延续递增 |

## 消费方同步(验收必查)

1. CLAUDE.md:「重要参考文件保存位置」重写;Testing policy 的 `docs/logs/logs.md` 路径;Postman policy 的 `docs/logs/postman/` 路径。
2. `.claude/agents/` 中 product-designer、tech-designer、reporter 的 docs 路径指针。
3. 项目 memory 中 docs-git-policy 相关记忆。
4. 迁移后刷新 `docs_archived/` 快照,并在 `chore/` 留 `docs-reorg-v2` 映射记录。

## 成功标准

- Plan agent 只读 `docs/core/` 即可获得:产品方向、技术栈、部署、契约与 DTO 入口、测试方案——无一混入过程性文档。
- `docs/logs/` 目录消失,原 111 个文件(勘误:原写 112,postman version 实为 23 非 24)全部归位且可经 INDEX.md 定位。
- 两处 postman 合并为一处,CLAUDE.md 策略路径与实际一致。
- `rg "docs/logs" --glob '!docs/**' --glob '!docs_archived/**'` 在代码与配置中零命中(CLAUDE.md、.claude/ 已同步更新)。

## 未决问题

- `docs/logs/task_summary/` 中 2 篇日期命名文件(2026-07-07-*)是否补编号:建议补(054 之前的空号不复用,顺延新号),由 GOAL 分拣清单落定。
- `core/architecture/modules/<module>.md` 一页真值的压缩尺度:GOAL 中按模块逐个给出保留/外迁清单,执行时如有争议回报主会话。
