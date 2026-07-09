---
type: feat
scope: docs
layers: [docs]
status: completed
date: 2026-07-09
---

# PRD:draft 工作区 + docs-finalize + core 结构契约 + 去版本号命名

任务日期:2026-07-09。上游:docs v2 重构(054)收尾裁决。

## 交付内容(本任务即计划即实施记录)

1. `docs/draft/` 工作区:进行中任务文档唯一存放处;`draft/<NNN>-<scope>-<slug>/` 创建时领号,type 归档时判;规则见 `docs/draft/README.md`。
2. `.claude/skills/docs-finalize/SKILL.md`:任务闭环时把 draft 目录归类到类型目录(判 type → 分拣 → git mv → frontmatter → INDEX → 真值回写检查 → 自查门)。
3. `docs/core/README.md` §3 结构契约:core 目录职责清单 + 三条纪律(只写现状 / Status 四字段头且 Depends On 必须存在 / 文件名不带版本号)。
4. 全 docs 去版本号改名(12 文件,`_v1` 后缀清除;product 统一 `PRD_<scope>.md`),现行真值引用同步,历史正文不改。
5. 用户级 `architecture-design` skill 刷新:项目契约优先于内置模板;core_template 换 v2 结构(删 v10 死文件与 implementation/,增 techstack/、modules 一页真值模板、dto_index、deploy);`ts-advisor-zh` 引用修正为 `architecture-advisor-ts`;readiness gates 同步。

## 锁定决策

- skill 不合并进 CLAUDE.md/agent,保留"审计员+路由器"定位;core 规范真值住仓库 README。
- 版本语义由 Status 头(Last Updated / superseded)承担,文件名永不携带。
- draft 随 git 提交;以任务为生命周期,长期应接近空。

## 验收

- /docs-finalize 对本目录(082)自归类成功 = skill 端到端自验;
- skill 内 `ts-advisor-zh` 零命中、模板内 v10 死文件零残留;
- CLAUDE.md/agents 新路径全部存在;git diff --check 干净;推送 remote。
