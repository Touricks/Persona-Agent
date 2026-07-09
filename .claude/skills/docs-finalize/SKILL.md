---
name: docs-finalize
description: 任务完成或放弃时,把 docs/draft/<NNN>-<scope>-<slug>/ 工作区归类到 docs/{feat,fix,chore,test,eval}/ 类型目录。当用户或 reporter 说"归类文档"、"finalize docs"、"任务收尾归档"、"整理 draft"时使用。处理搬移、frontmatter、INDEX 登记与真值回写检查;不修改 docs/core。
---

# docs-finalize:draft 工作区归类

把一个进行中任务的 `docs/draft/<NNN>-<scope>-<slug>/` 目录收束进 append-only 类型目录。全程用 `git mv` 保留历史。

## 输入

- draft 目录路径(如 `docs/draft/082-docs-draft-workflow/`);
- 任务结论:完成 / 放弃。缺输入时先问,不要猜。

## 步骤

1. **判 type**(仅完成的任务):对使用者可见的行为——新增了能力=`feat`;变正确了=`fix`;没变(杂务/审计/迁移)=`chore`;测试数据/证据整理=`test`;评测方案=`eval`。拿不准时列出候选与一句话理由,回报主会话裁决,不要自行硬判。
2. **分拣目录内容**:保留件=PRD、GOAL、最终报告、关键证据(截图/JSON/验收输出);纯草稿、中间转储、被推翻的方案先 `git rm`/删除。放弃的任务跳过 1:整目录 `git mv` 到 `docs/archive/abandoned/<原目录名>/`,主文档 frontmatter `status: abandoned`,不登 INDEX,结束。
3. **整目录搬移**:`git mv docs/draft/<NNN>-<scope>-<slug> docs/<type>/<NNN>-<scope>-<slug>`——编号在 draft 创建时已领,不改名。
4. **frontmatter**:主文档(报告或 PRD)补/改 `type / scope / layers / status / date`,status=`completed`;scope 词表与 layers 语义见 `docs/core/README.md` 结构契约与既有 INDEX 行先例。
5. **登 INDEX**:`docs/<type>/INDEX.md` 追加一行 `| 编号 | scope | layers | 标题 |`,按编号升序插入。
6. **真值回写检查**:自问"本任务是否改变了系统现状?"——涉及行为/契约/结构变化时,列出应更新的 `docs/core/` 文件清单回报主会话(本 skill **不改 core**,由主会话另行派单)。
7. **自查门**(逐条跑,贴输出):
   - `test ! -e docs/draft/<原目录>`;
   - 新位置主文档 `head -8` 为合法 frontmatter;
   - 该类型目录条目数(md 文件+编号目录,INDEX 除外)= INDEX 数据行数;
   - `git status --porcelain` 只含本次预期改动,`git diff --check` 干净。

## 返回

新位置路径、type 判定与理由、INDEX 行、真值回写清单(或"无")、自查门输出。
