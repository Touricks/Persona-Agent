# docs/draft/ — 进行中任务工作区

这里是**唯一允许存放未定型文档**的地方:任务期的 PRD/GOAL、调研、设计草稿、证据堆、模型上下文收集,全放这里,不污染 append-only 的类型目录。

## 规则

1. 目录名 `<NNN>-<scope>-<slug>/`——**NNN 在 draft 创建时领号**(全局递增,与 feat/fix/chore/test/eval 共享同一编号序列;领号基数须并集扫描所有 worktree,见 /docs-finalize 步骤 0);目录名不含 type,因为 type(feat 还是 fix)往往在任务完成时才能判定。归类时若号已被类型目录占用,以**本地状态**重新领号(全局 max+1)并改名(`mv`,draft 未被 git 追踪)、更新目录内自引用;由 `/docs-finalize` 执行。已进入类型目录 / `docs/archive/abandoned/` 的编号永不改动。
2. 内容自由:不要求 frontmatter,不进任何 INDEX;**不入 git**(2026-07-11 起为本地草稿/批注区,`.gitignore` 排除,仅本 README.md 入库)。后果自知:草稿无 git 备份;worktree 草稿不随分支合并传播,跨树查阅走文件系统路径。
3. 任务完成(或放弃)即触发 `/docs-finalize`:保留件整目录迁入 `docs/<type>/<NNN>-<scope>-<slug>/`(`mv` + `git add`,归档件自此才进 git)并补 frontmatter、登 INDEX;纯草稿删除;放弃的任务移 `docs/archive/abandoned/`。
4. draft 内目录以任务为生命周期,不做长期存放——本目录长期应接近空。
