# docs/draft/ — 进行中任务工作区

这里是**唯一允许存放未定型文档**的地方:任务期的 PRD/GOAL、调研、设计草稿、证据堆、模型上下文收集,全放这里,不污染 append-only 的类型目录。

## 规则

1. 目录名 `<NNN>-<scope>-<slug>/`——**NNN 在 draft 创建时领号**(全局递增,与 feat/fix/chore/test/eval 共享同一编号序列);目录名不含 type,因为 type(feat 还是 fix)往往在任务完成时才能判定。
2. 内容自由:不要求 frontmatter,不进任何 INDEX;随 git 提交。
3. 任务完成(或放弃)即触发 `/docs-finalize`:保留件整目录迁入 `docs/<type>/<NNN>-<scope>-<slug>/` 并补 frontmatter、登 INDEX;纯草稿删除;放弃的任务移 `docs/archive/abandoned/`。
4. draft 内目录以任务为生命周期,不做长期存放——本目录长期应接近空。
